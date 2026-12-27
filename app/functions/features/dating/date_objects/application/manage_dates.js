'use strict';
const {id,need,optional}=require('../../../../shared/errors');
const {accounts,eligible,calendarAge,profiles,requireComplete}=require('../../../accounts/onboarding/onboarding_module');
const {publicProfile,badgeView,preferredPhotoIndex}=require('../../../accounts/photo_verification/verification_records');
const {blocked}=require('../../../safety/safety_module');
const P={...require('../domain/date_policy'),...require('../infrastructure/date_records')};
const {checkPublicCopy,participantCanSeeVenue}=require('../domain/location_privacy');
const {prepareCover,setCover,photoEditable}=require('./date_cover');
const hostDate=(u,d)=>P.hostDates(u)+'/'+d;
function feature(store,places,media,life,clock,discovery=require('../../date_discovery/date_discovery_module').feature(store,clock)){
 const {discoveryContext,viewable}=discovery;
 const hostInfo=async (u,d)=>{
   const [p,account]=await Promise.all([store.get(profiles(d.hostUid)),store.get(accounts(d.hostUid))]);
   if(!p||p.hidden)return {displayName:p?.hidden?'Profile unavailable':'Deleted account',photo:false};
   const age=calendarAge(account,clock());const b=badgeView(p.photos,p.verifiedPhotos),index=preferredPhotoIndex(p.photos,p.verifiedPhotos);return {displayName:p.displayName,photo:!!p.photos?.[index],mainPhotoIndex:index,profileVerified:b.profileVerified,preferredPhotoVerified:!!b.photoVerified[index],...(Number.isInteger(age)?{age}:{})};
 };
 async function authorized(t,u,d,needHost=false){
   const v=await t.get(P.datePath(d));need(v,'not-found','Date not found.');
   const host=v.hostUid===u;
   const p=host?null:await t.get(P.pair(d,u));
   need(host||(!needHost&&p),'not-found','Date not found.');
   return {v,host,p};
 }
 async function venueAllowed(u,v,p){
   return !v?.hidden&&!!v&&participantCanSeeVenue(v,u,p)&&
     [await store.get(accounts(u)),await store.get(accounts(v.hostUid))].every(a=>eligible(a,clock()))&&
     !await blocked(store,u,v.hostUid);
 }
 async function userDate(u,d,own=false,summary=false){
   const {v,host,p}=await authorized(store,u,d,own);
   const data={...P.visible(v,d,await hostInfo(u,v),p?.status??null),hostUid:v.hostUid, state:v.state,locked:v.locked,
     cutoff:P.cutoff(v),selectedGuest:host?v.selectedGuest:null,viewerIsHost:host,photoEditable:host&&photoEditable(v,clock()),applicationCount:Math.max(0,v.applicationCount??0)};
   if(!host&&['confirmed','completed','cancelled'].includes(v.state)&&v.selectedGuest!==u&&p?.status==='applied')data.status='closed';
   if(host){data.comment=v.comment;data.customDateType=v.customDateType;data.areaPlaceId=v.areaPlaceId??'';}
   if(!host&&!data.area)data.city='';
   // Gate exact venue and the private note before any provider lookup.
   if(!summary&&(host||await venueAllowed(u,v,p))){
     let venue;
     try{venue=await places.venueForGuest(v.placeId);}catch{venue=null;}
     // A cancellation or block may have occurred while Google was responding.
     if(host||await venueAllowed(u,await store.get(P.datePath(d)),await store.get(P.pair(d,u)))){
       data.placeId=v.placeId;
       if(v.locationNote)data.locationNote=v.locationNote;
       data.venue=venue;
     }
   }
   return Object.fromEntries(Object.entries(data).filter(([,v])=>v!==undefined));
 }
 async function resolve(u,input){
   const d=P.normalize(input,clock());
   const p=await store.get(profiles(u));
   need(p?.country===d.country,'invalid-argument','Use your profile country.');
   const areaPlaceId=optional(input.areaPlaceId,300);
   const place=await places.resolveVenueForDate(u,{placeId:d.placeId,area:d.area,areaPlaceId,manualArea:input.manualArea===true});
   need(place.placeId===d.placeId&&place.country===d.country,'invalid-argument','The venue does not match the country.');
   if(place.timeZone)need(place.timeZone===d.timeZone,'invalid-argument','Use the venue time zone.');
   checkPublicCopy(d,place.venueTerms??[]);
   return {...d,city:place.city,cityKey:P.cityKey(d.country,place.city),area:place.area,areaPlaceId,areaReviewed:true};
 }
 async function listRefs(u,kind,before,summary=false){
   const rows=await store.list(kind==='host'?P.hostDates(u):P.related(u),{
     order:[['__name__','asc']],...(before?{after:[id(before)]}:{}),limit:25});
   const dates=[];
   dates.push(...(await Promise.all(rows.map(async row=>{try{return await userDate(u,row.id,kind==='host',summary);}catch(e){if(e.code!=='not-found')throw e;return null;}}))).filter(Boolean));
   return {dates,next:rows.length===25?rows.at(-1).id:null};
 }
 return {
   async createDate(u,{requestId,date,coverPhoto}){
     requireComplete(await store.get(accounts(u)),clock());
     const rid=id(requestId),command='dateCreates/'+u+'/requests/'+rid;
     const existing=await store.get(command);if(existing)return {dateId:existing.dateId};
     need(P.NEW_TYPES.includes(date.dateType),'invalid-argument','Choose an available date type.');
     const [d,cover]=await Promise.all([resolve(u,date),prepareCover(coverPhoto)]),dateId=id(crypto.randomUUID());
     return store.atomic(async t=>{
       requireComplete(await t.get(accounts(u)),clock());
       const prior=await t.get(command);if(prior)return {dateId:prior.dateId};
       const now=clock();need(now<P.cutoff(d),'failed-precondition','This date is too soon.');
       t.set(P.datePath(dateId),setCover(t,dateId,{...d,hostUid:u,state:'active',locked:false,selectedGuest:null,applicationCount:0,
         sequence:0,createdAt:now,updatedAt:now,dueAt:P.cutoff(d)},cover));
       t.set(hostDate(u,dateId),{at:now});t.set(command,{dateId,at:now});return {dateId};
     });
   },
   getMyDate:(u,{dateId})=>userDate(u,id(dateId),true),
   getMyRelatedDate:(u,{dateId})=>userDate(u,id(dateId)),
   listMyDates:(u,{before,summary})=>listRefs(u,'host',before,summary===true),
   listMyInteractions:(u,{before,summary})=>listRefs(u,'guest',before,summary===true),
   async listDateApplicants(u,{dateId,before}){
      const {v}=await authorized(store,u,id(dateId),true);
      const rows=await store.list(P.pairs(dateId),{order:[['__name__','asc']],...(before?{after:[id(before)]}:{}),limit:50});
      const items=[];
      for(const r of rows){
        const isBlocked=await blocked(store,u,r.id);if(isBlocked&&(!P.terminal(v.state)||r.id!==v.selectedGuest))continue;
        const profile=await store.get(profiles(r.id));
        const status=['confirmed','completed','cancelled'].includes(v.state)&&v.selectedGuest!==r.id&&r.data.status==='applied'?'closed':r.data.status;
        items.push({guestId:r.id,status,displayName:isBlocked||profile?.hidden?'Profile unavailable':profile?.displayName??'Deleted account',photo:!isBlocked&&!!profile?.photos?.[0]&&!profile?.hidden,profileAvailable:!isBlocked&&!!profile&&!profile.hidden});
      }
      return {items,next:rows.length===50?rows.at(-1).id:null};
   },
   async getApplicantProfile(u,{dateId,guestId}){
     await authorized(store,u,id(dateId),true);
     const g=id(guestId);requireComplete(await store.get(accounts(u)),clock());
     need(await store.get(P.pair(dateId,g))&&!await blocked(store,u,g),'not-found','Profile unavailable.');
     const p=await store.get(profiles(g));need(p&&!p.hidden,'not-found','Profile unavailable.');return publicProfile(p,calendarAge(await store.get(accounts(g)),clock()));
   },
   async updateMyDate(u,{dateId,date,coverPhoto}){
     const d=id(dateId);requireComplete(await store.get(accounts(u)),clock());
     await authorized(store,u,d,true);
     const [fields,cover]=await Promise.all([resolve(u,date),prepareCover(coverPhoto)]);
     return store.atomic(async t=>{
       requireComplete(await t.get(accounts(u)),clock());
       const {v}=await authorized(t,u,d,true);
       need(P.isOpen(v)&&!v.locked&&clock()<P.cutoff(v),'failed-precondition','This date is locked for editing.');
       need(P.NEW_TYPES.includes(fields.dateType)||fields.dateType===v.dateType,'invalid-argument','Choose an available date type.');
       t.set(P.datePath(d),setCover(t,d,{...v,...fields,updatedAt:clock(),dueAt:P.cutoff(fields)},cover));return {ok:true};
     });
   },
   cancelDate:life.cancelDate,
   async getDateProfilePhoto(u,{dateId,index=0,guestId}){
     const d=id(dateId),v=await store.get(P.datePath(d)),now=clock();
     need(v&&Number.isInteger(index)&&index>=0&&index<3,'not-found','Photo unavailable.');
     let target=v.hostUid;
     if(guestId){
       target=id(guestId);need(v.hostUid===u&&await store.get(P.pair(d,target))&&!await blocked(store,u,target),'not-found','Photo unavailable.');
     }else if(v.hostUid!==u) {
       const {a,gender,windows,preference}=await discoveryContext(u,v.startsAt,v.startsAt);
       const relationship=await store.get(P.pair(d,u));
       const allowed=relationship&&!await blocked(store,u,v.hostUid)||await viewable(u,v,now,a,gender,windows,preference);
       need(allowed,'not-found','Photo unavailable.');
     }
     const p=await store.get(profiles(target));need(p&&!p.hidden&&p.photos?.[index],'not-found','Photo unavailable.');
     return media.read(target,p.photos[index]);
   }
 };
}
module.exports={feature};
