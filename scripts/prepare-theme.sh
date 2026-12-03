#!/bin/sh
# Run from the OpenWrt tree root. Appends the WrtMax skin to luci-theme-bootstrap
# (a pure CSS skin: keeps RAM/flash minimal; no extra JS).
set -e
B=feeds/luci/themes/luci-theme-bootstrap/htdocs/luci-static/bootstrap
[ -f "$B/cascade.css" ] || { echo "bootstrap theme not found"; exit 1; }
cat package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/wrtmax.css >> "$B/cascade.css"
# minify (cheap whitespace/comment strip)
python3 - "$B/cascade.css" <<'PY'
import re,sys
p=sys.argv[1]; s=open(p).read()
s=re.sub(r"/\*.*?\*/","",s,flags=re.S); s=re.sub(r"\s+"," ",s); s=re.sub(r"\s*([{};:,>])\s*",r"\1",s)
open(p,"w").write(s)
PY
echo "theme prepared"
