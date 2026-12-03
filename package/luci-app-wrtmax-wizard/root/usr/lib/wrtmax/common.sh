# shellcheck shell=sh
BOARD=/etc/board.json
g() { uci -q get wrtmax.main."$1"; }
cpu_port() { jsonfilter -i $BOARD -e '@.switch.switch0.ports[@.device].num' | head -n1; }
cpu_dev()  { jsonfilter -i $BOARD -e '@.switch.switch0.ports[@.device].device' | head -n1; }
lan_ports(){ jsonfilter -i $BOARD -e '@.switch.switch0.ports[@.role="lan"].num' | tr '\n' ' '; }
wan_port() { jsonfilter -i $BOARD -e '@.switch.switch0.ports[@.role="wan"].num' | head -n1; }

radio_by_band() { # $1 = 2g | 5g; identify radios from explicit band, hwmode, or channel metadata
    wanted="$1"
    for r in $(uci -q show wireless | sed -n 's/^wireless\.\(radio[0-9]*\)=wifi-device/\1/p'); do
        b=$(uci -q get wireless.$r.band)
        h=$(uci -q get wireless.$r.hwmode)
        p=$(uci -q get wireless.$r.path)
        case "$b:$h:$p" in
            2g:*:*|*:11g:*|*:11b:*|*:11ng:*) [ "$wanted" = 2g ] && { echo "$r"; return; } ;;
            5g:*:*|*:11a:*|*:11ac:*|*:11axa:*) [ "$wanted" = 5g ] && { echo "$r"; return; } ;;
        esac
        # Device-path fallback used by MT7620 (platform MAC) and MT7612 (PCI).
        case "$p" in
            *pci*) [ "$wanted" = 5g ] && { echo "$r"; return; } ;;
            *platform*|*soc*) [ "$wanted" = 2g ] && { echo "$r"; return; } ;;
        esac
        # Final fallback for vendor-generated sections with no band/hwmode: inspect channel.
        ch=$(uci -q get wireless.$r.channel)
        case "$ch" in
            1|2|3|4|5|6|7|8|9|10|11|12|13) [ "$wanted" = 2g ] && { echo "$r"; return; } ;;
            36|40|44|48|52|56|60|64|100|104|108|112|116|120|124|128|132|136|140|149|153|157|161|165) [ "$wanted" = 5g ] && { echo "$r"; return; } ;;
        esac
    done
}

# Downstream per-port netdevs (isolated ports) e.g. eth0.10 eth0.11 ...
iso_ports() { ls /sys/class/net 2>/dev/null | grep -E '^eth0\.1[0-4]$'; }
