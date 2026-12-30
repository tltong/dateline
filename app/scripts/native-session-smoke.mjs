// Local emulators only. Never access the production Firebase project.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
const projectId='demo-instadate2';
process.env.FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8080';
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const instance=initializeApp({projectId},'native-session-smoke');
const adminAuth=getAuth(instance),db=getFirestore(instance);
const gateway='http://127.0.0.1:5001/'+projectId+'/asia-southeast1/datelineApi';
const auth='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts';
const post=async(url,body,token)=>{
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 return {status:response.status,body:await response.json()};
};
const newUser=async()=>{
 const result=await post(auth+':signUp?key=demo-key',{email:'native-'+randomUUID()+'@example.test',password:'Emulator-only-42',returnSecureToken:true});
 assert.equal(result.status,200);
 return result.body;
};
const challenge=()=>randomBytes(32).toString('base64url');
const issue=(challenge,token)=>post(gateway,{data:{version:1,operation:'nativeSession.issue',payload:{challenge}}},token);
const first=await newUser(),disabled=await newUser();
try{
 const c=challenge();
 assert.equal((await issue(c)).status,401);
 const issued=await issue(c,first.idToken);
 assert.equal(issued.status,200,issued.body.error?.status??'Session issue failed');
 const transfer=issued.body.result.result;
 assert.equal(transfer.challenge,c);assert.ok(transfer.expiresAt>Date.now()&&transfer.expiresAt<Date.now()+91000);
 const redeemed=await post(auth+':signInWithCustomToken?key=demo-key',{token:transfer.customToken,returnSecureToken:true});
 assert.equal(redeemed.status,200,redeemed.body.error?.message??'Token exchange failed');
 assert.equal((await adminAuth.verifyIdToken(redeemed.body.idToken)).uid,first.localId);
 assert.equal((await issue(challenge(),redeemed.body.idToken)).status,403);
 assert.equal((await issue(c,first.idToken)).status,400);
 await adminAuth.updateUser(disabled.localId,{disabled:true});
 assert.equal((await issue(challenge(),disabled.idToken)).status,401);
 // Sign out/account deletion via existing Dateline functions removes history and
 // the auth user; stale native credentials must not mint a new token afterward.
 const call=async name=>post('http://127.0.0.1:5001/'+projectId+'/asia-southeast1/'+name,
  {data:name==='initializeAccount'?{birthYear:1990}:{confirmed:true}},first.idToken);
 assert.equal((await call('initializeAccount')).status,200);
 const ref=db.doc('nativeSessionUsage/'+createHash('sha256').update(first.localId).digest('hex'));
 assert.equal((await ref.get()).exists,true);
 assert.equal((await call('deleteMyAccount')).status,200);
 assert.equal((await ref.get()).exists,false);
 const deletedRequest=await issue(challenge(),first.idToken);
 // Firebase may reject the old token before the gateway, or the Dateline
 // deletion tombstone rejects it before requesting an Auth user record.
 assert.ok([401,403].includes(deletedRequest.status));
 assert.ok(['UNAUTHENTICATED','PERMISSION_DENIED'].includes(deletedRequest.body.error.status));
 assert.equal(deletedRequest.body.result,undefined);
 console.log('Native session gateway and Firebase emulator: same-UID token exchange, replay rejection, custom-provider rejection, disabled/deleted accounts, and deletion cleanup passed.');
}finally{
 for(const u of [first,disabled])try{await adminAuth.deleteUser(u.localId);}catch{}
 await deleteApp(instance);
}
