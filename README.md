# WrtMax – OpenWrt firmware for Phicomm K2 (PSG1218 A/B, MT7620A, 8 MB / 64 MB)

Custom OpenWrt 23.05 build: Quick Setup wizard (PPPoE / Access Point / WDS / MESH), dark-purple LuCI skin,
no SSH, no DNS server, no IPv6, HTTP/HTTPS management only, MikroTik-friendly dumb-AP defaults.

## 1. Logo
`assets/logo.png` (512 px) is your WrtMax logo. Optimised copies (256 px / 64 px, ~20 KB total) already live in
`package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/` (`logo.png` = login page, `logo-small.png` = header).
To change the logo, overwrite those two files (keep them small – every KB comes out of 8 MB flash).

## 2. Build with GitHub Actions
1. Create a repo, push this folder to it.
2. **Actions → Build WrtMax (Phicomm K2) → Run workflow** (optionally change the OpenWrt tag, default `v23.05.5`).
3. Download the artifact `WrtMax-phicomm_psg1218a` / `...b` → `*-squashfs-sysupgrade.bin`.
   Pick the one that matches your board; K2 hardware revisions "v22.4 / v22.5" are NOT OpenWrt profile names –
   the real profiles are `phicomm_psg1218a` and `phicomm_psg1218b` (check your board/label before flashing).

The workflow fails if the image is larger than 7.75 MiB or the 7872 KiB flash partition.
Aim for < ~6.8 MiB so `/overlay` has room for settings.

## 3. Defaults after flashing
* Mode: Access Point, IP `192.168.1.20/24`, gateway `192.168.1.1`, DHCP off, all 5 ports in `br-lan`
  (blue WAN port = uplink to MikroTik).
* Wi-Fi (open): `AbduRaheem_2G` ch6 HT20 / `AbduRaheem_5G` ch36 VHT40, client isolation, usteer band steering.
* Open `http://192.168.1.20` → Quick Setup. **Root has no password – set one on first login** (there is no SSH fallback).
* SNMP community is `wrtmax-ro` – change it in `/etc/config/mini_snmpd` via LuCI (System → Software is not included;
  edit with a rebuild or restore a config backup).

## 4. Honest limitations (read before flashing)
* **Untested on hardware / not built here.** This repo was generated and syntax-checked only. Expect to iterate on the first
  CI run (package names, size, regdb patch).
* **MT7620 / MT7612E cannot really transmit 30 dBm / 24 dBm.** The regdb patch only raises the legal cap; the PA limits real power
  (~18–20 dBm). DFS flag is kept in the patched regdb so radar detection stays active. Regulatory compliance is your responsibility.
* **Port isolation** uses one VLAN per downstream port + Linux bridge `isolated` flag (no MikroTik trunking needed).
  Uplink = switch port with role `wan` in `/etc/board.json`.
* **port-guard** reads per-port netdev counters (rx pps / errors). Thresholds are in `/etc/config/wrtmax` (`pg_*`).
  LED name is auto-detected (`yellow|amber|orange`); K2 LEDs may differ.
* **ebtables / tc** rules (DHCP-server-reply block, broadcast limit, u32 broadcast policer) are best-effort; verify with `ebtables -L` on the device.
* **No dnsmasq** → DHCP in PPPoE mode comes from busybox `udhcpd` (hands out DNS directly; router has no DNS service). IPv6 checkbox is shown but disabled.
* **Flow offloading** is set in firewall, but pure bridged AP traffic bypasses it; it only helps in PPPoE router mode.
* UI is a LuCI **JS** view + rpcd shell backend (Lua LuCI is deprecated in 23.05), not a Lua controller.
* 802.11r is only enabled when a Wi-Fi password is set; 802.11w likewise (neither applies to open networks).
* WDS Receiver uses 5 GHz STA; the 5 GHz AP follows its channel.
* Hardware reset lock cannot block the bootloader's own recovery/failsafe.
* `kmod-vxlan` is left disabled (size); `nft-qos` replaced by `wrtmax-qos.sh` (tc).
