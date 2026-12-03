#!/bin/sh
# Run from OpenWrt tree root. Append the compact WrtMax skin exactly once.
set -eu
B=feeds/luci/themes/luci-theme-bootstrap/htdocs/luci-static/bootstrap
[ -f "$B/cascade.css" ] || { echo "bootstrap theme not found"; exit 1; }
if ! grep -q 'WrtMax Custom Branded UI' "$B/cascade.css"; then
  cat package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/wrtmax.css >> "$B/cascade.css"
fi
echo "WrtMax theme prepared (bootstrap base CSS left untouched)"
