# Mobile App: Run on an Android Device

This guide covers installing and launching the PowerCode Attendance React Native
app on an Android emulator or a physical Android phone. The app is a bare React
Native project, so Metro alone does not install or open it: an Android build
must also be installed on the selected device.

## What You Need

- Node.js `22.11` or newer and npm.
- Android Studio with the Android SDK, Android SDK Platform-Tools, and an
  emulator, or a physical Android device.
- A JDK supported by the installed Android Gradle Plugin.
- For a physical phone: a USB cable and its Windows USB driver, if required.
- For iOS: macOS and Xcode. iOS builds cannot be made from Windows.

The mobile app dependencies are already declared in `mobile-app/package.json`
and locked in `mobile-app/package-lock.json`. The installed dependency tree,
typecheck, and tests were verified successfully on this workspace. Do not run
`npm install` just to select a device.

## 1. Prepare Android Studio or a Phone

### Android emulator

1. Install Android Studio and the SDK components it offers for Android
   development.
2. In Android Studio, open **Device Manager** and create/start an Android
   virtual device.
3. Keep the emulator running while installing the app.

### Physical Android phone over USB

1. On the phone, enable **Developer options** and **USB debugging**.
2. Connect the phone to the Windows computer with a data-capable USB cable.
3. Unlock the phone and accept its **Allow USB debugging** prompt. If Windows
   does not recognize it, install the phone manufacturer's USB driver.

## 2. Confirm That Android Can See the Device

Open PowerShell and run:

```powershell
adb devices -l
```

Run this from any directory. If `adb` is not recognized, install Android
SDK Platform-Tools in Android Studio and add the SDK's `platform-tools`
directory to the Windows `Path`. Also set `ANDROID_HOME` to the actual Android
SDK directory, then open a new PowerShell window.

Interpret the device list as follows:

| Output | Meaning | Next action |
|---|---|---|
| A serial followed by `device` | Ready | Continue to launch |
| A serial followed by `unauthorized` | Phone has not authorized this computer | Unlock it, accept the prompt, then run `adb devices -l` again |
| No device listed | Android tooling cannot see a target | Check USB debugging, cable/driver, or start an emulator |

If more than one device appears, the launch command below will let you choose
which one receives the app.

## 3. Connect the Device to the Existing Metro Server

Leave the already-running Metro terminal open. The default Metro port is
`8081`.

For a phone connected over USB, open a second PowerShell window and run:

```powershell
adb reverse tcp:8081 tcp:8081
```

This forwards the phone's local port `8081` to Metro on the computer. Repeat
this command after reconnecting the phone or restarting ADB.

For an Android emulator, the standard React Native emulator setup can reach the
computer's Metro server through the emulator's host mapping. If the app cannot
load JavaScript, see [Troubleshooting](#troubleshooting).

## 4. Build, Install, and Open the App

Open a second PowerShell window, change to the mobile app directory, and use
the React Native CLI to select a device:

```powershell
Set-Location -LiteralPath 'C:\Users\obase\OneDrive\Desktop\powercode-attendace-system\mobile-app'
npm run android -- --no-packager --list-devices
```

Choose the connected phone or running emulator when prompted. The
`--no-packager` option is important here because Metro is already running in
the other terminal. The command builds the Android debug app, installs it on
the selected target, and launches it.

If only one Android device is connected, this shorter form normally selects it
automatically:

```powershell
npm run android -- --no-packager
```

Keep both the Metro terminal and the Android build terminal available while
using the app. Metro serves the JavaScript bundle; the Android build process
installs and starts the native shell.

## 5. Confirm the App Loaded

The initial screen should show **POWERCODE ATTENDANCE** and **Student app**.
Metro should report a successful Android bundle after the native app connects.

The current app is a starter shell. Attendance, QR scanning, and biometric
flows have not been implemented yet, so seeing this initial screen is the
expected result.

## Troubleshooting

### `adb` is not recognized

Install **Android SDK Platform-Tools** from Android Studio's SDK Manager and
add the installed `platform-tools` folder to Windows `Path`. Set `ANDROID_HOME`
to the SDK root and reopen PowerShell.

### The phone is `unauthorized` or missing

Unlock it, accept the USB-debugging authorization prompt, check the data cable
and Windows driver, then repeat:

```powershell
adb devices -l
```

### Build reports that no device is available

Start an emulator in Android Studio or reconnect/authorize the phone. Confirm
that `adb devices -l` shows a target with status `device`, then retry the
Android command.

### The app opens but cannot load the JavaScript bundle

For a USB phone, repeat `adb reverse tcp:8081 tcp:8081` and reload the app.
If forwarding is unavailable, the phone and computer must be on the same
trusted Wi-Fi network. In the React Native developer menu, set the debug
server host and port to the computer's LAN IP and `8081`, then reload. Do not
expose Metro to an untrusted network.

For an emulator, ensure Metro is still running and listening on its default
port. Reload the app from the React Native developer menu.

### Gradle or SDK build failure

Confirm Android Studio has installed the SDK components required by the
project, the SDK path is configured, and the required JDK is available. These
are native build prerequisites; reinstalling npm packages will not fix a
missing Android SDK or JDK.

## API Connectivity Is Separate

The starter screen does not currently call the backend. The API helper defaults
to `http://10.0.2.2:4000/api` on Android emulators; a physical phone needs a
reachable computer/LAN address and appropriate backend network binding and
firewall access. Metro connectivity and API connectivity are separate paths.

## Current Workspace Limitation

At the time this guide was prepared, this Windows workspace had no configured
`ANDROID_HOME`/`ANDROID_SDK_ROOT` and no `adb` command available. The project
dependencies and JavaScript checks passed, but an Android native build and
device install could not be verified here. Complete the Android SDK/ADB setup
on the computer that will build and connect to the device.
