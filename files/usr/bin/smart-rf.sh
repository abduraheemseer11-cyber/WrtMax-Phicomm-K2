#!/bin/sh
# smart-rf.sh check  (cron, every 10 min)   |   smart-rf.sh watch (internal: restores power on first client)
. /usr/lib/wrtmax/common.sh
S=/tmp/smart-rf; mkdir -p $S
[ "$(g smart_rf)" != 1 ] && exit 0
ECO=$(g eco_hours);  ECO=${ECO:-4}
SCAN=$(g scan_hours); SCAN=${SCAN:-6}

ifaces()  { iwinfo 2>/dev/null | awk '/ESSID/{print $1}'; }
clients() { n=0; for i in $(ifaces); do c=$(iwinfo $i assoclist 2>/dev/null | grep -c dBm); n=$((n+c)); done; echo $n; }
txset() { # 50 | 100  (50 % power = -3 dB); runtime only, nothing written to flash
	for i in $(ifaces); do
		cur=$(iwinfo $i info | sed -n 's/.*Tx-Power: \([0-9]*\) dBm.*/\1/p'); [ -z "$cur" ] && continue
		[ -f $S/orig.$i ] || echo "$cur" > $S/orig.$i
		o=$(cat $S/orig.$i); v=$o; [ "$1" = 50 ] && v=$((o-3))
		iw dev $i set txpower fixed $((v*100))
	done
}

if [ "$1" = watch ]; then
	while [ "$(clients)" -eq 0 ]; do sleep 5; done
	txset 100; rm -f $S/eco $S/idle_since $S/scanned
	logger -t smart-rf "client joined: 100% power restored"; exit 0
fi

now=$(date +%s)
if [ "$(clients)" -gt 0 ]; then
	[ -f $S/eco ] && { txset 100; rm -f $S/eco; logger -t smart-rf "power restored"; }
	rm -f $S/idle_since $S/scanned; exit 0
fi
[ -f $S/idle_since ] || echo $now > $S/idle_since
idle=$(( (now - $(cat $S/idle_since)) / 3600 ))

if [ "$idle" -ge "$ECO" ] && [ ! -f $S/eco ]; then
	touch $S/eco; txset 50; logger -t smart-rf "idle ${idle}h: eco power"
	( /usr/bin/smart-rf.sh watch >/dev/null 2>&1 & )
fi

# best_channel <iface> <base-MHz> <channels...>   score = busy% *10 + visible APs *100 (lower is better)
best_channel() {
	i=$1; base=$2; shift 2
	iw dev $i scan dump > $S/scan.$i 2>/dev/null; iw dev $i scan >/dev/null 2>&1; iw dev $i scan dump > $S/scan.$i 2>/dev/null
	iw dev $i survey dump > $S/survey.$i 2>/dev/null
	bc_=""; bs_=999999
	for ch in "$@"; do
		f=$((base + 5*ch))
		aps=$(awk -v f=$f '$1=="freq:" && $2==f {n++} END{print n+0}' $S/scan.$i)
		busy=$(awk -v f=$f '$1=="frequency:"{on=($2==f)} on&&/channel active time/{a=$5} on&&/channel busy time/{b=$5} END{print (a>0)?int(b*100/a):0}' $S/survey.$i)
		sc=$((busy*10 + aps*100))
		[ "$sc" -lt "$bs_" ] && { bs_=$sc; bc_=$ch; }
	done
	echo $bc_
}

if [ "$idle" -ge "$SCAN" ] && [ ! -f $S/scanned ]; then
	touch $S/scanned; chg=0
	for i in $(ifaces); do
		fr=$(iwinfo $i info | sed -n 's/.*Channel: [0-9]* (\([0-9]\)\..* GHz).*/\1/p')
		case "$fr" in
		2) band=2g; base=2407; cands="1 6 11" ;;
		5) band=5g; base=5000; cands="36 40 44 48 149 153 157 161" ;;
		*) continue ;;
		esac
		r=$(radio_by_band $band); [ -z "$r" ] && continue
		c=$(best_channel $i $base $cands); cur=$(uci -q get wireless.$r.channel)
		if [ -n "$c" ] && [ "$c" != "$cur" ]; then
			uci set wireless.$r.channel=$c; chg=1; logger -t smart-rf "$band: channel $cur -> $c"
		fi
	done
	[ $chg = 1 ] && { uci commit wireless; wifi reload; }
	sync; echo 3 > /proc/sys/vm/drop_caches; ip neigh flush nud stale 2>/dev/null
	URL=$(g ota_url)
	if [ -n "$URL" ]; then
		new=$(uclient-fetch -qO- "$URL/version.txt" 2>/dev/null | head -n1)
		[ -n "$new" ] && [ "$new" != "$(cat /etc/wrtmax_version 2>/dev/null)" ] && logger -t smart-rf "OTA update available: $new (flash manually)"
	fi
fi
