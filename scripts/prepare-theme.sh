#!/bin/sh
# Inject WrtMax CSS and a responsive menu toggle into the upstream Bootstrap theme.
set -eu
B=feeds/luci/themes/luci-theme-bootstrap/htdocs/luci-static/bootstrap
HEADER=feeds/luci/themes/luci-theme-bootstrap/ucode/template/themes/bootstrap/header.ut
CSS=package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/wrtmax.css
[ -f "$B/cascade.css" ] || { echo "ERROR: luci-theme-bootstrap cascade.css not found"; exit 1; }
# Remove a previous WrtMax block before appending, so repeated runs stay idempotent.
python3 - "$B/cascade.css" "$CSS" <<'PY'
import pathlib,sys
base=pathlib.Path(sys.argv[1]); custom=pathlib.Path(sys.argv[2])
s=base.read_text(errors="replace")
marker="/* WRTMAX-CUSTOM-THEME-START */"
if marker in s: s=s.split(marker,1)[0]
s = s.rstrip() + "\n"+marker+"\n"+custom.read_text()+"\n/* WRTMAX-CUSTOM-THEME-END */\n"
base.write_text(s)
PY
if [ -f "$HEADER" ] && ! grep -q 'wm-drawer-btn' "$HEADER"; then
cat >> "$HEADER" <<'HTML'
<script>
document.addEventListener('DOMContentLoaded', function () {
  var hdr = document.querySelector('header');
  var nav = hdr && hdr.querySelector('.nav');
  if (!hdr || !nav || document.querySelector('input[name="luci_password"]')) return;
  var btn = document.createElement('button');
  btn.id = 'wm-drawer-btn'; btn.type = 'button';
  btn.setAttribute('aria-label', 'Toggle navigation');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = '&#9776;';
  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    var opened = document.body.classList.toggle('wm-nav-open');
    btn.setAttribute('aria-expanded', opened ? 'true' : 'false');
  });
  hdr.insertBefore(btn, hdr.firstChild);
  nav.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('a')) {
      document.body.classList.remove('wm-nav-open');
      btn.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('click', function (e) {
    if (!nav.contains(e.target) && e.target !== btn) {
      document.body.classList.remove('wm-nav-open');
      btn.setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      document.body.classList.remove('wm-nav-open');
      btn.setAttribute('aria-expanded', 'false');
    }
  });
});
</script>
HTML
fi
# Add a real logo node to the server-rendered login page (the stock form is hidden
# and later recreated by the login view, so a CSS pseudo-element on that form is unreliable).
SYSAUTH=feeds/luci/themes/luci-theme-bootstrap/ucode/template/themes/bootstrap/sysauth.ut
if [ -f "$SYSAUTH" ] && ! grep -q 'wm-login-logo' "$SYSAUTH"; then
    python3 - "$SYSAUTH" <<'PY'
import pathlib,sys
p=pathlib.Path(sys.argv[1]); s=p.read_text()
anchor='<div id="view">'
addition='<script>document.body.classList.add("wm-login-page");</script>\n<div class="wm-login-logo" role="img" aria-label="WrtMax"></div>\n'
if anchor not in s:
    raise SystemExit("Could not find login view anchor in Bootstrap sysauth.ut")
p.write_text(s.replace(anchor, addition+anchor, 1))
PY
fi
echo "WrtMax theme prepared"
