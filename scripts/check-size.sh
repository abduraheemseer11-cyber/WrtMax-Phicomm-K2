#!/bin/sh
# usage: check-size.sh <sysupgrade.bin> [max_bytes]   (default 7.6 MiB = 7969177)
BIN="$1"; MAX="${2:-7969177}"
[ -f "$BIN" ] || { echo "image not found: $BIN"; exit 2; }
SIZE=$(wc -c < "$BIN" | tr -d ' ')
awk -v s="$SIZE" -v m="$MAX" 'BEGIN{printf "image size: %d bytes = %.3f MiB (limit %.2f MiB, %.1f%% used)\n", s, s/1048576, m/1048576, s*100/m}'
if [ "$SIZE" -gt "$MAX" ]; then
	echo "FAIL: image exceeds the safe 8 MB flash budget by $((SIZE-MAX)) bytes."
	echo "      Remove packages from packages.config (e.g. luci-proto-relay, kmod-sched-cake) and rebuild."
	exit 1
fi
echo "size check: OK ($((MAX-SIZE)) bytes free in budget)"
