'use strict';
const {need,id,optional}=require('../../../shared/errors');
const {datePath,pair}=require('../../dating/date_objects/date_objects_module');
const {profiles,accounts,eligible}=require('../../accounts/onboarding/onboarding_module');
const {preferredPhotoIndex}=require('../../accounts/photo_verification/verification_records');
const {blocked}=require('../../safety/safety_module');
const {emit}=require('../../notifications/notifications_module');
const thread=(d,g)=>datePath(d)+'/threads/'+id(g);
const messages=(d,g)=>thread(d,g)+'/messages';
async function add(t,d,g,key,actor,type,{text='',photoId=null}={},now){
 const p=messages(d,g)+'/'+id(key);
 if(await t.get(p))return false;
 t.set(p,{actor,type,text:optional(text,600),photoId,at:now});return true;
}
async function authorize(db,uid,d,g) {
 const date=await db.get(datePath(d)),participant=await db.get(pair(d,g));
 need(date&&participant&&(uid===g||uid===date.hostUid),'not-found','Conversation not found.');
 return {date,participant};
}
function feature(store,media,clock){
 return {
   listDateMessages:async(u,{dateId,guestId,before})=>{
     const {date}=await authorize(store,u,dateId,guestId);
     const o={order:[['at','desc'],['__name__','desc']],limit:50};
     if(before&&Number.isSafeInteger(before.at))o.after=[before.at,id(before.id)];
     const rows=await store.list(messages(dateId,guestId),o);
     const other=u===guestId?date.hostUid:guestId,unavailable=await blocked(store,u,other);
     const people=await Promise.all([date.hostUid,guestId].map(async uid=>{
       const p=await store.get(profiles(uid)),a=await store.get(accounts(uid));
       const available=(uid===u||!unavailable)&&eligible(a,clock())&&p&&!p.hidden;
       return {uid,displayName:available?p.displayName:uid===u?'You':'Profile unavailable',photo:!!available&&!!p.photos?.length,mainPhotoIndex:available?preferredPhotoIndex(p.photos,p.verifiedPhotos):0,available:!!available};
     }));
     const posted=!!await store.get(messages(dateId,guestId)+'/completed_'+id(u));
     return {people,canPost:date.state==='completed'&&date.selectedGuest===guestId&&!posted&&!unavailable&&people.every(x=>x.available),messages:rows.filter(r=>!r.data.hidden).map(r=>({id:r.id,...r.data,photoId:r.data.photoId?true:null})),next:rows.length===50?{id:rows.at(-1).id,at:rows.at(-1).data.at}:null,guestId,hostUid:date.hostUid};
   },
   getDateMessagePhoto:async(u,{dateId,guestId,messageId})=>{
     await authorize(store,u,dateId,guestId);const m=await store.get(messages(dateId,guestId)+'/'+id(messageId));
     need(m?.photoId&&!m.hidden,'not-found','Photo not found.');return media.read(m.actor,m.photoId);
   },
   postCompletedDateEntry:async(u,{dateId,guestId,text,photoId})=>{
     const body=optional(text,600);need(body,'invalid-argument','Write a message.');
     if(photoId){need(await media.check(u,photoId),'invalid-argument','Photo not found or unsupported.');}
     return store.atomic(async t=>{
       const {date}=await authorize(t,u,dateId,guestId);
       need(date.state==='completed'&&date.selectedGuest===guestId,'failed-precondition','Posts open only after a completed date.');
       const a=await t.get('accounts/'+id(u));need(a?.status==='active','permission-denied','Account unavailable.');
       const other=u===guestId?date.hostUid:guestId;
       const b=await t.get('accounts/'+other);
       need(b?.status==='active'&&!(await t.get('blocks/'+u+'/users/'+other))&&!(await t.get('blocks/'+other+'/users/'+u)),'permission-denied','This conversation is read-only.');
       need(await add(t,dateId,guestId,'completed_'+u,u,'completed_entry',{text:body,photoId:photoId??null},clock()),'already-exists','You already posted your one entry.');
       await emit(t,other,'post_'+dateId+'_'+u,'completed_entry',dateId,clock(),{guestId});
       return {ok:true};
     });
   }
 };
}
module.exports={add,authorize,feature,messages};
