import LocalAuthentication
import React

@objc(BiometricAttendance)
class BiometricAttendance: NSObject {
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
}
