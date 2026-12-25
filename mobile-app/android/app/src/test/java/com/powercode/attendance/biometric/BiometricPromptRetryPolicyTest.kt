package com.powercode.attendance.biometric

import androidx.biometric.BiometricPrompt
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BiometricPromptRetryPolicyTest {
  @Test
  fun retriesOnlyOneTransientSensorFailure() {
    assertTrue(
      shouldRetryBiometricPrompt(
        BiometricPrompt.ERROR_UNABLE_TO_PROCESS,
        retryAvailable = true,
      ),
    )
    assertTrue(
      shouldRetryBiometricPrompt(
        BiometricPrompt.ERROR_HW_UNAVAILABLE,
        retryAvailable = true,
      ),
    )
    assertTrue(
      shouldRetryBiometricPrompt(
        BiometricPrompt.ERROR_CANCELED,
        retryAvailable = true,
      ),
    )
    assertFalse(
      shouldRetryBiometricPrompt(
        BiometricPrompt.ERROR_UNABLE_TO_PROCESS,
        retryAvailable = false,
      ),
    )
    assertFalse(
      shouldRetryBiometricPrompt(
        BiometricPrompt.ERROR_USER_CANCELED,
        retryAvailable = true,
      ),
    )
    assertFalse(
      shouldRetryBiometricPrompt(
        BiometricPrompt.ERROR_NEGATIVE_BUTTON,
        retryAvailable = true,
      ),
    )
    assertFalse(
      shouldRetryBiometricPrompt(
        BiometricPrompt.ERROR_LOCKOUT,
        retryAvailable = true,
      ),
    )
  }

  @Test
  fun allowsHardwareToRecoverBeforeRetryingItsPrompt() {
    assertEquals(
      1_000L,
      biometricPromptRetryDelayMillis(BiometricPrompt.ERROR_HW_UNAVAILABLE),
    )
    assertEquals(
      500L,
      biometricPromptRetryDelayMillis(BiometricPrompt.ERROR_CANCELED),
    )
    assertEquals(
      350L,
      biometricPromptRetryDelayMillis(BiometricPrompt.ERROR_UNABLE_TO_PROCESS),
    )
  }
}
