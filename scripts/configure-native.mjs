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

  // Lock to sensorLandscape so the full 3-panel pro studio UI opens cleanly like desktop/tablet
  if (manifest.includes('android:screenOrientation=')) {
    manifest = manifest.replace(
      /android:screenOrientation="[^"]*"/,
      'android:screenOrientation="sensorLandscape"'
    );
  } else {
    manifest = manifest.replace(
      '<activity',
      '<activity\n            android:screenOrientation="sensorLandscape"'
    );
  }

  manifest = manifest.replace(
    /android:configChanges="[^"]*"/,
    'android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|density"'
  );

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('[configure-native] Updated AndroidManifest.xml for landscape WebGL2 studio.');

  const stylesPath = path.resolve('android/app/src/main/res/values/styles.xml');
  if (fs.existsSync(stylesPath)) {
    let styles = fs.readFileSync(stylesPath, 'utf8');
    if (!styles.includes('android:windowBackground')) {
      styles = styles.replace(
        '</style>',
        '    <item name="android:windowBackground">#0D0F12</item>\n        <item name="android:navigationBarColor">#0D0F12</item>\n        <item name="android:statusBarColor">#0D0F12</item>\n    </style>'
      );
      fs.writeFileSync(stylesPath, styles, 'utf8');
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

  // Prefer landscape orientations for the 3-panel pro studio UI
  const landscapeOrientations = `<key>UISupportedInterfaceOrientations</key>\n\t<array>\n\t\t<string>UIInterfaceOrientationLandscapeLeft</string>\n\t\t<string>UIInterfaceOrientationLandscapeRight</string>\n\t</array>`;
  if (plist.includes('<key>UISupportedInterfaceOrientations</key>')) {
    plist = plist.replace(
      /<key>UISupportedInterfaceOrientations<\/key>\s*<array>[\s\S]*?<\/array>/,
      landscapeOrientations
    );
  }

  fs.writeFileSync(plistPath, plist, 'utf8');
  console.log('[configure-native] Updated iOS Info.plist for landscape fullscreen studio.');
}

if (target === 'android' || target === 'all') configureAndroid();
if (target === 'ios' || target === 'all') configureIos();
