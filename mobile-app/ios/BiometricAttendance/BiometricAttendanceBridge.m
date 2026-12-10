#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(BiometricAttendance, NSObject)

RCT_EXTERN_METHOD(checkAvailability:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(registerDevice:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
