include $(TOPDIR)/rules.mk

PKG_NAME:=wrtmax-loopguard
PKG_VERSION:=1.0.0
PKG_RELEASE:=1

PKG_MAINTAINER:=WrtMax Firmware Solutions <support 776538297>
PKG_LICENSE:=GPL-2.0-or-later

include $(INCLUDE_DIR)/package.mk

define Package/wrtmax-loopguard
  SECTION:=net
  CATEGORY:=Network
  TITLE:=WrtMax Layer-2 loop guard (signed probes + swconfig port isolation)
  DEPENDS:=+swconfig
endef

define Package/wrtmax-loopguard/description
  Sends SipHash-signed Ethernet probe frames on the switch VLAN interfaces,
  detects looped-back probes within milliseconds and isolates the looping
  downlink switch port through swconfig (designated uplink ports are never touched).
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
	$(CP) ./src/* $(PKG_BUILD_DIR)/
endef

define Build/Compile
	$(TARGET_CC) $(TARGET_CFLAGS) -Wall -Wextra -std=gnu99 \
		-o $(PKG_BUILD_DIR)/wrtmax-loopguard $(PKG_BUILD_DIR)/loopguard.c \
		$(TARGET_LDFLAGS)
endef

define Package/wrtmax-loopguard/install
	$(INSTALL_DIR) $(1)/usr/sbin
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/wrtmax-loopguard $(1)/usr/sbin/wrtmax-loopguard
endef

$(eval $(call BuildPackage,wrtmax-loopguard))
