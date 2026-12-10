package com.powercode.attendance.biometric

import android.util.Log
import androidx.biometric.BiometricManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class BiometricAvailabilityDeviceTest {
  @Test
  fun reportsTheConnectedDeviceStrongBiometricAvailability() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val policy = androidBiometricKeyPolicyFor(android.os.Build.VERSION.SDK_INT)
    val result = biometricAvailabilityResult(context)
    val reason = biometricAvailabilityReason(result)

    assertNotEquals("Strong-biometric status was not classified", "unknown", reason)
    assertEquals(result == BiometricManager.BIOMETRIC_SUCCESS, reason == "available")
    Log.i(
      "BiometricAvailabilityTest",
      "modality=${policy.modality} result=$result reason=$reason",
    )
  }
}
