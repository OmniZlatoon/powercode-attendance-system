package com.powercode.attendance.biometric

import androidx.biometric.BiometricManager
import org.junit.Assert.assertEquals
import org.junit.Test

class BiometricAvailabilityReasonTest {
  @Test
  fun reportsAvailableStrongBiometric() {
    assertEquals(
      "available",
      biometricAvailabilityReason(BiometricManager.BIOMETRIC_SUCCESS),
    )
  }

  @Test
  fun reportsUnsupportedWhenStrongBiometricsAreUnsupported() {
    assertEquals(
      "unsupported",
      biometricAvailabilityReason(BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED),
    )
  }

  @Test
  fun reportsUnsupportedWhenNoBiometricHardwareExists() {
    assertEquals(
      "unsupported",
      biometricAvailabilityReason(BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE),
    )
  }

  @Test
  fun reportsEnrollmentAndTemporaryAvailabilityStates() {
    assertEquals(
      "not_enrolled",
      biometricAvailabilityReason(BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED),
    )
    assertEquals(
      "temporarily_unavailable",
      biometricAvailabilityReason(BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE),
    )
  }

  @Test
  fun unknownPlatformResultsRemainUnavailable() {
    assertEquals("unknown", biometricAvailabilityReason(Int.MIN_VALUE))
  }
}
