# Android Build Troubleshooting

This document records the Windows CMake/Ninja failure encountered while
building the Android debug APK, the commands used during diagnosis, and the
verified resolution.

## Symptom and cause

The Android build repeatedly reported:

```text
ninja: error: manifest 'build.ninja' still dirty after 100 tries
```

CMake also warned that generated object-file paths could not safely fit under
the configured path limit. When regeneration was temporarily suppressed to
inspect the next failure, Ninja reported a generated object path longer than
260 characters or failed while creating a deeply nested object directory.

The workspace is under a long OneDrive path. React Native code generation
adds long package and source paths to native CMake builds; on Windows, the
resulting object-file paths exceeded the path limit. The repeated manifest
regeneration was a symptom of that path problem, not something fixed by
repeatedly cleaning Gradle.

## Resolution in this repository

On Windows, CMake output for the app and the affected native modules is staged
under short directories in the Gradle user home, rather than beneath the
deeply nested workspace path:

- `~\.gradle\cxx\app`
- `~\.gradle\cxx\mmkv`
- `~\.gradle\cxx\ni` for NitroImage
- `~\.gradle\cxx\vc` for VisionCamera

The app's staging path is configured in `android/app/build.gradle`; library
staging paths are configured in `android/build.gradle` during Android DSL
finalization. These overrides are Windows-only. They preserve the existing
native dependencies and avoid changing application code or removing camera
support.

The verified build command was run from `mobile-app\android`:

```powershell
.\gradlew.bat app:assembleDebug -PreactNativeArchitectures=arm64-v8a
```

The verified install-and-launch command was run from `mobile-app` with Metro
already running and an ARM64 phone connected:

```powershell
npm run android -- --no-packager --active-arch-only
```

Both completed successfully; the APK was installed on the connected device and
the app's main activity was resumed.

## Diagnostic command record

The following build-related commands were run during diagnosis. Commands that
failed are retained here to explain what they tested; they are not steps to
repeat during a normal build.

| Command | Reason and result |
|---|---|
| `npm exec -- react-native run-android --help` | Checked which React Native Android CLI options were supported, including `--no-packager`, `--list-devices`, and `--active-arch-only`. |
| `adb devices -l` | Checked device availability. Initially no device was listed; later an ARM64 phone was connected and authorized. |
| `npm run android -- --no-packager` | Reproduced the original failure. Gradle reached the NitroImage native build, where Ninja reported the dirty-manifest loop. |
| `.\gradlew.bat clean` | Tested a Gradle clean. It also failed in a native CMake/Ninja clean task, so cleaning alone was not a resolution. |
| Targeted removal of NitroImage and app `.cxx` directories | Tested whether stale CMake state was responsible. A fresh configure reproduced the failure; the root cause was the path length. Do not delete broad build or dependency directories as a routine workaround. |
| `npm run android -- --no-packager --active-arch-only` | Retried with one architecture to reduce build scope. It still failed before the staging-path fix. |
| `.\gradlew.bat app:assembleDebug -PreactNativeArchitectures=arm64-v8a --stacktrace` | Reproduced the failure without the React Native CLI install step and collected the Gradle stack trace. |
| `ninja.exe -C <NitroImage CMake build directory> -d explain -n` | Asked Ninja to explain why it considered the generated CMake manifest dirty. It showed repeated CMake rechecks and generated Prefab dependencies; cache deletion and task-order experiments did not resolve the Windows path failure. |
| `subst.exe R: <mobile-app directory>` followed by a Gradle build from `R:\android` | Tested whether a mapped drive would shorten native paths. Gradle/CMake still resolved the project to its original OneDrive path, and the failure persisted. |
| `cmake.exe -S <NitroImage android directory> -B <CMake build directory> -DCMAKE_SUPPRESS_REGENERATION=ON`, then `ninja.exe -C <CMake build directory>` | Temporarily suppressed automatic regeneration to expose the next error. Ninja then failed creating the long object-file path; regeneration suppression was not kept as the fix. |
| `cmake.exe -S <NitroImage android directory> -B <CMake build directory> -DCMAKE_OBJECT_PATH_MAX=128 -DCMAKE_SUPPRESS_REGENERATION=OFF`, then `ninja.exe -C <CMake build directory>` | Tested whether lowering CMake's object-path threshold alone would help. The base output directory remained too long, and the build still failed. |
| `.\gradlew.bat app:assembleDebug -PreactNativeArchitectures=arm64-v8a` | Rebuilt after shortening the app, NitroImage, and VisionCamera staging paths. This exposed the same issue in MMKV, so MMKV's staging path was shortened as well. The command then succeeded. |
| `Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:8081/status' -TimeoutSec 3` | Confirmed Metro was running before installing and opening the debug app. |
| `npm run android -- --no-packager --active-arch-only` | Final end-to-end verification: built for the connected ARM64 device, installed the APK, and launched the app. |
| `adb -s <device-serial> shell pm list packages` (filtered in PowerShell) | Verified that the app package was installed. |
| `adb -s <device-serial> shell dumpsys activity activities` (filtered in PowerShell) | Verified that the app's `MainActivity` was in the foreground. |
| `git diff --check` | Checked the edited files for whitespace errors; it passed after removing a trailing blank line. |

The PowerShell filters used for the final device checks were:

```powershell
adb -s <device-serial> shell pm list packages | Select-String 'com.powercode.attendance'
adb -s <device-serial> shell dumpsys activity activities | Select-String 'mResumedActivity'
```

The targeted cache cleanup experiment removed only these generated `.cxx`
directories and did not resolve the failure:

```powershell
Set-Location -LiteralPath 'C:\path\to\repository\mobile-app'
$cachePaths = @(
    (Join-Path $PWD 'node_modules\react-native-nitro-image\android\.cxx'),
    (Join-Path $PWD 'android\app\.cxx')
)
foreach ($cachePath in $cachePaths) {
    if (Test-Path -LiteralPath $cachePath) {
        Remove-Item -LiteralPath $cachePath -Recurse -Force
    }
}
```

`adb reverse tcp:8081 tcp:8081` is part of the documented USB run workflow. It
forwards Metro to a physical phone; it is not required to compile the APK, and
it was not needed for the build-only verification.

## If the issue returns

1. Confirm the Windows-specific staging configuration is still present in
   `android/build.gradle` and `android/app/build.gradle`.
2. Re-run the build-only command from the build guide and inspect the first
   CMake/Ninja error, rather than repeating `clean`.
3. If adding another native dependency with C++ sources, check its CMake
   output paths. Add a short Windows staging directory for that module only if
   its generated paths exceed the Windows limit.
