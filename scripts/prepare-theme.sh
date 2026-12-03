#!/bin/sh
# Apply the WrtMax skin and inject the mobile/desktop drawer toggle into LuCI Bootstrap.
set -eu
B=feeds/luci/themes/luci-theme-bootstrap/htdocs/luci-static/bootstrap
HEADER=feeds/luci/themes/luci-theme-bootstrap/ucode/template/themes/bootstrap/header.ut
[ -f "$B/cascade.css" ] || { echo "bootstrap theme not found"; exit 1; }

if [ -f "$HEADER" ] && ! grep -q "wm-drawer-btn" "$HEADER"; then
cat >> "$HEADER" <<'UT'
<script>
document.addEventListener('DOMContentLoaded', function() {
  var hdr = document.querySelector('header');
  var nav = document.querySelector('header .nav');
  if (!hdr || !nav || document.querySelector('input[name="luci_password"]')) return;
  var btn = document.createElement('button');
  btn.id = 'wm-drawer-btn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Toggle navigation menu');
  btn.innerHTML = '&#9776;';
  btn.onclick = function(e) {
    e.stopPropagation();
    document.body.classList.toggle('wm-nav-open');
  };
  hdr.insertBefore(btn, hdr.firstChild);
  document.addEventListener('click', function(e) {
    if (!nav.contains(e.target) && e.target !== btn)
      document.body.classList.remove('wm-nav-open');
  });
});
</script>
UT
fi

cat package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/wrtmax.css >> "$B/cascade.css"
python3 - "$B/cascade.css" <<'PY'
import re, sys
p = sys.argv[1]
s = open(p, encoding="utf-8").read()
s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
s = re.sub(r"\s+", " ", s)
s = re.sub(r"\s*([{};:,>])\s*", r"\1", s)
open(p, "w", encoding="utf-8").write(s)
PY
echo "WrtMax theme prepared"
