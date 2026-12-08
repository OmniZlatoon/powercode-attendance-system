# Android Debug APK Build

This guide covers building the PowerCode Attendance Android debug APK on
Windows and, optionally, installing and opening it on a connected device.

## Build configuration verified

The successful device build in this workspace used:

- Node.js `22.11` or newer and npm.
- React Native `0.88.1`.
- Android SDK Build Tools `37.0.0` and Android SDK Platform `37`.
- Android NDK `27.1.12297006`.
- A connected `arm64-v8a` Android phone.

The Android Gradle configuration stages selected CMake outputs under the
Gradle user home on Windows. This keeps generated native object paths short
enough for Windows and avoids the Ninja path-length failures described in
[Android build troubleshooting](./android-build-troubleshooting.md).

## 1. Check prerequisites

Install Node.js, Android Studio, Android SDK Platform-Tools, the SDK platform
and build tools configured in `android/build.gradle`, and a JDK supported by
the Android Gradle Plugin.

Set `ANDROID_HOME` to the actual Android SDK directory and add its
`platform-tools` directory to the Windows `Path`. Open a new PowerShell window
after changing environment variables.

From the mobile app directory, install the locked dependencies if they are not
already installed:

```powershell
Set-Location -LiteralPath 'C:\path\to\repository\mobile-app'
npm ci
```

`npm ci` is a one-time setup step for a fresh checkout or a missing dependency
tree; it is not required for each build.

## 2. Build the debug APK

The build-only command does not require a connected phone or a running Metro
server. In PowerShell, run:

```powershell
Set-Location -LiteralPath 'C:\path\to\repository\mobile-app\android'
.\gradlew.bat app:assembleDebug -PreactNativeArchitectures=arm64-v8a
```

The architecture flag builds the APK for an ARM64 Android device. Omit the
flag to build all architectures configured in `android/gradle.properties`:

```powershell
.\gradlew.bat app:assembleDebug
```

The debug APK is written to:

```text
mobile-app\android\app\build\outputs\apk\debug\app-debug.apk
```

Debug builds expect Metro to provide the JavaScript bundle at runtime; building
the APK itself does not bundle the JavaScript.

## 3. Optional: install and open on a physical phone

Connect the phone with USB or configure wireless ADB as described below. Verify
that ADB can see it:

```powershell
adb devices -l
```

### Wireless ADB setup

The setup depends on the Android version.

#### Android 11 and later: Wireless debugging

Connect the phone and computer to the same trusted Wi-Fi network. On the phone,
open **Settings → Developer options → Wireless debugging**, turn it on, and
select **Pair device with pairing code**. Pair from PowerShell using the IP
address and pairing port shown by the phone:

```powershell
adb pair <phone-ip>:<pairing-port>
```

Enter the pairing code when prompted. Then connect using the IP address and
connection port shown on the main **Wireless debugging** screen:

```powershell
adb connect <phone-ip>:<connection-port>
adb devices -l
```

The pairing port and connection port are different; use each only for its
corresponding command.

#### Android 10 and earlier: ADB over TCP/IP

These versions do not have the Android 11 **Wireless debugging** pairing
screen. A USB connection is required once to enable ADB over the local network.
This method applies to a Galaxy Note8 running its stock Android 9 software.
Connect the phone and computer to the same trusted Wi-Fi network.

Enable **Developer options → USB debugging**, connect the unlocked phone by
USB, and accept its authorization prompt. Then run:

```powershell
adb devices -l
adb tcpip 5555
```

Find the phone's IP address in its Wi-Fi network details, then connect to it:

```powershell
adb connect <phone-ip>:5555
adb devices -l
```

Once ADB lists the phone at `<phone-ip>:5555`, unplug the USB cable. This
TCP/IP mode is intended for a trusted private network; avoid using it on
public or untrusted Wi-Fi. Rebooting the phone disables it.

Start Metro in one PowerShell window:

```powershell
Set-Location -LiteralPath 'C:\path\to\repository\mobile-app'
npm start
```

Forward Metro's port to the connected phone from another window. Replace
`<device-serial>` with the serial shown by `adb devices -l` (for wireless ADB,
this is usually `<phone-ip>:<port>`):

```powershell
adb -s <device-serial> reverse tcp:8081 tcp:8081
```

Repeat the reverse command after reconnecting the phone or restarting ADB.
Then build, install, and launch the app for the connected device. If the debug
APK has already been built, it can also be installed directly over ADB:

```powershell
Set-Location -LiteralPath 'C:\path\to\repository\mobile-app'
adb -s <device-serial> install -r android\app\build\outputs\apk\debug\app-debug.apk
```

Open the app on the phone after installation. Alternatively, with the phone
connected in ADB and Metro running, use the React Native CLI:

```powershell
Set-Location -LiteralPath 'C:\path\to\repository\mobile-app'
npm run android -- --no-packager --active-arch-only
```

The `--no-packager` option reuses the Metro server started above. If multiple
devices are connected and you want to choose one interactively, use:

```powershell
npm run android:device
```

That script also expects Metro to be running. For an emulator, the emulator
normally reaches the host Metro server without `adb reverse`.

## 4. Verify installation

Check that the application package is installed:

```powershell
adb shell pm list packages | Select-String 'com.powercode.attendance'
```

To confirm the app activity is in the foreground:

```powershell
adb shell dumpsys activity activities | Select-String 'mResumedActivity'
```

The expected application ID is `com.powercode.attendance`.
