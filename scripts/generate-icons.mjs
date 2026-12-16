import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const assetsDir = path.resolve('assets');
const publicDir = path.resolve('public');
const customIconPng = path.join(assetsDir, 'custom-icon.png');
const iconSvgPath = path.join(publicDir, 'icon.svg');
const logoSvgPath = path.join(publicDir, 'logo.svg');

fs.mkdirSync(assetsDir, { recursive: true });

async function run() {
  const sourceIcon = fs.existsSync(customIconPng) ? customIconPng : iconSvgPath;
  const sourceSplash = fs.existsSync(customIconPng) ? customIconPng : logoSvgPath;

  // 1024x1024 App Icon for Android & iOS (@capacitor/assets)
  await sharp(sourceIcon)
    .resize(1024, 1024, { fit: 'cover' })
    .png()
    .toFile(path.join(assetsDir, 'icon-only.png'));

  // Android Adaptive Icon Foreground (padded safely inside the 66% safe zone)
  const fgInner = await sharp(sourceIcon)
    .resize(700, 700, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 4,
      background: { r: 11, g: 13, b: 19, alpha: 0 }
    }
  })
    .composite([{ input: fgInner, gravity: 'center' }])
    .png()
    .toFile(path.join(assetsDir, 'icon-foreground.png'));

  // Android Adaptive Icon Background
  await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 4,
      background: { r: 11, g: 13, b: 19, alpha: 1 }
    }
  })
    .png()
    .toFile(path.join(assetsDir, 'icon-background.png'));

  // 2732x2732 Dark Splash Screen for Android & iOS
  const splashMark = await sharp(sourceSplash)
    .resize(1024, 1024, { fit: 'contain', background: { r: 11, g: 13, b: 19, alpha: 0 } })
    .png()
    .toBuffer();

  for (const name of ['splash.png', 'splash-dark.png']) {
    await sharp({
      create: {
        width: 2732,
        height: 2732,
        channels: 4,
        background: { r: 11, g: 13, b: 19, alpha: 1 }
      }
    })
      .composite([{ input: splashMark, gravity: 'center' }])
      .png()
      .toFile(path.join(assetsDir, name));
  }

  // Web & PWA high-res PNG icons
  await sharp(sourceIcon).resize(512, 512).png().toFile(path.join(publicDir, 'icon-512.png'));
  await sharp(sourceIcon).resize(180, 180).png().toFile(path.join(publicDir, 'apple-touch-icon.png'));

  console.log(`[generate-icons] Generated Android, iOS, and Web icons from ${path.basename(sourceIcon)}`);
}

run().catch((err) => {
  console.warn('[generate-icons] Warning: could not rasterize icons:', err.message);
});
