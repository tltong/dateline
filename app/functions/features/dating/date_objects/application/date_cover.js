'use strict';
const {id,need}=require('../../../../shared/errors');
const A=require('../../../accounts/onboarding/onboarding_module');
const {blocked}=require('../../../safety/infrastructure/block_repository');
const P={...require('../domain/date_policy'),...require('../infrastructure/date_records')};
const {publicArea}=require('../domain/location_privacy');
const MAX_BYTES=240*1024;
const coverPath=d=>P.datePath(d)+'/media/cover';
const photoEditable=(d,now)=>!!d&&!d.hidden&&!P.terminal(d.state)&&now<d.startsAt;
// Independently decode and re-encode the client image: strip JPEG metadata,
// including EXIF/GPS, and keep one bounded image outside the queryable date.
async function prepareCover(input){
 if(input===undefined||input===null)return input;
 need(input&&Object.getPrototypeOf(input)===Object.prototype&&Object.keys(input).every(k=>['type','data'].includes(k))&&
 input.type==='image/jpeg'&&typeof input.data==='string'&&input.data.length<=Math.ceil(MAX_BYTES/3)*4&&/^[A-Za-z0-9+/]+={0,2}$/.test(input.data),'invalid-argument','Choose a JPEG date photo under 240 KB.');
 const b=Buffer.from(input.data,'base64');
 need(b.length>=8&&b.length<=MAX_BYTES&&b.toString('base64')===input.data&&b[0]===255&&b[1]===216&&b[2]===255,'invalid-argument','Invalid date photo.');
 let out;
 try{
  const sharp=require('sharp');const pipeline=sharp(b,{limitInputPixels:16_000_000,failOn:'error'}).rotate().resize({width:1200,height:1200,fit:'inside',withoutEnlargement:true});
  for(const quality of [80,65,45]){
   out=await pipeline.clone().jpeg({quality}).toBuffer();
   if(out.length<=MAX_BYTES)break;
  }
 }catch{need(false,'invalid-argument','This date photo could not be opened.');}
 need(out?.length&&out.length<=MAX_BYTES,'invalid-argument','Choose a smaller date photo.');
 return {type:'image/jpeg',data:out.toString('base64')};
}
function setCover(t,d,date,photo){
 if(photo===undefined)return date;
 if(photo===null){t.del(coverPath(d));return {...date,hasCoverPhoto:false};}
 t.set(coverPath(d),photo);return {...date,hasCoverPhoto:true};
}
async function clearDateCovers(store,u){
 let after;
 do{
  const refs=await store.list(P.hostDates(u),{order:[['__name__','asc']],limit:50,...(after?{after:[after]}:{})});
  if(!refs.length)break;
  await store.atomic(async t=>{
   for(const ref of refs){
    const d=await t.get(P.datePath(ref.id));
    if(d?.hostUid===u&&d.hasCoverPhoto){t.del(coverPath(ref.id));t.set(P.datePath(ref.id),{...d,hasCoverPhoto:false});}
   }
  });
  after=refs.length===50?refs.at(-1).id:null;
 }while(after);
}
function feature({store,clock,discovery}){
 const op=(parse,run,maxBytes)=>({policy:'active-account',parse,maxBytes,run:(x,{uid})=>run(uid,x)});
 const clean=(x,keys)=>need(Object.keys(x).every(k=>keys.includes(k)),'invalid-argument','Invalid date photo request.');
 return {
  'dateCover.get':op(x=>{clean(x,['dateId']);return {dateId:id(x.dateId)};},async(u,{dateId})=>{
   const first=await store.get(P.datePath(dateId)),now=clock();
   need(first?.hasCoverPhoto&&!first.hidden,'not-found','Date photo unavailable.');
   const context=await discovery.discoveryContext(u,first.startsAt,first.startsAt);
   const relation=first.hostUid===u?null:await store.get(P.pair(dateId,u));
   const canDiscover=first.hostUid!==u&&await discovery.viewable(u,first,now,context.a,context.gender,context.windows,context.preference);
   need(first.hostUid===u||relation||canDiscover,'not-found','Date photo unavailable.');
   // Recheck access and current bytes together; a replacement, cancellation,
   // account deletion or block during the first read must not leak an old cover.
   return store.atomic(async t=>{
    const d=await t.get(P.datePath(dateId));
    need(d?.hasCoverPhoto&&!d.hidden&&d.hostUid===first.hostUid,'not-found','Date photo unavailable.');
    const [viewer,host,profile,blockedPair]=await Promise.all([t.get(A.accounts(u)),t.get(A.accounts(d.hostUid)),t.get(A.profiles(d.hostUid)),blocked(t,u,d.hostUid)]);
    need(A.eligible(viewer,clock())&&A.eligible(host,clock())&&profile&&!profile.hidden&&!blockedPair,'not-found','Date photo unavailable.');
    if(u!==d.hostUid){
     const p=await t.get(P.pair(dateId,u));
     if(!p){
      const v=await t.get(A.profiles(u))??await t.get(A.drafts(u));
      need(canDiscover&&P.isOpen(d)&&clock()<P.cutoff(d)&&publicArea(d)&&d.startsAt===first.startsAt&&d.openTo===first.openTo&&
       (!v?.gender||P.canJoin(v.gender,d.openTo))&&(!['Men','Women','Both'].includes(v?.datingPreference)||P.canJoin(profile.gender,v.datingPreference)),
       'not-found','Date photo unavailable.');
     }
    }
    const photo=await t.get(coverPath(dateId));need(photo,'not-found','Date photo unavailable.');return photo;
   });
  }),
  'dateCover.update':op(x=>{clean(x,['dateId','photo']);need(Object.hasOwn(x,'photo'),'invalid-argument','Choose a photo or remove it.');return {dateId:id(x.dateId),photo:x.photo};},async(u,{dateId,photo})=>{
   A.requireComplete(await store.get(A.accounts(u)),clock());
   const initial=await store.get(P.datePath(dateId));need(initial?.hostUid===u,'not-found','Date not found.');
   need(photoEditable(initial,clock()),'failed-precondition','Date photos can only be changed before the date starts.');
   const cover=await prepareCover(photo);
   return store.atomic(async t=>{
    A.requireComplete(await t.get(A.accounts(u)),clock());
    const d=await t.get(P.datePath(dateId));need(d?.hostUid===u,'not-found','Date not found.');
    need(photoEditable(d,clock()),'failed-precondition','Date photos can only be changed before the date starts.');
    t.set(P.datePath(dateId),{...setCover(t,dateId,d,cover),updatedAt:clock()});return {ok:true};
   });
  },340*1024)
 };
}
module.exports={feature,photoEditable,prepareCover,setCover,clearDateCovers,MAX_BYTES,coverPath};
