import fs from 'node:fs';
import path from 'node:path';

const target = process.argv[2] || 'all';

function configureAndroid() {
  const manifestPath = path.resolve('android/app/src/main/AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) {
    console.log('[configure-native] AndroidManifest.xml not found, skipping Android tweaks.');
    return;
  }

  let manifest = fs.readFileSync(manifestPath, 'utf8');

  if (!manifest.includes('android:hardwareAccelerated')) {
    manifest = manifest.replace(
      '<application',
      '<application\n        android:hardwareAccelerated="true"\n        android:largeHeap="true"'
    );
  }

  if (!manifest.includes('android:usesCleartextTraffic')) {
    manifest = manifest.replace(
      '<application',
      '<application\n        android:usesCleartextTraffic="true"'
    );
  }

  // Ensure smooth orientation handling without restarting WebGL context
  manifest = manifest.replace(
    /android:configChanges="[^"]*"/,
    'android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|density"'
  );

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('[configure-native] Updated AndroidManifest.xml for high-performance WebGL2.');

  const stylesPath = path.resolve('android/app/src/main/res/values/styles.xml');
  if (fs.existsSync(stylesPath)) {
    let styles = fs.readFileSync(stylesPath, 'utf8');
    if (!styles.includes('android:windowBackground')) {
      styles = styles.replace(
        '</style>',
        '    <item name="android:windowBackground">#0B0D13</item>\n        <item name="android:navigationBarColor">#0B0D13</item>\n        <item name="android:statusBarColor">#0B0D13</item>\n    </style>'
      );
      fs.writeFileSync(stylesPath, styles, 'utf8');
      console.log('[configure-native] Updated Android styles.xml with dark engine theme.');
    }
  }
}

function configureIos() {
  const plistPath = path.resolve('ios/App/App/Info.plist');
  if (!fs.existsSync(plistPath)) {
    console.log('[configure-native] Info.plist not found, skipping iOS tweaks.');
    return;
  }

  let plist = fs.readFileSync(plistPath, 'utf8');

  const entries = [
    ['UIStatusBarHidden', '<true/>'],
    ['UIViewControllerBasedStatusBarAppearance', '<false/>'],
    ['UIRequiresFullScreen', '<true/>'],
    ['ITSAppUsesNonExemptEncryption', '<false/>']
  ];

  for (const [key, val] of entries) {
    if (!plist.includes(`<key>${key}</key>`)) {
      plist = plist.replace(
        '</dict>\n</plist>',
        `\t<key>${key}</key>\n\t${val}\n</dict>\n</plist>`
      );
    }
  }

  fs.writeFileSync(plistPath, plist, 'utf8');
  console.log('[configure-native] Updated iOS Info.plist for fullscreen WebGL rendering.');
}

if (target === 'android' || target === 'all') configureAndroid();
if (target === 'ios' || target === 'all') configureIos();
