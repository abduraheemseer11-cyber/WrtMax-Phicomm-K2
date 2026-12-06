#!/bin/sh
# usage: verify-rootfs.sh <rootfs dir>   - policy checks on the final root filesystem
R="$1"; [ -d "$R" ] || { echo "usage: $0 <rootfs dir>"; exit 2; }
fail=0
chk() { if eval "$2"; then echo "ok    $1"; else echo "FAIL  $1"; fail=1; fi; }
chk "no dropbear (SSH removed)"        "[ ! -e $R/usr/sbin/dropbear ] && [ ! -e $R/etc/init.d/dropbear ]"
chk "no TLS client lib for HTTPS"      "! ls $R/usr/lib/libustream-* >/dev/null 2>&1"
chk "no px5g cert generator"           "[ ! -e $R/usr/sbin/px5g ]"
chk "no uhttpd TLS plugin"             "! ls $R/usr/lib/uhttpd_tls* >/dev/null 2>&1"
chk "uhttpd present"                   "[ -x $R/usr/sbin/uhttpd ]"
chk "WrtMax defaults script"           "[ -f $R/etc/uci-defaults/90-wrtmax-defaults ]"
chk "rpcd plugin"                      "[ -f $R/usr/libexec/rpcd/wrtmax ]"
chk "loopguard daemon"                 "[ -x $R/usr/sbin/wrtmax-loopguard ]"
chk "mndp daemon"                      "[ -x $R/usr/sbin/wrtmax-mndp ]"
for f in wrtmax-mode wrtmax-qos wrtmax-shield wrtmax-cpugov wrtmax-watchdog; do chk "$f executable" "[ -x $R/usr/sbin/$f ]"; done
for v in dashboard quick wifi clients ports security system tools about; do
	chk "view $v.js" "[ -f $R/www/luci-static/resources/view/wrtmax/$v.js ]"
done
chk "logo.png < 18 KB"                 "[ \$(wc -c < $R/www/luci-static/wrtmax/logo.png) -lt 18432 ]"
chk "favicon.png < 5 KB"               "[ \$(wc -c < $R/www/luci-static/wrtmax/favicon.png) -lt 5120 ]"
chk "LuCI theme injects wrtmax.js"     "grep -rlq wrtmax.js $R/usr/share/ucode/luci/template/themes/bootstrap 2>/dev/null || grep -rlq wrtmax.js $R/usr/lib/lua/luci/view/themes/bootstrap 2>/dev/null"
chk "no ImmortalWrt default-settings"   "[ ! -e $R/etc/uci-defaults/99-default-settings ]"
chk "firewall blocks 22/443"           "grep -q \"dest_port '22 443'\" $R/etc/config/firewall"
chk "flow offloading default"          "grep -q \"flow_offloading '1'\" $R/etc/config/firewall"
chk "sysctl tuning"                    "grep -q min_free_kbytes=4096 $R/etc/sysctl.d/99-wrtmax.conf"
chk "no unreplaced build tokens"       "! grep -rl '@BASE_DESC@\|@K2_DEVICE@' $R/etc 2>/dev/null | grep -q ."
chk "regulatory.db present"            "[ -f $R/lib/firmware/regulatory.db ]"
ls $R/lib/modules/*/*bridge* >/dev/null 2>&1 && echo "ok    nft bridge module present" || echo "WARN  no nf_tables bridge module found - Network Shield needs kmod-nft-bridge"
[ $fail = 0 ] && echo "verify-rootfs: OK" || echo "verify-rootfs: FAILED"
exit $fail
