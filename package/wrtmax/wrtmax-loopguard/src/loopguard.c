/*
 * wrtmax-loopguard - Layer-2 loop detector and switch-port isolator
 * WrtMax Firmware Solutions - support 776 538 297
 *
 * How it works
 *  - For every monitored interface (the swconfig VLAN netdevs, e.g. eth0.1 / eth0.2)
 *    a packet socket (ETH_P_ALL tap + in-kernel BPF filter) is opened.  The BPF
 *    filter only lets our private EtherType 0x88B5 through, so normal traffic is
 *    never copied to user space.
 *  - Every <interval> ms a broadcast probe frame is transmitted.  The payload is
 *    authenticated with SipHash-2-4 using a random per-boot key, so a hostile
 *    client cannot forge a "loop" and make us shut ports down.
 *  - A probe that comes back (not PACKET_OUTGOING, valid signature, our nonce)
 *    means the switch flooded it into a loop.  Detection time = RTT of the loop
 *    (sub-millisecond) rather than a timeout.
 *  - The looping DOWNLINK port is chosen from the per-port packet counters
 *    (swconfig recv_good/tr_good) and disabled with "swconfig ... set disable 1".
 *    Designated uplink ports are never isolated.
 *  - SIGUSR1 re-enables isolated ports ("Reset Isolated Port" in LuCI),
 *    SIGUSR2 rewrites the state file, SIGTERM/SIGINT re-enable ports and exit.
 *
 * Usage:
 *  wrtmax-loopguard -s switch0 -i eth0.1 [-i eth0.2] -U "0" -D "1 2 3 4"
 *                   [-t 200] [-m 2] [-r 0] [-f] [-v]
 */
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <signal.h>
#include <time.h>
#include <poll.h>
#include <fcntl.h>
#include <ctype.h>
#include <stddef.h>
#include <stdint.h>
#include <stdarg.h>
#include <syslog.h>
#include <sys/types.h>
#include <sys/stat.h>
#include <sys/socket.h>
#include <sys/ioctl.h>
#include <net/if.h>
#include <arpa/inet.h>
#include <linux/if_packet.h>
#include <linux/if_ether.h>
#include <linux/filter.h>

#define ETH_P_WMLG     0x88B5
#define PROBE_MAGIC    0x574D4C47u /* "WMLG" */
#define MAX_IFACES     4
#define MAX_PORTS      16
#define MAX_EVENTS     8
#define STATE_DIR      "/tmp/wrtmax"
#define STATE_FILE     "/tmp/wrtmax/loopguard.json"
#define STATE_TMP      "/tmp/wrtmax/loopguard.json.tmp"

struct probe {
	uint32_t magic;
	uint32_t seq;
	uint64_t nonce;
	uint32_t ifindex;
	uint64_t sig;
} __attribute__((packed));

struct iface {
	char name[IFNAMSIZ];
	int idx;
	int fd;
	uint8_t mac[6];
};

static struct iface ifaces[MAX_IFACES];
static int n_ifaces;

static char sw_name[32] = "switch0";
static int uplink[MAX_PORTS], n_uplink;
static int downlink[MAX_PORTS], n_downlink;
static int isolated[MAX_PORTS], n_isolated;
static int interval_ms = 200;
static int max_isolate = 2;
static int auto_recover_s = 0;
static int verbose;
static int foreground;

static uint8_t key[16];
static uint64_t run_nonce;
static uint32_t seq;
static unsigned long loops_detected;
static time_t last_loop_ts;
static time_t isolate_ts;
static char events[MAX_EVENTS][160];
static int n_events;

static volatile sig_atomic_t want_reset, want_state, want_quit;

/* ------------------------------------------------------------------ SipHash-2-4 */
static inline uint64_t rotl64(uint64_t x, int b) { return (x << b) | (x >> (64 - b)); }
static uint64_t le64(const uint8_t *p)
{
	uint64_t v = 0;
	int i;
	for (i = 7; i >= 0; i--)
		v = (v << 8) | p[i];
	return v;
}

#define SIPROUND do { \
	v0 += v1; v1 = rotl64(v1, 13); v1 ^= v0; v0 = rotl64(v0, 32); \
	v2 += v3; v3 = rotl64(v3, 16); v3 ^= v2; \
	v0 += v3; v3 = rotl64(v3, 21); v3 ^= v0; \
	v2 += v1; v1 = rotl64(v1, 17); v1 ^= v2; v2 = rotl64(v2, 32); \
} while (0)

static uint64_t siphash24(const uint8_t *in, size_t inlen, const uint8_t k[16])
{
	uint64_t k0 = le64(k), k1 = le64(k + 8);
	uint64_t v0 = k0 ^ 0x736f6d6570736575ULL;
	uint64_t v1 = k1 ^ 0x646f72616e646f6dULL;
	uint64_t v2 = k0 ^ 0x6c7967656e657261ULL;
	uint64_t v3 = k1 ^ 0x7465646279746573ULL;
	uint64_t b = ((uint64_t)inlen) << 56;
	const uint8_t *end = in + (inlen - (inlen % 8));
	int left = inlen & 7;
	uint64_t m;

	for (; in != end; in += 8) {
		m = le64(in);
		v3 ^= m;
		SIPROUND; SIPROUND;
		v0 ^= m;
	}
	switch (left) {
	case 7: b |= ((uint64_t)in[6]) << 48; /* fallthrough */
	case 6: b |= ((uint64_t)in[5]) << 40; /* fallthrough */
	case 5: b |= ((uint64_t)in[4]) << 32; /* fallthrough */
	case 4: b |= ((uint64_t)in[3]) << 24; /* fallthrough */
	case 3: b |= ((uint64_t)in[2]) << 16; /* fallthrough */
	case 2: b |= ((uint64_t)in[1]) << 8;  /* fallthrough */
	case 1: b |= ((uint64_t)in[0]);       /* fallthrough */
	default: break;
	}
	v3 ^= b;
	SIPROUND; SIPROUND;
	v0 ^= b;
	v2 ^= 0xff;
	SIPROUND; SIPROUND; SIPROUND; SIPROUND;
	return v0 ^ v1 ^ v2 ^ v3;
}

static uint64_t probe_sig(const struct probe *p)
{
	return siphash24((const uint8_t *)p, offsetof(struct probe, sig), key);
}

/* ------------------------------------------------------------------ helpers */
static void logmsg(int prio, const char *fmt, ...)
{
	char buf[256];
	va_list ap;
	va_start(ap, fmt);
	vsnprintf(buf, sizeof(buf), fmt, ap);
	va_end(ap);
	syslog(prio, "%s", buf);
	if (foreground || verbose)
		fprintf(stderr, "[loopguard] %s\n", buf);
}

static void add_event(const char *fmt, ...)
{
	char msg[120];
	char line[160];
	va_list ap;
	int i;

	va_start(ap, fmt);
	vsnprintf(msg, sizeof(msg), fmt, ap);
	va_end(ap);
	/* keep JSON valid: strip quotes and backslashes */
	for (i = 0; msg[i]; i++)
		if (msg[i] == '"' || msg[i] == '\\')
			msg[i] = '\'';
	snprintf(line, sizeof(line), "%ld %s", (long)time(NULL), msg);
	if (n_events == MAX_EVENTS) {
		memmove(events[0], events[1], sizeof(events[0]) * (MAX_EVENTS - 1));
		n_events--;
	}
	strncpy(events[n_events], line, sizeof(events[0]) - 1);
	events[n_events][sizeof(events[0]) - 1] = 0;
	n_events++;
}

static int list_has(const int *l, int n, int v)
{
	int i;
	for (i = 0; i < n; i++)
		if (l[i] == v)
			return 1;
	return 0;
}

static void parse_ports(const char *s, int *out, int *n)
{
	const char *p = s;
	*n = 0;
	while (*p) {
		while (*p && !isdigit((unsigned char)*p))
			p++;
		if (!*p)
			break;
		long v = strtol(p, (char **)&p, 10);
		if (v >= 0 && v < 64 && *n < MAX_PORTS && !list_has(out, *n, (int)v))
			out[(*n)++] = (int)v;
	}
}

static int valid_switch_name(const char *s)
{
	size_t i;
	if (!*s || strlen(s) > 30)
		return 0;
	for (i = 0; s[i]; i++)
		if (!isalnum((unsigned char)s[i]) && s[i] != '_' && s[i] != '-')
			return 0;
	return 1;
}

/* ------------------------------------------------------------------ swconfig glue */
static int sw_cmd(const char *fmt, ...)
{
	char cmd[200];
	va_list ap;
	va_start(ap, fmt);
	vsnprintf(cmd, sizeof(cmd), fmt, ap);
	va_end(ap);
	return system(cmd);
}

static int sw_get(int port, const char *attr, char *out, size_t len)
{
	char cmd[200];
	FILE *f;

	snprintf(cmd, sizeof(cmd), "swconfig dev %s port %d get %s 2>/dev/null", sw_name, port, attr);
	f = popen(cmd, "r");
	if (!f)
		return -1;
	out[0] = 0;
	if (!fgets(out, (int)len, f)) {
		pclose(f);
		return -1;
	}
	pclose(f);
	return 0;
}

static int sw_port_link_up(int port)
{
	char buf[200];
	if (sw_get(port, "link", buf, sizeof(buf)) < 0)
		return 0;
	return strstr(buf, "link:up") != NULL;
}

static unsigned long long sw_port_activity(int port)
{
	static const char *attrs[] = { "recv_good", "tr_good" };
	unsigned long long total = 0;
	char buf[200];
	size_t i;

	for (i = 0; i < sizeof(attrs) / sizeof(attrs[0]); i++) {
		char *p;
		if (sw_get(port, attrs[i], buf, sizeof(buf)) < 0)
			continue;
		p = strrchr(buf, ':');
		if (p)
			total += strtoull(p + 1, NULL, 10);
	}
	return total;
}

/* ------------------------------------------------------------------ state file */
static void write_state(void)
{
	FILE *f;
	int i;

	mkdir(STATE_DIR, 0755);
	f = fopen(STATE_TMP, "w");
	if (!f)
		return;
	fprintf(f, "{\"running\":1,\"switch\":\"%s\",\"interval_ms\":%d,\"loops\":%lu,\"last_loop\":%ld,",
		sw_name, interval_ms, loops_detected, (long)last_loop_ts);
	fprintf(f, "\"ifaces\":[");
	for (i = 0; i < n_ifaces; i++)
		fprintf(f, "%s\"%s\"", i ? "," : "", ifaces[i].name);
	fprintf(f, "],\"uplink\":[");
	for (i = 0; i < n_uplink; i++)
		fprintf(f, "%s%d", i ? "," : "", uplink[i]);
	fprintf(f, "],\"downlink\":[");
	for (i = 0; i < n_downlink; i++)
		fprintf(f, "%s%d", i ? "," : "", downlink[i]);
	fprintf(f, "],\"isolated\":[");
	for (i = 0; i < n_isolated; i++)
		fprintf(f, "%s%d", i ? "," : "", isolated[i]);
	fprintf(f, "],\"events\":[");
	for (i = 0; i < n_events; i++)
		fprintf(f, "%s\"%s\"", i ? "," : "", events[i]);
	fprintf(f, "]}\n");
	fclose(f);
	rename(STATE_TMP, STATE_FILE);
}

static void mark_stopped(void)
{
	FILE *f = fopen(STATE_FILE, "w");
	if (f) {
		fprintf(f, "{\"running\":0,\"loops\":%lu,\"isolated\":[],\"uplink\":[],\"downlink\":[],\"events\":[]}\n",
			loops_detected);
		fclose(f);
	}
}

/* ------------------------------------------------------------------ isolation logic */
static void reset_isolated(void)
{
	int i;
	for (i = 0; i < n_isolated; i++) {
		sw_cmd("swconfig dev %s port %d set disable 0 >/dev/null 2>&1", sw_name, isolated[i]);
		logmsg(LOG_NOTICE, "port %d re-enabled", isolated[i]);
		add_event("port %d re-enabled", isolated[i]);
	}
	n_isolated = 0;
	write_state();
}

static void sleep_ms(long ms)
{
	struct timespec ts = { ms / 1000, (ms % 1000) * 1000000L };
	nanosleep(&ts, NULL);
}

static void handle_loop(const struct iface *ifc)
{
	unsigned long long before[MAX_PORTS], delta, best = 0;
	int cand[MAX_PORTS], n_cand = 0, i, pick = -1;

	loops_detected++;
	last_loop_ts = time(NULL);
	logmsg(LOG_WARNING, "LOOP detected on %s (probe returned)", ifc->name);
	add_event("loop detected on %s", ifc->name);

	if (n_isolated >= max_isolate) {
		add_event("isolation limit reached (%d)", max_isolate);
		write_state();
		return;
	}

	for (i = 0; i < n_downlink; i++) {
		int p = downlink[i];
		if (list_has(uplink, n_uplink, p) || list_has(isolated, n_isolated, p))
			continue;
		if (!sw_port_link_up(p))
			continue;
		cand[n_cand] = p;
		before[n_cand] = sw_port_activity(p);
		n_cand++;
	}
	if (n_cand == 0) {
		logmsg(LOG_WARNING, "no isolable downlink port with link up");
		add_event("no isolable downlink port");
		write_state();
		return;
	}

	sleep_ms(120);
	for (i = 0; i < n_cand; i++) {
		delta = sw_port_activity(cand[i]) - before[i];
		if (verbose)
			logmsg(LOG_INFO, "port %d activity delta %llu", cand[i], delta);
		if (pick < 0 || delta > best || (delta == best && cand[i] > pick)) {
			best = delta;
			pick = cand[i];
		}
	}

	if (pick >= 0 && sw_cmd("swconfig dev %s port %d set disable 1 >/dev/null 2>&1", sw_name, pick) == 0) {
		isolated[n_isolated++] = pick;
		isolate_ts = time(NULL);
		logmsg(LOG_ALERT, "port %d ISOLATED (activity delta %llu)", pick, best);
		add_event("port %d isolated", pick);
	} else {
		logmsg(LOG_ERR, "failed to disable port %d via swconfig", pick);
		add_event("failed to disable port %d", pick);
	}
	write_state();
}

/* ------------------------------------------------------------------ sockets */
static int open_iface(struct iface *ifc)
{
	struct sockaddr_ll sll;
	struct ifreq ifr;
	static struct sock_filter code[] = {
		BPF_STMT(BPF_LD | BPF_H | BPF_ABS, 12),
		BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, ETH_P_WMLG, 0, 1),
		BPF_STMT(BPF_RET | BPF_K, 0xFFFF),
		BPF_STMT(BPF_RET | BPF_K, 0),
	};
	struct sock_fprog prog = { .len = sizeof(code) / sizeof(code[0]), .filter = code };
	int fd;

	fd = socket(AF_PACKET, SOCK_RAW, htons(ETH_P_ALL));
	if (fd < 0)
		return -1;
	memset(&ifr, 0, sizeof(ifr));
	strncpy(ifr.ifr_name, ifc->name, IFNAMSIZ - 1);
	if (ioctl(fd, SIOCGIFINDEX, &ifr) < 0)
		goto err;
	ifc->idx = ifr.ifr_ifindex;
	if (ioctl(fd, SIOCGIFHWADDR, &ifr) < 0)
		goto err;
	memcpy(ifc->mac, ifr.ifr_hwaddr.sa_data, 6);
	/* attach the filter BEFORE bind so no unfiltered frame is queued */
	if (setsockopt(fd, SOL_SOCKET, SO_ATTACH_FILTER, &prog, sizeof(prog)) < 0)
		goto err;
	memset(&sll, 0, sizeof(sll));
	sll.sll_family = AF_PACKET;
	sll.sll_protocol = htons(ETH_P_ALL);
	sll.sll_ifindex = ifc->idx;
	if (bind(fd, (struct sockaddr *)&sll, sizeof(sll)) < 0)
		goto err;
	fcntl(fd, F_SETFL, fcntl(fd, F_GETFL, 0) | O_NONBLOCK);
	ifc->fd = fd;
	return 0;
err:
	close(fd);
	return -1;
}

static void send_probe(struct iface *ifc)
{
	uint8_t frame[64];
	struct probe p;
	struct sockaddr_ll sll;

	memset(frame, 0, sizeof(frame));
	memset(frame, 0xff, 6);
	memcpy(frame + 6, ifc->mac, 6);
	frame[12] = (ETH_P_WMLG >> 8) & 0xff;
	frame[13] = ETH_P_WMLG & 0xff;

	p.magic = htonl(PROBE_MAGIC);
	p.seq = htonl(++seq);
	p.nonce = run_nonce;
	p.ifindex = htonl((uint32_t)ifc->idx);
	p.sig = 0;
	p.sig = probe_sig(&p);
	memcpy(frame + 14, &p, sizeof(p));

	memset(&sll, 0, sizeof(sll));
	sll.sll_family = AF_PACKET;
	sll.sll_ifindex = ifc->idx;
	sll.sll_halen = 6;
	memset(sll.sll_addr, 0xff, 6);
	if (sendto(ifc->fd, frame, sizeof(frame), 0, (struct sockaddr *)&sll, sizeof(sll)) < 0 && verbose)
		logmsg(LOG_DEBUG, "send on %s failed: %s", ifc->name, strerror(errno));
}

static int check_rx(struct iface *ifc)
{
	uint8_t buf[256];
	struct sockaddr_ll from;
	socklen_t fl;
	int looped = 0;
	ssize_t n;

	for (;;) {
		struct probe p;
		uint64_t want;

		fl = sizeof(from);
		n = recvfrom(ifc->fd, buf, sizeof(buf), 0, (struct sockaddr *)&from, &fl);
		if (n < 0)
			break;
		if (from.sll_pkttype == PACKET_OUTGOING)
			continue;
		if ((size_t)n < 14 + sizeof(p))
			continue;
		memcpy(&p, buf + 14, sizeof(p));
		if (ntohl(p.magic) != PROBE_MAGIC)
			continue;
		want = p.sig;
		p.sig = 0;
		if (probe_sig(&p) != want)
			continue; /* forged or corrupted */
		if (p.nonce != run_nonce)
			continue;
		looped = 1;
	}
	return looped;
}

/* ------------------------------------------------------------------ main */
static void on_sig(int s)
{
	if (s == SIGUSR1)
		want_reset = 1;
	else if (s == SIGUSR2)
		want_state = 1;
	else
		want_quit = 1;
}

static void usage(const char *a0)
{
	fprintf(stderr,
		"usage: %s -s <switch> -i <ifname> [-i <ifname>...] -U \"<uplink ports>\" -D \"<downlink ports>\"\n"
		"          [-t interval_ms] [-m max_isolated] [-r auto_recover_s] [-f] [-v]\n", a0);
}

static long now_ms(void)
{
	struct timespec ts;
	clock_gettime(CLOCK_MONOTONIC, &ts);
	return ts.tv_sec * 1000L + ts.tv_nsec / 1000000L;
}

int main(int argc, char **argv)
{
	int opt, i;
	long next_probe, last_handled = -100000;
	int fd;
	ssize_t r;

	while ((opt = getopt(argc, argv, "s:i:U:D:t:m:r:fvh")) != -1) {
		switch (opt) {
		case 's':
			if (!valid_switch_name(optarg)) {
				fprintf(stderr, "invalid switch name\n");
				return 2;
			}
			snprintf(sw_name, sizeof(sw_name), "%s", optarg);
			break;
		case 'i':
			if (n_ifaces < MAX_IFACES) {
				snprintf(ifaces[n_ifaces].name, IFNAMSIZ, "%s", optarg);
				n_ifaces++;
			}
			break;
		case 'U': parse_ports(optarg, uplink, &n_uplink); break;
		case 'D': parse_ports(optarg, downlink, &n_downlink); break;
		case 't': interval_ms = atoi(optarg); break;
		case 'm': max_isolate = atoi(optarg); break;
		case 'r': auto_recover_s = atoi(optarg); break;
		case 'f': foreground = 1; break;
		case 'v': verbose = 1; break;
		default: usage(argv[0]); return 2;
		}
	}
	if (n_ifaces == 0) {
		usage(argv[0]);
		return 2;
	}
	if (interval_ms < 50)
		interval_ms = 50;
	if (interval_ms > 5000)
		interval_ms = 5000;
	if (max_isolate < 1 || max_isolate > MAX_PORTS)
		max_isolate = 1;

	openlog("wrtmax-loopguard", LOG_PID, LOG_DAEMON);

	fd = open("/dev/urandom", O_RDONLY);
	if (fd < 0)
		return 1;
	r = read(fd, key, sizeof(key));
	if (r != (ssize_t)sizeof(key)) {
		close(fd);
		return 1;
	}
	r = read(fd, &run_nonce, sizeof(run_nonce));
	close(fd);
	if (r != (ssize_t)sizeof(run_nonce))
		return 1;

	for (i = 0; i < n_ifaces; i++) {
		if (open_iface(&ifaces[i]) < 0) {
			logmsg(LOG_ERR, "cannot open %s: %s", ifaces[i].name, strerror(errno));
			ifaces[i].fd = -1;
		}
	}

	signal(SIGUSR1, on_sig);
	signal(SIGUSR2, on_sig);
	signal(SIGTERM, on_sig);
	signal(SIGINT, on_sig);
	signal(SIGPIPE, SIG_IGN);

	if (!foreground) {
		if (daemon(0, 0) < 0)
			return 1;
	}
	logmsg(LOG_INFO, "started: switch=%s ifaces=%d interval=%dms uplink=%d downlink=%d",
	       sw_name, n_ifaces, interval_ms, n_uplink, n_downlink);
	add_event("guard started");
	write_state();

	next_probe = now_ms();
	while (!want_quit) {
		struct pollfd pfd[MAX_IFACES];
		int map[MAX_IFACES], np = 0;
		long wait;

		if (want_reset) {
			want_reset = 0;
			reset_isolated();
		}
		if (want_state) {
			want_state = 0;
			write_state();
		}
		if (auto_recover_s > 0 && n_isolated > 0 && time(NULL) - isolate_ts >= auto_recover_s) {
			add_event("auto recover");
			reset_isolated();
		}

		if (now_ms() >= next_probe) {
			for (i = 0; i < n_ifaces; i++)
				if (ifaces[i].fd >= 0)
					send_probe(&ifaces[i]);
			next_probe = now_ms() + interval_ms;
		}

		for (i = 0; i < n_ifaces; i++) {
			if (ifaces[i].fd < 0)
				continue;
			pfd[np].fd = ifaces[i].fd;
			pfd[np].events = POLLIN;
			pfd[np].revents = 0;
			map[np++] = i;
		}
		wait = next_probe - now_ms();
		if (wait < 0)
			wait = 0;
		if (np == 0) {
			sleep_ms(wait ? wait : 50);
			continue;
		}
		if (poll(pfd, np, (int)wait) > 0) {
			for (i = 0; i < np; i++) {
				if (!(pfd[i].revents & POLLIN))
					continue;
				if (check_rx(&ifaces[map[i]]) && now_ms() - last_handled > 1500) {
					last_handled = now_ms();
					handle_loop(&ifaces[map[i]]);
				}
			}
		}
	}

	logmsg(LOG_INFO, "stopping");
	reset_isolated();
	mark_stopped();
	for (i = 0; i < n_ifaces; i++)
		if (ifaces[i].fd >= 0)
			close(ifaces[i].fd);
	closelog();
	return 0;
}
