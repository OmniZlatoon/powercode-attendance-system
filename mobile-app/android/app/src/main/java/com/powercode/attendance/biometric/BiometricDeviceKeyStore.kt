package com.powercode.attendance.biometric

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.core.hardware.fingerprint.FingerprintManagerCompat
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec

internal enum class BiometricModalityPolicy {
  FINGERPRINT_ONLY,
  STRONG_BIOMETRIC,
}

internal data class AndroidBiometricKeyPolicy(
  val modality: BiometricModalityPolicy,
  val usesAuthenticationParameters: Boolean,
  val authenticationValidityDurationSeconds: Int,
)

internal fun androidBiometricKeyPolicyFor(apiLevel: Int): AndroidBiometricKeyPolicy =
  when {
    apiLevel <= Build.VERSION_CODES.P ->
      AndroidBiometricKeyPolicy(BiometricModalityPolicy.FINGERPRINT_ONLY, false, -1)
    apiLevel < Build.VERSION_CODES.R ->
      AndroidBiometricKeyPolicy(BiometricModalityPolicy.STRONG_BIOMETRIC, false, -1)
    else ->
      AndroidBiometricKeyPolicy(BiometricModalityPolicy.STRONG_BIOMETRIC, true, 0)
  }

internal fun biometricAvailabilityResult(
  context: Context,
  apiLevel: Int = Build.VERSION.SDK_INT,
): Int =
  when (androidBiometricKeyPolicyFor(apiLevel).modality) {
    BiometricModalityPolicy.FINGERPRINT_ONLY -> fingerprintAvailabilityResult(context)
    BiometricModalityPolicy.STRONG_BIOMETRIC ->
      BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG)
  }

@Suppress("DEPRECATION")
private fun fingerprintAvailabilityResult(context: Context): Int {
  val fingerprintManager = FingerprintManagerCompat.from(context)

  return when {
    !fingerprintManager.isHardwareDetected ->
      BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE
    !fingerprintManager.hasEnrolledFingerprints() ->
      BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED
    else -> BiometricManager.BIOMETRIC_SUCCESS
  }
}

internal data class DeviceKeyRegistration(
  val keyId: String,
  val publicKey: String,
  val securityLevel: String,
)

internal class DeviceKeyException(
  val code: String,
  message: String,
  cause: Throwable? = null,
) : Exception(message, cause)

internal object BiometricDeviceKeyStore {
  internal const val KEY_ALIAS = "powercode.attendance.device-signing.p256.v1"

  @Synchronized
  fun createOrLoad(context: Context): DeviceKeyRegistration {
    val availability = try {
      biometricAvailabilityResult(context)
    } catch (error: Exception) {
      throw DeviceKeyException(
        "BIOMETRIC_CHECK_FAILED",
        "Strong biometric availability could not be checked.",
        error,
      )
    }
    if (availability != BiometricManager.BIOMETRIC_SUCCESS) {
      throw DeviceKeyException(
        biometricAvailabilityError(availability),
        "A strong enrolled biometric is required to register this device.",
      )
    }

    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val keyPair = if (keyStore.containsAlias(KEY_ALIAS)) {
      loadExistingKeyPair(keyStore)
    } else {
      generateKeyPair()
    }

    return registrationFor(keyPair)
  }

  private fun loadExistingKeyPair(keyStore: KeyStore): KeyPair {
    val certificate = keyStore.getCertificate(KEY_ALIAS)
      ?: throw DeviceKeyException(
        "KEY_INVALIDATED",
        "The existing device key is unavailable; verified re-enrolment is required.",
      )
    val privateKey = try {
      keyStore.getKey(KEY_ALIAS, null) as? PrivateKey
    } catch (error: java.security.UnrecoverableKeyException) {
      throw DeviceKeyException(
        "KEY_INVALIDATED",
        "The existing device key is unavailable; verified re-enrolment is required.",
        error,
      )
    } ?: throw DeviceKeyException(
      "KEY_INVALIDATED",
      "The existing device key is unavailable; verified re-enrolment is required.",
    )

    return KeyPair(certificate.publicKey, privateKey)
  }

  private fun generateKeyPair(): KeyPair {
    try {
      val spec = KeyGenParameterSpec.Builder(
        KEY_ALIAS,
        KeyProperties.PURPOSE_SIGN,
      )
        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
        .setKeySize(256)
        .setDigests(KeyProperties.DIGEST_SHA256)
        .setUserAuthenticationRequired(true)
        .setInvalidatedByBiometricEnrollment(true)
        .apply {
          val policy = androidBiometricKeyPolicyFor(Build.VERSION.SDK_INT)
          if (policy.usesAuthenticationParameters) {
            setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
          } else {
            @Suppress("DEPRECATION")
            setUserAuthenticationValidityDurationSeconds(
              policy.authenticationValidityDurationSeconds,
            )
          }
        }
        .build()

      return KeyPairGenerator.getInstance("EC", "AndroidKeyStore").run {
        initialize(spec)
        generateKeyPair()
      }
    } catch (error: Exception) {
      throw DeviceKeyException(
        "KEY_GENERATION_FAILED",
        "The hardware-backed biometric device key could not be generated.",
        error,
      )
    }
  }

  private fun registrationFor(keyPair: KeyPair): DeviceKeyRegistration {
    val publicKey = keyPair.public as? ECPublicKey
      ?: throw DeviceKeyException("INVALID_KEY", "The generated key is not an EC public key.")
    if (publicKey.params.curve.field.fieldSize != 256) {
      throw DeviceKeyException("INVALID_KEY", "The generated key is not a P-256 key.")
    }

    val privateKey = keyPair.private
      ?: throw DeviceKeyException("INVALID_KEY", "The private key reference is unavailable.")
    val keyInfo = try {
      KeyFactory.getInstance(privateKey.algorithm, "AndroidKeyStore")
        .getKeySpec(privateKey, KeyInfo::class.java)
    } catch (error: Exception) {
      throw DeviceKeyException(
        "KEY_SECURITY_CHECK_FAILED",
        "The device key security level could not be verified.",
        error,
      )
    }
    if (keyInfo.keySize != 256 ||
      keyInfo.origin != KeyProperties.ORIGIN_GENERATED ||
      keyInfo.purposes != KeyProperties.PURPOSE_SIGN ||
      KeyProperties.DIGEST_SHA256 !in keyInfo.digests
    ) {
      throw DeviceKeyException(
        "KEY_SECURITY_CHECK_FAILED",
        "The device key does not match the required P-256 signing policy.",
      )
    }
    if (!keyInfo.isUserAuthenticationRequired) {
      throw DeviceKeyException(
        "KEY_SECURITY_CHECK_FAILED",
        "The device key does not require user authentication.",
      )
    }
    val policy = androidBiometricKeyPolicyFor(Build.VERSION.SDK_INT)
    if (keyInfo.userAuthenticationValidityDurationSeconds !=
      policy.authenticationValidityDurationSeconds
    ) {
      throw DeviceKeyException(
        "KEY_SECURITY_CHECK_FAILED",
        "The device key does not require authentication for every use.",
      )
    }
    if (!keyInfo.isInvalidatedByBiometricEnrollment) {
      throw DeviceKeyException(
        "BIOMETRIC_ENROLLMENT_INVALIDATION_UNSUPPORTED",
        "The device key is not invalidated after biometric enrollment changes.",
      )
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
      !keyInfo.isUserAuthenticationRequirementEnforcedBySecureHardware
    ) {
      throw DeviceKeyException(
        "KEY_SECURITY_CHECK_FAILED",
        "Biometric authorization is not enforced by secure hardware.",
      )
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
      keyInfo.userAuthenticationType != KeyProperties.AUTH_BIOMETRIC_STRONG
    ) {
      throw DeviceKeyException(
        "KEY_SECURITY_CHECK_FAILED",
        "The device key permits an authentication method other than strong biometrics.",
      )
    }

    val securityLevel = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      when (keyInfo.securityLevel) {
        KeyProperties.SECURITY_LEVEL_STRONGBOX -> "STRONGBOX"
        KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> "TEE"
        else -> throw DeviceKeyException(
          "HARDWARE_BACKED_KEY_REQUIRED",
          "This device cannot protect the signing key in secure hardware.",
        )
      }
    } else if (keyInfo.isInsideSecureHardware) {
      "TEE"
    } else {
      throw DeviceKeyException(
        "HARDWARE_BACKED_KEY_REQUIRED",
        "This device cannot protect the signing key in secure hardware.",
      )
    }

    val encodedPublicKey = publicKey.encoded
      ?: throw DeviceKeyException("INVALID_KEY", "The public key could not be encoded.")
    val keyId = MessageDigest.getInstance("SHA-256")
      .digest(encodedPublicKey)
      .joinToString("") { byte -> "%02x".format(byte) }

    return DeviceKeyRegistration(
      keyId = keyId,
      publicKey = Base64.encodeToString(encodedPublicKey, Base64.NO_WRAP),
      securityLevel = securityLevel,
    )
  }

  private fun biometricAvailabilityError(result: Int): String =
    when (result) {
      BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE,
      BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED -> "BIOMETRIC_UNSUPPORTED"
      BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "BIOMETRIC_NOT_ENROLLED"
      BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> "BIOMETRIC_TEMPORARILY_UNAVAILABLE"
      else -> "BIOMETRIC_STATUS_UNKNOWN"
    }
}
