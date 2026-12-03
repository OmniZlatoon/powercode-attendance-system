# Student mobile app environment

The mobile app uses bare React Native with TypeScript so the Android Kotlin and iOS Swift modules can be linked directly.

## Requirements

- Node.js 22.11 or newer and npm
- Android Studio, Android SDK, and an Android emulator or device for Android runs
- macOS with Xcode for iOS builds

## Run on Android

Start the API and PostgreSQL from the repository root with `docker compose up --build`, then in this directory run:

```powershell
npm ci
npm start
```

In another terminal:

```powershell
npm run android
```

The Android emulator API URL defaults to `http://10.0.2.2:4000/api`; iOS simulator defaults to `http://localhost:4000/api`. For a physical phone, update the development host in `src/services/api.ts` to the workstation's LAN address and keep the API restricted to trusted local networks.

## Run on iOS

On macOS, install the iOS native dependencies using the repository's Xcode/CocoaPods workflow, then run `npm start` and `npm run ios`.

The camera, location, network-state, secure-storage, and encrypted-store packages are installed as foundations. The attendance screens, biometric TurboModule implementation, production API, and platform-specific permission policies are not implemented yet.
