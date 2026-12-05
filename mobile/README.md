# SakhiNidhi — React Native Mobile Application

Standalone, 100% offline-first native Android mobile application for SHG (Self Help Group) microfinance.

## Architecture
- **Framework**: React Native + Expo SDK 52
- **Navigation**: Native Stack + Bottom Tabs with 60fps spring transitions (`react-native-reanimated`)
- **Offline Database**: SQLite (`expo-sqlite`) with WAL mode. All records are saved locally on the device with `synced = 0`.
- **Cloud Sync**: Communicates directly with our secure backend (`/api/sync`). **Zero Supabase credentials or database secrets exist inside the mobile application bundle.**
- **Hardware Integration**: Haptics (`expo-haptics`), speech narration (`expo-speech`), Android voice commands (`expo-speech-recognition`), camera document capture (`expo-image-picker`), and PDF export (`expo-print`, `expo-sharing`).

---

## 1. Quick Start (Development)
```bash
cd mobile
npm install
npm start
```
Expo Go can preview the JavaScript UI, but native voice commands require a development or release build with the speech-recognition plugin. A device speech service and microphone permission are required for voice input.

---

## 2. 1-Click APK Build (No Android Studio required)
To build a standalone installable `.apk` file via EAS (Expo Application Services):

```bash
# Install EAS CLI globally (if not already installed)
npm install -g eas-cli

# Login to Expo account
eas login

# Build standalone APK
eas build -p android --profile preview
```
When the cloud build finishes (usually 3-5 minutes), EAS will print a direct download URL for the `.apk` file!

---

## 3. Host APK on Landing Page
Successful GitHub Actions builds on `main` publish the verified APK to `public/downloads/sakhinidhi.apk`. With the repository connected to Vercel for production deployments, the bot commit triggers a deployment that serves it at `/downloads/sakhinidhi.apk`. For a local build, copy the generated `.apk` to:
```bash
public/downloads/sakhinidhi.apk
```
The landing page downloads this static file directly and shows a notice until the file is deployed.

## 4. Set the Android APK version
The default version name is `1.0.0` in `app.json`. GitHub Actions assigns each build a unique Android version code from its workflow run number. When starting the workflow with **Actions → Build React Native Android APK & AAB → Run workflow**, you can optionally enter `version_name` and `version_code`. Leave `version_code` empty to use the automatic run number. Android requires a higher version code when installing an update over an existing app.

