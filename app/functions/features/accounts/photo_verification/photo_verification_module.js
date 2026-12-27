'use strict';
const {randomUUID}=require('node:crypto');
const {need,AppError}=require('../../../shared/errors');
const {accounts,drafts,profiles,requireEligible}=require('../onboarding/onboarding_module');
const {verificationPath,currentBadges,badgeView}=require('./verification_records');
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const CONSENT_NOTICE_VERSION='photo-verification-v1';
const SESSION_MS=150_000, MIN_INTERVAL_MS=12_000, PER_USER_DAY=5, PROJECT_DAY=200;
const genericUnavailable=()=>new AppError('unavailable','Photo verification is temporarily unavailable. Please try again.');
function feature({store,media,clock,provider,enabled}){
 async function current(t,u,photoId){
   requireEligible(await t.get(accounts(u)),clock());
   const draft=await t.get(drafts(u)),profile=await t.get(profiles(u));
   need(!profile?.hidden&&draft?.photos?.includes(photoId)&&(!profile||profile.photos?.includes(photoId)),
     'not-found','That saved profile photo is no longer available.');
   return {profile,draft};
 }
 return {
   async startPhotoVerification(u,{photoId,consentNoticeVersion}){
     need(enabled(u),'failed-precondition','Photo verification is not available.');
     need(typeof photoId==='string'&&uuid.test(photoId),'invalid-argument','Choose a saved profile photo.');
     // Older clients remain compatible; the updated UI sends the version on explicit consent.
     need(consentNoticeVersion===undefined||consentNoticeVersion===CONSENT_NOTICE_VERSION,'invalid-argument','Read the current verification notice.');
     const path=verificationPath(u),key=randomUUID(),at=clock(),day=Math.floor(at/86400000);
     const consent=consentNoticeVersion?{noticeVersion:consentNoticeVersion,acceptedAt:at}:null;
     const costPath='photoVerificationLimits/'+day;
     await store.atomic(async t=>{
       await current(t,u,photoId);
       const record=(await t.get(path))??{};
       need(!badgeView([photoId],record.verified).profileVerified,'failed-precondition','This photo is already verified.');
       const count=record.day===day?record.attempts:0;
       need(count<PER_USER_DAY&&(!record.lastStart||at-record.lastStart>=MIN_INTERVAL_MS),
         'resource-exhausted','Please wait before trying photo verification again.');
       const total=(await t.get(costPath))?.count??0;
       need(total<PROJECT_DAY,'resource-exhausted','Photo verification has reached its daily limit.');
       t.set(costPath,{count:total+1});
       t.set(path,{...record,day,attempts:count+1,lastStart:at,...(consent?{lastConsent:consent}:{}),attempt:{key,photoId,expiresAt:at+SESSION_MS,status:'starting',...(consent?{consent}:{})}});
     });
     let awsSessionId,credentials,region;
     try{
       const aws=provider();region=aws.region;
       // Allocate stream credentials first so a failure cannot leave a newly
       // created session for which the browser never received credentials.
       credentials=await aws.getCameraCredentials();
       awsSessionId=await aws.startLivenessSession(key);
     }catch{throw genericUnavailable();}
     await store.atomic(async t=>{
       await current(t,u,photoId);
       const record=await t.get(path);
       need(record?.attempt?.key===key&&clock()<record.attempt.expiresAt,'aborted','Start a new verification session.');
       t.set(path,{...record,attempt:{...record.attempt,awsSessionId,status:'ready'}});
     });
     return {sessionId:key,awsSessionId,credentials,region};
   },
   async finishPhotoVerification(u,{sessionId}){
     need(enabled(u),'failed-precondition','Photo verification is not available.');
     need(typeof sessionId==='string'&&uuid.test(sessionId),'invalid-argument','Invalid verification session.');
     const path=verificationPath(u),lease=randomUUID();
     const claim=await store.atomic(async t=>{
       const record=await t.get(path),a=record?.attempt;
       need(a?.key===sessionId,'not-found','Verification session unavailable.');
       await current(t,u,a.photoId);
       if(['verified','not_verified'].includes(a.status))return {status:a.status};
       need(clock()<a.expiresAt,'failed-precondition','Verification expired. Start a new session.');
       if(a.status==='checking') return {status:'pending'};
       need(a.status==='ready','failed-precondition','Verification session is not ready.');
       t.set(path,{...record,attempt:{...a,status:'checking',lease}});
       return {attempt:a};
     });
     if(!claim.attempt)return claim;
     const a=claim.attempt;
     async function resolve(status){
       return store.atomic(async t=>{
         const record=await t.get(path),latest=record?.attempt;
         need(latest?.key===sessionId&&latest.lease===lease,'aborted','Start a new verification session.');
         const {profile,draft}=await current(t,u,a.photoId);
         need(clock()<latest.expiresAt,'failed-precondition','Verification expired. Start a new session.');
         const verified=currentBadges(draft.photos,record.verified);
         if(status==='verified'){
           verified[a.photoId]=clock();
           if(profile)t.set(profiles(u),{...profile,verifiedPhotos:verified});
         }
         const attempt=status==='pending'?{...a,status:'ready'}:
           {key:a.key,photoId:a.photoId,status,expiresAt:a.expiresAt,...(a.consent?{consent:a.consent}:{})};
         t.set(path,{...record,verified,attempt});
         return {status};
       });
     }
     let outcome;
     try{
       const aws=provider(), result=await aws.getLivenessResult(a.awsSessionId);
       if(result.status==='pending')outcome='pending';
       else if(result.status!=='passed')outcome='not_verified';
       else{
         const photo=await media.read(u,a.photoId);
         outcome=await aws.compareFaces(result.reference,photo)?'verified':'not_verified';
       }
     }catch{
       await resolve('pending');
       throw genericUnavailable();
     }
     return resolve(outcome);
   }
 };
}
module.exports={feature};
