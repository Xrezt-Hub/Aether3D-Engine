<p align="center">
  <img src="public/logo.svg" alt="Aether3D Engine Logo" width="220" />
</p>

# Aether3D Engine (Android, iOS & Web)

A high-graphics, landscape pro-studio 3D Game Engine & Creation Suite built with **Three.js (WebGL2 AgX/ACES PBR + Quarter-Res Volumetric Fog & Light Rays + Static Shadow Caching + Selective UnrealBloom)**, **3D Rigid-Body Physics (`cannon-es`)**, **Vite**, **LFS (Learn Fast Script)**, **3D Particle VFX Emitters**, a **Web Audio Synth & Sound Engine**, a **2D HUD & UI Overlay Editor**, a **Standalone `.html` Game Exporter**, and **Capacitor 7** for **Android**, **iOS**, and **Web**. Runs 100% offline inside native mobile WebViews with bundled dependencies, hardware acceleration, safe-area layout, multi-touch virtual joystick controls, and native haptic feedback.

## Features

- **3D Rigid-Body Physics Engine (`cannon-es` + Mobile Sleep Optimization):**
  - **Real 3D Gravity, Stacking & Tumbling:** Full rigid-body simulation with `SAPBroadphase` and automatic body sleeping (resting stacks take ~0ms CPU on mobile), Box/Sphere/Cylinder auto-fitted colliders, tilted ramps, kinematic moving platforms, player-to-body kick impulses, and impact sound effects.
  - **Full Physics Inspector & World Gravity:** Configure per-object **Mass**, **Bounciness**, **Friction**, **Air Damping**, **Collider Shape**, and **Lock Rotation** in **Properties**, plus **World Gravity** (`Earth`, `Arcade`, `Moon`, `Zero-G`) inside **Environment**.
  - **Physics Prefabs & Playground Showcase:** Drop in **Bouncy Balls**, **Physics Crates**, **Physics Barrels**, **Domino Slabs**, and **Tilted Ramps**, or open **`☰ → Load Physics Playground (Rigid Bodies)`** to test a stackable crate pyramid, domino chain, rolling ramp, Zero-G switch, and an interactive LFS Explosion Barrel.
  - **LFS Physics Commands:** Control rigid bodies from scripts with `push x, y, z`, `spin_impulse x, y, z`, `set_velocity x, y, z`, `explode radius, force`, and `set_gravity g`.
- **Mobile-Optimized Volumetric Fog, Sunrays & Light Rays:**
  - **Shadow-Occluded Sunrays (God Rays):** Quarter-resolution (`0.36x–0.56x`) raymarching with Interleaved Gradient Noise (IGN) jitter and a 5-tap depth-aware bilateral upsampler reusing cached shadow maps with zero extra shadow passes.
  - **SpotLight & PointLight Volumetric Beams:** Up to 6 simultaneous local lights with Henyey-Greenstein forward scattering, shadow-cut SpotLight beams, height-based fog, mist drift, and LFS hooks (`volumetric_on`, `volumetric_off`, `fog_density`, `sun_rays`, `light_rays`).
- **High-End Realism & Zero-Lag Performance Pipeline:**
  - **AgX & ACES Filmic Tone Mapping + IBL Reflections**, **Static Shadow Map Caching & Adaptive 60 FPS Guard**, **Geometry-Batched Architecture & Contact Shadows** (including the **Modern House Foyer Realism Benchmark**), and **11 PBR Roughness-Mapped Procedural Textures + Custom Image Texture Importer**.
- **Standalone Playable Game Exporter (`☰ → Build Standalone Game (.html)` or `Files → build.html`):** Package your 3D scene, **3D Particle Emitters**, pre-compiled **LFS & JS scripts**, **2D HUD**, and **Web Audio SFX + embedded custom audio** into a single shareable `.html` game file.
- **Configurable 3D Particle Emitter Nodes (`+` Popover & `Assets` Shelf):** GPU-accelerated 3D VFX nodes with 6 presets (**Fire**, **Smoke**, **Sparks**, **Rain**, **Snow**, and **Magic Portal**), live Properties tuning, and LFS hooks (`fx_on`, `fx_off`, `fx_preset`, `fx_rate`, `fx_color`).
- **Web Audio Synth Engine & Custom Audio Support (`Audio` Drawer):** 10 synthesized game SFX, custom `.mp3` / `.wav` / `.ogg` / `.m4a` importing, master volume & mute controls, and LFS `play_sound` / `stop_sound` commands.
- **2D HUD & UI Overlay Editor (`UI` Tab):** Drag-and-drop 16:9 HUD canvas for designing Health/Progress Bars, live Score & Timer Labels, Interactive Buttons, Glass Panels, and Crosshair Reticles.
- **Built-In LFS (Learn Fast Script) Coding Language (`Script` Tab):** Plain-English scripting with real-time syntax highlighting, synced line-number gutter, smart auto-indent, templates, Quick Guide, and `.lfs` import/export.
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
