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
import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.Signature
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
)

internal data class BiometricSigningOperation(
  val signature: Signature,
  val payload: ByteArray,
  val keyId: String,
)

internal fun deviceEnrollmentTranscript(
  challengeId: String,
  challenge: String,
  keyId: String,
): ByteArray =
  listOf(
    "powercode-attendance:device-enrollment:v1",
    challengeId.lowercase(),
    challenge,
    keyId,
  ).joinToString("\n").toByteArray(StandardCharsets.UTF_8)

internal class DeviceKeyException(
  val code: String,
  message: String,
  cause: Throwable? = null,
) : Exception(message, cause)

internal object BiometricDeviceKeyStore {
  private const val KEY_ALIAS_PREFIX = "powercode.attendance.device-signing.p256.v2."
  private const val LEGACY_KEY_ALIAS = "powercode.attendance.device-signing.p256.v1"
  private const val PREFERENCES_NAME = "biometric_device_keys"
  private const val ACTIVE_KEY_ALIAS_PREFERENCE_PREFIX = "active_key_alias:"

  @Synchronized
  fun createOrLoad(
    context: Context,
    challengeId: String,
    challenge: String,
  ): DeviceKeyRegistration {
    val alias = keyAliasFor(challengeId)
    val challengeBytes = decodeChallenge(challenge)
    val challengeHash = MessageDigest.getInstance("SHA-256")
      .digest(challengeBytes)
      .joinToString("") { byte -> "%02x".format(byte) }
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
    val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
    val keyPair = if (keyStore.containsAlias(alias)) {
      if (preferences.getString(alias, null) != challengeHash) {
        throw DeviceKeyException(
          "KEY_CHALLENGE_MISMATCH",
          "The pending key does not match this server challenge.",
        )
      }
      loadExistingKeyPair(keyStore, alias)
    } else {
      val generated = generateKeyPair(alias)
      if (!preferences.edit().putString(alias, challengeHash).commit()) {
        keyStore.deleteEntry(alias)
        throw DeviceKeyException(
          "KEY_GENERATION_FAILED",
          "The challenge-bound key metadata could not be saved.",
        )
      }
      generated
    }

    return registrationFor(keyPair, keyStore, alias)
  }

  @Synchronized
  fun activateDeviceKey(context: Context, challengeId: String, studentId: String) {
    val alias = keyAliasFor(challengeId)
    val activeAliasPreference = activeAliasPreferenceFor(studentId)
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
    if (!keyStore.containsAlias(alias) || preferences.getString(alias, null) == null) {
      throw DeviceKeyException(
        "KEY_PROMOTION_FAILED",
        "The server-registered pending key could not be found.",
      )
    }
    if (!preferences.edit().putString(activeAliasPreference, alias).commit()) {
      throw DeviceKeyException(
        "KEY_PROMOTION_FAILED",
        "The server-registered key could not be activated locally.",
      )
    }
  }

  @Synchronized
  fun activateRegisteredDeviceKey(
    context: Context,
    studentId: String,
    registeredKeyId: String,
  ) {
    if (!Regex("^[a-f0-9]{64}$").matches(registeredKeyId)) {
      throw DeviceKeyException(
        "KEY_NOT_AVAILABLE",
        "The registered biometric key identifier is invalid.",
      )
    }

    val activeAliasPreference = activeAliasPreferenceFor(studentId)
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
    val registeredAlias = locallyStoredDeviceKeyAliases(keyStore).firstOrNull { alias ->
      val publicKey = keyStore.getCertificate(alias)?.publicKey
      publicKey != null &&
        MessageDigest.getInstance("SHA-256")
          .digest(publicKey.encoded)
          .joinToString("") { byte -> "%02x".format(byte) } == registeredKeyId
    } ?: throw DeviceKeyException(
      "KEY_NOT_AVAILABLE",
      "No local key matches the server-registered biometric device.",
    )

    val certificate = keyStore.getCertificate(registeredAlias)
      ?: throw DeviceKeyException(
        "KEY_INVALIDATED",
        "The server-registered biometric key is unavailable.",
      )
    val privateKey = keyStore.getKey(registeredAlias, null) as? PrivateKey
      ?: throw DeviceKeyException(
        "KEY_INVALIDATED",
        "The server-registered biometric key is unavailable.",
      )
    val registration = registrationFor(
      KeyPair(certificate.publicKey, privateKey),
      keyStore,
      registeredAlias,
    )
    if (registration.keyId != registeredKeyId) {
      throw DeviceKeyException(
        "KEY_SECURITY_CHECK_FAILED",
        "The local key does not match the server-registered device.",
      )
    }
    if (preferences.getString(activeAliasPreference, null) == registeredAlias) {
      return
    }
    if (!preferences.edit().putString(activeAliasPreference, registeredAlias).commit()) {
      throw DeviceKeyException(
        "KEY_PROMOTION_FAILED",
        "The verified server-registered key could not be activated locally.",
      )
    }
  }

  @Synchronized
  fun prepareEnrollmentProof(
    context: Context,
    challengeId: String,
    challenge: String,
  ): Pair<DeviceKeyRegistration, BiometricSigningOperation> {
    val registration = createOrLoad(context, challengeId, challenge)
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val alias = keyAliasFor(challengeId)
    val privateKey = keyStore.getKey(alias, null) as? PrivateKey
      ?: throw DeviceKeyException(
        "KEY_INVALIDATED",
        "The pending biometric signing key is unavailable.",
      )
    val signature = try {
      Signature.getInstance("SHA256withECDSA").apply {
        initSign(privateKey)
      }
    } catch (error: Exception) {
      throw DeviceKeyException(
        "BIOMETRIC_OPERATION_FAILED",
        "The enrollment proof could not be prepared.",
        error,
      )
    }
    return registration to BiometricSigningOperation(
      signature,
      deviceEnrollmentTranscript(challengeId, challenge, registration.keyId),
      registration.keyId,
    )
  }

  fun prepareActiveSignature(
    context: Context,
    studentId: String,
    message: String,
  ): BiometricSigningOperation =
    prepareActiveSignature(context, studentId, message.toByteArray(StandardCharsets.UTF_8))

  @Synchronized
  fun prepareActiveSignature(
    context: Context,
    studentId: String,
    payload: ByteArray,
  ): BiometricSigningOperation {
    if (payload.isEmpty() || payload.size > 65_536) {
      throw DeviceKeyException(
        "INVALID_SIGNING_PAYLOAD",
        "The biometric signing payload is invalid.",
      )
    }
    val activeAliasPreference = activeAliasPreferenceFor(studentId)
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
    val alias = preferences.getString(activeAliasPreference, null)
      ?.takeIf(keyStore::containsAlias)
      ?: locallyStoredDeviceKeyAliases(keyStore).singleOrNull()
      ?: throw DeviceKeyException(
        "KEY_NOT_AVAILABLE",
        "The local biometric key cannot be matched unambiguously. Sign in with your password to restore the device key.",
      )
    val certificate = keyStore.getCertificate(alias)
      ?: throw DeviceKeyException(
        "KEY_INVALIDATED",
        "The active biometric signing key is unavailable.",
      )
    val privateKey = keyStore.getKey(alias, null) as? PrivateKey
      ?: throw DeviceKeyException(
        "KEY_INVALIDATED",
        "The active biometric signing key is unavailable.",
      )
    val registration = registrationFor(
      KeyPair(certificate.publicKey, privateKey),
      keyStore,
      alias,
    )
    return try {
      BiometricSigningOperation(
        Signature.getInstance("SHA256withECDSA").apply {
          initSign(privateKey)
        },
        payload.copyOf(),
        registration.keyId,
      )
    } catch (error: Exception) {
      throw DeviceKeyException(
        "BIOMETRIC_OPERATION_FAILED",
        "The biometric signing operation could not be prepared.",
        error,
      )
    }
  }

  internal fun activeAliasPreferenceFor(studentId: String): String {
    if (!Regex("^[A-Za-z0-9-]{1,30}$").matches(studentId)) {
      throw DeviceKeyException(
        "KEY_PROMOTION_FAILED",
        "The student identifier is invalid for key activation.",
      )
    }
    return ACTIVE_KEY_ALIAS_PREFERENCE_PREFIX + studentId
  }

  internal fun keyAliasFor(challengeId: String): String {
    if (
      !Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", RegexOption.IGNORE_CASE)
        .matches(challengeId)
    ) {
      throw DeviceKeyException("CHALLENGE_INVALID", "The server challenge ID is invalid.")
    }
    return KEY_ALIAS_PREFIX + challengeId.replace("-", "").lowercase()
  }

  private fun locallyStoredDeviceKeyAliases(
    keyStore: KeyStore,
  ): List<String> {
    val aliases = mutableListOf<String>()
    val aliasEnumeration = keyStore.aliases()
    while (aliasEnumeration.hasMoreElements()) {
      val alias = aliasEnumeration.nextElement()
      if (alias == LEGACY_KEY_ALIAS || alias.startsWith(KEY_ALIAS_PREFIX)) {
        aliases.add(alias)
      }
    }
    return aliases
  }

  private fun decodeChallenge(challenge: String): ByteArray {
    val decoded = try {
      Base64.decode(
        challenge,
        Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP,
      )
    } catch (error: IllegalArgumentException) {
      throw DeviceKeyException(
        "CHALLENGE_INVALID",
        "The server enrollment challenge is invalid.",
        error,
      )
    }
    if (
      decoded.size != 32 ||
      Base64.encodeToString(
        decoded,
        Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP,
      ) != challenge
    ) {
      throw DeviceKeyException(
        "CHALLENGE_INVALID",
        "The server enrollment challenge is invalid.",
      )
    }
    return decoded
  }

  private fun loadExistingKeyPair(keyStore: KeyStore, alias: String): KeyPair {
    val certificate = keyStore.getCertificate(alias)
      ?: throw DeviceKeyException(
        "KEY_INVALIDATED",
        "The existing device key is unavailable; verified re-enrolment is required.",
      )
    val privateKey = try {
      keyStore.getKey(alias, null) as? PrivateKey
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

  private fun generateKeyPair(alias: String): KeyPair {
    try {
      val spec = KeyGenParameterSpec.Builder(
        alias,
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

  private fun registrationFor(
    keyPair: KeyPair,
    keyStore: KeyStore,
    alias: String,
  ): DeviceKeyRegistration {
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

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      when (keyInfo.securityLevel) {
        KeyProperties.SECURITY_LEVEL_STRONGBOX,
        KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> Unit
        else -> throw DeviceKeyException(
          "HARDWARE_BACKED_KEY_REQUIRED",
          "This device cannot protect the signing key in secure hardware.",
        )
      }
    } else if (keyInfo.isInsideSecureHardware) {
      Unit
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
