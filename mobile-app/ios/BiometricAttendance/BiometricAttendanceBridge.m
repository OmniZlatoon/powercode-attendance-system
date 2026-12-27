#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(BiometricAttendance, NSObject)

RCT_EXTERN_METHOD(checkAvailability:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(registerDevice:(NSString *)challengeId
                  challenge:(NSString *)challenge
                  resolve:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(signAttendance:(NSString *)message
                  studentId:(NSString *)studentId
                  resolve:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(signAttendanceNonce:(NSString *)nonce
                  studentId:(NSString *)studentId
                  resolve:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(signBiometricLogin:(NSString *)message
                  studentId:(NSString *)studentId
                  resolve:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
