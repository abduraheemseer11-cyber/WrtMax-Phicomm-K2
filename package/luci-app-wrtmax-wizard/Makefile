include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-wrtmax-wizard
PKG_VERSION:=2.4.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0

LUCI_TITLE:=WrtMax Quick Setup wizard (PPPoE / AP / WDS / MESH)
LUCI_DEPENDS:=+luci-base +wpad-mesh-mbedtls +swconfig +ip-bridge +iw +iwinfo +tc-tiny +jsonfilter +luci-theme-wrtmax
LUCI_PKGARCH:=all

define Package/$(PKG_NAME)/conffiles
/etc/config/wrtmax
endef

define Package/$(PKG_NAME)/install
	$(INSTALL_DIR) $(1)/usr/libexec/rpcd $(1)/usr/lib/wrtmax $(1)/usr/libexec $(1)/etc/config
	$(INSTALL_BIN) ./root/usr/libexec/rpcd/wrtmax $(1)/usr/libexec/rpcd/wrtmax
	$(INSTALL_BIN) ./root/usr/libexec/wrtmax-apply $(1)/usr/libexec/wrtmax-apply
	$(INSTALL_DATA) ./root/usr/lib/wrtmax/common.sh $(1)/usr/lib/wrtmax/common.sh
	$(INSTALL_CONF) ./root/etc/config/wrtmax $(1)/etc/config/wrtmax
endef

include $(TOPDIR)/feeds/luci/luci.mk
