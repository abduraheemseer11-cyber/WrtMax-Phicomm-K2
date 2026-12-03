#!/bin/bash
set -e

echo "Fixing Single-Column Drawer Menu & Automatic Wi-Fi Startup..."

# 1. Fix scripts/prepare-theme.sh: Single Bootstrap + Clean Drawer Toggle
cat << 'EOF' > scripts/prepare-theme.sh
#!/bin/sh
set -e
B=feeds/luci/themes/luci-theme-bootstrap/htdocs/luci-static/bootstrap
HEADER=feeds/luci/themes/luci-theme-bootstrap/ucode/template/themes/bootstrap/header.ut
[ -f "$B/cascade.css" ] || { echo "bootstrap theme not found"; exit 1; }

rm -f "$B/dark.css" "$B/light.css"
sed -i '/dark\.css/d; /light\.css/d' "$HEADER" 2>/dev/null || true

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

cat package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/wrtmax.css >> "$B/cascade.css"

python3 - "$B/cascade.css" <<'PY'
import re,sys
p=sys.argv[1]; s=open(p).read()
s=re.sub(r"/\*.*?\*/","",s,flags=re.S); s=re.sub(r"\s+"," ",s); s=re.sub(r"\s*([{};:,>])\s*",r"\1",s)
open(p,"w").write(s)
PY
echo "Theme prepared"
EOF
chmod +x scripts/prepare-theme.sh

# 2. Fix package/luci-app-wrtmax-wizard/Makefile
cat << 'EOF' > package/luci-app-wrtmax-wizard/Makefile
include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-wrtmax-wizard
PKG_VERSION:=2.2.0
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

# 3. Fix wrtmax-apply: Force Country PA, Channel 36 for 5GHz, Channel 6 for 2.4GHz, and Safe TX Power
sed -i "s/country=US/country=PA/g" package/luci-app-wrtmax-wizard/root/usr/libexec/wrtmax-apply
sed -i 's/radio_set \$R2 "\$ch2" HT20 30/radio_set \$R2 "\$ch2" HT20 20/g' package/luci-app-wrtmax-wizard/root/usr/libexec/wrtmax-apply
sed -i 's/radio_set \$R5 "\$ch5" VHT40 24/radio_set \$R5 "\$ch5" VHT40 20/g' package/luci-app-wrtmax-wizard/root/usr/libexec/wrtmax-apply
sed -i 's/uci set wireless.\$1.disabled=0/uci set wireless.\$1.disabled=0\n\tuci delete wireless.\$1.htmode 2>\/dev\/null; uci set wireless.\$1.htmode=\$3/g' package/luci-app-wrtmax-wizard/root/usr/libexec/wrtmax-apply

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

# 5. Create an init script that guarantees Wi-Fi comes UP cleanly after hardware detection
mkdir -p files/etc/init.d
cat << 'EOF' > files/etc/init.d/wrtmax-wifi-boot
#!/bin/sh /etc/rc.common
START=99

start() {
	sleep 4
	[ -s /etc/config/wireless ] || wifi config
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
	for iface in wm_2g wm_5g default_radio0 default_radio1; do
		uci -q set wireless.$iface.disabled='0'
	done
	uci commit wireless
	wifi reload
	wifi up
}
EOF
chmod +x files/etc/init.d/wrtmax-wifi-boot

# 6. Fix 99-wrtmax-init
cat << 'EOF' > files/etc/uci-defaults/99-wrtmax-init
#!/bin/sh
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
/usr/libexec/wrtmax-apply --no-reload

cat > /www/index.html <<'HTML'
<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0; URL=/cgi-bin/luci/admin/wrtmax"></head><body></body></html>
HTML

/etc/init.d/wrtmax-wifi-boot enable 2>/dev/null
/etc/init.d/wrtmax-guard enable 2>/dev/null
/etc/init.d/uhttpd enable 2>/dev/null
/etc/init.d/rpcd enable 2>/dev/null

exit 0
EOF

# 7. Fix CSS: Single Vertical Column Sidebar (No horizontal wrapping!)
cat << 'EOF' > package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/wrtmax.css
/* WrtMax Custom Branded UI - Clean Single-Column Drawer */
:root{--wm-d:#241242;--wm-p:#3B1E6D;--wm-accent:#6C3CE9;--wm-red:#FF5A5F;--wm-green:#2ECC71;--wm-blue:#2980B9;--wm-violet:#9B59B6}
body{background:#f4f2f8!important;color:#222!important;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;padding-top:56px!important;padding-left:0!important;margin:0!important}
header{position:fixed!important;top:0;left:0;right:0;height:56px;z-index:1000;background:var(--wm-d)!important;border-bottom:2px solid var(--wm-accent);display:flex!important;align-items:center!important;padding:0 14px!important;box-sizing:border-box}
#wm-drawer-btn{background:var(--wm-p);border:1px solid var(--wm-accent);color:#fff;font-size:20px;width:38px;height:38px;border-radius:8px;cursor:pointer;margin-right:12px;display:flex;align-items:center;justify-content:center;flex-shrink:0}
#wm-drawer-btn:hover{background:var(--wm-accent)}
header .brand{color:#fff!important;font-weight:700;font-size:19px;display:flex!important;align-items:center!important;margin:0!important;white-space:nowrap}
header .brand::before{content:"";width:32px;height:32px;margin-right:10px;background:url(/luci-static/wrtmax/logo-small.png) center/contain no-repeat;border-radius:50%;flex-shrink:0}

/* Single Column Vertical Drawer */
header .nav{
	position:fixed!important;
	top:56px!important;
	left:-270px!important;
	bottom:0!important;
	width:255px!important;
	background:linear-gradient(180deg,var(--wm-d) 0%,#16092b 100%)!important;
	display:flex!important;
	flex-direction:column!important;
	flex-wrap:nowrap!important;
	align-items:stretch!important;
	justify-content:flex-start!important;
	padding:12px 10px!important;
	margin:0!important;
	overflow-y:auto!important;
	overflow-x:hidden!important;
	box-shadow:4px 0 18px rgba(0,0,0,0.35)!important;
	transition:left .22s ease!important;
	z-index:999!important;
	box-sizing:border-box!important;
}
body.wm-nav-open header .nav{left:0!important}
header .nav>li{
	display:block!important;
	float:none!important;
	width:100%!important;
	margin:2px 0!important;
	padding:0!important;
	flex-shrink:0!important;
}
header .nav>li>a{
	color:#e6dcf8!important;
	padding:11px 14px!important;
	border-radius:8px!important;
	display:block!important;
	width:100%!important;
	box-sizing:border-box!important;
	font-weight:500!important;
	font-size:15px!important;
	text-decoration:none!important;
}
header .nav>li.active>a,header .nav>li>a:hover{background:var(--wm-accent)!important;color:#fff!important}
header .dropdown-menu{
	position:static!important;
	float:none!important;
	width:100%!important;
	background:rgba(0,0,0,0.28)!important;
	border:none!important;
	border-radius:8px!important;
	box-shadow:none!important;
	padding:4px 0 4px 12px!important;
	margin:4px 0!important;
	box-sizing:border-box!important;
}
header .dropdown-menu>li{display:block!important;width:100%!important;float:none!important}
header .dropdown-menu>li>a{color:#d0c0f0!important;padding:8px 12px!important;display:block!important;border-radius:6px!important;font-size:14px!important}
header .dropdown-menu>li>a:hover{background:rgba(108,60,233,0.4)!important;color:#fff!important}

footer{display:none!important}
#maincontent{max-width:1100px;margin:0 auto;padding:14px}
.cbi-section,.cbi-map,.tabs,.cbi-tabmenu li.cbi-tab{background:#fff!important;color:#222!important;border-radius:8px}
.cbi-button-apply,.cbi-button-save,.btn.cbi-button-positive,.cbi-button-action.important{background:var(--wm-p)!important;border-color:var(--wm-d)!important;color:#fff!important;border-radius:6px}

/* Login Page */
body:has(input[name=luci_password]){background:radial-gradient(circle at top,var(--wm-p),#140826)!important}
body:has(input[name=luci_password]) header .nav,body:has(input[name=luci_password]) #wm-drawer-btn{display:none!important}
form:has(input[name=luci_password])::before{content:"";display:block;width:170px;height:170px;margin:0 auto 20px;background:url(/luci-static/wrtmax/logo.png) center/contain no-repeat}
