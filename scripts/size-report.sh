#!/bin/sh
# usage: size-report.sh <openwrt dir>   - shows what makes the image big
T="$1"; [ -d "$T" ] || { echo "usage: $0 <openwrt dir>"; exit 2; }
echo "== largest packages (compressed .ipk) =="
find "$T"/bin/packages -name '*.ipk' -printf '%s %f\n' 2>/dev/null | sort -rn | head -n 25 | \
	awk '{printf "%8.1f KB  %s\n", $1/1024, $2}'
R=$(find "$T"/build_dir -maxdepth 2 -type d -name 'root-ramips' | head -n1)
if [ -n "$R" ]; then
	echo "== largest files in the root filesystem (uncompressed) =="
	find "$R" -type f -printf '%s %P\n' | sort -rn | head -n 20 | awk '{printf "%8.1f KB  %s\n", $1/1024, $2}'
fi
K=$(find "$T"/bin/targets -name '*-kernel.bin' 2>/dev/null | head -n1)
[ -n "$K" ] && echo "== kernel image: $(wc -c < "$K") bytes"
R2=$(find "$T"/bin/targets -name '*rootfs.squashfs' 2>/dev/null | head -n1)
[ -n "$R2" ] && echo "== squashfs rootfs: $(wc -c < "$R2") bytes"
