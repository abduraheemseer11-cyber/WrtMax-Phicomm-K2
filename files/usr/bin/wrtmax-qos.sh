#!/bin/sh
# Optional per-IP bandwidth limit (tc). Enable: uci set wrtmax.qos.enabled=1. Default 100 Mbit/s per IP.
[ "$(uci -q get wrtmax.qos.enabled)" = 1 ] || exit 0
RATE=$(uci -q get wrtmax.qos.rate); RATE=${RATE:-100mbit}
DEV=br-lan
tc qdisc del dev $DEV root 2>/dev/null; tc qdisc del dev $DEV ingress 2>/dev/null
tc qdisc add dev $DEV root handle 1: htb default 9999
tc class add dev $DEV parent 1: classid 1:9999 htb rate 1000mbit
tc qdisc add dev $DEV handle ffff: ingress
n=10
for ip in $(uci -q get wrtmax.qos.ip); do
	tc class add dev $DEV parent 1: classid 1:$n htb rate $RATE ceil $RATE            # download to client
	tc filter add dev $DEV parent 1: protocol ip prio 1 u32 match ip dst $ip/32 flowid 1:$n
	tc filter add dev $DEV parent ffff: protocol ip prio 1 u32 match ip src $ip/32 police rate $RATE burst 200k drop   # upload
	n=$((n+1))
done
