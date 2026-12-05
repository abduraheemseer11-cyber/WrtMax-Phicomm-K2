#!/bin/sh
# usage: apply-patches.sh <openwrt dir> <patches dir>
# Applies every *.patch with -p1.  A patch that applies cleanly is applied; one that is
# already in the tree (reverse applies) is skipped; anything else is a hard error.
set -e
SRC="$1"; PDIR="$2"
[ -d "$SRC" ] && [ -d "$PDIR" ] || { echo "usage: $0 <openwrt dir> <patches dir>"; exit 2; }
for p in "$PDIR"/*.patch; do
	[ -f "$p" ] || continue
	n=$(basename "$p")
	if (cd "$SRC" && patch -p1 -N --dry-run --batch -s < "$p" >/dev/null 2>&1); then
		(cd "$SRC" && patch -p1 -N --batch -s < "$p") || { echo "ERROR: patch failed: $n"; exit 1; }
		echo "applied: $n"
	elif (cd "$SRC" && patch -p1 -R --dry-run --batch -s < "$p" >/dev/null 2>&1); then
		echo "already applied: $n"
	else
		echo "ERROR: patch does not apply: $n"; exit 1
	fi
done
