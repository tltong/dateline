import {isNativeShell} from '../../platform/native_session/native_session_module.js';

const profilePath='/features/accounts/profile_management/pages/profile/profile.html';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const eventType='dateline-native-liveness-result';
const outcomes=new Set(['verified','notVerified','cancelled','unavailable']);

export function nativeLivenessAvailable(windowLike=globalThis.window){
  try{
    return isNativeShell(windowLike)&&windowLike.top===windowLike&&
      new URL(windowLike.location.href).pathname===profilePath&&
      typeof windowLike.DatelineMedia?.postMessage==='function';
  }catch{return false;}
}

// Only a saved photo id crosses the bridge. The app calls the existing protected
// functions itself; no camera credentials, image bytes or tokens cross JS.
export function startNativeLiveness(photoId,onResult,{
  windowLike=globalThis.window,cryptoApi=globalThis.crypto,
  schedule=setTimeout,cancel=clearTimeout
}={}){
  if(!nativeLivenessAvailable(windowLike)||typeof photoId!=='string'||!uuid.test(photoId))throw Error('Native camera unavailable');
  const requestId=cryptoApi.randomUUID();
  let active=true,timer;
  const stop=()=>{
    if(!active)return;
    active=false;cancel(timer);windowLike.removeEventListener(eventType,receive);
  };
  function receive(event){
    const data=event.detail;
    if(!active||!data||typeof data!=='object'||data.requestId!==requestId||!outcomes.has(data.status))return;
    stop();onResult(data.status);
  }
  windowLike.addEventListener(eventType,receive);
  timer=schedule(()=>{stop();onResult('unavailable');},180_000);
  try{windowLike.DatelineMedia.postMessage(JSON.stringify({type:'liveness',requestId,photoId}));}
  catch(error){stop();throw error;}
  return stop;
}
