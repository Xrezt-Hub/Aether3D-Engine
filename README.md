<p align="center">
  <img src="public/logo.svg" alt="Aether3D Engine Logo" width="220" />
</p>

# Aether3D Engine (Android, iOS & Web)

A high-graphics, Blender-inspired 3D Game Engine & Creation Studio built with **Three.js (WebGL2 PBR + UnrealBloom)**, **Vite**, and **Capacitor 7** for **Android**, **iOS**, and **Web**. Runs 100% offline inside native mobile WebViews with bundled dependencies, hardware acceleration, safe-area layout, multi-touch virtual joystick controls, and native haptic feedback.

## Features

- **High-End PBR & Post-Processing**: Real-time `MeshPhysicalMaterial` (metalness, roughness, clearcoat, glass transmission, emissive glow), `ACESFilmicToneMapping`, `PCFSoftShadowMap`, `RoomEnvironment` reflections, `UnrealBloomPass`, 7 procedural PBR textures, and 5 dynamic sky/lighting presets.
- **Blender-Style Mobile & Desktop Workspace**: Searchable Outliner, Transform Gizmos (`Q/W/E/S`, Local/World space, Grid Snap, Undo/Redo, Duplicate/Delete), Shading Modes (Rendered, Solid, Wireframe, Normals), Camera views, and `.json` / `.glb` export.
- **Full Inspector & Animation**: Transform, PBR Material presets, Game Behaviors (Static, Dynamic Pushable, Jump Pad, Coin, Moving Platform, Hazard), Live per-object JS Script Editor, World & Quality Controls (`LOW / MED / HIGH / ULTRA`), and a Keyframe Animation Timeline.
- **Playable 3D Game Mode**: Tap **▶ PLAY** to spawn an articulated 3D character with 3rd/1st-person camera toggle, WASD/Space/Shift desktop controls, native multi-touch joystick + right-side look + Jump/Sprint buttons on Android & iOS, burst VFX particles, and native Capacitor haptics.

## App Icon & Splash Screen Pipeline

`npm run build` runs `scripts/generate-icons.mjs` to rasterize `public/icon.svg` and `public/logo.svg` into high-resolution Android adaptive icons, iOS App Icons, splash screens, and PWA icons automatically.

> **Optional Custom PNG Override:** If you want to use a raster PNG image (such as a rendered logo PNG) instead of the built-in vector SVG, upload it to `assets/custom-icon.png` — the build script automatically detects it and generates all Android, iOS, and Web icons from it.

## Automated Android APK & iOS IPA Builds (GitHub Actions)

The ready-to-use GitHub Actions workflow files are included in `ci-workflows/`:
- `ci-workflows/build-android.yml` → builds `Aether3D-Engine-Android.apk` (Android Debug APK via Capacitor 7 + Gradle)
- `ci-workflows/build-ios.yml` → builds `Aether3D-Engine-iOS-Unsigned.ipa` (iOS IPA via Capacitor 7 SPM + Xcode on macOS)

### Activate Builds in 10 Seconds (on GitHub Web/Mobile)
1. Open `ci-workflows/build-android.yml` on GitHub → tap **Edit (✏️)** → change the path to `.github/workflows/build-android.yml` → **Commit changes**.
2. Repeat for `ci-workflows/build-ios.yml` → `.github/workflows/build-ios.yml`.
3. Open the **Actions** tab to download `Aether3D-Engine-Android-APK` and `Aether3D-Engine-iOS-IPA`.

## Local Development

```bash
npm install
npm run dev           # Run locally in browser
npm run setup:android # Generate icons + sync Android Studio project
npm run setup:ios     # Generate icons + sync Xcode (SPM) project
```
