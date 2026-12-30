// Fake provider with real Firestore emulator transactions; no FCM API call.
// Refuse to instantiate any emulator client against the live project.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
const projectId='demo-instadate2';
process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8080';
const require=createRequire(new URL('../functions/package.json',import.meta.url));
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getFirestore,FieldPath}=require('firebase-admin/firestore');
const {firestoreStore}=require('../functions/utils/firebase/firestore');
const {createEmitter,push,clearPushDevices}=require('../functions/features/notifications/notifications_module');
const {gateway}=require('../functions/features/platform/api_gateway/api_gateway_module');
const app=initializeApp({projectId},'native-push-smoke'),db=getFirestore(app),store=firestoreStore(db,FieldPath);
const uid='push-host-'+randomUUID(),guest='push-guest-'+randomUUID(),dateId=randomUUID(),token='fake-'+randomUUID()+'-test',sent=[];
const clock=Date.now,emit=createEmitter(()=>true),feature=push({store,clock,send:async message=>sent.push(message)});
const call=gateway(u=>store.get('accounts/'+u),feature.operations);
const invoke=(uid,operation,payload)=>call({auth:{uid,token:{}},data:{version:1,operation:'notifications.'+operation,payload}});
try{
 await store.atomic(async t=>{
  const active={status:'active',complete:true,birthYear:1990};
  t.set('accounts/'+uid,active);t.set('accounts/'+guest,active);
  t.set('dates/'+dateId,{hostUid:uid,selectedGuest:guest,state:'confirmed'});
  t.set('dates/'+dateId+'/participants/'+guest,{status:'confirmed'});
 });
 await invoke(uid,'registerDevice',{token});
 await store.atomic(t=>emit(t,uid,'synthetic','confirmed',dateId,clock(),{guestId:guest}));
 const inbox=await store.get('inboxes/'+uid+'/items/synthetic');
 assert.ok(inbox.pushRef);
 await feature.dispatch();
 assert.equal(sent.length,1);assert.equal(sent[0].data.ref,inbox.pushRef);
 assert.equal((await invoke(uid,'resolvePush',{ref:inbox.pushRef,token})).result.dateId,dateId);
 await assert.rejects(invoke(guest,'resolvePush',{ref:inbox.pushRef,token}),{code:'not-found'});
 await invoke(guest,'registerDevice',{token});
 await assert.rejects(invoke(uid,'resolvePush',{ref:inbox.pushRef,token}),{code:'not-found'});
 await clearPushDevices(store,guest);
 await feature.dispatch();assert.equal(sent.length,1);
 console.log('Native push emulator: transactional queue, generic fake provider, owner-only tap, device transfer and cleanup passed.');
}finally{
 await clearPushDevices(store,uid);await clearPushDevices(store,guest);
 await store.atomic(async t=>{for(const path of ['inboxes/'+uid+'/items/synthetic','dates/'+dateId+'/participants/'+guest,'dates/'+dateId,'accounts/'+uid,'accounts/'+guest])t.del(path);});
 await deleteApp(app);
}
