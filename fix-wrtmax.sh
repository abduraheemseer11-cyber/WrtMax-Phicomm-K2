#!/bin/bash
set -e

echo "Applying Final WrtMax Fixes (Collapsible Sidebar Drawer, Single Bootstrap, Country PA, Radio0/1 Fix)..."

# 1. Fix scripts/prepare-theme.sh: Remove BootstrapDark/Light & inject Purple Collapsible Sidebar UI
cat << 'EOF' > scripts/prepare-theme.sh
#!/bin/sh
set -e
B=feeds/luci/themes/luci-theme-bootstrap/htdocs/luci-static/bootstrap
HEADER=feeds/luci/themes/luci-theme-bootstrap/ucode/template/themes/bootstrap/header.ut
[ -f "$B/cascade.css" ] || { echo "bootstrap theme not found"; exit 1; }

# Remove Dark/Light sub-themes so ONLY Bootstrap exists
rm -f "$B/dark.css" "$B/light.css"
sed -i '/dark\.css/d; /light\.css/d' "$HEADER" 2>/dev/null || true

# Inject Drawer Toggle Button & Script into header.ut
if [ -f "$HEADER" ] && ! grep -q "wm-drawer-btn" "$HEADER"; then
	cat << 'JS' >> "$HEADER"
<script>
document.addEventListener('DOMContentLoaded', function() {
	var hdr = document.querySelector('header');
	var nav = document.querySelector('header .nav');
	if (!hdr || !nav || document.querySelector('input[name="luci_password"]')) return;
	var btn = document.createElement('button');
	btn.id = 'wm-drawer-btn';
	btn.type = 'button';
	btn.innerHTML = '&#9776;';
	btn.onclick = function(e) { e.stopPropagation(); document.body.classList.toggle('wm-nav-open'); };
	hdr.insertBefore(btn, hdr.firstChild);
	document.addEventListener('click', function(e) {
		if (!nav.contains(e.target) && e.target !== btn) document.body.classList.remove('wm-nav-open');
	});
});
</script>
JS
fi

# Append WrtMax Purple Collapsible Sidebar CSS
cat package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/wrtmax.css >> "$B/cascade.css"

python3 - "$B/cascade.css" <<'PY'
import re,sys
p=sys.argv[1]; s=open(p).read()
s=re.sub(r"/\*.*?\*/","",s,flags=re.S); s=re.sub(r"\s+"," ",s); s=re.sub(r"\s*([{};:,>])\s*",r"\1",s)
open(p,"w").write(s)
PY
echo "WrtMax collapsible sidebar theme prepared successfully"
EOF
chmod +x scripts/prepare-theme.sh

# 2. Fix package/luci-app-wrtmax-wizard/Makefile
cat << 'EOF' > package/luci-app-wrtmax-wizard/Makefile
include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-wrtmax-wizard
PKG_VERSION:=2.1.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0

LUCI_TITLE:=WrtMax Quick Setup wizard (PPPoE / AP / WDS / MESH)
LUCI_DEPENDS:=+luci-base +wpad-basic-mbedtls +swconfig +ip-bridge +iw +iwinfo +tc-tiny +jsonfilter +luci-theme-wrtmax
LUCI_PKGARCH:=all

define Package/$(PKG_NAME)/conffiles
/etc/config/wrtmax
endef

include $(TOPDIR)/feeds/luci/luci.mk

define Package/$(PKG_NAME)/postinst
#!/bin/sh
if [ -z "$${IPKG_INSTROOT}" ]; then
	chmod 0755 /usr/libexec/rpcd/wrtmax /usr/libexec/wrtmax-apply 2>/dev/null
	/etc/init.d/rpcd restart 2>/dev/null
	/etc/init.d/uhttpd restart 2>/dev/null
fi
exit 0
endef

# call BuildPackage - OpenWrt buildroot signature
EOF

# 3. Fix wrtmax-apply: Use Country PA, safe TX power (20 dBm), and proper 5GHz/2.4GHz channels
sed -i "s/country=US/country=PA/g" package/luci-app-wrtmax-wizard/root/usr/libexec/wrtmax-apply
sed -i 's/radio_set \$R2 "\$ch2" HT20 30/radio_set \$R2 "\$ch2" HT20 20/g' package/luci-app-wrtmax-wizard/root/usr/libexec/wrtmax-apply
sed -i 's/radio_set \$R5 "\$ch5" VHT40 24/radio_set \$R5 "\$ch5" VHT40 20/g' package/luci-app-wrtmax-wizard/root/usr/libexec/wrtmax-apply

# 4. Update default /etc/config/wrtmax
mkdir -p package/luci-app-wrtmax-wizard/root/etc/config
cat << 'EOF' > package/luci-app-wrtmax-wizard/root/etc/config/wrtmax
config wrtmax 'main'
	option mode 'ap'
	option ip '192.168.1.20'
	option mask '255.255.255.0'
	option gw ''
	option ssid 'AbduRaheem'
	option ch2 '6'
	option ch5 '36'
	option country 'PA'
	option guests '0'
	option vlan '0'
	option wifipw '0'
	option wifipass ''
	option iso '1'
	option reset_lock '0'
	option https_redirect '0'
	option smart_rf '1'
EOF

# 5. Fix 99-wrtmax-init: Correctly detect 2g vs 5g bands (radio0=5GHz, radio1=2.4GHz) & Country PA
cat << 'EOF' > files/etc/uci-defaults/99-wrtmax-init
#!/bin/sh
# WrtMax first-boot defaults (OpenWrt 24.10.8)

[ -s /etc/config/wireless ] || wifi config

uci -q batch <<'UCI'
set system.@system[0].hostname='WrtMax'
set system.@system[0].zonename='UTC'
set luci.main.mediaurlbase='/luci-static/bootstrap'
set luci.main.lang='en'
set uhttpd.main.listen_http='0.0.0.0:80'
set uhttpd.main.listen_https='0.0.0.0:443'
set uhttpd.main.redirect_https='0'
set uhttpd.main.rfc1918_filter='0'
delete uhttpd.main.listen_http[1]
delete uhttpd.main.listen_https[1]
commit system
commit luci
commit uhttpd
UCI

chmod 0755 /usr/libexec/rpcd/wrtmax /usr/libexec/wrtmax-apply 2>/dev/null

# Apply WrtMax AP configuration (IP 192.168.1.20, LAN-only)
/usr/libexec/wrtmax-apply --no-reload

# Explicitly configure radio0 (5GHz MT76x2E) and radio1 (2.4GHz MT7620) by band
for r in radio0 radio1; do
	band=$(uci -q get wireless.$r.band)
	path=$(uci -q get wireless.$r.path)
	if [ "$band" = "5g" ] || echo "$path" | grep -q "pci"; then
		uci set wireless.$r.disabled='0'
		uci set wireless.$r.country='PA'
		uci set wireless.$r.channel='36'
		uci set wireless.$r.htmode='VHT40'
		uci set wireless.$r.txpower='20'
	else
		uci set wireless.$r.disabled='0'
		uci set wireless.$r.country='PA'
		uci set wireless.$r.channel='6'
		uci set wireless.$r.htmode='HT20'
		uci set wireless.$r.txpower='20'
	fi
done
uci commit wireless

# Landing page -> Quick Setup
cat > /www/index.html <<'HTML'
<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0; URL=/cgi-bin/luci/admin/wrtmax"></head><body></body></html>
HTML

/etc/init.d/wrtmax-guard enable 2>/dev/null
/etc/init.d/uhttpd enable 2>/dev/null
/etc/init.d/rpcd enable 2>/dev/null

exit 0
EOF

# 6. Custom Purple Collapsible Drawer Sidebar & Logo CSS
cat << 'EOF' > package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/wrtmax.css
/* WrtMax Custom Branded UI - Collapsible Purple Sidebar Drawer */
:root{--wm-d:#241242;--wm-p:#3B1E6D;--wm-accent:#6C3CE9;--wm-red:#FF5A5F;--wm-green:#2ECC71;--wm-blue:#2980B9;--wm-violet:#9B59B6}
body{background:#f4f2f8!important;color:#222!important;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;padding-top:54px!important;padding-left:0!important}
header{position:fixed!important;top:0;left:0;right:0;height:54px;z-index:1000;background:var(--wm-d)!important;border-bottom:2px solid var(--wm-accent);display:flex!important;align-items:center!important;padding:0 14px!important}
#wm-drawer-btn{background:var(--wm-p);border:1px solid var(--wm-accent);color:#fff;font-size:20px;width:38px;height:38px;border-radius:8px;cursor:pointer;margin-right:12px;display:flex;align-items:center;justify-content:center}
#wm-drawer-btn:hover{background:var(--wm-accent)}
header .brand{color:#fff!important;font-weight:700;font-size:19px;display:flex!important;align-items:center!important;margin:0!important}
header .brand::before{content:"";width:34px;height:34px;margin-right:10px;background:url(/luci-static/wrtmax/logo-small.png) center/contain no-repeat;border-radius:50%}
header .nav{position:fixed!important;top:54px;left:-250px;bottom:0;width:240px;background:linear-gradient(180deg,var(--wm-d) 0%,#16092b 100%)!important;flex-direction:column!important;padding:12px 8px!important;overflow-y:auto;box-shadow:4px 0 16px rgba(0,0,0,0.3);transition:left .22s ease;z-index:999}
body.wm-nav-open header .nav{left:0!important}
header .nav>li{width:100%!important;margin:3px 0!important}
header .nav>li>a{color:#e6dcf8!important;padding:10px 14px!important;border-radius:8px!important;display:block!important;font-weight:500}
header .nav>li.active>a,header .nav>li>a:hover{background:var(--wm-accent)!important;color:#fff!important}
header .dropdown-menu{position:static!important;background:rgba(0,0,0,0.25)!important;border:none!important;box-shadow:none!important;padding-left:12px!important}
header .dropdown-menu>li>a{color:#d0c0f0!important;padding:7px 12px!important}
footer{display:none!important}
#maincontent{max-width:1100px;margin:0 auto;padding:16px}
.cbi-section,.cbi-map,.tabs,.cbi-tabmenu li.cbi-tab{background:#fff!important;color:#222!important;border-radius:8px}
.cbi-button-apply,.cbi-button-save,.btn.cbi-button-positive,.cbi-button-action.important{background:var(--wm-p)!important;border-color:var(--wm-d)!important;color:#fff!important;border-radius:6px}
/* Login Page */
body:has(input[name=luci_password]){background:radial-gradient(circle at top,var(--wm-p),#140826)!important}
body:has(input[name=luci_password]) header .nav,body:has(input[name=luci_password]) #wm-drawer-btn{display:none!important}
form:has(input[name=luci_password])::before{content:"";display:block;width:180px;height:180px;margin:0 auto 20px;background:url(/luci-static/wrtmax/logo.png) center/contain no-repeat}
body:has(input[name=luci_password]) .cbi-map{max-width:420px;margin:20px auto;border-radius:14px;box-shadow:0 12px 35px rgba(0,0,0,0.45);padding:24px}
/* Quick Setup Wizard */
.wm-wrap{max-width:980px}
.wm-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;margin:12px 0 18px}
.wm-card{border-radius:12px;color:#fff;padding:20px 14px;text-align:center;cursor:pointer;border:3px solid transparent;transition:all .15s}
.wm-card.sel{border-color:#fff;box-shadow:0 0 0 3px var(--wm-accent)}
.wm-card .ic{font-size:36px;display:block;margin-bottom:8px}.wm-card b{display:block;font-size:16px}
.wm-card.pppoe{background:var(--wm-red)}.wm-card.ap{background:var(--wm-green)}.wm-card.wds{background:var(--wm-blue)}.wm-card.mesh{background:var(--wm-violet)}
.wm-tabs{display:flex;gap:4px;border-bottom:3px solid var(--wm-p)}
.wm-tabs a{padding:10px 18px;background:#e9e4f2;color:var(--wm-p);border-radius:8px 8px 0 0;cursor:pointer;font-weight:600;text-decoration:none}
.wm-tabs a.on{background:var(--wm-p);color:#fff}
.wm-panel{background:#fff;padding:22px;border:1px solid #e0d8ee;border-top:0;border-radius:0 0 12px 12px}
.wm-row{display:grid;grid-template-columns:230px 1fr;gap:10px;align-items:center;margin:10px 0}
