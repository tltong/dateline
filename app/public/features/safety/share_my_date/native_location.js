import {isNativeShell} from '../../platform/native_session/native_session_module.js';
import {currentPosition} from '../../../utils/location/geolocation.js';

const paths=new Set([
 '/features/dating/date_objects/pages/my-dates/my-dates.html',
 '/features/dating/date_lifecycle/pages/date/date.html',
 '/features/safety/share_my_date/pages/dashboard/dashboard.html',
 '/features/chat/pages/thread/thread.html',
]);
const eventType='dateline-native-location-result';
const activeWindows=new WeakSet();
const failures={
 cancelled:'Location sharing cancelled. No check-in was saved.',
 disabled:'Location is turned off. Enable location on your device and try again. No check-in was saved.',
 denied:'Allow location permission and try again. No check-in was saved.',
 deniedForever:'Allow location permission in Android Settings and try again. No check-in was saved.',
 unavailable:'Location unavailable. Try again when you can get a GPS fix. No check-in was saved.',
};
export function nativeLocationAvailable(windowLike=globalThis.window){
 try{return isNativeShell(windowLike)&&paths.has(new URL(windowLike.location.href).pathname)&&
   typeof windowLike.DatelineLocation?.postMessage==='function';}catch{return false;}
}
function validFix(x,now){
 return x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===4&&
  Number.isFinite(x.latitude)&&Math.abs(x.latitude)<=90&&Number.isFinite(x.longitude)&&Math.abs(x.longitude)<=180&&
  Number.isFinite(x.accuracy)&&x.accuracy>=0&&Number.isSafeInteger(x.capturedAt)&&x.capturedAt>=now-30_000&&x.capturedAt<=now+10_000;
}

// The existing protected check-in function stays authoritative. Only this one
// user-initiated operation can request a native position; no background watch,
// persistent cache, or alternate write route. Ordinary browsers keep the old GPS path.
export async function currentCheckInPosition({windowLike=globalThis.window,cryptoApi=globalThis.crypto,
 now=Date.now,schedule=setTimeout,cancel=clearTimeout,browserPosition=currentPosition}={}){
 if(!nativeLocationAvailable(windowLike)){
  try{return await browserPosition();}catch{throw new Error('Location unavailable. Allow GPS access and try again. No check-in was saved.');}
 }
 if(activeWindows.has(windowLike))throw new Error(failures.unavailable);
 const requestId=cryptoApi.randomUUID(),url=windowLike.location.href;
 activeWindows.add(windowLike);
 return new Promise((resolve,reject)=>{
  let active=true,timer;
  const finish=(error,fix)=>{
   if(!active)return;
   active=false;cancel(timer);activeWindows.delete(windowLike);
   windowLike.removeEventListener(eventType,receive);
   windowLike.removeEventListener('pagehide',onLeave);
   error?reject(new Error(error)):resolve(fix);
  };
  const onLeave=()=>finish(failures.cancelled);
  function receive(event){
   const data=event.detail;
   if(!active||!data||typeof data!=='object'||data.requestId!==requestId)return;
   if(!nativeLocationAvailable(windowLike)||windowLike.location.href!==url)return onLeave();
   if(data.status==='success'&&Object.keys(data).length===3&&validFix(data.location,now())){
    const {latitude,longitude,accuracy,capturedAt}=data.location;
    return finish(null,{latitude,longitude,accuracy,capturedAt});
   }
   finish(typeof data.status==='string'&&Object.hasOwn(failures,data.status)?failures[data.status]:failures.unavailable);
  }
  windowLike.addEventListener(eventType,receive);
  windowLike.addEventListener('pagehide',onLeave,{once:true});
  timer=schedule(()=>finish(failures.unavailable),120_000);
  try{windowLike.DatelineLocation.postMessage(JSON.stringify({type:'checkInLocation',requestId}));}
  catch{finish(failures.unavailable);}
 });
}
