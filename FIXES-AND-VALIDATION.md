# WrtMax Phicomm K2 v22.4 – stability and RF fixes

## Changes
- Default regulatory country is Panama (`PA`) on both radios. The firmware now uses the upstream OpenWrt `wireless-regdb`; the old build-time script that rewrote the US regulatory block has been removed.
- Requested transmit-power ceilings default to **35 dBm on 2.4 GHz** and **23 dBm on 5 GHz**. These are UCI requests/ceilings, not a promise of conducted RF output. The MT7620/MT7610 radio chains, calibration data, antenna gain and Panama regulatory database can clamp them to lower values. No regulatory unlock or calibration override is performed.
- The default automatic Smart-RF feature is off, so its idle-power reduction and channel scan cannot silently override the configured power/channel defaults.
- Removed the IPv4 Gateway field from Quick Setup and removed AP-mode gateway/DNS writes.
- VLAN entry is a numeric field (0 disables it; valid IDs are 1–4094).
- Added editable TX-power defaults with range validation in Quick Setup.
- Removed the legacy build-time script that used `sed` to rewrite source files and generated a second delayed Wi-Fi startup service.
- Removed the wireless-regdb modification step; regulatory limits are not patched.
- First boot no longer enables services whose packages are not selected in the image. The guard service skips optional ebtables rules if ebtables is absent.
- Theme preparation no longer minifies the entire Bootstrap CSS bundle. WrtMax CSS is appended once, and unnecessary transitions/large shadows are disabled to reduce rendering work on the K2.
- Firmware size validation checks for a non-empty image and a safe 8 MiB flash budget; 6 MB is not a limit.

## Important RF limitation
The requested 35 dBm on 2.4 GHz is about 3.16 W EIRP before antenna gain and is not physically achievable by the Phicomm K2 radio. OpenWrt/mac80211/regulatory enforcement will cap actual output. The setting is retained as the requested maximum, but the actual value must be checked on the device using `iwinfo`/`iw`; do not attempt to bypass the country database or radio calibration.

## Boot-time note
The source had a legacy generated service that waited, rewrote both radios, reloaded Wi-Fi and called `wifi up` again. That duplicate delayed startup path has been removed. The firmware source cannot guarantee a two-minute boot fix without a serial boot log from the physical router; this package-level change removes the identified duplicate startup work, but final boot timing must be measured on the device.

## Validation performed
- Shell syntax checks (`sh -n`) on all shipped shell scripts.
- JavaScript syntax check where Node.js is available.
- YAML parse check where PyYAML is available.
- Archive integrity and required-file checks.
- No full OpenWrt compile or physical-radio/boot test is claimed by this ZIP.
