# Changelog

Notable changes to the mobile app are recorded here. Entries focus on changes
that affect development, builds, or app behavior.

## Unreleased

### Android build and device workflow

- Added the `android:device` npm script to build for the connected device
  architecture, reuse an already-running Metro server, and select a device.
- Updated the Android device run guide to use the new script.
- Documented wireless ADB setup for Android 11+ and the USB-initialized TCP/IP
  workflow used by older devices such as a stock Galaxy Note8.
- Fixed Windows CMake/Ninja path-length failures by staging native build output
  in short directories under the Gradle user home for the app, MMKV,
  NitroImage, and VisionCamera.
- Added documentation for producing the debug APK and for the build
  troubleshooting steps and commands used to diagnose the Windows failure.
