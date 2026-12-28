package com.powercode.attendance.biometric

import android.util.Base64
import android.util.Log
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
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

internal fun shouldRetryBiometricPrompt(
  errorCode: Int,
  retryAvailable: Boolean,
): Boolean =
  retryAvailable &&
    errorCode in setOf(
      BiometricPrompt.ERROR_CANCELED,
      BiometricPrompt.ERROR_HW_UNAVAILABLE,
      BiometricPrompt.ERROR_UNABLE_TO_PROCESS,
    )

internal fun biometricPromptRetryDelayMillis(errorCode: Int): Long =
  when (errorCode) {
    BiometricPrompt.ERROR_CANCELED -> 500L
    BiometricPrompt.ERROR_HW_UNAVAILABLE -> 1_000L
    else -> 350L
  }

class BiometricAttendanceModule(
  private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {
  private companion object {
    const val TAG = "BiometricAttendance"
  }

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
  fun registerDevice(challengeId: String, challenge: String, promise: Promise) {
    val activity = reactContext.currentActivity as? FragmentActivity
    if (activity == null) {
      promise.reject(
        "BIOMETRIC_OPERATION_FAILED",
        "The biometric prompt is unavailable while the app is not active.",
      )
      return
    }

    try {
      val (registration, signature) = BiometricDeviceKeyStore.prepareEnrollmentProof(
        reactContext,
        challengeId,
        challenge,
      )
      authenticateAndSign(
        activity,
        signature,
        "Confirm your biometric to register this device",
        promise,
        retryOperation = {
          BiometricDeviceKeyStore.prepareEnrollmentProof(
            reactContext,
            challengeId,
            challenge,
          ).second
        },
      ) { proofSignature ->
        promise.resolve(
          Arguments.createMap().apply {
            putString("algorithm", "ECDSA_P256")
            putString("keyId", registration.keyId)
            putString("publicKey", registration.publicKey)
            putString("publicKeyFormat", "SPKI_DER_BASE64")
            putString(
              "proofSignature",
              Base64.encodeToString(proofSignature, Base64.NO_WRAP),
            )
          },
        )
      }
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

  @ReactMethod
  fun signAttendance(message: String, studentId: String, promise: Promise) {
    signMessage(
      message.toByteArray(Charsets.UTF_8),
      studentId,
      "Confirm your biometric to sign attendance",
      promise,
      false,
    )
  }

  /**
   * Signs an online attendance challenge. The base64url nonce is decoded on
   * the device and its exact 32 bytes are signed, as the API contract requires.
   */
  @ReactMethod
  fun signAttendanceNonce(nonce: String, studentId: String, promise: Promise) {
    val payload = try {
      decodeAttendanceNonce(nonce)
    } catch (error: DeviceKeyException) {
      promise.reject(error.code, error.message, error)
      return
    }
    signMessage(
      payload,
      studentId,
      "Confirm your biometric to check in",
      promise,
      false,
    )
  }

  @ReactMethod
  fun signBiometricLogin(message: String, studentId: String, promise: Promise) {
    signMessage(
      message.toByteArray(Charsets.UTF_8),
      studentId,
      "Confirm your biometric to sign in",
      promise,
      true,
    )
  }

  private fun signMessage(
    payload: ByteArray,
    studentId: String,
    promptTitle: String,
    promise: Promise,
    login: Boolean,
  ) {
    val activity = reactContext.currentActivity as? FragmentActivity
    if (activity == null) {
      promise.reject(
        "BIOMETRIC_OPERATION_FAILED",
        "The biometric prompt is unavailable while the app is not active.",
      )
      return
    }
    try {
      val signature = try {
        BiometricDeviceKeyStore.prepareActiveSignature(
          reactContext,
          studentId,
          payload,
        )
      } catch (error: DeviceKeyException) {
        if (login && error.code == "KEY_INVALIDATED") {
          throw DeviceKeyException(
            "KEY_NOT_AVAILABLE",
            "No active biometric sign-in key is available for this account.",
            error,
          )
        }
        throw error
      }
      authenticateAndSign(
        activity,
        signature,
        promptTitle,
        promise,
        retryOperation = {
          BiometricDeviceKeyStore.prepareActiveSignature(
            reactContext,
            studentId,
            payload,
          )
        },
      ) { signed ->
        promise.resolve(
          Arguments.createMap().apply {
            putString("signature", Base64.encodeToString(signed, Base64.NO_WRAP))
            if (login) {
              putString("keyId", signature.keyId)
            }
          },
        )
      }
    } catch (error: DeviceKeyException) {
      Log.w(TAG, "Biometric signing setup failed: ${error.code}")
      promise.reject(error.code, error.message, error)
    } catch (error: Exception) {
      Log.e(
        TAG,
        "Biometric signing setup failed: ${error.javaClass.simpleName}",
      )
      promise.reject(
        "BIOMETRIC_OPERATION_FAILED",
        "The attendance signature could not be prepared.",
        error,
      )
    }
  }

  private fun authenticateAndSign(
    activity: FragmentActivity,
    operation: BiometricSigningOperation,
    title: String,
    promise: Promise,
    retryOperation: (() -> BiometricSigningOperation)? = null,
    launchRetryAvailable: Boolean = true,
    onSigned: (ByteArray) -> Unit,
  ) {
    activity.runOnUiThread {
      if (activity.isFinishing || activity.isDestroyed) {
        promise.reject(
          "BIOMETRIC_OPERATION_FAILED",
          "The biometric prompt is unavailable while the app is not active.",
        )
        return@runOnUiThread
      }

      if (activity.supportFragmentManager.isStateSaved) {
        if (
          !schedulePromptLaunchRetry(
            activity,
            title,
            promise,
            retryOperation,
            launchRetryAvailable,
            onSigned,
          )
        ) {
          promise.reject(
            "BIOMETRIC_OPERATION_FAILED",
            "The biometric prompt is not ready. Try again.",
          )
        }
        return@runOnUiThread
      }

      try {
        val prompt = BiometricPrompt(
          activity,
          ContextCompat.getMainExecutor(activity),
          object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(
              result: BiometricPrompt.AuthenticationResult,
            ) {
              try {
                Log.i(TAG, "Biometric prompt authenticated")
                val authorizedSignature = result.cryptoObject?.signature
                  ?: throw DeviceKeyException(
                    "BIOMETRIC_OPERATION_FAILED",
                    "The biometric prompt returned no signing operation.",
                  )
                authorizedSignature.update(operation.payload)
                val signed = authorizedSignature.sign()
                onSigned(signed)
              } catch (error: Exception) {
                Log.e(
                  TAG,
                  "Biometric signature operation failed: ${error.javaClass.simpleName}",
                )
                promise.reject(
                  "BIOMETRIC_OPERATION_FAILED",
                  "The biometric signing operation failed.",
                  error,
                )
              }
            }

            override fun onAuthenticationError(
              errorCode: Int,
              errString: CharSequence,
            ) {
              val retry = retryOperation
              Log.w(
                TAG,
                "Biometric prompt error=$errorCode retryAvailable=${retry != null}",
              )
              if (shouldRetryBiometricPrompt(errorCode, retry != null)) {
                val retryFactory = retry ?: run {
                  promise.reject(
                    "BIOMETRIC_OPERATION_FAILED",
                    "The biometric operation could not be restarted.",
                  )
                  return
                }
                val retryPosted = activity.window.decorView.postDelayed({
                  try {
                    Log.i(TAG, "Restarting biometric prompt after transient error")
                    authenticateAndSign(
                      activity,
                      retryFactory(),
                      title,
                      promise,
                      onSigned = onSigned,
                    )
                  } catch (error: DeviceKeyException) {
                    promise.reject(error.code, error.message, error)
                  } catch (error: Exception) {
                    promise.reject(
                      "BIOMETRIC_OPERATION_FAILED",
                      "The biometric operation could not be restarted.",
                      error,
                    )
                  }
                }, biometricPromptRetryDelayMillis(errorCode))
                if (!retryPosted) {
                  promise.reject(
                    "BIOMETRIC_TEMPORARILY_UNAVAILABLE",
                    "Biometric hardware is temporarily unavailable.",
                  )
                }
                return
              }

              val code = when (errorCode) {
                BiometricPrompt.ERROR_USER_CANCELED,
                BiometricPrompt.ERROR_NEGATIVE_BUTTON -> "BIOMETRIC_AUTHENTICATION_CANCELLED"
                BiometricPrompt.ERROR_CANCELED,
                BiometricPrompt.ERROR_LOCKOUT,
                BiometricPrompt.ERROR_LOCKOUT_PERMANENT,
                BiometricPrompt.ERROR_HW_UNAVAILABLE,
                BiometricPrompt.ERROR_UNABLE_TO_PROCESS -> "BIOMETRIC_TEMPORARILY_UNAVAILABLE"
                else -> "BIOMETRIC_OPERATION_FAILED"
              }
              promise.reject(code, "Biometric authorization was not completed.")
            }
          },
        )
        val promptInfo = BiometricPrompt.PromptInfo.Builder()
          .setTitle(title)
          .setAllowedAuthenticators(BIOMETRIC_STRONG)
          .setNegativeButtonText("Cancel")
          .build()
        prompt.authenticate(
          promptInfo,
          BiometricPrompt.CryptoObject(operation.signature),
        )
        Log.i(TAG, "Biometric prompt started: $title")
      } catch (error: IllegalStateException) {
        Log.e(TAG, "Biometric prompt launch failed: ${error.message}", error)
        if (
          !schedulePromptLaunchRetry(
            activity,
            title,
            promise,
            retryOperation,
            launchRetryAvailable,
            onSigned,
          )
        ) {
          promise.reject(
            "BIOMETRIC_OPERATION_FAILED",
            "The biometric prompt could not be started.",
            error,
          )
        }
      } catch (error: Exception) {
        Log.e(
          TAG,
          "Biometric prompt launch failed: ${error.javaClass.simpleName}",
          error,
        )
        promise.reject(
          "BIOMETRIC_OPERATION_FAILED",
          "The biometric prompt could not be started.",
          error,
        )
      }
    }
  }

  private fun schedulePromptLaunchRetry(
    activity: FragmentActivity,
    title: String,
    promise: Promise,
    retryOperation: (() -> BiometricSigningOperation)?,
    retryAvailable: Boolean,
    onSigned: (ByteArray) -> Unit,
  ): Boolean {
    if (!retryAvailable || retryOperation == null) return false

    return activity.window.decorView.postDelayed({
      try {
        authenticateAndSign(
          activity,
          retryOperation(),
          title,
          promise,
          retryOperation = retryOperation,
          launchRetryAvailable = false,
          onSigned = onSigned,
        )
      } catch (error: DeviceKeyException) {
        promise.reject(error.code, error.message, error)
      } catch (error: Exception) {
        promise.reject(
          "BIOMETRIC_OPERATION_FAILED",
          "The biometric signing operation could not be prepared.",
          error,
        )
      }
    }, 500L)
  }

  @ReactMethod
  fun activateDeviceKey(challengeId: String, studentId: String, promise: Promise) {
    try {
      BiometricDeviceKeyStore.activateDeviceKey(reactContext, challengeId, studentId)
      promise.resolve(null)
    } catch (error: DeviceKeyException) {
      promise.reject(error.code, error.message, error)
    } catch (error: Exception) {
      promise.reject(
        "KEY_PROMOTION_FAILED",
        "The server-registered device key could not be activated locally.",
        error,
      )
    }
  }

  @ReactMethod
  fun activateRegisteredDeviceKey(
    studentId: String,
    registeredKeyId: String,
    promise: Promise,
  ) {
    try {
      BiometricDeviceKeyStore.activateRegisteredDeviceKey(
        reactContext,
        studentId,
        registeredKeyId,
      )
      promise.resolve(null)
    } catch (error: DeviceKeyException) {
      promise.reject(error.code, error.message, error)
    } catch (error: Exception) {
      promise.reject(
        "KEY_PROMOTION_FAILED",
        "The server-registered key could not be restored locally.",
        error,
      )
    }
  }
}
