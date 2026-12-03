#!/bin/sh
# Port-guard: every 10 s inspect each downstream port (own VLAN netdev, see wrtmax-apply).
# Storm = rx pps above threshold OR error/collision burst => disable ONLY that switch port,
# blink the yellow LED, keep every other port + Wi-Fi up. Retry after pg_retry seconds (0 = never).
. /usr/lib/wrtmax/common.sh
INT=10
STORM=$(g pg_storm_pps); STORM=${STORM:-40000}
ERRMAX=$(g pg_err);      ERRMAX=${ERRMAX:-200}
RETRY=$(g pg_retry);     RETRY=${RETRY:-300}
STATE=/tmp/port-guard; mkdir -p $STATE

led() { # on|off
	l=$(ls /sys/class/leds 2>/dev/null | grep -iE 'yellow|amber|orange' | head -n1); [ -z "$l" ] && return
	if [ "$1" = on ]; then echo timer > /sys/class/leds/$l/trigger; echo 250 > /sys/class/leds/$l/delay_on; echo 250 > /sys/class/leds/$l/delay_off
	else echo none > /sys/class/leds/$l/trigger; fi
}
stat() { cat /sys/class/net/$1/statistics/$2 2>/dev/null || echo 0; }

while :; do
	now=$(date +%s)
	for dev in $(iso_ports); do
		port=$(( ${dev##*.} - 10 ))
		rx=$(stat $dev rx_packets); er=$(( $(stat $dev rx_errors) + $(stat $dev collisions) + $(stat $dev rx_crc_errors) ))
		if [ -f $STATE/$dev.rx ]; then
			prx=$(cat $STATE/$dev.rx); per=$(cat $STATE/$dev.er)
			pps=$(( (rx - prx) / INT )); de=$(( er - per ))
			if [ ! -f $STATE/$dev.off ] && { [ "$pps" -gt "$STORM" ] || [ "$de" -gt "$ERRMAX" ]; }; then
				logger -t port-guard "port $port ($dev): storm/errors (pps=$pps err=$de) -> disabling"
				swconfig dev switch0 port $port set disable 1 && swconfig dev switch0 set apply
				echo $now > $STATE/$dev.off; led on
			fi
		fi
		echo $rx > $STATE/$dev.rx; echo $er > $STATE/$dev.er
		if [ -f $STATE/$dev.off ] && [ "$RETRY" -gt 0 ] && [ $(( now - $(cat $STATE/$dev.off) )) -ge "$RETRY" ]; then
			swconfig dev switch0 port $port set disable 0 && swconfig dev switch0 set apply
			rm -f $STATE/$dev.off $STATE/$dev.rx; logger -t port-guard "port $port re-enabled"
		fi
	done
	ls $STATE/*.off >/dev/null 2>&1 || led off
	sleep $INT
done
