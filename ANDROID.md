# LostLink Android test build

This branch packages the existing React/Vite UI inside Capacitor 8. No database migration or production website change is required. The APK still needs internet to use Supabase.

## Local build (Windows or macOS/Linux)
Install Node.js 22.12+ (latest Node 22 LTS recommended), pnpm 10, and Android Studio 2025.2.1 or newer with Android SDK 36 and JDK 21.

From this branch's project root:
```sh
pnpm install --frozen-lockfile
pnpm add --save-exact @capacitor/core@8.7.2 @capacitor/android@8.7.2
pnpm add --save-dev --save-exact @capacitor/cli@8.7.2
pnpm run build
pnpm exec cap add android
pnpm exec cap sync android
pnpm exec cap open android
```
If android/ already exists, skip cap add. In Android Studio choose Build > Generate App Bundles or APKs > Generate APKs. The debug APK is normally at android/app/build/outputs/apk/debug/app-debug.apk. A debug APK is for internal testing, not Play Store release.

## Authentication
Use the existing verified UNIMAS accounts or register with a valid university email. The Android local HTTPS origin redirects email confirmation to https://lostlink-unimas.vercel.app/ in the browser. Ensure that exact URL is allowed in Supabase Auth URL Configuration. After confirming the email in the browser, return to the app and sign in with email/password. Native deep linking is not configured. Do not disable email verification or weaken RLS.

## Test before sharing
Check login/logout, new-account confirmation, image picking/upload, lost/found reports, search/filter, claim submission/review, approval/rejection, notifications, keyboard layout, system back button and safe-area spacing. Use dummy reports and evidence. No native push notification or offline sync is added. The app shares the existing cloud database; do not submit real personal evidence in a test.

The web branch remains unchanged. Android build files and generated lockfile updates are local build outputs until explicitly reviewed and committed.
