'use strict';
const {id,need,str}=require('../../../../shared/errors');
const {accounts,drafts,eligible,calendarAge,profiles,requireEligible}=require('../../../accounts/onboarding/onboarding_module');
const {badgeView,publicProfile}=require('../../../accounts/photo_verification/verification_records');
const {blocked}=require('../../../safety/safety_module');
const {publicArea}=require('../../date_objects/domain/location_privacy');
const P=require('../../date_objects/date_objects_module');
function hostCard(p,age){const b=badgeView(p.photos,p.verifiedPhotos),mainPhotoIndex=Math.max(0,b.photoVerified.indexOf(true));return {displayName:p.displayName,...(Number.isInteger(age)?{age}:{}),photo:!!p.photos?.[mainPhotoIndex],profileVerified:b.profileVerified,mainPhotoIndex,mainPhotoVerified:!!b.photoVerified[0],preferredPhotoVerified:!!b.photoVerified[mainPhotoIndex]};}
const DISCOVERY_PAGE_SIZE=10;
const ageRanges={'18-24':[18,24],'25-34':[25,34],'35-44':[35,44],'45-54':[45,54],'55+':[55,Infinity]};
function feature(store,clock){
 async function hostContext(u,uid,cache){
   if(cache?.has(uid))return cache.get(uid);
   const work=Promise.all([store.get(profiles(uid)),store.get(accounts(uid)),blocked(store,u,uid)]).then(([profile,account,isBlocked])=>({profile,account,isBlocked}));
   cache?.set(uid,work);return work;
 }
 async function viewable(u,x,now,a,gender,windows,preference,cache){
   if(!x||!publicArea(x)||x.hidden||!P.isOpen(x)||now>=P.cutoff(x)||x.hostUid===u)return false;
   if(gender&&!P.canJoin(gender,x.openTo))return false;
   if(windows.some(s=>P.slotConflict(x.startsAt,s)))return false;
   const {profile,account,isBlocked}=await hostContext(u,x.hostUid,cache);
   if(!profile||!eligible(account,now)||isBlocked||profile.hidden)return false;
   return !['Men','Women','Both'].includes(preference)||P.canJoin(profile.gender,preference);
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
   const [profile,account,relation]=await Promise.all([store.get(profiles(v.hostUid)),store.get(accounts(v.hostUid)),store.get(P.pair(d,u))]);
   need(profile&&!profile.hidden&&eligible(account,now),'not-found','Date unavailable.');
   const age=calendarAge(account,now);return {...P.visible(v,d,hostCard(profile,age),relation?.status??null),profile:publicProfile(profile,age)};
 }
 return {viewable,discoveryContext,getDiscoverableDate,
   async listDiscoverableDates(u,x){
     const city=str(x.city??'',100,false);
     const wall=clock()+3600000;
     const from=Math.max(wall,x.from??wall),to=x.to??wall+366*86400000;
     need(Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&to>=from&&to-from<=367*86400000,'invalid-argument','Invalid date range.');
     for(const [k,valid] of [['dateType',P.TYPES],['whoPays',P.PAYS],['openTo',P.OPEN],['prestige',P.PRESTIGE],['hostGender',['Man','Woman']]])
       if(x[k])need(valid.includes(x[k]),'invalid-argument','Invalid discovery filter.');
     const ageRange=x.ageRange??'';need(ageRange===''||typeof ageRange==='string'&&Object.hasOwn(ageRanges,ageRange),'invalid-argument','Invalid age range.');
     const selectedAges=x.ageRanges??(ageRange?[ageRange]:[]);need(Array.isArray(selectedAges)&&selectedAges.length<=Object.keys(ageRanges).length&&new Set(selectedAges).size===selectedAges.length&&selectedAges.every(v=>typeof v==='string'&&Object.hasOwn(ageRanges,v)),'invalid-argument','Invalid age ranges.');
     const prestiges=x.prestiges??(x.prestige?[x.prestige]:[]);need(Array.isArray(prestiges)&&prestiges.length<=3&&new Set(prestiges).size===prestiges.length&&prestiges.every(p=>P.PRESTIGE.includes(p)),'invalid-argument','Invalid prestige filter.');
     const {now,a,gender,windows,preference,country:profileCountry}=await discoveryContext(u,from,to);
     const country=profileCountry??str(x.country,2).toUpperCase();
     need(['MY','SG'].includes(country),'invalid-argument','Set your profile country.');
     let cursor=x.after?{at:x.after.at,id:id(x.after.id)}:null,done=false;
     if(cursor)need(Number.isSafeInteger(cursor.at),'invalid-argument','Invalid cursor.');
     const items=[],cache=new Map();
     if(!city){
       const cities=new Map();
       for(let page=0;page<5&&!done;page++){
         const rows=await store.list('dates',{where:[['state','in',['active','applied']],['startsAt','>=',from],['startsAt','<=',to]],order:[['startsAt','asc'],['__name__','asc']],limit:100,...(cursor?{after:[cursor.at,cursor.id]}:{})});
         for(const row of rows){
           const d=row.data;cursor={at:d.startsAt,id:row.id};
           if(d.country!==country||!d.city||cities.has(P.cityKey(country,d.city)))continue;
           if(await viewable(u,d,now,a,gender,windows,preference,cache))cities.set(P.cityKey(country,d.city),d.city);
         }
         done=rows.length<100;
       }
       return {dates:[],cities:[...cities.values()].sort((a,b)=>a.localeCompare(b)),next:done?null:cursor};
     }

     for(let page=0;page<8&&items.length<DISCOVERY_PAGE_SIZE&&!done;page++){
       const rows=await store.list('dates',{where:[['cityKey','==',P.cityKey(country,city)],['state','in',['active','applied']],['startsAt','>=',from],['startsAt','<=',to]],order:[['startsAt','asc'],['__name__','asc']],limit:35,...(cursor?{after:[cursor.at,cursor.id]}:{})});
       if(!rows.length){done=true;break;}
       // Perform independent visibility and relationship reads concurrently, but retain
       // deterministic ordered cursor consumption and the 10-result page limit.
       const checked=await Promise.all(rows.map(async row=>{
         const d=row.data;if((['dateType','whoPays','openTo'].some(k=>x[k]&&x[k]!==d[k])||prestiges.length&&!prestiges.includes(d.prestige))||!await viewable(u,d,now,a,gender,windows,preference,cache))return null;
         const [p,h]=await Promise.all([store.get(P.pair(row.id,u)),hostContext(u,d.hostUid,cache)]);
         if(x.hostGender&&h.profile.gender!==x.hostGender)return null;
         const age=calendarAge(h.account,now);if(selectedAges.length&&(!Number.isInteger(age)||!selectedAges.some(v=>{const [lo,hi]=ageRanges[v];return age>=lo&&age<=hi;})))return null;
         return P.visible(d,row.id,hostCard(h.profile,age),p?.status??null);
       }));
       let consumed=0;
       for(const [index,row] of rows.entries()){
         cursor={id:row.id,at:row.data.startsAt};consumed++;
         if(checked[index])items.push(checked[index]);
         if(items.length===DISCOVERY_PAGE_SIZE)break;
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
     // Only include dates the viewer could discover independently; never expose venue or private dates.
     const scope=await discoveryContext(u,now,now+366*86400000);
     const cache=new Map();const refs=await store.list(P.hostDates(date.hostUid),{order:[['__name__','asc']],limit:50});
     const rows=await Promise.all(refs.map(async r=>{const v=await store.get(P.datePath(r.id));if(!v||v.country!==scope.country||!await viewable(u,v,now,scope.a,scope.gender,scope.windows,scope.preference,cache))return null;return P.visible(v,r.id,hostCard(p,calendarAge(host,now)),(await store.get(P.pair(r.id,u)))?.status??null);}));
     return {...publicProfile(p,calendarAge(host,now)),hostedDates:rows.filter(Boolean).sort((a,b)=>a.startsAt-b.startsAt)};
   },
 };
}
module.exports={feature};
