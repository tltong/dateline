'use strict';
const {id,need,str}=require('../../../../shared/errors');
const {accounts,drafts,eligible,calendarAge,profiles,requireEligible}=require('../../../accounts/onboarding/onboarding_module');
const {badgeView,publicProfile}=require('../../../accounts/photo_verification/verification_records');
const {blocked}=require('../../../safety/safety_module');
const {publicArea}=require('../../date_objects/domain/location_privacy');
const P=require('../../date_objects/date_objects_module');
function hostCard(p){const b=badgeView(p.photos,p.verifiedPhotos);return {displayName:p.displayName,photo:!!p.photos?.[0],profileVerified:b.profileVerified,mainPhotoVerified:!!b.photoVerified[0]};}
function feature(store,clock){
 async function hostInfo(u,d){
   const p=await store.get(profiles(d.hostUid));
   if(!p||p.hidden)return {displayName:p?.hidden?'Profile unavailable':'Deleted account',photo:false};
   return hostCard(p);
 }
 async function viewable(u,x,now,a,gender,windows,preference){
   if(!x||!publicArea(x)||x.hidden||!P.isOpen(x)||now>=P.cutoff(x)||x.hostUid===u)return false;
   if(gender&&!P.canJoin(gender,x.openTo))return false;
   if(windows.some(s=>P.slotConflict(x.startsAt,s)))return false;
   const host=await store.get(profiles(x.hostUid));
   if(!eligible(await store.get(accounts(x.hostUid)),now)||await blocked(store,u,x.hostUid)||host?.hidden)return false;
   if(['Men','Women','Both'].includes(preference)&&!P.canJoin(host?.gender,preference))return false;
   return true;
 }
 async function discoveryContext(u,from,to){
   const now=clock(),a=requireEligible(await store.get(accounts(u)),now);
   const p=await store.get(profiles(u))??await store.get(drafts(u));
   const slots=await store.list('schedules/'+u+'/confirmed',{where:[['startsAt','>',from-7200000],['startsAt','<',to+7200000]],limit:501});
   need(slots.length<=500,'resource-exhausted','Choose a narrower date range.');
   return {now,a,gender:p?.gender,preference:p?.datingPreference,country:p?.country,windows:slots.map(x=>x.data.startsAt)};
 }
 async function getDiscoverableDate(u,{dateId}){
   const d=id(dateId),v=await store.get(P.datePath(d)),now=clock();
   const {a,gender,windows,preference}=await discoveryContext(u,v?.startsAt??now,v?.startsAt??now);
   need(await viewable(u,v,now,a,gender,windows,preference),'not-found','Date unavailable.');
   const profile=await store.get(profiles(v.hostUid));
   need(profile&&!profile.hidden,'not-found','Date unavailable.');
   return {...P.visible(v,d,hostCard(profile),(await store.get(P.pair(d,u)))?.status??null),
     profile:publicProfile(profile,calendarAge(await store.get(accounts(v.hostUid)),now))};
 }
 return {viewable,discoveryContext,getDiscoverableDate,
   async listDiscoverableDates(u,x){
     const city=str(x.city??'',100,false);
     const wall=clock()+3600000;
     const from=Math.max(wall,x.from??wall),to=x.to??wall+366*86400000;
     need(Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&to>=from&&to-from<=367*86400000,'invalid-argument','Invalid date range.');
     for(const [k,valid] of [['dateType',P.TYPES],['whoPays',P.PAYS],['openTo',P.OPEN],['prestige',P.PRESTIGE]])
       if(x[k])need(valid.includes(x[k]),'invalid-argument','Invalid discovery filter.');
     const {now,a,gender,windows,preference,country:profileCountry}=await discoveryContext(u,from,to);
     const country=profileCountry??str(x.country,2).toUpperCase();
     need(['MY','SG'].includes(country),'invalid-argument','Set your profile country.');
     let cursor=x.after?{at:x.after.at,id:id(x.after.id)}:null,done=false;
     if(cursor)need(Number.isSafeInteger(cursor.at),'invalid-argument','Invalid cursor.');
     const items=[];
     if(!city){
       const cities=new Map();
       for(let page=0;page<5&&!done;page++){
         const rows=await store.list('dates',{where:[['state','in',['active','applied']],['startsAt','>=',from],['startsAt','<=',to]],order:[['startsAt','asc'],['__name__','asc']],limit:100,...(cursor?{after:[cursor.at,cursor.id]}:{})});
         for(const row of rows){
           const d=row.data;cursor={at:d.startsAt,id:row.id};
           if(d.country!==country||!d.city||cities.has(P.cityKey(country,d.city)))continue;
           if(await viewable(u,d,now,a,gender,windows,preference))cities.set(P.cityKey(country,d.city),d.city);
         }
         done=rows.length<100;
       }
       return {dates:[],cities:[...cities.values()].sort((a,b)=>a.localeCompare(b)),next:done?null:cursor};
     }

     for(let page=0;page<8&&items.length<20&&!done;page++){
       const rows=await store.list('dates',{where:[['cityKey','==',P.cityKey(country,city)],['state','in',['active','applied']],['startsAt','>=',from],['startsAt','<=',to]],order:[['startsAt','asc'],['__name__','asc']],limit:35,...(cursor?{after:[cursor.at,cursor.id]}:{})});
       if(!rows.length){done=true;break;}
       let consumed=0;
       for(const row of rows){
         const d=row.data;cursor={id:row.id,at:d.startsAt};consumed++;
         if(['dateType','whoPays','openTo','prestige'].some(k=>x[k]&&x[k]!==d[k])||!await viewable(u,d,now,a,gender,windows,preference))continue;
         const p=await store.get(P.pair(row.id,u));
         items.push(P.visible(d,row.id,await hostInfo(u,d),p?.status??null));
         if(items.length===20)break;
       }
       if(rows.length<35&&consumed===rows.length)done=true;
     }
     return {dates:items,next:!done?cursor:null};
   },
   async getDiscoveryHostProfile(u,{dateId}){
     const date=await store.get(P.datePath(id(dateId))),now=clock();
     const {a,gender,windows,preference}=await discoveryContext(u,date?.startsAt??now,date?.startsAt??now);
     const related=date&&await store.get(P.pair(dateId,u));
     need(related&&!await blocked(store,u,date.hostUid)||await viewable(u,date,now,a,gender,windows,preference),'not-found','Profile unavailable.');
     const [p,host]=await Promise.all([store.get(profiles(date.hostUid)),store.get(accounts(date.hostUid))]);need(p&&!p.hidden&&eligible(host,now),'not-found','Profile unavailable.');
     return publicProfile(p,calendarAge(host,now));
   },
 };
}
module.exports={feature};
