#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>

// Read geometry only. CGWindow bounds use a top-left origin in screen points.
int pet_front(double *out,char *label,size_t capacity) {
 @autoreleasepool {
  NSRunningApplication *app = NSWorkspace.sharedWorkspace.frontmostApplication;
  if (!app || app.processIdentifier == NSProcessInfo.processInfo.processIdentifier) return 0;
  NSString *name = app.localizedName.lowercaseString;
  [app.localizedName getCString:label maxLength:capacity encoding:NSUTF8StringEncoding];
  BOOL meeting = [@[@"zoom.us",@"zoom workplace",@"microsoft teams",@"腾讯会议",@"webex",@"facetime",@"飞书会议"] containsObject:name];
  NSArray *items = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
  for (NSDictionary *item in items) {
   if ([item[(id)kCGWindowOwnerPID] intValue] != app.processIdentifier || [item[(id)kCGWindowLayer] intValue] != 0) continue;
   CGRect r;
   if (!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)item[(id)kCGWindowBounds],&r) || r.size.width < 150 || r.size.height<80) continue;
   out[0]=r.origin.x;out[1]=r.origin.y;out[2]=r.size.width;out[3]=r.size.height;out[4]=app.processIdentifier;
   return meeting?2:1;
  }
  return 0;
 }
}

int pet_windows(double *out,int limit) {
 @autoreleasepool {
  int count=0;
  NSArray *items=CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements,kCGNullWindowID));
  for(NSDictionary *item in items){
   if(count>=limit)break;
   if([item[(id)kCGWindowLayer] intValue]!=0)continue;
   CGRect r;
   if(!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)item[(id)kCGWindowBounds],&r)||r.size.width<150||r.size.height<80)continue;
   out[0]=r.origin.x;out[1]=r.origin.y;out[2]=r.size.width;out[3]=r.size.height;out[4]=[item[(id)kCGWindowNumber] doubleValue];
   out+=5;count++;
  }
  return count;
 }
}
int pet_host_pid(void){
 @autoreleasepool{
  NSString *bundle=NSProcessInfo.processInfo.environment[@"__CFBundleIdentifier"];
  if(!bundle)return 0;
  return [NSRunningApplication runningApplicationsWithBundleIdentifier:bundle].firstObject.processIdentifier;
 }
}
int pet_activate(int pid,int claude){
 @autoreleasepool{
  NSRunningApplication *app=pid>0?[NSRunningApplication runningApplicationWithProcessIdentifier:pid]:nil;
  if(app&&[app activateWithOptions:0])return 1;
  if(!claude)return 0;
  for(NSString *key in @[@"com.apple.Terminal",@"com.googlecode.iterm2",@"com.mitchellh.ghostty",@"com.anthropic.claudefordesktop"]){
   if([[NSRunningApplication runningApplicationsWithBundleIdentifier:key].firstObject activateWithOptions:0])return 1;
  }
  return 0;
 }
}

#import <WebKit/WebKit.h>
void pet_snapshot(void *ptr, const char *file){
 WKWebView *view=(__bridge WKWebView *)ptr;
 NSString *target=[NSString stringWithUTF8String:file];
 [view takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *image,NSError *error){
  if(!image){NSLog(@"Pet snapshot failed %@",error);return;}
  NSBitmapImageRep *bitmap=[NSBitmapImageRep imageRepWithData:image.TIFFRepresentation];
  [[bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:target atomically:YES];
 }];
}
int pet_editor_running(int cursor){
 @autoreleasepool {
   return [NSRunningApplication runningApplicationsWithBundleIdentifier:cursor?@"com.todesktop.230313mzl4w4u92":@"com.microsoft.VSCode"].count>0;
 }
}

// Only the companion may follow other applications into native full-screen Spaces.
int pet_configure(void *ptr, int top, int spaces) {
 @autoreleasepool {
  NSWindow *w=(__bridge NSWindow *)ptr;
  if(!w || !NSThread.isMainThread) return 0;
  NSWindowCollectionBehavior b=w.collectionBehavior;
  b &= ~(NSWindowCollectionBehaviorFullScreenPrimary | NSWindowCollectionBehaviorFullScreenNone |
         NSWindowCollectionBehaviorParticipatesInCycle | NSWindowCollectionBehaviorMoveToActiveSpace |
         NSWindowCollectionBehaviorCanJoinAllSpaces);
  b |= NSWindowCollectionBehaviorFullScreenAuxiliary | NSWindowCollectionBehaviorIgnoresCycle;
  if(spaces) b |= NSWindowCollectionBehaviorCanJoinAllSpaces;
  if (@available(macOS 13.0,*)) {
   b &= ~(NSWindowCollectionBehaviorPrimary | NSWindowCollectionBehaviorAuxiliary |
          NSWindowCollectionBehaviorCanJoinAllApplications);
   if(spaces) b |= NSWindowCollectionBehaviorCanJoinAllApplications;
  }
  w.collectionBehavior=b;
  w.hidesOnDeactivate=NO;
  w.level=top ? NSFloatingWindowLevel : NSNormalWindowLevel;
  return (w.collectionBehavior & NSWindowCollectionBehaviorFullScreenAuxiliary)!=0;
 }
}
