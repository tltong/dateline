import {isTrustedNativeBootstrap,startNativeBootstrap} from './native_session_module.js';

const status=text=>{document.querySelector('#native-session-status').textContent=text;};
// A normal web browser visiting this route stays signed in on the ordinary site.
// Load the Firebase SDK only after the trusted top-level app channel is present.
if(isTrustedNativeBootstrap(window)){
 try{
  const {createClient}=await import('../../../utils/firebase/firebase-client.js');
  await startNativeBootstrap({client:createClient({nativeBootstrap:true}),status});
 }catch{
  status('Unable to open your secure session. Return to the app and sign in again.');
  try{window.DatelineNative.postMessage(JSON.stringify({type:'session-error',code:'bootstrap-failed'}));}catch{}
 }
}
