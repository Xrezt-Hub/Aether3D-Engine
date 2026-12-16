<p align="center">
  <img src="public/logo.svg" alt="Aether3D Engine Logo" width="220" />
</p>

# Aether3D Engine (Android, iOS & Web)

A high-graphics, landscape pro-studio 3D Game Engine & Creation Suite built with **Three.js (WebGL2 PBR + Soft Shadows + UnrealBloom)**, **Vite**, **LFS (Learn Fast Script)**, and **Capacitor 7** for **Android**, **iOS**, and **Web**. Runs 100% offline inside native mobile WebViews with bundled dependencies, hardware acceleration, safe-area layout, multi-touch virtual joystick controls, and native haptic feedback.

## Features

- **Built-In LFS (Learn Fast Script) Coding Language:** Script any 3D object in plain English without semicolons or curly braces—learnable in 2–3 days. Includes a dedicated **Script Studio** tab with one-tap templates, an interactive Quick Guide cheatsheet, line-accurate beginner error messages, `.lfs` import/export, and native 3D game commands (`spin`, `float`, `move`, `goto`, `orbit`, `color`, `glow`, `burst`, `jump_player`, `say`, `hide`, `show`, plus `on start`, `on update`, and `on touch` hooks). Legacy JS scripting is also available via the language toggle.
- **External 3D Model Importing (`.GLB`, `.GLTF`, `.OBJ`):** Import models via the **Explorer upload button**, **bottom `+` quick-add popover**, **Assets shelf**, **Main Menu**, or **drag-and-drop** onto the viewport. Includes companion `.MTL` / `.BIN` / texture loading, auto-centering & grounding, embedded GLB/GLTF animation clip playback, PBR material overrides with one-click reset, and full Undo/Redo/Duplicate support.
- **High-End PBR & Studio Lighting**: Real-time `MeshPhysicalMaterial`, `ACESFilmicToneMapping`, `2048×2048` `PCFSoftShadowMap`, `RoomEnvironment` reflections, toggleable `UnrealBloomPass`, 7 procedural PBR textures, and 4 studio lighting presets.
- **Landscape Pro-Studio Workspace**: Explorer & Files dock, interactive 3D ViewCube, Transform Gizmos (`Q/W/E/S`, Local/World space, Grid Snap, Undo/Redo, Duplicate/Delete), Shading Modes (`Rendered`, `Solid`, `Wireframe`, `Normals`), Output console, Asset shelf, Keyframe Timeline, and `.json` / `.glb` export.
- **Playable 3D Game Mode**: Tap **▶** to spawn an articulated 3D character with 3rd/1st-person camera toggle, WASD/Space/Shift desktop controls, native multi-touch joystick + right-side look + Jump/Sprint buttons on Android & iOS, burst VFX particles, and native Capacitor haptics.

## Example LFS Script

```lfs
# Glows and launches the player when touched
on update
    spin 1.2
    float 0.3, 2.0
end

on touch
    jump_player 18
    burst "#fbbf24", 16
    say "Boosted by {name}!"
end
```

## App Icon & Splash Screen Pipeline

`npm run build` runs `scripts/generate-icons.mjs` to rasterize `public/icon.svg` and `public/logo.svg` into high-resolution Android adaptive icons, iOS App Icons, splash screens, and PWA icons automatically.

> **Optional Custom PNG Override:** Upload any PNG to `assets/custom-icon.png` and the build script automatically generates all Android, iOS, and Web icons from it instead of the vector SVG.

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
