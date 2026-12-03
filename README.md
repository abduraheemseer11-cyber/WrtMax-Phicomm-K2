# WrtMax – OpenWrt firmware for Phicomm K2 (PSG1218 A/B, MT7620A, 8 MB / 64 MB)

Custom OpenWrt 24.10.8 build: Quick Setup wizard (PPPoE / Access Point / WDS / MESH), dark-purple LuCI skin,
no SSH, no DNS server, no IPv6, HTTP/HTTPS management only, MikroTik-friendly dumb-AP defaults.

## 1. Logo
`assets/logo.png` (512 px) is your WrtMax logo. Optimised copies (256 px / 64 px, ~20 KB total) already live in
`package/luci-theme-wrtmax/htdocs/luci-static/wrtmax/` (`logo.png` = login page, `logo-small.png` = header).
To change the logo, overwrite those two files (keep them small – every KB comes out of 8 MB flash).

## 2. Build with GitHub Actions
1. Create a repo, push this folder to it.
2. **Actions → Build WrtMax (Phicomm K2) → Run workflow** (optionally change the OpenWrt tag, default `v24.10.8`).
3. Download the artifact `WrtMax-phicomm_k2-v22.4` → `*-squashfs-sysupgrade.bin`.
   This workflow targets the official `phicomm_k2-v22.4` device profile. Do not flash it on a different K2 revision
   unless you have verified that the OpenWrt device profile and flash layout match.

The workflow enforces a strict 6,000,000-byte (decimal) sysupgrade-image target. If the selected packages exceed this limit, CI will stop rather than silently ship an oversized image.

## 3. Defaults after flashing
* Mode: Access Point, IP `192.168.1.20/24`, DHCP off, all 5 ports in `br-lan`
  (blue WAN port = uplink to MikroTik).
* Wi-Fi (open): `AbduRaheem_2G` ch6 HT20 / `AbduRaheem_5G` ch36 VHT40, client isolation. 802.11s uses the mesh-capable wpad variant.
* Open `http://192.168.1.20` → WrtMax Quick Setup. Set a strong root password before exposing the management interface to an untrusted network (there is no SSH fallback).
* Optional usteer, mini_snmpd, mstpd, ebtables and tc-based QoS services are omitted from this slim profile to reduce flash usage; bridge STP remains handled by the kernel. The port isolation logic remains, but optional L2 ebtables filtering and tc QoS are not included.

## 4. Honest limitations (read before flashing)
* **Not built or tested on physical hardware in this session.** Shell, JavaScript and theme-injection checks pass, but GitHub Actions must confirm package resolution, final image size and device boot.
* **Transmit power is a requested ceiling, not a guarantee.** WrtMax requests 36 dBm on 2.4 GHz and 24 dBm on 5 GHz. The radio PA, driver and regulatory database can clamp the actual output to a lower value. The build does not patch or unlock wireless-regdb and does not force a country code; configure the actual operating jurisdiction in LuCI under Network → Wireless → Device Configuration. Available 5 GHz channels depend on the local regulatory database.
* **Port isolation** uses one VLAN per downstream port + Linux bridge `isolated` flag (no MikroTik trunking needed).
  Uplink = switch port with role `wan` in `/etc/board.json`.
* **port-guard** reads per-port netdev counters (rx pps / errors). Thresholds are in `/etc/config/wrtmax` (`pg_*`).
  LED name is auto-detected (`yellow|amber|orange`); K2 LEDs may differ.
* **ebtables / tc** rules (DHCP-server-reply block, broadcast limit, u32 broadcast policer) are best-effort; verify with `ebtables -L` on the device.
* **No dnsmasq** → DHCP in PPPoE mode comes from busybox `udhcpd` (hands out DNS directly; router has no DNS service). IPv6 checkbox is shown but disabled.
* **Flow offloading** is set in firewall, but pure bridged AP traffic bypasses it; it only helps in PPPoE router mode.
* UI is a LuCI **JS** view + rpcd shell backend, retaining the Bootstrap/LuCI settings framework under WrtMax branding.
* The wizard's encrypted Wi-Fi options require a supported wpad build; the mesh-capable wpad variant is included for 802.11s.
* WDS Receiver uses 5 GHz STA; the 5 GHz AP follows its channel.
* Hardware reset lock cannot block the bootloader's own recovery/failsafe.
* `kmod-vxlan` is left disabled (size); `nft-qos` replaced by `wrtmax-qos.sh` (tc).
