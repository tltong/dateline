// The marker indicates an app-owned WebView UI, not authentication or a credential.
// Firebase continues to enforce all user authorization; the marker is only used
// for local navigation/sign-out and for hiding purchase controls in the Android shell.
const MARKER='dateline:native-shell';
const ALLOWED_ORIGIN='https://dateline-bb0ff.web.app';
const BOOTSTRAP='/native/session.html';
const CHALLENGE=/^[A-Za-z0-9_-]{43}$/;

function trustedOrigin(url){
 return url.origin===ALLOWED_ORIGIN||
   (url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)&&url.port==='5000');
}
export function isTrustedNativeBootstrap(windowLike=globalThis.window){
 try{
  const url=new URL(windowLike.location.href);
  return trustedOrigin(url)&&url.href===url.origin+BOOTSTRAP&&windowLike.top===windowLike&&
    typeof windowLike.DatelineNative?.postMessage==='function';
 }catch{return false;}
}
export function isNativeShell(windowLike=globalThis.window){
 try{return trustedOrigin(new URL(windowLike.location.href))&&typeof windowLike.DatelineNative?.postMessage==='function'&&windowLike.sessionStorage.getItem(MARKER)==='1'&&windowLike.top===windowLike;}
 catch{return false;}
}
export function markNativeShell(windowLike=globalThis.window){
 windowLike.sessionStorage.setItem(MARKER,'1');
}
export function clearNativeShell(windowLike=globalThis.window){
 try{windowLike.sessionStorage.removeItem(MARKER);}catch{}
}
export function notifyNativeSignedOut(windowLike=globalThis.window){
 if(!isNativeShell(windowLike))return false;
 clearNativeShell(windowLike);
 try{windowLike.DatelineNative.postMessage(JSON.stringify({type:'signed-out'}));return true;}catch{return false;}
}
function challengeFrom(cryptoApi){
 const bytes=cryptoApi.getRandomValues(new Uint8Array(32));
 return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
function validInput(value,challenge,now,deadline){
 return value&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).length===3&&
  value.challenge===challenge&&CHALLENGE.test(challenge)&&
  typeof value.customToken==='string'&&value.customToken.length>0&&value.customToken.length<8192&&
  Number.isSafeInteger(value.expiresAt)&&value.expiresAt>now&&value.expiresAt<=now+105000&&now<deadline;
}

// Pure controller: browser wrapper supplies only Firebase SDK methods. Native can
// invoke accept once on this document; no generic message, eval, or logout command.
export async function startNativeBootstrap({windowLike=globalThis.window,client,clock=Date.now,
 cryptoApi=globalThis.crypto,status=()=>{}}){
 if(!isTrustedNativeBootstrap(windowLike))return false;
 const post=event=>windowLike.DatelineNative.postMessage(JSON.stringify(event));
 let consumed=false,cancelled=false,pending;
 const safeError=async(code,notify=true)=>{
  consumed=true;clearNativeShell(windowLike);
  try{await client.out();}catch{}
  status('Unable to open the secure app session. Return to the app and sign in again.');
  if(notify&&!cancelled)try{post({type:'session-error',code});}catch{}
 };
 try{
  clearNativeShell(windowLike);
  await client.prepareNativeSession();
  if(!isTrustedNativeBootstrap(windowLike))throw new Error('Untrusted bootstrap.');
  const challenge=challengeFrom(cryptoApi),deadline=clock()+120000;
  const accept=value=>{
   if(consumed||cancelled)return Promise.resolve(false);
   consumed=true;
   if(!isTrustedNativeBootstrap(windowLike)||!validInput(value,challenge,clock(),deadline))
    return safeError('invalid-session').then(()=>false);
   pending=(async()=>{
    try{
     const {user}=await client.nativeSignIn(value.customToken);
     // Drop all references to the transferred credential as soon as the Firebase SDK
     // has exchanged it. Only Firebase's supported session persistence holds keys.
     value=null;
     if(cancelled||!isTrustedNativeBootstrap(windowLike)||!user?.uid)throw new Error('Session cancelled.');
     markNativeShell(windowLike);
     status('Signed in. Opening Seven for Two…');
     post({type:'session-ready',challenge,uid:user.uid});
     return true;
    }catch{
     value=null;
     await safeError('sign-in-failed');
     return false;
    }
   })();
   return pending;
  };
  const clear=async()=>{
   cancelled=true;consumed=true;clearNativeShell(windowLike);
   try{await pending;}catch{}
   try{await client.out();}catch{status('Close the app and sign in again.');return false;}
   status('Signed out.');
   try{post({type:'signed-out'});}catch{}
   return true;
  };
  Object.defineProperty(windowLike,'DatelineNativeSession',{value:Object.freeze({accept,clear}),configurable:false,writable:false});
  status('Opening your secure session…');
  post({type:'session-challenge',challenge});
  return true;
 }catch{
  await safeError('bootstrap-failed');
  return false;
 }
}
