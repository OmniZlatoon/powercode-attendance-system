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
    _ resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    Self.registrationLock.lock()
    defer { Self.registrationLock.unlock() }

    do {
      let context = LAContext()
      var evaluationError: NSError?
      guard context.canEvaluatePolicy(
        .deviceOwnerAuthenticationWithBiometrics,
        error: &evaluationError
      ) else {
        let error = evaluationError ?? NSError(
          domain: "BiometricAttendance",
          code: LAError.biometryNotAvailable.rawValue
        )
        throw Self.nativeError(
          code: Self.biometricErrorCode(error),
          message: "An enrolled biometric is required to register this device.",
          underlying: error
        )
      }

      if let privateKey = try Self.existingKey() {
        let registration = try Self.registration(for: privateKey)
        if let storedPublicKey = try Self.storedPublicKey(),
           storedPublicKey != registration.publicKeyData {
          throw Self.nativeError(
            code: "KEY_METADATA_MISMATCH",
            message: "The stored Secure Enclave key does not match its public-key metadata."
          )
        }
        try Self.storePublicKeyIfNeeded(registration.publicKeyData)
        resolve(registration.metadata)
        return
      }

      guard try Self.storedPublicKey() == nil else {
        throw Self.nativeError(
          code: "KEY_INVALIDATED",
          message: "The existing device key is unavailable; verified re-enrolment is required."
        )
      }

      let registration = try Self.registration(for: Self.createKey())
      try Self.storePublicKeyIfNeeded(registration.publicKeyData)
      resolve(registration.metadata)
    } catch let error as NSError {
      reject(error.userInfo["nativeCode"] as? String ?? "KEY_GENERATION_FAILED",
             error.localizedDescription,
             error)
    }
  }

  private static func existingKey() throws -> SecKey? {
    let query: [String: Any] = [
      kSecClass as String: kSecClassKey,
      kSecAttrApplicationTag as String: keyTag,
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrTokenID as String: kSecAttrTokenIDSecureEnclave,
      kSecReturnRef as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne,
    ]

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
        "securityLevel": "SECURE_ENCLAVE",
      ],
      publicKeyData: subjectPublicKeyInfo
    )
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
