# TrailHaul 4x4 — 3D Multiplayer Off-Road Simulator

A 3D multiplayer **Off-Road 4x4 & Heavy Truck Delivery Simulator** built with **Three.js**, **cannon-es**, **Node.js + Socket.IO**, and **Capacitor** for Android `.apk` packaging.

## Features
- **Real 3D Off-Road Physics:** Suspension, 4WD Low Gear vs 2WD toggle, mud drag zones, steep mountain climbs, river canyon, and a timber bridge.
- **3 Truck Classes:** 4x4 Pickup, Heavy Hauler, and Rock Crawler with animated wheels, working headlights, brake lights, and cargo bed crates.
- **2 Multiplayer Modes (Room Codes):**
  - **Co-op Cargo Convoy:** Pick up Timber, Fuel, Steel, or Supply Crates at off-road depots and haul them across mud & bridges for team cash.
  - **Trail Race:** Race through 6 off-road mountain checkpoints to the Summit Finish.
- **Mobile Touch + Tilt Controls:** Multi-touch steering/pedals, optional phone gyroscope tilt steering, and desktop keyboard controls (`WASD`/Arrows, `Space`, `F`, `L`, `H`, `R`, `C`).

---

## Running on PC & Testing on Phone Browser (Wi-Fi)

1. Start the server and client:
   ```bash
   npm run build
   npm start
   ```
2. On your PC browser, open `http://localhost:3000`.
3. To test on your Android phone over the **same Wi-Fi / Hotspot**:
   - Open `http://<YOUR_PC_IP>:3000` in Chrome on your phone!

---

## Building the Android `.apk` (Step by Step)

1. **Install Android Studio** (includes Android SDK, Gradle, and Java JDK).
2. **Build the web bundle and create the Android project:**
   ```bash
   npm run build
   npx cap add android
   npx cap sync android
   ```
3. **Open in Android Studio & Build APK:**
   ```bash
   npx cap open android
   ```
   In Android Studio: wait for Gradle sync to finish, then go to **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Copy `android/app/build/outputs/apk/debug/app-debug.apk` to your phone and install it!
