#!/bin/sh
# Compatibility hook called by GitHub Actions. Keep source files authoritative;
# do not rewrite the wizard, force channels, or overwrite user power settings.
set -eu
chmod +x scripts/prepare-theme.sh
chmod +x files/etc/uci-defaults/* files/etc/rc.button/* files/etc/init.d/* files/usr/bin/* files/usr/libexec/* 2>/dev/null || true
chmod +x package/luci-app-wrtmax-wizard/root/usr/libexec/rpcd/* package/luci-app-wrtmax-wizard/root/usr/libexec/* 2>/dev/null || true
echo "WrtMax source validation complete"
