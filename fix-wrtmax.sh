#!/bin/bash
set -e

echo "Updating WrtMax repository for OpenWrt 24.10.8 with Country PA..."

# 1. Fix package/luci-app-wrtmax-wizard/Makefile (removed non-existent +mstpd & ebtables)
cat << 'EOF' > package/luci-app-wrtmax-wizard/Makefile
include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-wrtmax-wizard
PKG_VERSION:=2.0.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0

LUCI_TITLE:=WrtMax Quick Setup wizard (PPPoE / AP / WDS / MESH)
LUCI_DEPENDS:=+luci-base +wpad-mbedtls +swconfig +ip-bridge +iw +iwinfo +usteer +mini_snmpd +tc-tiny +jsonfilter +luci-theme-wrtmax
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

# 2. Update default /etc/config/wrtmax values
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

# 3. Ensure wrtmax-apply uses Country PA whenever Quick Setup is saved
if [ -f package/luci-app-wrtmax-wizard/root/usr/libexec/wrtmax-apply ]; then
	sed -i "s/country='US'/country='PA'/g" package/luci-app-wrtmax-wizard/root/usr/libexec/wrtmax-apply
	sed -i 's/country="US"/country="PA"/g' package/luci-app-wrtmax-wizard/root/usr/libexec/wrtmax-apply
fi

# 4. Fix 99-wrtmax-init for fast boot, exact IP 192.168.1.20, LAN-only, Wi-Fi ON, and Country PA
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

# Configure usteer
uci -q get usteer.@usteer[0] >/dev/null || uci add usteer usteer >/dev/null
uci set usteer.@usteer[0].network='lan'
uci set usteer.@usteer[0].band_steering_interval='120000'
uci set usteer.@usteer[0].load_balancing_threshold='0'
uci commit usteer

# Configure mini_snmpd
if uci -q get mini_snmpd.@mini_snmpd[0] >/dev/null; then
	uci set mini_snmpd.@mini_snmpd[0].enabled='1'
	uci set mini_snmpd.@mini_snmpd[0].community='wrtmax-ro'
	uci set mini_snmpd.@mini_snmpd[0].interfaces='br-lan'
	uci commit mini_snmpd
fi

chmod 0755 /usr/libexec/rpcd/wrtmax /usr/libexec/wrtmax-apply 2>/dev/null

# Apply WrtMax AP configuration (IP 192.168.1.20, LAN-only, Wi-Fi ON)
uci set wrtmax.main.mode='ap'
uci set wrtmax.main.ip='192.168.1.20'
uci set wrtmax.main.mask='255.255.255.0'
uci set wrtmax.main.ssid='AbduRaheem'
uci set wrtmax.main.ch2='6'
uci set wrtmax.main.ch5='36'
uci set wrtmax.main.country='PA'
uci set wrtmax.main.wifipw='0'
uci commit wrtmax

/usr/libexec/wrtmax-apply --no-reload

# Force exact wireless parameters (2.4GHz ch6 20MHz 30dBm, 5GHz ch36 40MHz 24dBm, Country PA, Enabled)
for r in radio0 radio1; do
	band=$(uci -q get wireless.$r.band)
	if [ "$band" = "2g" ] || [ "$r" = "radio0" ]; then
		uci set wireless.$r.disabled='0'
		uci set wireless.$r.channel='6'
		uci set wireless.$r.htmode='HT20'
		uci set wireless.$r.txpower='30'
		uci set wireless.$r.country='PA'
	else
		uci set wireless.$r.disabled='0'
		uci set wireless.$r.channel='36'
		uci set wireless.$r.htmode='VHT40'
		uci set wireless.$r.txpower='24'
		uci set wireless.$r.country='PA'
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

# 5. Update wrtmax.css to completely hide OpenWrt branding/footer and enforce dark purple UI
cat << 'EOF' > package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/wrtmax.css
/* WrtMax Custom Branded UI - Deep Dark Purple */
:root{--wm-d:#241242;--wm-p:#3B1E6D;--wm-accent:#6C3CE9;--wm-red:#FF5A5F;--wm-green:#2ECC71;--wm-blue:#2980B9;--wm-violet:#9B59B6}
body{background:#f4f2f8!important;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif}
header,.main-left,#mainmenu,.main-left .nav{background:linear-gradient(180deg,var(--wm-d) 0%,#190b30 100%)!important}
header{border-bottom:2px solid var(--wm-accent);box-shadow:0 2px 10px rgba(0,0,0,0.2)}
header .brand{color:#fff!important;font-weight:700;font-size:18px;letter-spacing:.5px;display:flex;align-items:center}
header .brand::before{content:"";width:36px;height:36px;margin-right:10px;background:url(/luci-static/wrtmax/logo-small.png) center/contain no-repeat;border-radius:50%}
.main-left .nav a,.main-left .nav li>a{color:#e2d6f8!important;border-radius:6px;margin:2px 8px}
.main-left .nav li.active>a,.main-left .nav a:hover{background:var(--wm-accent)!important;color:#fff!important}
footer{display:none!important}
.cbi-section,.cbi-map,.tabs,.cbi-tabmenu li.cbi-tab{background:#fff;border-radius:8px}
.cbi-button-apply,.cbi-button-save,.btn.cbi-button-positive,.cbi-button-action.important{background:var(--wm-p)!important;border-color:var(--wm-d)!important;color:#fff!important;border-radius:6px}
.cbi-tabmenu li.cbi-tab a,.cbi-tabmenu li.cbi-tab-disabled a{color:var(--wm-p)}
.cbi-tabmenu li.cbi-tab{border-bottom-color:var(--wm-p)}
/* Login Page */
form:has(input[name=luci_password])::before{content:"";display:block;width:190px;height:190px;margin:0 auto 20px;background:url(/luci-static/wrtmax/logo.png) center/contain no-repeat}
body:has(input[name=luci_password]){background:radial-gradient(circle at top,var(--wm-p),#140826)!important}
body:has(input[name=luci_password]) .cbi-map{border-radius:14px;box-shadow:0 12px 35px rgba(0,0,0,0.45);padding:24px}
/* Quick Setup Wizard */
.wm-wrap{max-width:980px}
.wm-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;margin:12px 0 18px}
.wm-card{border-radius:12px;color:#fff;padding:20px 14px;text-align:center;cursor:pointer;border:3px solid transparent;transition:all .15s;box-shadow:0 4px 12px rgba(0,0,0,0.1)}
.wm-card:hover{transform:translateY(-3px)}.wm-card.sel{border-color:#fff;box-shadow:0 0 0 3px var(--wm-accent)}
.wm-card .ic{font-size:36px;display:block;margin-bottom:8px}.wm-card b{display:block;font-size:16px}.wm-card small{opacity:.92}
.wm-card.pppoe{background:var(--wm-red)}.wm-card.ap{background:var(--wm-green)}.wm-card.wds{background:var(--wm-blue)}.wm-card.mesh{background:var(--wm-violet)}
.wm-tabs{display:flex;gap:4px;border-bottom:3px solid var(--wm-p);margin-bottom:0}
.wm-tabs a{padding:10px 18px;background:#e9e4f2;color:var(--wm-p);border-radius:8px 8px 0 0;cursor:pointer;font-weight:600;text-decoration:none}
.wm-tabs a.on{background:var(--wm-p);color:#fff}
.wm-panel{background:#fff;padding:22px;border:1px solid #e0d8ee;border-top:0;border-radius:0 0 12px 12px;color:#222;box-shadow:0 4px 15px rgba(0,0,0,0.05)}
.wm-row{display:grid;grid-template-columns:230px 1fr;gap:10px;align-items:center;margin:10px 0}
.wm-row label{font-weight:600;color:var(--wm-d)}.wm-row input[type=text],.wm-row input[type=password],.wm-row input[type=number],.wm-row select{width:100%;max-width:380px;border-radius:6px;border:1px solid #ccc;padding:6px 10px}
.wm-hint{font-size:12px;color:#777}
.wm-foot{margin-top:20px;display:flex;gap:10px;flex-wrap:wrap}
.wm-modehead{display:flex;align-items:center;gap:14px;margin-bottom:12px}.wm-modehead .ic{font-size:44px}
@media(max-width:600px){.wm-row{grid-template-columns:1fr}}
EOF

chmod +x files/etc/uci-defaults/99-wrtmax-init
echo "All files updated successfully! Ready to build."
