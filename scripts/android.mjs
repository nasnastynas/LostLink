import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

const cap = (...args) => execFileSync(process.execPath, ['node_modules/@capacitor/cli/bin/capacitor', ...args], {stdio:'inherit'});
if (!existsSync('android')) cap('add','android');
else cap('sync','android');
const dir = 'android/app/src/main';
const manifest = dir+'/AndroidManifest.xml';
const xml=readFileSync(manifest,'utf8').replace('android:allowBackup="true"','android:allowBackup="false"')
  .replaceAll(/@mipmap\/ic_launcher(_round)?"/g,'@drawable/lostlink_icon"');
writeFileSync(manifest, xml);
writeFileSync(dir+'/res/drawable/lostlink_icon.xml',`<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
<path android:fillColor="#2563EB" android:pathData="M0,0h108v108h-108z"/>
<path android:strokeColor="#FFFFFF" android:strokeWidth="6" android:strokeLineCap="round" android:pathData="M63,63L76,76 M67,48a19,19 0,1 1,-38,0a19,19 0,1 1,38,0"/>
</vector>`);
const styles=dir+'/res/values/styles.xml';
writeFileSync(styles,readFileSync(styles,'utf8').replace('<item name="android:background">@drawable/splash</item>', '<item name="windowSplashScreenBackground">#2563EB</item>\n        <item name="windowSplashScreenAnimatedIcon">@drawable/lostlink_icon</item>'));
