# WrtMax – OpenWrt firmware for Phicomm K2 v22.4 (PSG1218, MT7620A, 8 MB / 64 MB)

Custom OpenWrt 24.10.8 build with the WrtMax Quick Setup interface (PPPoE / Access Point / WDS / 802.11s Mesh), branded LuCI theme, Panama regulatory country defaults, and MikroTik-friendly AP defaults.

## Build with GitHub Actions
1. Upload this repository to GitHub.
2. Open **Actions → Build WrtMax (Phicomm K2) → Run workflow**.
3. Download the `WrtMax-phicomm_k2-v22.4` artifact and select the `sysupgrade.bin` image.

The build checks that the image exists, is non-empty, and stays within the safe flash budget for the 8 MiB device. Firmware larger than 6,000,000 bytes is allowed; the check is not a 6 MB limit.

## Default settings
- Operation mode: Access Point.
- Management IP: `192.168.1.20/24`.
- DHCP server: disabled in AP mode; connect the uplink to the MikroTik network.
- Wi-Fi SSIDs: `AbduRaheem_2G` on channel 6 / HT20 and `AbduRaheem_5G` on channel 36 / VHT40.
- Regulatory country: **Panama (`PA`)** for both radios.
- Requested maximum TX power: **35 dBm (2.4 GHz)** and **23 dBm (5 GHz)**. These are configuration ceilings; actual RF output is limited by the K2 radio hardware, calibration, antenna characteristics and the regulatory database. The device cannot physically transmit 35 dBm (3.16 W) on 2.4 GHz. No regulatory database or calibration bypass is included.
- Smart RF power reduction and automatic channel changes: disabled by default so they do not override the requested settings.
- Quick Setup has numeric VLAN entry (0 disables; 1–4094 are valid) and no IPv4 Gateway field.

Open `http://192.168.1.20` to reach Quick Setup. This build intentionally omits Dropbear SSH and dnsmasq; set a strong LuCI root password immediately after first login.

## Performance and startup changes
- Removed the generated delayed Wi-Fi boot service that rewrote both radio configs and reloaded Wi-Fi a second time.
- Removed missing-package startup calls and made optional ebtables rules conditional on ebtables actually being installed.
- Avoided minifying the entire Bootstrap CSS bundle; only the compact WrtMax skin is appended once. Expensive visual transitions and shadows are disabled.
- Smart RF cron task exits immediately unless explicitly enabled.

## Important limitations and validation
- 35 dBm is a requested upper setting, not a promise of 35 dBm conducted/EIRP output. The K2's radio hardware and Panama regulatory limits will clamp it. Verify actual output with `iwinfo`/`iw` on the router.
- The source ZIP has been syntax-checked and archive-validated, but a full OpenWrt compile and physical-router boot/RF test have not been performed in this environment. The ZIP does not claim that the boot time is proven to be under a specific number of seconds. Measure boot on the actual router; if it remains slow, provide a serial boot log for the remaining blocking service to be identified.
- The image is intended for the exact Phicomm K2 v22.4 target configured in the workflow. Do not flash it to K2P or another hardware revision/profile.
