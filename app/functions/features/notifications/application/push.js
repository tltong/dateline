'use strict';
const {need,id}=require('../../../shared/errors');
const {inbox}=require('../infrastructure/notifications_repository');
const R=require('../infrastructure/push_repository');
const P=require('../../dating/date_objects/date_objects_module');
const A=require('../../accounts/onboarding/onboarding_module');
const {blocked}=require('../../safety/safety_module');
const DAY=86400000,DEVICE_LIFE=30*DAY,EVENT_LIFE=15*60000,OPEN_LIFE=7*DAY,MAX_DEVICES=8;
const TYPES=new Set(['application','invitation','accepted','confirmed','cancelled','withdrawn','invite_declined','declined','expired','confirmation_reminder','completed_entry']);
const refPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const validate=(value,regex)=>{need(typeof value==='string'&&regex.test(value),'invalid-argument','Invalid notification request.');return value;};
const tokenPattern=/^[A-Za-z0-9_:-]{20,4096}$/;
const input=(p,key,pattern)=>{need(Object.keys(p).length===1,'invalid-argument','Invalid notification request.');return {[key]:validate(p[key],pattern)};};
// Keep OS notification content deliberately generic even on unlocked devices.
const payload=(token,ref,ttl)=>({token,notification:{title:'Seven for Two',body:'You have a new update.'},data:{kind:'date-update',ref},android:{ttl,priority:'normal',restrictedPackageName:'com.dasseviatechnologies.sevenfortwo',notification:{visibility:'private',channelId:'dateline_updates',tag:ref}}});
async function enqueue(t,uid,key,type,dateId,at,ref) {
 if(!TYPES.has(type)||!A.eligible(await t.get(A.accounts(uid)),at))return;
 const devices=await R.userDevices(t,uid);
 if(!devices.some(r=>r.data.expiresAt>at&&r.data.registeredAt<=at))return;
 t.set(R.deliveryPath(ref),{uid,notificationId:id(key),at});
 return true;
}
async function allowed(store,uid,n,now){
 if(!n||!TYPES.has(n.type)||!A.eligible(await store.get(A.accounts(uid)),now))return false;
 const date=await store.get(P.datePath(n.dateId));
 if(!date||date.hidden)return false;
 const other=date.hostUid===uid?n.guestId??date.selectedGuest:date.hostUid;
 if(date.hostUid!==uid&&!(await store.get(P.pair(n.dateId,uid))))return false;
 if(other&&(!A.eligible(await store.get(A.accounts(other)),now)||await blocked(store,uid,other)))return false;
 if(date.hostUid===uid&&other&&!(await store.get(P.pair(n.dateId,other))))return false;
 return true;
}
async function clearDevices(store,uid){
 await store.atomic(async t=>{for(const row of await R.userDevices(t,uid))t.del(R.devices+'/'+row.id);});
 // Remove any queued deliveries for a deleted account; no private content is stored.
 let rows;do{rows=await store.list(R.outbox,{where:[['uid','==',uid]],limit:100});
 await store.atomic(async t=>{for(const row of rows)if((await t.get(R.deliveryPath(row.id)))?.uid===uid)t.del(R.deliveryPath(row.id));});}while(rows.length===100);
}
function feature({store,clock,send,enabled=()=>true}){
 const register=async({token},{uid})=>store.atomic(async t=>{
  need(enabled(),'failed-precondition','Notifications are not available yet.');
  const now=clock(),path=R.devicePath(token);
  need(A.eligible(await t.get(A.accounts(uid)),now),'permission-denied','Account unavailable.');
  const existing=await t.get(path),rows=await R.userDevices(t,uid);
  const keep=rows.filter(r=>R.devices+'/'+r.id!==path).sort((a,b)=>b.data.updatedAt-a.data.updatedAt);
  for(const r of keep.slice(MAX_DEVICES-1))t.del(R.devices+'/'+r.id);
  t.set(path,{uid,token,updatedAt:now,expiresAt:now+DEVICE_LIFE,
    registeredAt:existing?.uid===uid?existing.registeredAt:now});
  return {ok:true};
 });
 const unregister=async({token},{uid})=>store.atomic(async t=>{
  const path=R.devicePath(token);if((await t.get(path))?.uid===uid)t.del(path);return {ok:true};
 });
 const resolve=async({ref,token},{uid})=>{
  const device=await store.get(R.devicePath(token));
  need(device?.uid===uid&&device.expiresAt>clock(),'not-found','Update unavailable.');
  const rows=await store.list(inbox(uid),{where:[['pushRef','==',ref]],limit:1}),n=rows[0]?.data;
  need(n&&device.registeredAt<=n.at&&clock()-n.at<=OPEN_LIFE&&await allowed(store,uid,n,clock()),'not-found','Update unavailable.');
  return {dateId:n.dateId};
 };
 const dispatch=async()=>{
  if(!enabled())return {sent:0,failed:0};
  const deadline=Date.now()+15000;
  // Bounded, best effort, at most one attempt per event. Claim before network
  // access so concurrent/restarted scheduler execution cannot duplicate pushes.
  const rows=await store.list(R.outbox,{order:[['at','asc']],limit:12});
  let sent=0,failed=0;
  for(const row of rows){
   if(Date.now()>=deadline)break;
   const entry=await store.atomic(async t=>{const path=R.deliveryPath(row.id),v=await t.get(path);if(v)t.del(path);return v;});
   if(!entry||clock()-entry.at>=EVENT_LIFE)continue;
   const n=await store.get(inbox(entry.uid)+'/'+id(entry.notificationId));
   if(!n||n.readAt!==null||n.pushRef!==row.id||!await allowed(store,entry.uid,n,clock()))continue;
   const devices=await R.userDevices(store,entry.uid);
   await Promise.all(devices.slice(0,MAX_DEVICES).map(async r=>{
    const path=R.devices+'/'+r.id,d=await store.get(path),now=clock();
    if(!d||d.uid!==entry.uid||d.expiresAt<=now||d.registeredAt>entry.at)return;
    if(!await allowed(store,entry.uid,n,now))return;
    const ttl=Math.min(EVENT_LIFE-(now-entry.at),600000),budget=Math.min(4000,deadline-Date.now());
    if(ttl<=0||budget<=0)return;
    let timer;
    try{
     // Bound scheduler latency. The provider may complete a timed-out request;
     // we do not retry an ambiguous send. Existing web badges remain reliable.
     await Promise.race([send(payload(d.token,row.id,ttl)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),budget);})]);sent++;
    }catch(e){
     failed++;
     if(['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(e?.code)){
      await store.atomic(async t=>{const current=await t.get(path);if(current?.uid===entry.uid&&current.updatedAt===d.updatedAt)t.del(path);});
     }
    }finally{clearTimeout(timer);}
   }));

  }
  return {sent,failed};
 };
 const prune=()=>store.atomic(async t=>{
  const expired=await t.list(R.devices,{where:[['expiresAt','<=',clock()]],limit:100});
  for(const row of expired)t.del(R.devices+'/'+row.id);
  const stale=await t.list(R.outbox,{where:[['at','<=',clock()-EVENT_LIFE]],limit:100});
  for(const row of stale)t.del(R.deliveryPath(row.id));return expired.length+stale.length;
 });
 return {dispatch,prune,operations:{
  'notifications.registerDevice':{policy:'active-account',parse:p=>input(p,'token',tokenPattern),run:register},
  'notifications.unregisterDevice':{policy:'signed-in',parse:p=>input(p,'token',tokenPattern),run:unregister},
  'notifications.resolvePush':{policy:'active-account',parse:p=>{need(Object.keys(p).length===2,'invalid-argument','Invalid notification request.');return {ref:validate(p.ref,refPattern),token:validate(p.token,tokenPattern)};},run:resolve}
 }};
}
module.exports={enqueue,clearDevices,feature};
