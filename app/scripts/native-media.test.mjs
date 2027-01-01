import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {nativeLivenessAvailable,startNativeLiveness} from '../public/features/accounts/photo_verification/native_liveness.js';
const photoId='7dc08a92-f56b-4c09-914a-a60b69f6543a';
const profile='https://dateline-bb0ff.web.app/features/accounts/profile_management/pages/profile/profile.html';
function fakeWindow({href=profile,marker=true,channel=true,frame=true}={}){
 const listeners=new Map(),messages=[];
 const w={location:{href},sessionStorage:{getItem:()=>marker?'1':null},DatelineNative:{postMessage(){}},
   addEventListener:(type,cb)=>listeners.set(type,cb),removeEventListener:(type,cb)=>{if(listeners.get(type)===cb)listeners.delete(type)}};
 w.top=frame?w:{};
 if(channel)w.DatelineMedia={postMessage:raw=>messages.push(JSON.parse(raw))};
 return {w,listeners,messages};
}
test('native camera is available only to native shell exact profile top frame',()=>{
 for(const opts of [{marker:false},{channel:false},{frame:false},{href:'https://evil.test'+new URL(profile).pathname},{href:profile.replace('profile.html','other.html')}])assert.equal(nativeLivenessAvailable(fakeWindow(opts).w),false);
 assert.equal(nativeLivenessAvailable(fakeWindow().w),true);
});
test('native verification sends only saved photo and request id, matches one response',()=>{
 const {w,listeners,messages}=fakeWindow(),results=[];
 const stop=startNativeLiveness(photoId,x=>results.push(x),{windowLike:w,cryptoApi:webcrypto});
 assert.equal(messages.length,1);const msg=messages[0];
 assert.deepEqual(Object.keys(msg).sort(),['photoId','requestId','type']);assert.equal(msg.photoId,photoId);
 const receive=listeners.get('dateline-native-liveness-result');
 receive({detail:{requestId:'other',status:'verified'}});
 receive({detail:{requestId:msg.requestId,status:'wrong'}});
 assert.deepEqual(results,[]);
 receive({detail:{requestId:msg.requestId,status:'verified'}});
 receive({detail:{requestId:msg.requestId,status:'notVerified'}});
 assert.deepEqual(results,['verified']);assert.equal(listeners.size,0);stop();
});
test('cancelling removes listener and ignores late responses',()=>{
 const {w,listeners,messages}=fakeWindow(),results=[];
 const stop=startNativeLiveness(photoId,x=>results.push(x),{windowLike:w,cryptoApi:webcrypto});
 const receive=listeners.get('dateline-native-liveness-result');
 stop();receive({detail:{requestId:messages[0].requestId,status:'verified'}});
 assert.deepEqual(results,[]);assert.equal(listeners.size,0);
 assert.throws(()=>startNativeLiveness('not-a-photo',()=>{},{windowLike:w,cryptoApi:webcrypto}));
});
