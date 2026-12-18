<p align="center">
  <img src="public/logo.svg" alt="Aether3D Engine Logo" width="220" />
</p>

# Aether3D Engine (Android, iOS & Web)

A high-graphics, landscape pro-studio 3D Game Engine & Creation Suite built with **Three.js (WebGL2 AgX/ACES PBR + Quarter-Res Volumetric Fog & Light Rays + Static Shadow Caching + Selective UnrealBloom)**, **Vite**, **LFS (Learn Fast Script)**, **3D Particle VFX Emitters**, a **Web Audio Synth & Sound Engine**, a **2D HUD & UI Overlay Editor**, a **Standalone `.html` Game Exporter**, and **Capacitor 7** for **Android**, **iOS**, and **Web**. Runs 100% offline inside native mobile WebViews with bundled dependencies, hardware acceleration, safe-area layout, multi-touch virtual joystick controls, and native haptic feedback.

## Features

- **Mobile-Optimized Volumetric Fog, Sunrays & Light Rays:**
  - **Shadow-Occluded Sunrays (God Rays):** Quarter-resolution (`0.36x–0.56x`) raymarching with Interleaved Gradient Noise (IGN) jitter and a 5-tap depth-aware bilateral upsampler that samples the **already-cached** directional sun shadow map—streaming crisp light shafts through pergola rafters, windows, and pillars with zero extra shadow passes.
  - **SpotLight & PointLight Volumetric Beams:** Supports up to **6 simultaneous local lights** with Henyey-Greenstein forward scattering, SpotLight cone/penumbra falloff, true shadow-cut SpotLight beams, height-based exponential fog, and subtle animated 3D mist drift.
  - **Live Controls & LFS Hooks:** 1-tap viewport toggle, full **Environment → Volumetric Fog & Rays** controls (Quality, Fog Tint, Density, Sunrays, Spot/Point Rays, Scattering Focus, Height, Falloff, Mist Drift), per-light `Volumetric Rays` multipliers, and LFS scripting (`volumetric_on`, `volumetric_off`, `fog_density`, `sun_rays`, `light_rays`).
- **High-End Realism & Zero-Lag Performance Pipeline:**
  - **AgX & ACES Filmic Tone Mapping + IBL Reflections:** Switch between Blender-style **AgX Filmic**, **ACES Filmic**, **Reinhard**, and **Linear** in **Environment**, with live IBL reflection intensity and selective `UnrealBloomPass`.
  - **Static Shadow Map Caching & Adaptive 60 FPS Guard:** Bakes `2048×2048` soft shadow maps once on demand (re-updating automatically when objects or lights move) paired with an automatic resolution guard that keeps mobile devices locked near 60 FPS.
  - **Geometry-Batched Architecture & Contact Shadows:** Architectural prefabs (Pergola Deck, Stone Fire Pit, Adirondack Chairs, and the **Modern House Foyer Realism Benchmark**) merge static geometry per material to keep draw calls ultra-low, paired with zero-cost radial contact shadows.
  - **Upgraded PBR Roughness Maps & Custom Image Textures:** 11 procedural PBR materials generating Albedo + Bump + Roughness maps automatically, plus a **Custom Image Texture Importer** right inside **Properties**.
- **Standalone Playable Game Exporter (`☰ → Build Standalone Game (.html)` or `Files → build.html`):** Package your 3D scene, **3D Particle Emitters**, pre-compiled **LFS & JS scripts**, **2D HUD**, and **Web Audio SFX + embedded custom audio** into a single shareable `.html` game file.
- **Configurable 3D Particle Emitter Nodes (`+` Popover & `Assets` Shelf):** GPU-accelerated 3D VFX nodes with 6 presets (**Fire**, **Smoke**, **Sparks**, **Rain**, **Snow**, and **Magic Portal**), live Properties tuning, and LFS hooks (`fx_on`, `fx_off`, `fx_preset`, `fx_rate`, `fx_color`).
- **Web Audio Synth Engine & Custom Audio Support (`Audio` Drawer):** 10 synthesized game SFX (`jump`, `bounce`, `coin`, `heal`, `hit`, `explosion`, `laser`, `chime`, `click`, `win`), custom `.mp3` / `.wav` / `.ogg` / `.m4a` importing, master volume & mute controls, and LFS `play_sound` / `stop_sound` commands.
- **2D HUD & UI Overlay Editor (`UI` Tab):** Drag-and-drop 16:9 HUD canvas for designing Health/Progress Bars, live Score & Timer Labels, Interactive Buttons, Glass Panels, and Crosshair Reticles.
- **Built-In LFS (Learn Fast Script) Coding Language (`Script` Tab):** Plain-English scripting with real-time syntax highlighting, synced line-number gutter, smart auto-indent, 8 templates, tap-to-insert Quick Guide, and `.lfs` import/export.
  - 📖 **New to LFS?** Follow the **[3-Day Beginner LFS Tutorial](docs/LFS-3-DAY-TUTORIAL.md)** to build *Sky Crystal Rush* from scratch.
- **External 3D Model Importing (`.GLB`, `.GLTF`, `.OBJ`):** Companion `.MTL` / `.BIN` / texture loading, auto-centering & grounding, embedded GLB/GLTF animation clip playback, PBR material overrides, and Undo/Redo/Duplicate support.

## Automated Android APK & iOS IPA Builds (GitHub Actions)

The ready-to-use GitHub Actions workflow files are included in `ci-workflows/`:
- `ci-workflows/build-android.yml` → builds `Aether3D-Engine-Android.apk` (Android Debug APK via Capacitor 7 + Gradle)
- `ci-workflows/build-ios.yml` → builds `Aether3D-Engine-iOS-Unsigned.ipa` (iOS IPA via Capacitor 7 SPM + Xcode on macOS)

## Local Development

```bash
npm install
npm run dev           # Run locally in browser
npm run setup:android # Generate icons + sync Android Studio project
npm run setup:ios     # Generate icons + sync Xcode (SPM) project
```
