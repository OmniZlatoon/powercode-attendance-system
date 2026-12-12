package com.powercode.attendance.biometric

import android.os.Build
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AndroidBiometricKeyPolicyTest {
  @Test
  fun api28AndEarlierUseFingerprintAndLegacyPerUseAuthentication() {
    val policy = androidBiometricKeyPolicyFor(Build.VERSION_CODES.P)

    assertEquals(BiometricModalityPolicy.FINGERPRINT_ONLY, policy.modality)
    assertFalse(policy.usesAuthenticationParameters)
    assertEquals(-1, policy.authenticationValidityDurationSeconds)
  }

  @Test
  fun api29UsesStrongBiometricsAndLegacyPerUseAuthentication() {
    val policy = androidBiometricKeyPolicyFor(Build.VERSION_CODES.Q)

    assertEquals(BiometricModalityPolicy.STRONG_BIOMETRIC, policy.modality)
    assertFalse(policy.usesAuthenticationParameters)
    assertEquals(-1, policy.authenticationValidityDurationSeconds)
  }

  @Test
  fun api30AndLaterUseStrongBiometricsAndAuthenticationParameters() {
    val policy = androidBiometricKeyPolicyFor(Build.VERSION_CODES.R)

    assertEquals(BiometricModalityPolicy.STRONG_BIOMETRIC, policy.modality)
    assertTrue(policy.usesAuthenticationParameters)
    assertEquals(0, policy.authenticationValidityDurationSeconds)
  }
}
