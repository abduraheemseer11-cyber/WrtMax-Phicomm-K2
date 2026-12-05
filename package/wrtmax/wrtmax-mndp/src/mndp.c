/*
 * wrtmax-mndp - MikroTik Neighbor Discovery Protocol announcer
 * WrtMax Firmware Solutions - support 776 538 297
 *
 * Sends an MNDP frame (UDP/5678, broadcast) every <interval> seconds so that
 * the router shows up in Winbox -> Neighbors with identity, MAC, IPv4, version,
 * platform and board.
 *
 * TLV layout (big-endian type/length, MikroTik wire format):
 *   header : 00 00 <seq:be16>
 *   0x0001 MAC (6)   0x0005 identity   0x0007 version   0x0008 platform
 *   0x000a uptime (u32 little-endian seconds)   0x000b software-id
 *   0x000c board     0x000e unpack (u8)         0x0010 interface name
 *   0x0011 IPv4 address (4)
 *
 * Usage: wrtmax-mndp -i br-lan [-n identity] [-v version] [-p platform]
 *                    [-b board] [-t interval] [-f]
 */
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <signal.h>
#include <time.h>
#include <stdint.h>
#include <syslog.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <sys/ioctl.h>
#include <net/if.h>
#include <netinet/in.h>
#include <arpa/inet.h>

#define MNDP_PORT 5678

static volatile sig_atomic_t want_quit;

static void on_sig(int s)
{
	(void)s;
	want_quit = 1;
}

static size_t put_tlv(uint8_t *buf, size_t off, uint16_t type, const void *val, uint16_t len)
{
	buf[off++] = (uint8_t)(type >> 8);
	buf[off++] = (uint8_t)(type & 0xff);
	buf[off++] = (uint8_t)(len >> 8);
	buf[off++] = (uint8_t)(len & 0xff);
	memcpy(buf + off, val, len);
	return off + len;
}

static size_t put_str(uint8_t *buf, size_t off, uint16_t type, const char *s)
{
	size_t l = strlen(s);
	if (l > 60)
		l = 60;
	return put_tlv(buf, off, type, s, (uint16_t)l);
}

static uint32_t uptime_secs(void)
{
	FILE *f = fopen("/proc/uptime", "r");
	double up = 0;
	if (f) {
		if (fscanf(f, "%lf", &up) != 1)
			up = 0;
		fclose(f);
	}
	return (uint32_t)up;
}

int main(int argc, char **argv)
{
	const char *ifname = "br-lan", *identity = "WrtMax-K2", *version = "WrtMax 1.0";
	const char *platform = "OpenWrt", *board = "Phicomm K2 PSG1218";
	int interval = 30, foreground = 0, opt, s, one = 1;
	uint16_t seq = 0;
	struct ifreq ifr;
	struct sockaddr_in dst, src;
	uint8_t mac[6];

	while ((opt = getopt(argc, argv, "i:n:v:p:b:t:fh")) != -1) {
		switch (opt) {
		case 'i': ifname = optarg; break;
		case 'n': identity = optarg; break;
		case 'v': version = optarg; break;
		case 'p': platform = optarg; break;
		case 'b': board = optarg; break;
		case 't': interval = atoi(optarg); break;
		case 'f': foreground = 1; break;
		default:
			fprintf(stderr, "usage: %s -i ifname [-n identity] [-v version] [-p platform] [-b board] [-t secs] [-f]\n", argv[0]);
			return 2;
		}
	}
	if (interval < 5)
		interval = 5;
	if (interval > 600)
		interval = 600;

	s = socket(AF_INET, SOCK_DGRAM, 0);
	if (s < 0)
		return 1;
	setsockopt(s, SOL_SOCKET, SO_BROADCAST, &one, sizeof(one));
	setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &one, sizeof(one));
	memset(&ifr, 0, sizeof(ifr));
	snprintf(ifr.ifr_name, IFNAMSIZ, "%s", ifname);
	setsockopt(s, SOL_SOCKET, SO_BINDTODEVICE, &ifr, sizeof(ifr));

	memset(&src, 0, sizeof(src));
	src.sin_family = AF_INET;
	src.sin_port = htons(MNDP_PORT);
	src.sin_addr.s_addr = htonl(INADDR_ANY);
	if (bind(s, (struct sockaddr *)&src, sizeof(src)) < 0)
		fprintf(stderr, "bind: %s (continuing)\n", strerror(errno));

	memset(&dst, 0, sizeof(dst));
	dst.sin_family = AF_INET;
	dst.sin_port = htons(MNDP_PORT);
	dst.sin_addr.s_addr = htonl(INADDR_BROADCAST);

	signal(SIGTERM, on_sig);
	signal(SIGINT, on_sig);
	signal(SIGPIPE, SIG_IGN);
	if (!foreground && daemon(0, 0) < 0)
		return 1;
	openlog("wrtmax-mndp", LOG_PID, LOG_DAEMON);
	syslog(LOG_INFO, "announcing %s on %s every %ds", identity, ifname, interval);

	while (!want_quit) {
		uint8_t pkt[512];
		size_t off = 0;
		uint32_t up;
		uint8_t le[4], unpack = 0;
		struct in_addr ip;
		int have_mac = 0, have_ip = 0;

		memset(&ifr, 0, sizeof(ifr));
		snprintf(ifr.ifr_name, IFNAMSIZ, "%s", ifname);
		if (ioctl(s, SIOCGIFHWADDR, &ifr) == 0) {
			memcpy(mac, ifr.ifr_hwaddr.sa_data, 6);
			have_mac = 1;
		}
		memset(&ifr, 0, sizeof(ifr));
		snprintf(ifr.ifr_name, IFNAMSIZ, "%s", ifname);
		if (ioctl(s, SIOCGIFADDR, &ifr) == 0) {
			ip = ((struct sockaddr_in *)&ifr.ifr_addr)->sin_addr;
			have_ip = 1;
		}

		if (have_mac && have_ip) {
			pkt[off++] = 0;
			pkt[off++] = 0;
			pkt[off++] = (uint8_t)(seq >> 8);
			pkt[off++] = (uint8_t)(seq & 0xff);
			seq++;
			off = put_tlv(pkt, off, 0x0001, mac, 6);
			off = put_str(pkt, off, 0x0005, identity);
			off = put_str(pkt, off, 0x0007, version);
			off = put_str(pkt, off, 0x0008, platform);
			up = uptime_secs();
			le[0] = up & 0xff;
			le[1] = (up >> 8) & 0xff;
			le[2] = (up >> 16) & 0xff;
			le[3] = (up >> 24) & 0xff;
			off = put_tlv(pkt, off, 0x000a, le, 4);
			off = put_str(pkt, off, 0x000c, board);
			off = put_tlv(pkt, off, 0x000e, &unpack, 1);
			off = put_str(pkt, off, 0x0010, ifname);
			off = put_tlv(pkt, off, 0x0011, &ip, 4);
			if (sendto(s, pkt, off, 0, (struct sockaddr *)&dst, sizeof(dst)) < 0 && foreground)
				fprintf(stderr, "sendto: %s\n", strerror(errno));
		}
		{
			int left = interval;
			while (left-- > 0 && !want_quit)
				sleep(1);
		}
	}
	close(s);
	return 0;
}
