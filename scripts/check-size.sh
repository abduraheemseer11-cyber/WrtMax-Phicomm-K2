#!/bin/sh
# usage: check-size.sh <sysupgrade.bin> [max_bytes]   (default 7 MiB = 7340032, as Windows shows "7.00 MB")
BIN="$1"; MAX="${2:-7340032}"
[ -f "$BIN" ] || { echo "image not found: $BIN"; exit 2; }
SIZE=$(wc -c < "$BIN" | tr -d ' ')
awk -v s="$SIZE" -v m="$MAX" 'BEGIN{printf "image size: %d bytes = %.3f MiB (limit %.2f MiB, %.1f%% used)\n", s, s/1048576, m/1048576, s*100/m}'
if [ "$SIZE" -gt "$MAX" ]; then
	echo "FAIL: image is $((SIZE-MAX)) bytes over the limit."
	echo "      Use WRTMAX_PROFILE=lean (default) or remove packages from packages.config."
	echo "      For ImmortalWrt try SRC_REF=openwrt-23.05 (kernel 5.15 is smaller than 6.6)."
	exit 1
fi
echo "size check: OK ($((MAX-SIZE)) bytes free in budget)"
