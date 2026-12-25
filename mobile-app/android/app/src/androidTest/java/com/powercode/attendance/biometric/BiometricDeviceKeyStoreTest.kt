package com.powercode.attendance.biometric

import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.security.KeyFactory
import java.security.KeyStore
import java.security.interfaces.ECPublicKey
import java.security.spec.X509EncodedKeySpec
import java.util.UUID
import org.junit.After
import org.junit.Before
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

private const val TEST_STUDENT_ID = "TEST-DEVICE-KEY"

@RunWith(AndroidJUnit4::class)
class BiometricDeviceKeyStoreTest {
  private val challengeIds = mutableSetOf<String>()
  private val activeStudentIds = mutableSetOf<String>()

  @Before
  fun removePreviousTestFixture() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val preferences = context.getSharedPreferences(
      "biometric_device_keys",
      android.content.Context.MODE_PRIVATE,
    )
    val previousAlias = BiometricDeviceKeyStore.keyAliasFor(
      "c3c6b96f-1969-4dfb-90cc-dedbe185ff56",
    )
    keyStore.deleteEntry(previousAlias)
    assertTrue(
      preferences.edit()
        .remove(previousAlias)
        .remove(BiometricDeviceKeyStore.activeAliasPreferenceFor(TEST_STUDENT_ID))
        .commit(),
    )
  }

  @After
  fun cleanTestKeys() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val preferences = context.getSharedPreferences(
      "biometric_device_keys",
      android.content.Context.MODE_PRIVATE,
    )
    val editor = preferences.edit()
    challengeIds.forEach { challengeId ->
      val alias = BiometricDeviceKeyStore.keyAliasFor(challengeId)
      keyStore.deleteEntry(alias)
      editor.remove(alias)
    }
    activeStudentIds.forEach { studentId ->
      editor.remove(BiometricDeviceKeyStore.activeAliasPreferenceFor(studentId))
    }
    assertTrue(editor.commit())
  }

  @Test
  @Suppress("DEPRECATION")
  fun createsHardwareBackedP256KeyAndReusesItWithoutExportingPrivateKey() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val challengeId = "c3c6b96f-1969-4dfb-90cc-dedbe185ff56"
    val studentId = TEST_STUDENT_ID
    challengeIds.add(challengeId)
    activeStudentIds.add(studentId)
    val challenge = ByteArray(32) { it.toByte() }
    val encodedChallenge = Base64.encodeToString(
      challenge,
      Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP,
    )
    val registration = BiometricDeviceKeyStore.createOrLoad(
      context,
      challengeId,
      encodedChallenge,
    )
    val repeatedRegistration = BiometricDeviceKeyStore.createOrLoad(
      context,
      challengeId,
      encodedChallenge,
    )
    val publicKeyBytes = Base64.decode(registration.publicKey, Base64.NO_WRAP)
    val publicKey = KeyFactory.getInstance("EC")
      .generatePublic(X509EncodedKeySpec(publicKeyBytes)) as ECPublicKey

    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val alias = BiometricDeviceKeyStore.keyAliasFor(challengeId)
    val privateKey = keyStore.getKey(alias, null)
    val keyInfo = KeyFactory.getInstance("EC", "AndroidKeyStore")
      .getKeySpec(privateKey, KeyInfo::class.java)
    BiometricDeviceKeyStore.activateDeviceKey(context, challengeId, studentId)
    val activeAlias = context.getSharedPreferences(
      "biometric_device_keys",
      android.content.Context.MODE_PRIVATE,
    ).getString(
      BiometricDeviceKeyStore.activeAliasPreferenceFor(studentId),
      null,
    )
    val (proofRegistration, proofSignature) =
      BiometricDeviceKeyStore.prepareEnrollmentProof(
        context,
        challengeId,
        encodedChallenge,
      )
    val attendanceSignature = BiometricDeviceKeyStore.prepareActiveSignature(
      context,
      studentId,
      "attendance-transcript",
    )

    assertEquals(registration.keyId, repeatedRegistration.keyId)
    assertEquals(registration.publicKey, repeatedRegistration.publicKey)
    assertEquals(registration.keyId, proofRegistration.keyId)
    assertEquals("SHA256withECDSA", proofSignature.signature.algorithm)
    assertEquals("SHA256withECDSA", attendanceSignature.signature.algorithm)
    assertEquals(
      deviceEnrollmentTranscript(challengeId, encodedChallenge, registration.keyId)
        .decodeToString(),
      proofSignature.payload.decodeToString(),
    )
    assertEquals("attendance-transcript", attendanceSignature.payload.decodeToString())
    assertEquals(alias, activeAlias)
    assertEquals(256, publicKey.params.curve.field.fieldSize)
    assertEquals(256, keyInfo.keySize)
    assertEquals(KeyProperties.ORIGIN_GENERATED, keyInfo.origin)
    assertEquals(KeyProperties.PURPOSE_SIGN, keyInfo.purposes)
    assertTrue(KeyProperties.DIGEST_SHA256 in keyInfo.digests)
    assertTrue(registration.keyId.matches(Regex("[a-f0-9]{64}")))
    assertTrue(keyInfo.isInsideSecureHardware)
    assertTrue(keyInfo.isUserAuthenticationRequired)
    assertEquals(
      androidBiometricKeyPolicyFor(android.os.Build.VERSION.SDK_INT)
        .authenticationValidityDurationSeconds,
      keyInfo.userAuthenticationValidityDurationSeconds,
    )
    assertTrue(keyInfo.isInvalidatedByBiometricEnrollment)
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
      assertTrue(keyInfo.isUserAuthenticationRequirementEnforcedBySecureHardware)
    }
    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
      assertEquals(KeyProperties.AUTH_BIOMETRIC_STRONG, keyInfo.userAuthenticationType)
    }
    assertNull(privateKey.encoded)
  }

  @Test
  fun createsAnIndependentKeyForEachEnrollmentChallenge() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val firstChallengeId = UUID.randomUUID().toString()
    val secondChallengeId = UUID.randomUUID().toString()
    challengeIds.add(firstChallengeId)
    challengeIds.add(secondChallengeId)
    val firstChallenge = ByteArray(32) { 1 }
    val secondChallenge = ByteArray(32) { 2 }
    fun encoded(value: ByteArray) = Base64.encodeToString(
      value,
      Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP,
    )

    val first = BiometricDeviceKeyStore.createOrLoad(
      context,
      firstChallengeId,
      encoded(firstChallenge),
    )
    val second = BiometricDeviceKeyStore.createOrLoad(
      context,
      secondChallengeId,
      encoded(secondChallenge),
    )

    assertNotEquals(first.keyId, second.keyId)
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    assertTrue(keyStore.containsAlias(BiometricDeviceKeyStore.keyAliasFor(firstChallengeId)))
    assertTrue(keyStore.containsAlias(BiometricDeviceKeyStore.keyAliasFor(secondChallengeId)))
  }

  @Test
  fun repairsMissingActiveAliasOnlyWhenTheLocalKeyMatchesTheServerKeyId() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val challengeId = UUID.randomUUID().toString()
    val studentId = "TEST-DEVICE-KEY-RECOVERY"
    challengeIds.add(challengeId)
    activeStudentIds.add(studentId)
    val challenge = ByteArray(32) { 3 }
    val encodedChallenge = Base64.encodeToString(
      challenge,
      Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP,
    )
    val registration = BiometricDeviceKeyStore.createOrLoad(
      context,
      challengeId,
      encodedChallenge,
    )
    val preferences = context.getSharedPreferences(
      "biometric_device_keys",
      android.content.Context.MODE_PRIVATE,
    )
    val activeAliasPreference =
      BiometricDeviceKeyStore.activeAliasPreferenceFor(studentId)
    assertTrue(preferences.edit().remove(activeAliasPreference).commit())

    var mismatchedKeyRejected = false
    try {
      BiometricDeviceKeyStore.activateRegisteredDeviceKey(
        context,
        studentId,
        "b".repeat(64),
      )
    } catch (error: DeviceKeyException) {
      mismatchedKeyRejected = error.code == "KEY_NOT_AVAILABLE"
    }
    assertTrue(mismatchedKeyRejected)
    assertNull(preferences.getString(activeAliasPreference, null))

    BiometricDeviceKeyStore.activateRegisteredDeviceKey(
      context,
      studentId,
      registration.keyId,
    )

    assertEquals(
      BiometricDeviceKeyStore.keyAliasFor(challengeId),
      preferences.getString(activeAliasPreference, null),
    )
  }
}
