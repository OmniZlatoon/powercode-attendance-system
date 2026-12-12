# P2-01 Android Device-Test Evidence

- Device: Samsung Galaxy Note 8 (`SM-N950F`)
- Test: `BiometricAvailabilityDeviceTest.reportsTheConnectedDeviceStrongBiometricAvailability`
- Command:
  `adb shell am instrument -w -e class com.powercode.attendance.biometric.BiometricAvailabilityDeviceTest com.powercode.attendance.test/androidx.test.runner.AndroidJUnitRunner`

```text
Result: OK (1 test)
BiometricManager: BIOMETRIC_STRONG result=0 reason=available
```

The check queried availability only. It did not prompt for authentication or
collect biometric data.
