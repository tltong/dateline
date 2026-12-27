'use strict';
const {id,need}=require('../../../../shared/errors');
const A=require('../../../accounts/onboarding/onboarding_module');
const P=require('../../../dating/date_objects/date_objects_module');
const {blocked}=require('../../safety_module');
const {validShareToken,newShareToken,hash}=require('../../../../utils/security/share_token');
const {booked,expiry,phase,position,eventPhoto,windowOpen,CHECK_IN_LEAD_MS}=require('../domain/policy');
const {badgeView,preferredPhotoIndex}=require('../../../accounts/photo_verification/verification_records');
const record=(uid,dateId)=>'safetyDates/'+hash(id(uid)+'|'+id(dateId));
const link=token=>'safetyLinks/'+hash(token);
const entries=path=>path+'/checkIns';
const photos=path=>path+'/checkInPhotos';
const schedule=uid=>'schedules/'+id(uid)+'/confirmed';
const recentOrder=[['startsAt','desc'],['__name__','desc']];
const privatePageError='This shared date is unavailable or has expired.';
function feature({store,media,places,clock=Date.now,tokenFactory=newShareToken}){
 async function member(db,uid,dateId){
  const date=await db.get(P.datePath(id(dateId)));
  need(date&&date.selectedGuest&&(uid===date.hostUid||uid===date.selectedGuest)&&!date.hidden,'not-found','Date unavailable.');
  const p=await db.get(P.pair(dateId,date.selectedGuest));
  need(p?.status==='confirmed','not-found','Date unavailable.');
  return date;
 }
 function summary(dateId,date,own,now){
  const hasLink=!!own?.createdAt,until=expiry(date,own);
  return {dateId,startsAt:date.startsAt,timeZone:date.timeZone,area:P.visible(date,dateId,null).area||'',
   city:date.city??'',dateType:date.dateType??'Date',status:phase(date,own,now),hasLink,expiresAt:until,expiryAfterConclusion:!hasLink||own?.expiryVersion===2,
   token:hasLink&&now<until?own.token??null:null};
 }
 const latest=(db,uid,now)=>db.list(schedule(uid),{where:[['startsAt','<=',now+CHECK_IN_LEAD_MS]],order:recentOrder,limit:1});
 async function venueFor(date){
  try{return await places?.venueForGuest(date.placeId)??null;}catch{return null;}
 }
 async function publicContext(db,token){
  const now=clock();
  need(validShareToken(token),'not-found',privatePageError);
  const index=await db.get(link(token));
  need(index&&now<index.expiresAt,'not-found',privatePageError);
  const path=record(index.owner,index.dateId);
  const [own,date]=await Promise.all([db.get(path),db.get(P.datePath(index.dateId))]);
  need(own?.token===token&&date&&!date.hidden&&date.selectedGuest&&
   (index.owner===date.hostUid||index.owner===date.selectedGuest)&&
   (booked(date)||date.state==='cancelled')&&now<expiry(date,own),'not-found',privatePageError);
  return {index,own,date,path};
 }
 async function profile(db,uid){
  const [a,p]=await Promise.all([db.get(A.accounts(uid)),db.get(A.profiles(uid))]);
  return A.eligible(a,clock())&&p&&!p.hidden?p:null;
 }
 const listCheckIns=(db,path,before)=>db.list(entries(path),{order:[['checkedInAt','desc'],['__name__','desc']],
  limit:26,...(before?{after:[before.at,before.id]}:{})});
 return {
  async status(uid,dateId){
   const date=await member(store,uid,dateId),now=clock(),own=await store.get(record(uid,dateId));
   const other=uid===date.hostUid?date.selectedGuest:date.hostUid;
   const active=windowOpen(date,own,now)&&(await latest(store,uid,now))[0]?.id===dateId&&!await blocked(store,uid,other);
   return {...summary(dateId,date,own,now),canCreate:booked(date)&&now<expiry(date,own)&&!own?.concludedAt&&!own?.token,
    canCheckIn:active&&!!own?.token,canConclude:active&&now>=date.startsAt};
  },
  async active(uid){
   const now=clock(),newest=(await latest(store,uid,now))[0];
   if(!newest)return null;
   let date;
   try{date=await member(store,uid,newest.id);}catch(e){if(e.code==='not-found')return null;throw e;}
   const own=await store.get(record(uid,newest.id)),other=uid===date.hostUid?date.selectedGuest:date.hostUid;
   if(!windowOpen(date,own,now)||await blocked(store,uid,other))return null;
   const person=await profile(store,other);
   if(!person)return null;
   const history=rowPage(await listCheckIns(store,record(uid,newest.id)));
   return {...summary(newest.id,date,own,now),canCreate:!own?.token,canCheckIn:!!own?.token,canConclude:now>=date.startsAt,
    viewerIsHost:uid===date.hostUid,guestId:date.selectedGuest,participant:{displayName:person.displayName,photo:!!person.photos?.length,mainPhotoIndex:preferredPhotoIndex(person.photos,person.verifiedPhotos)},
    lastCheckIn:history.items[0]?{at:history.items[0].at,locationShared:!!history.items[0].position}:null,...history};
  },
  async ownerHistory(uid,dateId,before){
   const date=await member(store,uid,dateId),own=await store.get(record(uid,dateId));
   need(own?.token&&clock()<expiry(date,own),'not-found','Check-in history unavailable.');
   return rowPage(await listCheckIns(store,record(uid,dateId),before));
  },
  async dashboard(uid,before){
   const now=clock(),active=before?null:await this.active(uid);
   const past=await store.list(schedule(uid),{where:[['startsAt','<=',now]],order:recentOrder,limit:17,
    ...(before?{after:[before.at,before.id]}:{})});
   const rows=await Promise.all(past.slice(0,16).map(async row=>{
    try{
     const date=await member(store,uid,row.id),own=await store.get(record(uid,row.id));
     return summary(row.id,date,own,now);
    }catch(e){if(e.code==='not-found')return null;throw e;}
   }));
   return {active,past:rows.filter(x=>x&&x.dateId!==active?.dateId),
    next:past.length>16?{at:past[15].data.startsAt,id:past[15].id}:null};
  },
  async create(uid,dateId){
   const token=tokenFactory(),path=record(uid,dateId);
   return store.atomic(async t=>{
    const date=await member(t,uid,dateId),now=clock(),own=await t.get(path);
    need(booked(date)&&now<expiry(date,own)&&!own?.concludedAt,'failed-precondition','This date can no longer be shared.');
    const other=uid===date.hostUid?date.selectedGuest:date.hostUid;
    need(!await blocked(t,uid,other)&&await profile(t,other),'failed-precondition','This date can no longer be shared.');
    if(own?.token)return summary(dateId,date,own,now);
    need(!await t.get(link(token)),'aborted','Try creating the link again.');
    const created={...own,token,owner:uid,dateId,expiryVersion:2,expiresAt:expiry(date,own),createdAt:now};
    t.set(path,created);
    t.set(link(token),{owner:uid,dateId,expiresAt:created.expiresAt});
    return summary(dateId,date,created,now);
   });
  },
  async checkIn(uid,{dateId,requestId,location,photo}){
   const picture=eventPhoto(photo);
   return store.atomic(async t=>{
    const now=clock(),date=await member(t,uid,dateId),path=record(uid,dateId),own=await t.get(path),
     key=id(requestId),row=entries(path)+'/'+key,prior=await t.get(row);
    need(key!=='conclusion','invalid-argument','Invalid check-in request ID.');
    if(prior)return {at:prior.checkedInAt,locationShared:!!prior.position};
    need(windowOpen(date,own,now)&&own?.token&&
     (await latest(t,uid,now))[0]?.id===dateId,'failed-precondition','This date is not open for check-ins.');
    const other=uid===date.hostUid?date.selectedGuest:date.hostUid;
    need(!await blocked(t,uid,other),'failed-precondition','This date is not open for check-ins.');
    const pin=position(location,now);
    t.set(row,{checkedInAt:now,position:pin,hasPhoto:!!picture});
    if(picture)t.set(photos(path)+'/'+key,picture);
    return {at:now,locationShared:true};
   });
  },
  async conclude(uid,dateId,photo){
   const picture=eventPhoto(photo);
   return store.atomic(async t=>{
    const now=clock(),date=await member(t,uid,dateId),path=record(uid,dateId),own=await t.get(path);
    if(own?.concludedAt)return {concludedAt:own.concludedAt,expiresAt:expiry(date,own)};
    need(windowOpen(date,own,now)&&now>=date.startsAt&&(await latest(t,uid,now))[0]?.id===dateId,
      'failed-precondition','This date is not active.');
    const other=uid===date.hostUid?date.selectedGuest:date.hostUid;
    need(!await blocked(t,uid,other),'failed-precondition','This date is not active.');
    need(!picture||own?.token,'failed-precondition','Create a safety link before attaching a final photo.');
    const concluded={...own,owner:uid,dateId,concludedAt:now};
    concluded.expiresAt=expiry(date,concluded);
    // Never extend a legacy link. For new links update both deadline records
    // atomically, before the original fallback expires.
    if(own?.token&&own.expiryVersion===2){
     const index=await t.get(link(own.token));
     need(index?.owner===uid&&index.dateId===dateId,'failed-precondition','Safety link unavailable.');
     t.set(link(own.token),{...index,expiresAt:concluded.expiresAt});
    }
    t.set(path,concluded);
    if(picture){
     t.set(entries(path)+'/conclusion',{checkedInAt:now,position:null,kind:'conclusion',hasPhoto:true});
     t.set(photos(path)+'/conclusion',picture);
    }
    return {concludedAt:now,expiresAt:concluded.expiresAt};
   });
  },
  async read(token){
   const payload=await store.atomic(async t=>{
    const {index,own,date,path}=await publicContext(t,token);
    const [host,guest,rows]=await Promise.all([profile(t,date.hostUid),profile(t,date.selectedGuest),listCheckIns(t,path)]);
    const view=p=>({displayName:p?.displayName??'Profile unavailable',photoCount:Math.min(3,p?.photos?.length??0),...badgeView(p?.photos??[],p?.verifiedPhotos??{})});
    return {date,expiresAt:index.expiresAt,expiryAfterConclusion:own.expiryVersion===2,status:phase(date,own,clock()),concludedAt:own.concludedAt??null,
     people:[view(host),view(guest)],...rowPage(rows)};
   });
   const venue=await venueFor(payload.date);
   const after=await publicContext(store,token);
   need(clock()<payload.expiresAt,'not-found',privatePageError);
   const {date,...rest}=payload;
   rest.expiresAt=after.index.expiresAt;
   rest.status=phase(after.date,after.own,clock());
   rest.concludedAt=after.own.concludedAt??null;
   return {...rest,startsAt:date.startsAt,timeZone:date.timeZone,
    venue:venue?.venue??'',address:venue?.address??'',area:P.visible(date,'',null).area||'',
    locationNote:date.locationNote??''};
  },
  async history(token,before){
   return store.atomic(async t=>{
    const {path}=await publicContext(t,token);
    return rowPage(await listCheckIns(t,path,before));
   });
  },
  async removeExpiredPins(){
   const now=clock();
   const expired=await store.list('safetyLinks',{where:[['expiresAt','<=',now]],order:[['expiresAt','asc']],limit:10});
   for(const row of expired){
    await store.atomic(async t=>{
     const indexPath='safetyLinks/'+row.id,linkData=await t.get(indexPath);
     if(!linkData||now<linkData.expiresAt)return;
     const path=record(linkData.owner,linkData.dateId);
     const own=await t.get(path),pins=await t.list(entries(path),{limit:101});
     for(const pin of pins.slice(0,100)){t.del(entries(path)+'/'+pin.id);if(pin.data.hasPhoto)t.del(photos(path)+'/'+pin.id);}
     if(pins.length<=100){
      t.del(indexPath);
      if(own){const {token:_removed,...meta}=own;t.set(path,meta);}
     }
    });
   }
  },
  async checkInPhoto(token,key){
   const {path}=await publicContext(store,token);
   const row=await store.get(entries(path)+'/'+id(key));
   need(row?.hasPhoto,'not-found',privatePageError);
   const picture=await store.get(photos(path)+'/'+key);
   need(picture,'not-found',privatePageError);
   await publicContext(store,token);
   return picture;
  },
  async photo(token,person,index){
   need([0,1].includes(person)&&Number.isInteger(index)&&index>=0&&index<3,'not-found',privatePageError);
   const {date,index:found}=await publicContext(store,token);
   const uid=person===0?date.hostUid:date.selectedGuest;
   const profilePhoto=(await profile(store,uid))?.photos?.[index];
   need(profilePhoto,'not-found',privatePageError);
   const result=await media.read(uid,profilePhoto);
   await publicContext(store,token);
   need((await profile(store,uid))?.photos?.[index]===profilePhoto&&clock()<found.expiresAt,'not-found',privatePageError);
   return result;
  }
 };
}
function rowPage(rows){
 const items=rows.slice(0,25).map(r=>({at:r.data.checkedInAt,position:r.data.position,...(r.data.kind?{kind:r.data.kind}:{}),...(r.data.hasPhoto?{photoKey:r.id}:{})}));
 return {items,next:rows.length>25?{at:rows[24].data.checkedInAt,id:rows[24].id}:null};
}
module.exports={feature};
