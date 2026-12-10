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
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class BiometricDeviceKeyStoreTest {
  @Test
  @Suppress("DEPRECATION")
  fun createsHardwareBackedP256KeyAndReusesItWithoutExportingPrivateKey() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    val registration = BiometricDeviceKeyStore.createOrLoad(context)
    val repeatedRegistration = BiometricDeviceKeyStore.createOrLoad(context)
    val publicKeyBytes = Base64.decode(registration.publicKey, Base64.NO_WRAP)
    val publicKey = KeyFactory.getInstance("EC")
      .generatePublic(X509EncodedKeySpec(publicKeyBytes)) as ECPublicKey

    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val privateKey = keyStore.getKey(BiometricDeviceKeyStore.KEY_ALIAS, null)
    val keyInfo = KeyFactory.getInstance("EC", "AndroidKeyStore")
      .getKeySpec(privateKey, KeyInfo::class.java)

    assertEquals(registration.keyId, repeatedRegistration.keyId)
    assertEquals(registration.publicKey, repeatedRegistration.publicKey)
    assertEquals(256, publicKey.params.curve.field.fieldSize)
    assertEquals(256, keyInfo.keySize)
    assertEquals(KeyProperties.ORIGIN_GENERATED, keyInfo.origin)
    assertEquals(KeyProperties.PURPOSE_SIGN, keyInfo.purposes)
    assertTrue(KeyProperties.DIGEST_SHA256 in keyInfo.digests)
    assertTrue(registration.keyId.matches(Regex("[a-f0-9]{64}")))
    assertTrue(registration.securityLevel == "TEE" || registration.securityLevel == "STRONGBOX")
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
}
