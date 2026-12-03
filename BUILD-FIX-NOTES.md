# Build failure analysis and changes

The supplied Actions log shows the firmware build itself completed and generated:

`openwrt-ramips-mt7620-phicomm_k2-v22.4-squashfs-sysupgrade.bin`

The only failing step was the size gate: **6,751,053 bytes**, compared with the configured **6,000,000-byte** limit. The log also showed the same limit checked twice.

Changes in this revision:
- Removed the duplicate size assertion.
- Kept the 6,000,000-byte decimal target; the workflow does not disguise an oversized image as a pass.
- Removed optional ebtables and tc/QoS packages and their kernel scheduler dependencies from the image profile.
- Increased the SquashFS block size from 256 to 1024 to improve compression where the filesystem content permits.
- Kept the WrtMax wizard, LuCI skin, mesh-capable wpad, Wi-Fi tools, and PPPoE packages.
- Moved the navigation-drawer JavaScript injection into the maintained `scripts/prepare-theme.sh`, so the WrtMax top bar and sidebar toggle remain present without the legacy patcher.
- Removed the CI invocation of the legacy `fix-wrtmax.sh` patcher. That script rewrote package dependencies and wireless TX power values during CI, overriding checked-in source files. It is now a non-mutating compatibility stub.
- The artifact upload now runs even if the size gate fails, allowing inspection of the produced image.

Important: this repository revision has not been built in GitHub Actions in this session. Package-size reduction is an optimization, not a guaranteed 6 MB result. The next Actions run is the definitive measurement.
