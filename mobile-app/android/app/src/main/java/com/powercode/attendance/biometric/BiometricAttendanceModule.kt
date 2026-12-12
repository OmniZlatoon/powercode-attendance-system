package com.powercode.attendance.biometric

import androidx.biometric.BiometricManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

internal fun biometricAvailabilityReason(result: Int): String =
  when (result) {
    BiometricManager.BIOMETRIC_SUCCESS -> "available"
    BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE,
    BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED -> "unsupported"
    BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "not_enrolled"
    BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "temporarily_unavailable"
    else -> "unknown"
  }

class BiometricAttendanceModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName() = "BiometricAttendance"

  @ReactMethod
  fun checkAvailability(promise: Promise) {
    try {
      val result = biometricAvailabilityResult(reactContext)
      val reason = biometricAvailabilityReason(result)

      promise.resolve(
        Arguments.createMap().apply {
          putBoolean("available", reason == "available")
          putString("reason", reason)
        },
      )
    } catch (error: Exception) {
      promise.reject(
        "BIOMETRIC_CHECK_FAILED",
        "Strong biometric availability could not be checked.",
        error,
      )
    }
  }

  @ReactMethod
  fun registerDevice(promise: Promise) {
    try {
      val registration = BiometricDeviceKeyStore.createOrLoad(reactContext)
      promise.resolve(
        Arguments.createMap().apply {
          putString("algorithm", "ECDSA_P256")
          putString("keyId", registration.keyId)
          putString("publicKey", registration.publicKey)
          putString("publicKeyFormat", "SPKI_DER_BASE64")
          putString("securityLevel", registration.securityLevel)
        },
      )
    } catch (error: DeviceKeyException) {
      promise.reject(error.code, error.message, error)
    } catch (error: Exception) {
      promise.reject(
        "KEY_GENERATION_FAILED",
        "The hardware-backed biometric device key could not be generated.",
        error,
      )
    }
  }
}
