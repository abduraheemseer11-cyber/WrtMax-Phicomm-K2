#!/bin/sh
# Regenerates patches/901 and patches/902 from config/superchannel/*.
# Both are "new file" patches (diff against /dev/null) so they apply cleanly to any
# OpenWrt v23.05.x tree; scripts/superchannel.py then wires the files into the build.
set -e
cd "$(dirname "$0")/.."
mk() { # patch-file  target-path  source-file
	{ echo "# WrtMax Super Channel - adds $2"; diff -u --label /dev/null --label "b/$2" /dev/null "$3" || true; } > "$1"
}
mk patches/901-wireless-regdb-superchannel.patch package/firmware/wireless-regdb/wrtmax/ct-country.txt config/superchannel/regdb/ct-country.txt
{ diff -u --label /dev/null --label b/package/firmware/wireless-regdb/wrtmax/inject-ct.py /dev/null config/superchannel/regdb/inject-ct.py || true; } >> patches/901-wireless-regdb-superchannel.patch
mk patches/902-mac80211-mt76-superchannel.patch package/kernel/mac80211/wrtmax/relax-regdb-signature.py config/superchannel/mac80211/relax-regdb-signature.py
echo "patches regenerated"
