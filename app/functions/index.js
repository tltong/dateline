'use strict';
const {onCall,onRequest,HttpsError}=require('firebase-functions/v2/https');
const {onSchedule}=require('firebase-functions/v2/scheduler');
const {setGlobalOptions}=require('firebase-functions/v2');
const {defineSecret,defineString}=require('firebase-functions/params');
const logger=require('firebase-functions/logger');
const {AppError,need}=require('./shared/errors');
const {createFirebaseServices}=require('./utils/firebase/firebase_module');
const accounts=require('./features/accounts/onboarding/onboarding_module');
const {store,media,videoMedia,auth,sendPush}=createFirebaseServices(),clock=Date.now;
const life=require('./features/dating/date_lifecycle/date_lifecycle_module').feature(store,clock);
const places=require('./features/dating/venues/venues_module').feature(store,clock);
const shareModule=require('./features/safety/share_my_date/share_my_date_module');
const profileVideo=require('./features/accounts/profile_management/profile_video').feature({store,media:videoMedia,clock,
  logFailure:e=>logger.error('Profile video cleanup failed',{errorType:e?.name??'unknown',code:e?.code??null})});
const shareDate=shareModule.feature({store,media,places,clock});
const shareRecipient=shareModule.recipientEndpoint(shareDate);
const discovery=require('./features/dating/date_discovery/date_discovery_module').feature(store,clock);
const connections=require('./features/accounts/profile_management/profile_connections').feature({store,media,clock,discovery});
const {createReverseGeocoder}=require('./utils/location/reverse_geocode');
const demo=()=>process.env.FUNCTIONS_EMULATOR==='true'&&/^demo-/.test(process.env.GCLOUD_PROJECT??'');
const stripeTestKey=defineSecret('STRIPE_TEST_SECRET_KEY');
const stripeEnabled=()=>!demo()&&process.env.DATELINE_STRIPE_TEST_ENABLED==='true';
const stripeTest=require('./features/payments/token_wallet/application/stripe_test_checkout').feature({
  store,clock,enabled:stripeEnabled,stripe:()=>{
    const key=stripeTestKey.value();
    need(/^(sk|rk)_test_/.test(key),'failed-precondition','Use a Stripe sandbox key.');
    return new (require('stripe'))(key,{maxNetworkRetries:1,timeout:12000});
  }
});
const {photoVerificationAccess}=require('./features/accounts/photo_verification/verification_access');
const faceEnabled=u=>!demo()&&photoVerificationAccess(process.env,u);
let faceProvider;
const photoVerification=require('./features/accounts/photo_verification/photo_verification_module').feature({
  store,media,clock,enabled:faceEnabled,provider:()=>faceProvider??=
    require('./utils/rekognition/photo_verifier').createRekognitionVerifier({
      region:process.env.DATELINE_AWS_REGION,
      backendRoleArn:process.env.DATELINE_AWS_BACKEND_ROLE_ARN,
      cameraRoleArn:process.env.DATELINE_AWS_CAMERA_ROLE_ARN,
      audience:process.env.DATELINE_AWS_AUDIENCE,
      projectId:process.env.GCLOUD_PROJECT??process.env.GOOGLE_CLOUD_PROJECT
    })
});
const push=require('./features/notifications/notifications_module').push({store,clock,send:sendPush,enabled:()=>!demo()&&require('./features/notifications/config/push_release').enabled});
const endpoints={
  ...photoVerification,
  ...require('./features/accounts/profile_management/profile_location').feature(store,createReverseGeocoder(),clock),
  ...accounts.feature(store,media,clock,faceEnabled),
  ...require('./features/dating/date_objects/date_objects_module').feature(store,places,media,life,clock,discovery),
  listDiscoverableDates:discovery.listDiscoverableDates,getDiscoverableDate:discovery.getDiscoverableDate,getDiscoveryHostProfile:discovery.getDiscoveryHostProfile,
  ...require('./features/payments/token_wallet/token_wallet_module').feature(store,clock,stripeEnabled),
  startTokenPurchase:stripeTest.startTokenPurchase,getMyPaymentStatus:stripeTest.getMyPaymentStatus,
  ...require('./features/chat/chat_module').feature(store,media,clock),
  ...require('./features/notifications/notifications_module').feature(store,clock),
  ...require('./features/safety/safety_module').feature(store,life,auth,clock,profileVideo.erase),
  searchVenues:places.searchVenues,getVenueDetails:places.getVenueDetails,
  applyForDate:life.applyForDate,inviteToDate:life.inviteToDate,declineInvitation:life.declineInvitation,
  acceptApplicant:life.acceptApplicant,declineAcceptance:life.declineAcceptance,confirmDate:life.confirmDate,
  async tickDemoDates(_u,_x,a){need(demo()&&a.admin,'permission-denied','Emulator admin only.');return life.advanceDue();}
};
const nativeSession=require('./features/platform/native_session/native_session_module').feature({
  store,clock,getUser:auth.getUser,
  signToken:demo()?({uid})=>auth.createCustomToken(uid):
    require('./utils/firebase/custom_session_signer').createCustomSessionSigner({
      signer:'dateline-native-session-signer@dateline-bb0ff.iam.gserviceaccount.com',project:process.env.GCLOUD_PROJECT??process.env.GOOGLE_CLOUD_PROJECT
    })
});
if (!demo()) setGlobalOptions({serviceAccount:defineString('DATELINE_RUNTIME_ACCOUNT')});
const placesKey=defineSecret('PLACES_API_KEY');
const geocodingKey=defineSecret('GEOCODING_API_KEY');
const stripeTestWebhookSecret=defineSecret('STRIPE_TEST_WEBHOOK_SECRET');
const withPlaces=new Set(['createDate','updateMyDate','searchVenues','getVenueDetails','getMyDate','getMyRelatedDate','listMyDates','listMyInteractions']);
const recover=new Set(['getMyOnboarding','previewDeleteAccount','deleteMyAccount']);
for (const [name,handle] of Object.entries(endpoints)) {
 exports[name]=onCall({region:'asia-southeast1',maxInstances:10,
   ...(!demo()&&withPlaces.has(name)?{secrets:[placesKey]}:{}),
   ...(!demo()&&name==='suggestProfileLocation'?{secrets:[geocodingKey]}:{}),
   ...(!demo()&&name==='startTokenPurchase'?{secrets:[stripeTestKey]}:{}),
   ...(Object.hasOwn(photoVerification,name)?{timeoutSeconds:60,maxInstances:4}:{})},async r=>{
   if(name==='getVenueDetails'&&r.data&&Object.hasOwn(r.data,'shareView')){
     try{return await shareRecipient(r);}
     catch(e){
       if(e instanceof AppError)throw new HttpsError(e.code,e.message);
       logger.error('Shared date view failed',{errorType:e?.name??'unknown'});
       throw new HttpsError('internal','Could not open the shared date.');
     }
   }
   if(!r.auth?.uid)throw new HttpsError('unauthenticated','Sign in first.');
   if((name==='seedMyTestTokens'||name==='tickDemoDates')&&!demo())throw new HttpsError('permission-denied','Emulator only.');
   const data=r.data??{};
   if(typeof data!=='object'||Array.isArray(data))throw new HttpsError('invalid-argument','Expected an object.');
   const actor={admin:r.auth.token.admin===true,authAt:Number(r.auth.token.auth_time)*1000};
   try{
     if(!recover.has(name)){
       const account=await store.get(accounts.accounts(r.auth.uid));
       need(!account||account.status==='active','permission-denied','Account unavailable.');
     }
     return await handle(r.auth.uid,data,actor)??null;
   }catch(e){
     if(e instanceof AppError)throw new HttpsError(e.code,e.message,e.details);
     logger.error('Request failed',{name,errorType:e?.name??'unknown',code:e?.code??null});
     throw new HttpsError('internal','Could not complete this action.');
   }
 });
}
exports.advanceDateLifecycle=onSchedule({schedule:'every 1 minutes',region:'asia-southeast1',timeZone:'UTC',maxInstances:1},async event=>{
 const result=await life.advanceDue();
 // Expiry is enforced at read time; this periodic pass removes expired pins and tokens.
 const scheduled=new Date(event.scheduleTime??clock()).getUTCMinutes();
 if(scheduled%15===0)try{await shareDate.removeExpiredPins();}
 catch(e){logger.error('Shared date cleanup failed',{errorType:e?.name??'unknown'});}
 if(scheduled%15===0)try{await profileVideo.cleanup();}
 catch(e){logger.error('Profile video cleanup pass failed',{errorType:e?.name??'unknown'});}
 if(scheduled%15===0)try{await nativeSession.removeExpired();}
 catch(e){logger.error('Native session cleanup failed',{errorType:e?.name??'unknown'});}
 try{await push.dispatch();}catch(e){logger.error('Native push dispatch failed',{errorType:e?.name??'unknown'});}
 if(scheduled%15===0)try{await push.prune();}catch(e){logger.error('Native push cleanup failed',{errorType:e?.name??'unknown'});}
 return result;
});

// Same URL as the paused bootstrap. Only verified sandbox sessions may fulfil sandbox orders.
exports.stripeWebhook=onRequest({region:'asia-southeast1',invoker:'public',cors:false,
  timeoutSeconds:10,maxInstances:2,...(!demo()?{secrets:[stripeTestWebhookSecret]}:{})},
  require('./features/payments/stripe_webhook/sandbox').createHandler({fulfill:stripeTest.fulfill}));


// Harmless release check; does not read or write app data.
exports.provisioningSmoke=onCall({region:'asia-southeast1',maxInstances:1},r=>{
  if(!r.auth?.uid)throw new HttpsError('unauthenticated','Sign in first.');
  return {ok:true};
});

// Future first-party operations use an explicit signed-in gateway. Existing
// Firebase callable names and their authorization checks are unchanged.
const datelineGateway=require('./features/platform/api_gateway/api_gateway_module').gateway(
  uid=>store.get(accounts.accounts(uid)),{...shareModule.ownerOperations(shareDate),...profileVideo.operations,...connections,...nativeSession.operations,...push.operations,...require('./features/dating/date_objects/date_objects_module').coverOperations({store,clock,discovery})});
exports.datelineApi=onCall({region:'asia-southeast1',invoker:'public',maxInstances:4,timeoutSeconds:30},async request=>{
  try{return await datelineGateway(request);}
  catch(e){
    if(e instanceof AppError)throw new HttpsError(e.code,e.message);
    logger.error('Dateline gateway failed',{errorType:e?.name??'unknown'});
    throw new HttpsError('internal','Could not complete this action.');
  }
});
