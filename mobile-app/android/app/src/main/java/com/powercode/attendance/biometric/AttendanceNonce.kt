package com.powercode.attendance.biometric

/** Online attendance nonces are exactly 32 random bytes (SRS FR-13). */
internal const val ATTENDANCE_NONCE_BYTES = 32

private const val BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

/**
 * Decodes the server's unpadded base64url nonce into the exact bytes the
 * device key must sign. The API contract requires signing these decoded
 * bytes, not the base64url text. Non-canonical input, padding, and any length
 * other than 32 bytes are rejected. Implemented without java.util.Base64 so it
 * works on API 24-25.
 */
internal fun decodeAttendanceNonce(value: String): ByteArray {
  fun invalid(): Nothing = throw DeviceKeyException(
    "INVALID_SIGNING_PAYLOAD",
    "The attendance challenge is invalid. Scan the QR code again.",
  )

  if (value.length % 4 == 1) invalid()
  val output = ArrayList<Byte>(value.length * 3 / 4)
  var buffer = 0
  var bits = 0
  for (character in value) {
    val index = BASE64URL_ALPHABET.indexOf(character)
    if (index < 0) invalid()
    buffer = (buffer shl 6) or index
    bits += 6
    if (bits >= 8) {
      bits -= 8
      output.add(((buffer shr bits) and 0xFF).toByte())
    }
  }
  // Leftover bits must be zero, otherwise the encoding is not canonical.
  if (bits > 0 && (buffer and ((1 shl bits) - 1)) != 0) invalid()
  if (output.size != ATTENDANCE_NONCE_BYTES) invalid()
  return output.toByteArray()
}
