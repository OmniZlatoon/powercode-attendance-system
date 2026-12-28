import CryptoKit
import LocalAuthentication
import React
import Security

@objc(BiometricAttendance)
class BiometricAttendance: NSObject {
  private static let keyTag = Data("com.powercode.attendance.device-signing.p256.v1".utf8)
  private static let metadataService = "com.powercode.attendance.device-signing"
  private static let metadataAccount = "p256-public-key-v1"
  private static let subjectPublicKeyInfoPrefix = Data([
    0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d,
    0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01,
    0x07, 0x03, 0x42, 0x00,
  ])
  private static let registrationLock = NSLock()

  @objc
  static func requiresMainQueueSetup() -> Bool {
    false
  }

  @objc
  func checkAvailability(
    _ resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    let context = LAContext()
    var evaluationError: NSError?
    let available = context.canEvaluatePolicy(
      .deviceOwnerAuthenticationWithBiometrics,
      error: &evaluationError
    )

    let reason: String
    if available {
      reason = "available"
    } else if let error = evaluationError as? LAError {
      switch error.code {
      case .biometryNotAvailable:
        reason = "unsupported"
      case .biometryNotEnrolled:
        reason = "not_enrolled"
      case .biometryLockout:
        reason = "temporarily_unavailable"
      case .passcodeNotSet:
        reason = "passcode_not_set"
      default:
        reason = "unknown"
      }
    } else {
      reason = "unknown"
    }

    resolve([
      "available": available,
      "reason": reason,
    ])
  }

  @objc
  func registerDevice(
    _ challengeId: String,
    challenge: String,
    resolve resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    let context = LAContext()
    let reason = "Confirm your biometric to register this device."
    var evaluationError: NSError?
    guard context.canEvaluatePolicy(
      .deviceOwnerAuthenticationWithBiometrics,
      error: &evaluationError
    ) else {
      let error = evaluationError ?? NSError(
        domain: "BiometricAttendance",
        code: LAError.biometryNotAvailable.rawValue
      )
      reject(
        Self.biometricErrorCode(error),
        "An enrolled biometric is required to register this device.",
        error
      )
      return
    }

    context.evaluatePolicy(
      .deviceOwnerAuthenticationWithBiometrics,
      localizedReason: reason
    ) { success, authenticationError in
      guard success else {
        let error = authenticationError as NSError?
        reject(
          error.map(Self.biometricErrorCode) ?? "BIOMETRIC_OPERATION_FAILED",
          "Biometric authorization was not completed.",
          error
        )
        return
      }

      Self.registrationLock.lock()
      defer { Self.registrationLock.unlock() }
      do {
        let privateKey: SecKey
        if let existing = try Self.existingKey(context: context) {
          privateKey = existing
        } else {
          guard try Self.storedPublicKey() == nil else {
            throw Self.nativeError(
              code: "KEY_INVALIDATED",
              message: "The existing Secure Enclave key is unavailable; verified re-enrolment is required."
            )
          }
          _ = try Self.createKey()
          guard let enrolledKey = try Self.existingKey(context: context) else {
            throw Self.nativeError(
              code: "KEY_GENERATION_FAILED",
              message: "The new Secure Enclave key could not be reopened."
            )
          }
          privateKey = enrolledKey
        }

        let registration = try Self.registration(for: privateKey)
        if let storedPublicKey = try Self.storedPublicKey(),
           storedPublicKey != registration.publicKeyData {
          throw Self.nativeError(
            code: "KEY_METADATA_MISMATCH",
            message: "The stored Secure Enclave key does not match its public-key metadata."
          )
        }
        try Self.storePublicKeyIfNeeded(registration.publicKeyData)
        guard let keyId = registration.metadata["keyId"] else {
          throw Self.nativeError(
            code: "INVALID_KEY",
            message: "The device key identifier is unavailable."
          )
        }
        let transcript = Self.deviceEnrollmentTranscript(
          challengeId: challengeId,
          challenge: challenge,
          keyId: keyId
        )
        var signingError: Unmanaged<CFError>?
        guard let signature = SecKeyCreateSignature(
          privateKey,
          .ecdsaSignatureMessageX962SHA256,
          transcript as CFData,
          &signingError
        ) as Data? else {
          let error = signingError?.takeRetainedValue() as Error?
          throw Self.nativeError(
            code: "BIOMETRIC_OPERATION_FAILED",
            message: "The enrollment proof could not be signed.",
            underlying: error
          )
        }
        var response = registration.metadata
        response["proofSignature"] = signature.base64EncodedString()
        resolve(response)
      } catch let error as NSError {
        reject(
          error.userInfo["nativeCode"] as? String ?? "KEY_GENERATION_FAILED",
          error.localizedDescription,
          error
        )
      }
    }
  }

  @objc
  func signAttendance(
    _ message: String,
    studentId: String,
    resolve resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    signWithBiometrics(
      Data(message.utf8),
      reason: "Confirm your biometric to sign attendance.",
      missingKeyCode: "KEY_INVALIDATED",
      includeKeyId: false,
      resolve: resolve,
      reject: reject
    )
  }

  /// Signs an online attendance challenge. The base64url nonce is decoded on
  /// the device and its exact 32 bytes are signed, as the API contract requires.
  @objc
  func signAttendanceNonce(
    _ nonce: String,
    studentId: String,
    resolve resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    guard let payload = Self.decodeAttendanceNonce(nonce) else {
      reject(
        "INVALID_SIGNING_PAYLOAD",
        "The attendance challenge is invalid. Scan the QR code again.",
        nil
      )
      return
    }
    signWithBiometrics(
      payload,
      reason: "Confirm your biometric to check in.",
      missingKeyCode: "KEY_INVALIDATED",
      includeKeyId: false,
      resolve: resolve,
      reject: reject
    )
  }

  /// Strict unpadded base64url decoding of a 32-byte nonce. Rejects padding,
  /// standard-base64 characters, non-canonical encodings, and other lengths.
  static func decodeAttendanceNonce(_ value: String) -> Data? {
    guard value.count == 43,
          value.unicodeScalars.allSatisfy({
            CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")
              .contains($0)
          }) else {
      return nil
    }
    let standard = value
      .replacingOccurrences(of: "-", with: "+")
      .replacingOccurrences(of: "_", with: "/") + "="
    guard let data = Data(base64Encoded: standard), data.count == 32 else {
      return nil
    }
    let canonical = data.base64EncodedString()
      .replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
    return canonical == value ? data : nil
  }

  @objc
  func signBiometricLogin(
    _ message: String,
    studentId: String,
    resolve resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    signWithBiometrics(
      Data(message.utf8),
      reason: "Confirm your biometric to sign in.",
      missingKeyCode: "KEY_NOT_AVAILABLE",
      includeKeyId: true,
      resolve: resolve,
      reject: reject
    )
  }

  private func signWithBiometrics(
    _ payload: Data,
    reason: String,
    missingKeyCode: String,
    includeKeyId: Bool,
    resolve: RCTPromiseResolveBlock,
    reject: RCTPromiseRejectBlock
  ) {
    guard !payload.isEmpty, payload.count <= 65_536 else {
      reject("INVALID_SIGNING_PAYLOAD", "The biometric signing payload is invalid.", nil)
      return
    }
    let context = LAContext()
    context.evaluatePolicy(
      .deviceOwnerAuthenticationWithBiometrics,
      localizedReason: reason
    ) { success, authenticationError in
      guard success else {
        let error = authenticationError as NSError?
        reject(
          error.map(Self.biometricErrorCode) ?? "BIOMETRIC_OPERATION_FAILED",
          "Biometric authorization was not completed.",
          error
        )
        return
      }

      Self.registrationLock.lock()
      defer { Self.registrationLock.unlock() }
      do {
        guard let privateKey = try Self.existingKey(context: context) else {
          throw Self.nativeError(
            code: missingKeyCode,
            message: "The active biometric signing key is unavailable."
          )
        }
        var signingError: Unmanaged<CFError>?
        guard let signature = SecKeyCreateSignature(
          privateKey,
          .ecdsaSignatureMessageX962SHA256,
          payload as CFData,
          &signingError
        ) as Data? else {
          let error = signingError?.takeRetainedValue() as Error?
          throw Self.nativeError(
            code: "BIOMETRIC_OPERATION_FAILED",
            message: "The attendance proof could not be signed.",
            underlying: error
          )
        }
        var result = ["signature": signature.base64EncodedString()]
        if includeKeyId {
          let registration = try Self.registration(for: privateKey)
          guard let keyId = registration.metadata["keyId"] else {
            throw Self.nativeError(
              code: "INVALID_KEY",
              message: "The device key identifier is unavailable."
            )
          }
          result["keyId"] = keyId
        }
        resolve(result)
      } catch let error as NSError {
        reject(
          error.userInfo["nativeCode"] as? String ?? "BIOMETRIC_OPERATION_FAILED",
          error.localizedDescription,
          error
        )
      }
    }
  }

  private static func existingKey(context: LAContext? = nil) throws -> SecKey? {
    var query: [String: Any] = [
      kSecClass as String: kSecClassKey,
      kSecAttrApplicationTag as String: keyTag,
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,
      kSecReturnRef as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne,
    ]
    if let context {
      query[kSecUseAuthenticationContext as String] = context
    }

    var item: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &item)
    if status == errSecItemNotFound {
      return nil
    }
    guard status == errSecSuccess, let item else {
      throw nativeError(
        code: status == errSecInteractionNotAllowed ? "KEY_INVALIDATED" : "KEYCHAIN_READ_FAILED",
        message: "The existing Secure Enclave key could not be accessed.",
        underlying: keychainError(status)
      )
    }
    guard CFGetTypeID(item) == SecKeyGetTypeID() else {
      throw nativeError(
        code: "KEYCHAIN_READ_FAILED",
        message: "The keychain returned an unexpected item type."
      )
    }
    return item as! SecKey
  }

  private static func createKey() throws -> SecKey {
    var accessControlError: Unmanaged<CFError>?
    guard let accessControl = SecAccessControlCreateWithFlags(
      kCFAllocatorDefault,
      kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
      [.privateKeyUsage, .biometryCurrentSet],
      &accessControlError
    ) else {
      let error = accessControlError?.takeRetainedValue() as Error?
      throw nativeError(
        code: "KEY_ACCESS_CONTROL_FAILED",
        message: "Biometric-only key access control could not be created.",
        underlying: error
      )
    }

    let attributes: [String: Any] = [
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrKeySizeInBits as String: 256,
      kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,
      kSecPrivateKeyAttrs as String: [
        kSecAttrIsPermanent as String: true,
        kSecAttrApplicationTag as String: keyTag,
        kSecAttrAccessControl as String: accessControl,
      ],
    ]

    var creationError: Unmanaged<CFError>?
    guard let privateKey = SecKeyCreateRandomKey(
      attributes as CFDictionary,
      &creationError
    ) else {
      let error = creationError?.takeRetainedValue() as Error?
      throw nativeError(
        code: "KEY_GENERATION_FAILED",
        message: "The Secure Enclave biometric key could not be generated.",
        underlying: error
      )
    }
    return privateKey
  }

  private static func registration(
    for privateKey: SecKey
  ) throws -> (metadata: [String: String], publicKeyData: Data) {
    let attributes = SecKeyCopyAttributes(privateKey) as? [String: Any]
    guard attributes?[kSecAttrKeyType as String] as? String == (kSecAttrKeyTypeECSECPrimeRandom as String),
          attributes?[kSecAttrKeySizeInBits as String] as? Int == 256,
          let publicKey = SecKeyCopyPublicKey(privateKey) else {
      throw nativeError(
        code: "INVALID_KEY",
        message: "The stored device key is not a P-256 key."
      )
    }

    var exportError: Unmanaged<CFError>?
    guard let point = SecKeyCopyExternalRepresentation(
      publicKey,
      &exportError
    ) as Data?,
          point.count == 65,
          point.first == 0x04 else {
      let error = exportError?.takeRetainedValue() as Error?
      throw nativeError(
        code: "PUBLIC_KEY_EXPORT_FAILED",
        message: "The public key could not be encoded.",
        underlying: error
      )
    }

    var subjectPublicKeyInfo = subjectPublicKeyInfoPrefix
    subjectPublicKeyInfo.append(point)
    let keyId = SHA256.hash(data: subjectPublicKeyInfo)
      .map { String(format: "%02x", $0) }
      .joined()

    return (
      metadata: [
        "algorithm": "ECDSA_P256",
        "keyId": keyId,
        "publicKey": subjectPublicKeyInfo.base64EncodedString(),
        "publicKeyFormat": "SPKI_DER_BASE64",
      ],
      publicKeyData: subjectPublicKeyInfo
    )
  }

  private static func deviceEnrollmentTranscript(
    challengeId: String,
    challenge: String,
    keyId: String
  ) -> Data {
    let transcript = [
      "powercode-attendance:device-enrollment:v1",
      challengeId.lowercased(),
      challenge,
      keyId,
    ]
    .joined(separator: "\n")
    return Data(transcript.utf8)
  }

  private static func storedPublicKey() throws -> Data? {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: metadataService,
      kSecAttrAccount as String: metadataAccount,
      kSecReturnData as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne,
    ]

    var item: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &item)
    if status == errSecItemNotFound {
      return nil
    }
    guard status == errSecSuccess, let publicKeyData = item as? Data else {
      throw nativeError(
        code: "KEY_METADATA_READ_FAILED",
        message: "The existing device-key metadata could not be accessed.",
        underlying: keychainError(status)
      )
    }
    return publicKeyData
  }

  private static func storePublicKeyIfNeeded(_ publicKeyData: Data) throws {
    if let storedPublicKey = try storedPublicKey() {
      guard storedPublicKey == publicKeyData else {
        throw nativeError(
          code: "KEY_METADATA_MISMATCH",
          message: "The stored Secure Enclave key does not match its public-key metadata."
        )
      }
      return
    }

    let attributes: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: metadataService,
      kSecAttrAccount as String: metadataAccount,
      kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
      kSecValueData as String: publicKeyData,
    ]
    let status = SecItemAdd(attributes as CFDictionary, nil)
    guard status == errSecSuccess else {
      throw nativeError(
        code: "KEY_METADATA_WRITE_FAILED",
        message: "The device-key public metadata could not be stored.",
        underlying: keychainError(status)
      )
    }
  }

  private static func biometricErrorCode(_ error: NSError) -> String {
    guard error.domain == LAError.errorDomain,
          let code = LAError.Code(rawValue: error.code) else {
      return "BIOMETRIC_STATUS_UNKNOWN"
    }
    switch code {
    case .biometryNotAvailable:
      return "BIOMETRIC_UNSUPPORTED"
    case .biometryNotEnrolled:
      return "BIOMETRIC_NOT_ENROLLED"
    case .biometryLockout:
      return "BIOMETRIC_TEMPORARILY_UNAVAILABLE"
    default:
      return "BIOMETRIC_STATUS_UNKNOWN"
    }
  }

  private static func keychainError(_ status: OSStatus) -> NSError {
    NSError(domain: NSOSStatusErrorDomain, code: Int(status))
  }

  private static func nativeError(
    code: String,
    message: String,
    underlying: Error? = nil
  ) -> NSError {
    var userInfo: [String: Any] = [
      NSLocalizedDescriptionKey: message,
      "nativeCode": code,
    ]
    if let underlying {
      userInfo[NSUnderlyingErrorKey] = underlying
    }
    return NSError(domain: "BiometricAttendance", code: 1, userInfo: userInfo)
  }
}
