# WrtMax-Phicomm-K2

**WrtMax Firmware Solutions** - custom OpenWrt **v23.05.5** firmware, compiled from source by GitHub Actions,
for the **Phicomm K2 (PSG1218)**: MT7620A @ 580 MHz, 64 MB RAM, **8 MB flash**, MT7612E 5 GHz.
Technical support: **776 538 297**

Output: `WrtMax-K2-sysupgrade.bin` (build fails if it is larger than **7.6 MiB**).

## Build (GitHub)

1. Create a new GitHub repository and upload the *contents* of this folder (zip upload from Windows is fine:
   the workflow restores LF line endings and executable bits itself).
2. Open **Actions -> Build WrtMax Phicomm K2 firmware -> Run workflow** (or just push to `main`).
3. Download the artifact `WrtMax-Phicomm-K2-firmware` (about 2-3 hours on a hosted runner; later runs reuse the cache).
   Pushing a tag such as `v1.0` also publishes a GitHub Release.

Local build (Ubuntu 22.04, ~25 GB free): `./build.sh` (stages: `prepare`, `config`, `compile`).

The workflow stops early, with a readable message, when: a package name in `required-symbols.txt` did not survive
`make defconfig`; country `CT` is missing from `regulatory.db`; SSH/HTTPS pieces are present in the rootfs; the logo
exceeds 18 KB / favicon 5 KB; or the image exceeds 7.6 MiB.

## Defaults (baked into the squashfs - they return after every factory reset / Reset button)

| Item | Value |
|---|---|
| Hostname / LAN | `WrtMax-K2` / `192.168.1.20/24`, DHCP server **off** (drop-in AP), all 5 ports are LAN |
| 2.4 GHz | `AbduRaheem_2G`, open, channel 6, HT20, 20 dBm |
| 5 GHz | `AbduRaheem_5G`, open, channel 36, VHT40, 23 dBm |
| Regulatory | country `CT` (Super Channel) |
| Web | uhttpd `0.0.0.0:80` only. No dropbear (SSH), no TLS, tcp/22 and tcp/443 dropped by the firewall |
| Firewall | fw4, flow offloading on, tuned `sysctl` for 64 MB (`min_free_kbytes=4096`, `nf_conntrack_max=8192`, `vfs_cache_pressure=150`) |

## Control center (LuCI -> WrtMax)

Language button in the header (العربية / English) translates menus, tabs and page contents live and flips to RTL.
Logo + favicon in login screen, header and dashboard; support number pinned in the footer of every page.

| View | File |
|---|---|
| Dashboard | `view/wrtmax/dashboard.js` |
| Quick Mode wizard (AP, WISP/Repeater, Home Router PPPoE/DHCP, Wireless Bridge Relayd/WDS) | `quick.js` -> `/usr/sbin/wrtmax-mode` |
| Wi-Fi & Super Channel (CT toggle, ch 1-14 / 36-177, HT/VHT, TX power to 27 dBm, up to 8 SSIDs, 11r/k/v, 802.11s mesh, driver control) | `wifi.js` |
| Clients & Bandwidth (per-client HTB + fq_codel down/up limits, block) | `clients.js` -> `wrtmax-qos` |
| Ports & Loop Guard | `ports.js` -> `wrtmax-loopguard` (C) |
| Network Shield (rogue DHCP, ARP spoof, NetCut, MAC block) | `security.js` -> `wrtmax-shield` (nft bridge table) |
| Power & Watchdog (CPU governor, watchdog, MNDP) | `system.js` -> `wrtmax-cpugov`, `wrtmax-watchdog`, `wrtmax-mndp` (C) |
| Tools (Wi-Fi analyzer, ping, reboot, factory reset) | `tools.js` |
| About & Support | `about.js` |

Backend: rpcd plugin `/usr/libexec/rpcd/wrtmax` (ubus object `wrtmax`), ACL `luci-app-wrtmax`.

## Repository layout

```
build.sh  packages.config  required-symbols.txt
.github/workflows/build.yml
patches/901-wireless-regdb-superchannel.patch   patches/902-mac80211-mt76-superchannel.patch
config/superchannel/        sources of the two patches (CT country block, injector, signature relaxer)
kernel/config-5.15.append   appended to target/linux/ramips/mt7620/config-5.15
package/wrtmax/             wrtmax-loopguard (C), wrtmax-mndp (C)
files/                      root filesystem overlay (configs, init, uci-defaults, LuCI app, assets)
scripts/                    verify-syntax.sh verify-config.sh verify-rootfs.sh check-size.sh superchannel.py
                            patch-luci-theme.py regdb-has-country.py check-i18n.py i18n/ optimize-assets.py
assets/                     original logo
```

`scripts/verify-syntax.sh` runs the static checks (shell, JS, JSON, YAML, C with `-Werror`, patches, asset sizes,
Arabic coverage). It runs first in CI.

## Flashing

Breed web recovery (`192.168.1.1`, hold Reset while powering on) -> *Firmware update* -> select
`WrtMax-K2-sysupgrade.bin`; or from an existing OpenWrt: LuCI -> System -> Backup / Flash Firmware.
Then open `http://192.168.1.20`. **Set an administrator password first** (the dashboard warns until you do).

## Design decisions and honest limits

* **Flow offloading** is enabled as modules (`kmod-nf-flow`, `kmod-nft-offload`, firewall `flow_offloading '1'`), not
  `CONFIG_NF_FLOW_TABLE=y`: a built-in symbol breaks OpenWrt's kmod packaging step. It is *software* offloading;
  the MT7620 has no hardware NAT in OpenWrt 23.05.
* **CPU frequency scaling:** the kernel fragment requests cpufreq as asked, but the MT7620A has a fixed PLL and
  no upstream cpufreq driver, so kconfig drops the symbols. `wrtmax-cpugov` uses the sysfs interface when it exists
  and otherwise switches an emulated profile (softirq budget tuning only). The UI says which mode is active.
* **Super Channel:** the two patches are *new-file* patches (always apply); `scripts/superchannel.py` then wires them
  into the wireless-regdb build so `regulatory.db` contains country `CT`, and the build fails if it does not.
  CT allows ch 1-14, 36-177 and 30 dBm EIRP, but real output power is limited by the radio hardware. **Using it must
  comply with the radio regulations where the device is operated.**
* **QoS** shapes Wi-Fi clients always; wired devices only in Router/WISP mode (in AP mode wired traffic is switched in
  the hardware switch and never reaches the CPU).
* **Loop guard** detects loops on the switch VLAN netdevs and isolates the busiest *downlink* port via
  `swconfig ... set disable 1`. It relies on the switch driver exposing `disable`, `recv_good`, `tr_good`.
* `uhttpd-mod-ubus` is kept (LuCI cannot work without it); it has no TLS. `iptables-mod-conntrack-extra` and `lldpd`
  are not included: the shaping/shield code uses `tc u32` and native nftables, and `wrtmax-mndp` provides Winbox
  discovery, which saves flash.
* Open default Wi-Fi + plain HTTP admin + no default password is exactly as specified, but it is not a secure
  configuration. Set an admin password and a Wi-Fi password for anything beyond bench use.
