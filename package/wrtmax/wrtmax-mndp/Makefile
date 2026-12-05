include $(TOPDIR)/rules.mk

PKG_NAME:=wrtmax-mndp
PKG_VERSION:=1.0.0
PKG_RELEASE:=1

PKG_MAINTAINER:=WrtMax Firmware Solutions <support 776538297>
PKG_LICENSE:=GPL-2.0-or-later

include $(INCLUDE_DIR)/package.mk

define Package/wrtmax-mndp
  SECTION:=net
  CATEGORY:=Network
  TITLE:=WrtMax MikroTik Neighbor Discovery (MNDP) announcer
endef

define Package/wrtmax-mndp/description
  Broadcasts MNDP frames (UDP 5678) so the router is listed in
  Winbox -> IP -> Neighbors / Tools -> Neighbors.
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
	$(CP) ./src/* $(PKG_BUILD_DIR)/
endef

define Build/Compile
	$(TARGET_CC) $(TARGET_CFLAGS) -Wall -Wextra -std=gnu99 \
		-o $(PKG_BUILD_DIR)/wrtmax-mndp $(PKG_BUILD_DIR)/mndp.c \
		$(TARGET_LDFLAGS)
endef

define Package/wrtmax-mndp/install
	$(INSTALL_DIR) $(1)/usr/sbin
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/wrtmax-mndp $(1)/usr/sbin/wrtmax-mndp
endef

$(eval $(call BuildPackage,wrtmax-mndp))
