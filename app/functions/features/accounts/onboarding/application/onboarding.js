'use strict';
const {need,id,str,optional}=require('../../../../shared/errors');
const form=['displayName','gender','country'];
const opts=['city','fullName','education','occupation','religion','datingPreference','aboutMe'];
const {accounts,drafts,profiles}=require('../infrastructure/onboarding_repository');
const {verificationPath,currentBadges,badgeView}=require('../../photo_verification/verification_records');
const supportedCountry=v=>v==='MY'||v==='SG';
const checkCountry=({country})=>need(!country||supportedCountry(country),'invalid-argument','Choose Malaysia or Singapore.');
function year(now){return Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Kuala_Lumpur',year:'numeric'}).format(now));}
function validYear(v,now){need(Number.isInteger(v)&&v>=1900&&v<=year(now),'invalid-argument','Enter a valid birth year.');return v;}
function calendarAge(a,now){return eligible(a,now)?year(now)-a.birthYear:null;}
function eligible(a,now){return !!a&&a.status==='active'&&Number.isInteger(a.birthYear)&&year(now)-a.birthYear>=19;}
function requireEligible(a,now){need(eligible(a,now),'permission-denied','An age-eligible account is required.');return a;}
function requireComplete(a,now){requireEligible(a,now);need(a.complete===true,'failed-precondition','Complete your profile first.');return a;}
function normalize(x={}) {
  need(x&&typeof x==='object'&&!Array.isArray(x),'invalid-argument','Expected profile fields.');
  const y={};
  for(const key of [...form,...opts])y[key]=optional(key==='displayName'?(x.name??x.displayName):x[key],key==='aboutMe'?1500:120);
  y.country=y.country.toUpperCase();
  if(y.gender)need(['Man','Woman','Other'].includes(y.gender),'invalid-argument','Invalid gender.');
  y.height=x.height==null||x.height===''?null:Number(x.height);
  need(y.height===null||Number.isFinite(y.height)&&y.height>0&&y.height<=300,'invalid-argument','Invalid height.');
  y.photos=x.photos??[];
  need(Array.isArray(y.photos)&&y.photos.length<=3&&y.photos.every(v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v))&&new Set(y.photos).size===y.photos.length,'invalid-argument','Choose up to three distinct photos.');
  return y;
}
// City is no longer required or collected in the web profile form. Preserve the
// legacy value for unchanged-country records; never retain a city from another country.
function retainLegacyCity(fields,input,previous){
  if(!Object.hasOwn(input,'city')&&fields.country===previous?.country)fields.city=previous.city??'';
}
const publicFields=({fullName,...p})=>p;
const missing=x=>[...form.filter(k=>k==='country'?!supportedCountry(x.country):!x[k]),...(x.photos.length>=1?[]:['photo'])];
function feature(store,media,clock,verificationEnabled=()=>false) {
 const view=(u,a,d,v)=>({registered:!!a,birthYear:a?.birthYear??null,age:calendarAge(a,clock()),eligible:eligible(a,clock()),complete:!!a?.complete,status:a?.status??null,draft:d??{},...badgeView(d?.photos,v?.verified),photoVerificationAvailable:eligible(a,clock())&&verificationEnabled(u)});
 const reconcile=async(t,u,photos)=>{
   const path=verificationPath(u),v=await t.get(path);
   if(!v)return null;
   const verified=currentBadges(photos,v.verified);
   const attempt=v.attempt&&photos.includes(v.attempt.photoId)?v.attempt:null;
   const next={...v,verified,attempt};t.set(path,next);return next;
 };
 const verifyPhotos=async(u,f)=>{
   const checked=await Promise.all(f.photos.map(p=>media.check(u,p)));
   need(checked.every(Boolean),'failed-precondition','One or more photos could not be verified.');
 };
 return {
   initializeAccount:(u,{birthYear})=>store.atomic(async t=>{
     const a=await t.get(accounts(u)),d=await t.get(drafts(u));
     if(a)return view(u,a,d);
     const v={birthYear:validYear(birthYear,clock()),status:'active',complete:false,createdAt:clock()};
     t.set(accounts(u),v);return view(u,v,null);
   }),
   getMyOnboarding:async(u,{photoIndex,expectedPhotoId}={})=>{
     const a=await store.get(accounts(u));
     if(photoIndex===undefined)return view(u,a,await store.get(drafts(u)),eligible(a,clock())?await store.get(verificationPath(u)):null);
     requireEligible(a,clock());
     need(Number.isInteger(photoIndex)&&photoIndex>=0&&photoIndex<3,'invalid-argument','Choose a valid photo.');
     const draft=await store.get(drafts(u));
     const photoId=draft?.photos?.[photoIndex];
     need(photoId&&(expectedPhotoId===undefined||expectedPhotoId===photoId),'not-found','Photo unavailable.');
     return media.read(u,photoId);
   },
   updateBirthYear:(u,{birthYear})=>store.atomic(async t=>{
     const a=await t.get(accounts(u));need(a?.status==='active','permission-denied','Account unavailable.');
     const v={...a,birthYear:validYear(birthYear,clock()),updatedAt:clock()};t.set(accounts(u),v);
     return view(u,v,await t.get(drafts(u)));
   }),
   saveProfileDraft:(u,{profile})=>store.atomic(async t=>{
     const a=requireEligible(await t.get(accounts(u)),clock());
     need(!a.complete,'failed-precondition','Use profile editing instead.');
     const f=normalize(profile),previous=await t.get(drafts(u));if(profile.name!==undefined) f.fullName=previous?.fullName??'';retainLegacyCity(f,profile,previous);checkCountry(f);const v=await reconcile(t,u,f.photos);t.set(drafts(u),f);return view(u,a,f,v);
   }),
   completeProfile:async (u)=>{
     const first=normalize(await store.get(drafts(u))??{});
     const absent=missing(first);if(absent.length)return {complete:false,missing:absent};
     await verifyPhotos(u,first);
     return store.atomic(async t=>{
       const a=requireEligible(await t.get(accounts(u)),clock());
       if(a.complete)return {complete:true,missing:[]};
       const current=normalize(await t.get(drafts(u))??{});
       need(JSON.stringify(current)===JSON.stringify(first),'aborted','Reload the changed profile before completing.');
       const v=await reconcile(t,u,first.photos);
       t.set(profiles(u),{...publicFields(first),...(v?{verifiedPhotos:v.verified}:{})});t.set(accounts(u),{...a,complete:true});return {complete:true,missing:[]};
     });
   },
   updateMyProfile:async(u,{profile})=>{
     const f=normalize(profile);checkCountry(f);need(!missing(f).length,'invalid-argument','Keep the required fields and at least one profile photo.');
     await verifyPhotos(u,f);
     return store.atomic(async t=>{
       const a=requireComplete(await t.get(accounts(u)),clock()),p=await t.get(profiles(u));
       const previous=await t.get(drafts(u));
       if(profile.name!==undefined) f.fullName=previous?.fullName??'';
       retainLegacyCity(f,profile,previous??p);
       const v=await reconcile(t,u,f.photos);t.set(drafts(u),f);
       t.set(profiles(u),{...publicFields(f),...(p?.hidden?{hidden:true}:{}),...(v?{verifiedPhotos:v.verified}:{})});return view(u,a,f,v);
     });
   }
 };
}
module.exports={accounts,drafts,profiles,eligible,calendarAge,requireEligible,requireComplete,feature,normalize,missing};
