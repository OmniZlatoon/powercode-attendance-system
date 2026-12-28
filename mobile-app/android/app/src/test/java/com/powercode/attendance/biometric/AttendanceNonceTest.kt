package com.powercode.attendance.biometric

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.fail
import org.junit.Test

class AttendanceNonceTest {
  private fun assertRejected(value: String) {
    try {
      decodeAttendanceNonce(value)
      fail("Expected $value to be rejected")
    } catch (error: DeviceKeyException) {
      assertEquals("INVALID_SIGNING_PAYLOAD", error.code)
    }
  }

  @Test
  fun decodesA32ByteBase64UrlNonceToItsRawBytes() {
    // 32 bytes 0x00..0x1f, base64url without padding (as Node encodes it).
    val expected = ByteArray(32) { it.toByte() }
    val decoded = decodeAttendanceNonce("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8")

    assertArrayEquals(expected, decoded)
  }

  @Test
  fun decodesUrlSafeCharacters() {
    val decoded = decodeAttendanceNonce("-_-_-_-_-_-_-_-_-_-_-_-_-_-_-_-_-_-_-_-_-_8")

    assertEquals(32, decoded.size)
    assertEquals(0xFB.toByte(), decoded[0])
  }

  @Test
  fun rejectsWrongLengthsPaddingAndNonUrlSafeCharacters() {
    assertRejected("")
    assertRejected("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHg") // 31 bytes
    assertRejected("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=")
    assertRejected("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh+")
    assertRejected("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh/")
  }

  @Test
  fun rejectsNonCanonicalTrailingBits() {
    // "Hh9" differs from canonical "Hh8" only in bits that must be zero.
    assertRejected("AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh9")
  }
}
