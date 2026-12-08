package com.powercode.attendance.biometric

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class BiometricAttendanceModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName() = "BiometricAttendance"

  @ReactMethod
  fun checkAvailability(promise: Promise) {
    val result = BiometricManager.from(reactContext).canAuthenticate(BIOMETRIC_STRONG)
    val reason = when (result) {
      BiometricManager.BIOMETRIC_SUCCESS -> "available"
      BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "unsupported"
      BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "not_enrolled"
      BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "temporarily_unavailable"
      else -> "unknown"
    }

    promise.resolve(
      Arguments.createMap().apply {
        putBoolean("available", reason == "available")
        putString("reason", reason)
      },
    )
  }
}
