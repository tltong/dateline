'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {gateway}=require('../features/platform/api_gateway/api_gateway_module');
const {feature,ledgerPath,AUTH_AGE,LEDGER_AGE}=require('../features/platform/native_session/native_session_module');
const {createCustomSessionSigner,AUDIENCE}=require('../utils/firebase/custom_session_signer');
const base=Date.parse('2026-12-30T10:00:00Z'),challenge=()=>randomBytes(32).toString('base64url');
function fixture(){
 let now=base,disabled=false,deleted=false,revoked=false,signatureException=false,revokeOnSign=false;
 const records=new Map(),signed=[],reads=[];
 let queue=Promise.resolve();
 const store={
  get:async p=>records.get(p)??null,
  atomic(fn){
   const task=queue.then(async()=>{const pending=new Map(records),result=await fn({get:async p=>pending.get(p)??null,set:(p,v)=>pending.set(p,v),del:p=>pending.delete(p)});records.clear();for(const [k,v] of pending)records.set(k,v);return result;});
   queue=task.catch(()=>{});return task;
  },
  list:async(path,{where,limit})=>[...records].filter(([k,v])=>k.startsWith(path+'/')&&v.updatedAt<=where[0][2]).slice(0,limit).map(([k,data])=>({id:k.split('/').at(-1),data}))
 };
 const session=feature({store,clock:()=>now,getUser:async uid=>{
  reads.push(uid);if(deleted)throw Object.assign(Error('gone'),{code:'auth/user-not-found'});
  return {uid,disabled,tokensValidAfterTime:new Date(revoked?base:base-9000).toISOString()};
 },signToken:async input=>{signed.push(input);if(revokeOnSign)revoked=true;if(signatureException)throw Error('sensitive signer error');return 'test-custom-token';}});
 const call=gateway(uid=>store.get('accounts/'+uid),session.operations);
 const auth=(provider='password',at=base-1000,uid='mock-user')=>({uid,token:{auth_time:at/1000,firebase:{sign_in_provider:provider},admin:true}});
 const issue=(c=challenge(),verified=auth(),p={challenge:c})=>call({auth:verified,data:{version:1,operation:'nativeSession.issue',payload:p}});
 return {records,signed,reads,session,issue,auth,setNow:v=>now=v,disable:()=>disabled=true,delete:()=>deleted=true,revoke:()=>revoked=true,failSignature:()=>signatureException=true,revokeOnSign:()=>revokeOnSign=true};
}
test('only recent verified password/google Firebase identity may issue a short-lived transfer',async()=>{
 const f=fixture(),c=challenge();
 const result=await f.issue(c,f.auth('google.com'));
 assert.deepEqual(result,{version:1,result:{customToken:'test-custom-token',challenge:c,expiresAt:base+90000}});
 assert.deepEqual(f.signed,[{uid:'mock-user',issuedAt:base/1000,expiresAt:base+90000}]);
 assert.deepEqual(f.reads,['mock-user','mock-user']);
 const saved=JSON.stringify([...f.records]);assert.ok(!saved.includes(c)&&!saved.includes('test-custom-token')&&!saved.includes('mock-user'));
 for(const provider of ['custom','anonymous','phone',undefined]){
  const verified=f.auth(provider??'unknown');if(!provider)delete verified.token.firebase;
  await assert.rejects(f.issue(challenge(),verified),{code:'permission-denied'});
 }
 await assert.rejects(f.issue(challenge(),f.auth('password',base-AUTH_AGE-1000)),{code:'failed-precondition'});
 await assert.rejects(f.issue(challenge(),null),{code:'unauthenticated'});
 await assert.rejects(f.issue(c,f.auth(),{challenge:c,uid:'spoof'}),{code:'invalid-argument'});
 await assert.rejects(f.issue('not-a-random-32-byte-challenge'),{code:'invalid-argument'});
});
test('disabled, deleted, revoked and non-active Dateline users cannot mint',async()=>{
 for(const change of ['disable','delete','revoke']){
  const f=fixture();f[change]();await assert.rejects(f.issue(),{code:'unauthenticated'});assert.equal(f.signed.length,0);
 }
 for(const status of ['suspended','deleting','deleted']){
  const f=fixture();f.records.set('accounts/mock-user',{status});
  await assert.rejects(f.issue(),{code:'permission-denied'});assert.equal(f.signed.length,0);
 }
 const f=fixture();f.records.set('accounts/mock-user',{status:'active'});assert.equal((await f.issue()).result.customToken,'test-custom-token');
 const race=fixture();race.revokeOnSign();await assert.rejects(race.issue(),{code:'unauthenticated'});
});
test('challenge ledger consumes concurrent repeats, rate-limits and never retains signatures',async()=>{
 const f=fixture(),c=challenge();
 const r=await Promise.allSettled([f.issue(c),f.issue(c)]);
 assert.equal(r.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(r.find(x=>x.status==='rejected').reason.code,'failed-precondition');
 await f.issue();await f.issue();await assert.rejects(f.issue(),{code:'resource-exhausted'});
 assert.equal(f.signed.length,3);
 f.setNow(base+LEDGER_AGE+1000);await f.session.removeExpired();
 assert.ok(!f.records.has(ledgerPath('mock-user')));
 const error=fixture();error.failSignature();const failed=challenge();
 await assert.rejects(error.issue(failed),{code:'unavailable',message:'Mobile sign-in is temporarily unavailable.'});
 await assert.rejects(error.issue(failed),{code:'failed-precondition'});
});
test('IAM signer sends a same-project JWT with no custom claims and ninety-second expiry',async()=>{
 const requests=[],project='dateline-bb0ff',signer='dateline-native-session-signer@'+project+'.iam.gserviceaccount.com';
 const sign=createCustomSessionSigner({project,signer,clientFactory:async()=>({request:async r=>{requests.push(r);return {data:{signedJwt:'signed-credential'}};}})});
 assert.equal(await sign({uid:'synthetic-uid',issuedAt:base/1000,expiresAt:base+90000}),'signed-credential');
 assert.deepEqual(JSON.parse(requests[0].data.payload),{uid:'synthetic-uid',iss:signer,sub:signer,aud:AUDIENCE,iat:base/1000,exp:base/1000+90});
 assert.ok(requests[0].url.endsWith(':signJwt'));
 await assert.rejects(sign({uid:'synthetic-uid',issuedAt:base/1000,expiresAt:base+3600000}));
 const wrong=createCustomSessionSigner({project,signer:'dateline-app-runtime@'+project+'.iam.gserviceaccount.com',clientFactory:()=>assert.fail('Unexpected signer')});
 await assert.rejects(wrong({uid:'synthetic-uid',issuedAt:base/1000,expiresAt:base+90000}));
});
