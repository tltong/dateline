'use strict';
const {id,need}=require('../../../shared/errors');
const A=require('../onboarding/onboarding_module');
const {publicProfile,preferredPhotoIndex}=require('../photo_verification/verification_records');
const {block,blocked}=require('../../safety/infrastructure/block_repository');
const P=require('../../dating/date_objects/date_objects_module');
const collection=u=>'favoriteProfiles/'+id(u)+'/profiles';
const favoritePath=(u,v)=>collection(u)+'/'+id(v);
const unavailable='Profile unavailable.';
const clean=(x,keys)=>need(Object.keys(x).every(k=>keys.includes(k)),'invalid-argument','Invalid profile request.');
const deid=x=>x===undefined?null:id(x);
function parseContext(x,extra=[]){
 clean(x,['dateId','guestId','targetUid',...extra]);
 const dateId=deid(x.dateId),guestId=deid(x.guestId),targetUid=deid(x.targetUid);
 need((!!dateId!==!!targetUid)&&(!guestId||dateId),'invalid-argument','Choose a profile.');
 return {dateId,guestId,targetUid};
}
function feature({store,media,clock,discovery}){
 async function shown(t,u,v,requireSaved){
  const [a,p,hidden,saved]=await Promise.all([t.get(A.accounts(v)),t.get(A.profiles(v)),blocked(t,u,v),t.get(favoritePath(u,v))]);
  need(u!==v&&A.eligible(a,clock())&&a.complete===true&&p&&!p.hidden&&!hidden&&(!requireSaved||saved),'not-found',unavailable);
  return {p,saved,a};
 }
 async function fromContext(u,x){
  if(x.targetUid)return x.targetUid;
  if(x.guestId){
   const d=await store.get(P.datePath(x.dateId));
   need(d?.hostUid===u&&await store.get(P.pair(x.dateId,x.guestId)),'not-found',unavailable);
   return x.guestId;
  }
  const date=await store.get(P.datePath(x.dateId)),now=clock();
  const {a,gender,windows,preference}=await discovery.discoveryContext(u,date?.startsAt??now,date?.startsAt??now);
  const related=date&&await store.get(P.pair(x.dateId,u));
  need(related&&!await blocked(store,u,date.hostUid)||await discovery.viewable(u,date,now,a,gender,windows,preference),'not-found',unavailable);
  return date.hostUid;
 }
 const op=(parse,run)=>({policy:'active-account',parse,async run(x,{uid}){
  A.requireEligible(await store.get(A.accounts(uid)),clock());
  return run(uid,x);
 }});
 return {
  'profileConnections.status':op(parseContext,async(u,x)=>{
   const v=await fromContext(u,x);
   const {saved}=await shown(store,u,v,!!x.targetUid);
   return {targetUid:v,favorite:!!saved};
  }),
  'profileConnections.setFavorite':op(x=>{
   const c=parseContext(x,['favorite']);need(typeof x.favorite==='boolean','invalid-argument','Choose a favorite state.');return {...c,favorite:x.favorite};
  },async(u,x)=>{
   const v=await fromContext(u,x);
   return store.atomic(async t=>{
    A.requireEligible(await t.get(A.accounts(u)),clock());
    const path=favoritePath(u,v);
    if(!x.favorite){t.del(path);return {favorite:false};}
    const {saved}=await shown(t,u,v,!!x.targetUid);
    if(!saved)t.set(path,{at:clock()});
    return {favorite:true};
   });
  }),
  'profileConnections.listFavorites':op(x=>{clean(x,['after']);return {after:deid(x.after)};},async(u,x)=>{
   const limit=25, rows=await store.list(collection(u),{order:[['__name__','asc']],limit,...(x.after?{after:[x.after]}:{})});
   const items=await Promise.all(rows.map(async row=>{
    try{const {p}=await shown(store,u,row.id,true);return {targetUid:row.id,displayName:p.displayName,city:p.city??null,gender:p.gender??null,mainPhotoIndex:preferredPhotoIndex(p.photos,p.verifiedPhotos)};}
    catch(e){if(e.code!=='not-found')throw e;return null;}
   }));
   return {items:items.filter(Boolean),next:rows.length===limit?rows.at(-1).id:null};
  }),
  'profileConnections.getFavorite':op(x=>{clean(x,['targetUid']);return {targetUid:id(x.targetUid)};},async(u,{targetUid})=>{
   const {p,a}=await shown(store,u,targetUid,true);return publicProfile(p,A.calendarAge(a,clock()));
  }),
  'profileConnections.favoritePhoto':op(x=>{
   clean(x,['targetUid','index']);need(Number.isInteger(x.index)&&x.index>=0&&x.index<3,'invalid-argument','Invalid photo.');
   return {targetUid:id(x.targetUid),index:x.index};
  },async(u,{targetUid,index})=>{
   const {p}=await shown(store,u,targetUid,true);
   const key=p.photos?.[index];need(key,'not-found','Photo unavailable.');
   const asset=await media.read(targetUid,key);
   const latest=await shown(store,u,targetUid,true);
   need(latest.p.photos?.[index]===key,'not-found','Photo unavailable.');
   return asset;
  }),
  'profileConnections.listBlocked':op(x=>{clean(x,['after']);return {after:deid(x.after)};},async(u,x)=>{
   const limit=25,rows=await store.list('blocks/'+u+'/users',{order:[['__name__','asc']],limit,...(x.after?{after:[x.after]}:{})});
   const items=await Promise.all(rows.map(async row=>{
    const p=await store.get(A.profiles(row.id));
    return {targetUid:row.id,displayName:(!p?.hidden?p?.displayName:null)??'Blocked contact'};
   }));
   return {items,next:rows.length===limit?rows.at(-1).id:null};
  })
 };
}
async function clearFavorites(store,u){
 for(;;){
  const count=await store.atomic(async t=>{
   const rows=await t.list(collection(u),{limit:100});
   for(const row of rows)t.del(favoritePath(u,row.id));
   return rows.length;
  });
  if(count<100)return;
 }
}
module.exports={feature,favoritePath,clearFavorites};
