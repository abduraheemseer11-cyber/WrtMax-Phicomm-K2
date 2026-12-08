**WrtMax** is a custom, highly optimized firmware for the **Phicomm K2 (v22.4 or older)** router, based on the latest **ImmortalWrt** source code. 

This project is designed to provide a stable, secure, and purely LAN-focused experience, stripping away unnecessary bloat to fit perfectly within the K2's limited 8MB flash memory.

## ✨ Features

- **Custom Branding:** Replaced default ImmortalWrt branding with **WrtMax**.
- **Network Configuration:**
  - Static IP: `192.168.1.20`
  - DHCP & DHCPv6 are **completely disabled**.
  - WAN port is merged into the LAN bridge (Dumb AP / Switch mode).
- **Wi-Fi Setup:**
  - **2.4GHz:** `AbduRaheem_2G` (Open, Channel 5, 20MHz, 36dBm)
  - **5GHz:** `AbduRaheem_5G` (Open, Channel 36, 40MHz, 24dBm)
- **Strict Firewall:** All inbound ports are blocked except **Port 80 (HTTP)** and **Port 443 (HTTPS)**.
- **Lightweight:** Optimized package selection to ensure compatibility with 8MB flash.

## 🛠️ How to Build

This firmware is built automatically using **GitHub Actions**. 

1. Go to the **Actions** tab in this repository.
2. Select **Build ImmortalWrt for Phicomm K2 v22.4**.
3. Click **Run workflow**.
4. Once finished, download the `sysupgrade.bin` file from the **Artifacts** section.

## 📥 Installation

1. Download the `WrtMax-sysupgrade.bin` file.
2. Log in to your router's current web interface (or use SSH).
3. Flash the firmware using the standard OpenWrt/ImmortalWrt sysupgrade method.
4. **Note:** After rebooting, the router will be accessible at **`http://192.168.1.20`**.

## ⚠️ Important Notes
- **No Password on Wi-Fi:** The Wi-Fi networks are open by default. You can change this later in the LuCI interface.
- **Flashing Risk:** Flashing custom firmware is done at your own risk. Ensure you are using the correct v22.4 version for your hardware.
