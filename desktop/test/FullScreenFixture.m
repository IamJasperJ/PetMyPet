// A separate native test application creates and closes only its own full-screen window.
// No screen pixels or window titles are read. Pass the test companion PID as argv[1].
#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>
@interface Fixture : NSObject<NSApplicationDelegate,NSWindowDelegate>
@property(strong) NSWindow *window;
@property int pet;
@property BOOL passed;
@property BOOL enumerated;
@end
@implementation Fixture
-(BOOL)check:(const char *)phase {
 NSArray *items=CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly|kCGWindowListExcludeDesktopElements,kCGNullWindowID));
 NSInteger order=0,pet=-1,fixture=-1;
 CGRect frame=CGRectZero;
 for(NSDictionary *item in items){
  int pid=[item[(id)kCGWindowOwnerPID] intValue];
  int level=[item[(id)kCGWindowLayer] intValue];
  CGRect r;
  if(!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)item[(id)kCGWindowBounds],&r))continue;
  if(pid==self.pet&&level>0&&r.size.height>80&&r.size.width>80&&pet<0){pet=order;frame=r;}
  if([item[(id)kCGWindowNumber] integerValue]==self.window.windowNumber)fixture=order;
  order++;
 }
 self.enumerated=fixture>=0;
 BOOL ok=pet>=0&&fixture>pet;
 printf("%s fullscreen=%d companionZ=%ld fixtureZ=%ld size=%.0fx%.0f ok=%d\n",phase,!!(self.window.styleMask&NSWindowStyleMaskFullScreen),(long)pet,(long)fixture,frame.size.width,frame.size.height,ok);
 fflush(stdout);
 return ok;
}
-(void)applicationDidFinishLaunching:(NSNotification*)n{
 self.window=[[NSWindow alloc]initWithContentRect:NSMakeRect(0,0,720,440) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskResizable|NSWindowStyleMaskClosable backing:NSBackingStoreBuffered defer:NO];
 self.window.delegate=self;
 self.window.title=@"PetMyPet · 原生全屏回归测试";
 self.window.backgroundColor=[NSColor colorWithRed:0.13 green:0.26 blue:0.24 alpha:1];
 self.window.collectionBehavior=NSWindowCollectionBehaviorFullScreenPrimary;
 [self.window center];
 [NSApp activateIgnoringOtherApps:YES];
 [self.window makeKeyAndOrderFront:nil];
 dispatch_after(dispatch_time(DISPATCH_TIME_NOW,NSEC_PER_SEC),dispatch_get_main_queue(),^{
   self.passed=[self check:"before"];
   [self.window toggleFullScreen:nil];
 });
 dispatch_after(dispatch_time(DISPATCH_TIME_NOW,25*NSEC_PER_SEC),dispatch_get_main_queue(),^{exit(2);});
}
-(void)waitForFullScreen {
 BOOL ok=[self check:"during"];
 if(!self.enumerated){
   [NSApp activateIgnoringOtherApps:YES];
   [self.window makeKeyAndOrderFront:nil];
   dispatch_after(dispatch_time(DISPATCH_TIME_NOW,NSEC_PER_SEC),dispatch_get_main_queue(),^{[self waitForFullScreen];});
   return;
 }
 self.passed=ok&&self.passed&&(self.window.styleMask&NSWindowStyleMaskFullScreen);
 [self.window toggleFullScreen:nil];
}
-(void)windowDidEnterFullScreen:(NSNotification*)n{
 dispatch_after(dispatch_time(DISPATCH_TIME_NOW,2*NSEC_PER_SEC),dispatch_get_main_queue(),^{[self waitForFullScreen];});
}
-(void)checkExit{
 BOOL ok=[self check:"after"];
 if(!self.enumerated){
   dispatch_after(dispatch_time(DISPATCH_TIME_NOW,NSEC_PER_SEC/2),dispatch_get_main_queue(),^{[self checkExit];});
   return;
 }
 exit(ok&&self.passed&&!(self.window.styleMask&NSWindowStyleMaskFullScreen)?0:1);
}
-(void)windowDidExitFullScreen:(NSNotification*)n{
 [self.window makeKeyAndOrderFront:nil];
 dispatch_after(dispatch_time(DISPATCH_TIME_NOW,2*NSEC_PER_SEC),dispatch_get_main_queue(),^{[self checkExit];});
}
@end
int main(int argc,char**argv){
 @autoreleasepool{
 if(argc!=2)return 64;
 Fixture *test=[Fixture new];test.pet=atoi(argv[1]);
 NSApplication *app=NSApplication.sharedApplication;
 app.delegate=test;
 [app setActivationPolicy:NSApplicationActivationPolicyRegular];
 [app run];
 }
 return 2;
}
