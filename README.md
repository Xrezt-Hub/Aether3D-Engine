<p align="center">
  <img src="public/logo.svg" alt="Aether3D Engine Logo" width="220" />
</p>

# Aether3D Engine (Android, iOS & Web)

A high-graphics, landscape pro-studio 3D Game Engine & Creation Suite built with **Three.js (WebGL2 PBR + Soft Shadows + UnrealBloom)**, **Vite**, **LFS (Learn Fast Script)**, a **Web Audio Synth & Sound Engine**, a **2D HUD & UI Overlay Editor**, and **Capacitor 7** for **Android**, **iOS**, and **Web**. Runs 100% offline inside native mobile WebViews with bundled dependencies, hardware acceleration, safe-area layout, multi-touch virtual joystick controls, and native haptic feedback.

## Features

- **Web Audio Synth Engine & Custom Audio Support (`Audio` Drawer):** Zero-dependency Web Audio synthesizer with 10 built-in game SFX (`jump`, `bounce`, `coin`, `heal`, `hit`, `explosion`, `laser`, `chime`, `click`, `win`), custom `.mp3` / `.wav` / `.ogg` / `.m4a` importing (via **Audio** drawer, **Main Menu**, or drag-and-drop), master volume & top-bar mute controls, automatic Play Mode gameplay SFX, HUD button sound actions, and LFS `play_sound` / `stop_sound` commands.
- **2D HUD & UI Overlay Editor (`UI` Tab):** Drag-and-drop, touch-friendly 16:9 HUD canvas for designing **Health / Progress Bars**, **Score & Timer Labels** (with live `{score}`, `{coins}`, `{coins_total}`, `{health}`, and `{timer}` tokens), **Interactive Buttons** (with built-in game actions, sound effects, or custom LFS scripts on tap), **Glass Panels**, and **Crosshair Reticles**.
- **Built-In LFS (Learn Fast Script) Coding Language (`Script` Tab):** Script any 3D object or HUD button in plain English without semicolons or curly braces—learnable in 2–3 days. Features real-time syntax highlighting, a synced line-number gutter, smart auto-indent, 6 one-tap templates, a tap-to-insert Quick Guide, line-accurate beginner error messages, `.lfs` import/export, 3D commands, Audio commands (`play_sound`, `stop_sound`), and live HUD commands (`add_score`, `heal`, `damage`, `set_health`, `set_ui`).
  - 📖 **New to LFS?** Follow the **[3-Day Beginner LFS Tutorial](docs/LFS-3-DAY-TUTORIAL.md)** to build *Sky Crystal Rush* from scratch.
- **External 3D Model Importing (`.GLB`, `.GLTF`, `.OBJ`):** Import models via the **Explorer upload button**, **bottom `+` quick-add popover**, **Assets shelf**, **Main Menu**, or **drag-and-drop** onto the viewport. Includes companion `.MTL` / `.BIN` / texture loading, auto-centering & grounding, embedded GLB/GLTF animation clip playback, PBR material overrides with one-click reset, and full Undo/Redo/Duplicate support.
- **High-End PBR & Studio Lighting**: Real-time `MeshPhysicalMaterial`, `ACESFilmicToneMapping`, `2048×2048` `PCFSoftShadowMap`, `RoomEnvironment` reflections, toggleable `UnrealBloomPass`, 7 procedural PBR textures, and 4 studio lighting presets.
- **Playable 3D Game Mode**: Tap **▶** to spawn an articulated 3D character with 3rd/1st-person camera toggle, live custom 2D HUD overlay, synthesized gameplay SFX, WASD/Space/Shift desktop controls, native multi-touch joystick + right-side look + Jump/Sprint buttons on Android & iOS, burst VFX particles, and native Capacitor haptics.

## Example LFS Script (3D + Audio + 2D HUD)

```lfs
# Glows, plays audio, restores HP on the HUD health bar, and awards points on touch
on update
    spin 1.0
    glow 1.4, "#22c55e"
end

on touch
    heal 25
    add_score 50
    play_sound "heal"
    burst "#22c55e", 16
    say "Healed! HP is {health}, Score is {score}"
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
