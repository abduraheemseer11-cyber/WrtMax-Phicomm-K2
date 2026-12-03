# shellcheck shell=sh
BOARD=/etc/board.json
g() { uci -q get wrtmax.main."$1"; }
cpu_port() { jsonfilter -i $BOARD -e '@.switch.switch0.ports[@.device].num' | head -n1; }
cpu_dev()  { jsonfilter -i $BOARD -e '@.switch.switch0.ports[@.device].device' | head -n1; }
lan_ports(){ jsonfilter -i $BOARD -e '@.switch.switch0.ports[@.role="lan"].num' | tr '\n' ' '; }
wan_port() { jsonfilter -i $BOARD -e '@.switch.switch0.ports[@.role="wan"].num' | head -n1; }

radio_by_band() { # $1 = 2g | 5g
	for r in $(uci -q show wireless | sed -n 's/^wireless\.\(radio[0-9]*\)=wifi-device/\1/p'); do
		b=$(uci -q get wireless.$r.band)
		if [ -z "$b" ]; then
			case $(uci -q get wireless.$r.hwmode) in 11g) b=2g ;; 11a) b=5g ;; esac
		fi
		[ "$b" = "$1" ] && { echo "$r"; return; }
	done
}

# Downstream per-port netdevs (isolated ports) e.g. eth0.10 eth0.11 ...
iso_ports() { ls /sys/class/net 2>/dev/null | grep -E '^eth0\.1[0-4]$'; }
