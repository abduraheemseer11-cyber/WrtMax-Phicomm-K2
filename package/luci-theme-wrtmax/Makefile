include $(TOPDIR)/rules.mk
LUCI_TITLE:=WrtMax branding (CSS skin for luci-theme-bootstrap)
LUCI_DEPENDS:=+luci-theme-bootstrap
PKG_LICENSE:=Apache-2.0
define Package/luci-theme-wrtmax/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || { uci -q set luci.main.mediaurlbase=/luci-static/bootstrap; uci commit luci; }
exit 0
endef
include $(TOPDIR)/feeds/luci/luci.mk
# call BuildPackage - OpenWrt buildroot signature
