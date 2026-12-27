import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const direct=process.argv.includes('--direct');
const localRequire=createRequire(new URL('../functions/index.js',import.meta.url));
let handlers,authAdmin;
if(direct){
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST&&process.env.FIREBASE_AUTH_EMULATOR_HOST&&process.env.FIREBASE_STORAGE_EMULATOR_HOST,'Start the local emulators first.');
  process.env.GCLOUD_PROJECT='demo-instadate2';
  process.env.FUNCTIONS_EMULATOR='true';
  process.env.FIREBASE_CONFIG=JSON.stringify({projectId:'demo-instadate2',storageBucket:'demo-instadate2.appspot.com'});
  handlers=localRequire('./index.js');
  authAdmin=localRequire('firebase-admin/auth').getAuth();
}
const base='http://127.0.0.1:5001/demo-instadate2/asia-southeast1/';
const auth='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key';
async function post(u,p,token){
 const response=await fetch(u,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(p),signal:AbortSignal.timeout(20000)});
 const result=await response.json();
 return {status:response.status,...result};
}
async function call(u,method,data={}){
 if(direct){
   const decoded=u?await authAdmin.verifyIdToken(u.idToken):null;
   return handlers[method].run({data,auth:decoded?{uid:decoded.uid,token:decoded}:null});
 }
 const r=await post(base+method,{data},u?.idToken);
 if(r.error)throw Object.assign(new Error(r.error.message),r.error);
 return r.result;
}
const px=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+fN1sAAAAASUVORK5CYII=','base64');
async function uploadProfilePhoto(u){
 const id=crypto.randomUUID(),path='uploads/'+u.localId+'/'+id;
 const r=await fetch('http://127.0.0.1:9199/v0/b/demo-instadate2.appspot.com/o?name='+encodeURIComponent(path),{method:'POST',
    headers:{authorization:'Firebase '+u.idToken,'content-type':'image/png','x-goog-upload-protocol':'raw'},body:px,signal:AbortSignal.timeout(15000)});
 assert.ok(r.ok,await r.text());return id;
}
async function user(name,gender){
 const u=await post(auth,{email:name+'-'+crypto.randomUUID()+'@example.test',password:'Local-test-only-42',returnSecureToken:true});
 assert.ok(u.idToken,JSON.stringify(u));
 assert.equal((await call(u,'initializeAccount',{birthYear:1990})).eligible,true);
 const id=await uploadProfilePhoto(u);
 await call(u,'saveProfileDraft',{profile:{displayName:name,fullName:name+' Private',gender,country:'MY',city:'Kuala Lumpur',photos:[id]}});
 assert.equal((await call(u,'completeProfile')).complete,true);
 assert.equal((await call(u,'seedMyTestTokens',{requestId:crypto.randomUUID()})).balance,20);
 return u;
}
if(direct)await assert.rejects(call(null,'getMyOnboarding'),{code:'unauthenticated'});
else {const result=await post(base+'getMyOnboarding',{data:{}});assert.equal(result.error.status,'UNAUTHENTICATED');}
const {host,guest}=await Promise.all([user('Host','Man'),user('Guest','Woman')]).then(([host,guest])=>({host,guest}));
const before=(await call(host,'getMyOnboarding')).draft;
const newPhoto=await uploadProfilePhoto(host);
await assert.rejects(call(host,'updateMyProfile',{profile:{...before,photos:[]}}),/at least one/);
assert.deepEqual((await call(host,'getMyOnboarding')).draft.photos,before.photos);
assert.deepEqual((await call(host,'updateMyProfile',{profile:{...before,photos:[newPhoto]}})).draft.photos,[newPhoto]);
assert.equal((await call(host,'getMyOnboarding',{photoIndex:0,expectedPhotoId:newPhoto})).type,'image/png');
console.log('Profile smoke: one photo completed onboarding, removing the last was rejected, replacement saved and read back.');
if(!direct){
// One-second H.264 test pattern created with FFmpeg, not user media.
const pattern='AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAPCbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAu10cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAKAAAABaAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAIAAABAAAAAAJlbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAwAAAAMABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAACEG1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAdBzdGJsAAAAwHN0c2QAAAAAAAAAAQAAALBhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAKAAWgBIAAAASAAAAAAAAAABFUxhdmM2MS4xOS4xMDEgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANmF2Y0MBZAAK/+EAGWdkAAqs2UKN+TARAAADAAEAAAMAGA8SJZYBAAZo6+PLIsD9+PgAAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAAHIgAAAAAAAAAGHN0dHMAAAAAAAAAAQAAAAwAAAQAAAAAFHN0c3MAAAAAAAAAAQAAAAEAAABoY3R0cwAAAAAAAAALAAAAAQAACAAAAAABAAAUAAAAAAEAAAgAAAAAAQAAAAAAAAABAAAEAAAAAAEAABQAAAAAAQAACAAAAAABAAAAAAAAAAEAAAQAAAAAAQAAEAAAAAACAAAEAAAAABxzdHNjAAAAAAAAAAEAAAABAAAADAAAAAEAAABEc3RzegAAAAAAAAAAAAAADAAAAuoAAAAQAAAADQAAAA0AAAANAAAAFgAAAA8AAAANAAAADQAAABUAAAAPAAAADQAAABRzdGNvAAAAAAAAAAEAAAPyAAAAYXVkdGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2MS43LjEwMwAAAAhmcmVlAAADmW1kYXQAAAKuBgX//6rcRem95tlIt5Ys2CDZI+7veDI2NCAtIGNvcmUgMTY0IHIzMTA4IDMxZTE5ZjkgLSBILjI2NC9NUEVHLTQgQVZDIGNvZGVjIC0gQ29weWxlZnQgMjAwMy0yMDIzIC0gaHR0cDovL3d3dy52aWRlb2xhbi5vcmcveDI2NC5odG1sIC0gb3B0aW9uczogY2FiYWM9MSByZWY9MyBkZWJsb2NrPTE6MDowIGFuYWx5c2U9MHgzOjB4MTEzIG1lPWhleCBzdWJtZT03IHBzeT0xIHBzeV9yZD0xLjAwOjAuMDAgbWl4ZWRfcmVmPTEgbWVfcmFuZ2U9MTYgY2hyb21hX21lPTEgdHJlbGxpcz0xIDh4OGRjdD0xIGNxbT0wIGRlYWR6b25lPTIxLDExIGZhc3RfcHNraXA9MSBjaHJvbWFfcXBfb2Zmc2V0PS0yIHRocmVhZHM9MyBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTMgYl9weXJhbWlkPTIgYl9hZGFwdD0xIGJfYmlhcz0wIGRpcmVjdD0xIHdlaWdodGI9MSBvcGVuX2dvcD0wIHdlaWdodHA9MiBrZXlpbnQ9MjUwIGtleWludF9taW49MTIgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD00MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjAwAIAAAAA0ZYiEABD//ubA+ZZXmQN/9eG8BvE0i5SXikwyt4PpxAM/TGgw+bPvpKOQqUjICiAAOUEVDwAAAAxBmiRsQQ/+qlUAPGAAAAAJQZ5CeIb/AJSBAAAACQGeYXRDPwC2gAAAAAkBnmNqQz8AtoEAAAASQZpoSahBaJlMCH///qmWAOaBAAAAC0GehkURLDf/AJSBAAAACQGepXRDPwC2gQAAAAkBnqdqQz8AtoAAAAARQZqrSahBbJlMCGf//p4QBswAAAALQZ7JRRUsN/8AlIEAAAAJAZ7qakM/ALaA';
const fixtureSharp=createRequire(new URL('../functions/index.js',import.meta.url))('sharp');
const patternPoster=(await fixtureSharp({create:{width:64,height:40,channels:3,background:'#542a64'}}).jpeg().toBuffer()).toString('base64');
const video=(u,op,payload={})=>call(u,'datelineApi',{version:1,operation:'profileVideo.'+op,payload}).then(r=>r.result);
assert.equal((await video(host,'save',{video:pattern,poster:patternPoster})).hasVideo,true);
assert.equal((await video(guest,'read',{uid:host.localId,asset:'clip'})).data,pattern);
await call(host,'blockUser',{targetUid:guest.localId,confirmed:true});
await assert.rejects(video(guest,'read',{uid:host.localId,asset:'poster'}),direct?{code:'not-found'}:{status:'NOT_FOUND'});
await call(host,'unblockUser',{targetUid:guest.localId});
assert.equal((await video(guest,'read',{uid:host.localId,asset:'poster'})).type,'image/jpeg');
assert.equal((await video(host,'remove')).hasVideo,false);
assert.deepEqual(await video(guest,'read',{uid:host.localId,asset:'clip'}),{hasVideo:false});
console.log('Profile video: valid MP4 accepted, private playback and block enforced, removal verified.');
}
const share=(u,operation,payload={})=>call(u,'datelineApi',{version:1,operation:'shareDate.'+operation,payload}).then(r=>r.result);
const view=(token,operation='details',options={})=>call(null,'getVenueDetails',{shareView:{token,operation,...options}});
const start=Math.floor((Date.now()+4*3600000)/60000)*60000;
const coverSharp=localRequire('sharp');
const coverPhoto={type:'image/jpeg',data:(await coverSharp({create:{width:80,height:60,channels:3,background:'#852b42'}}).jpeg().withMetadata().toBuffer()).toString('base64')};
const cover=(u,operation,payload)=>call(u,'datelineApi',{version:1,operation:'dateCover.'+operation,payload}).then(r=>r.result);
const d=(await call(host,'createDate',{requestId:crypto.randomUUID(),coverPhoto,date:{startsAt:start,localTime:new Date(start+8*3600000).toISOString().slice(0,16),timeZone:'Asia/Kuala_Lumpur',
 placeId:'demo-kuala-lumpur-cafe',country:'MY',city:'Kuala Lumpur',area:'Bukit Bintang',locationNote:'Use the side entrance.',dateType:'Meal',whoPays:'Split',openTo:'Both',prestige:'$'}})).dateId;
if(!direct){
 const c=(u,operation,payload={})=>call(u,'datelineApi',{version:1,operation:'profileConnections.'+operation,payload}).then(r=>r.result);
 const hostId={targetUid:host.localId};
 await assert.rejects(c(null,'listFavorites'),{status:'UNAUTHENTICATED'});
 await c(guest,'setFavorite',{dateId:d,favorite:true});
 assert.equal((await c(guest,'listFavorites')).items[0].displayName,'Host');
 assert.equal((await c(guest,'favoritePhoto',{...hostId,index:0})).type,'image/png');
 await call(guest,'blockUser',{...hostId,confirmed:true});
 assert.deepEqual((await c(guest,'listFavorites')).items,[]);
 assert.equal((await c(guest,'listBlocked')).items[0].displayName,'Host');
 await assert.rejects(c(guest,'getFavorite',hostId),{status:'NOT_FOUND'});
 await call(guest,'unblockUser',hostId);
 assert.deepEqual((await c(guest,'listFavorites')).items,[]);
 assert.deepEqual((await c(guest,'listBlocked')).items,[]);
 console.log('Favorites and Blocking: private save, photo, removal on block and unblock verified.');
}
const visible=(await call(guest,'listDiscoverableDates',{city:'Kuala Lumpur',country:'MY'})).dates.find(x=>x.dateId===d);
assert.ok(visible);assert.equal(visible.placeId,undefined);assert.equal(visible.hasCoverPhoto,true);assert.equal(visible.data,undefined);
assert.ok((await call(guest,'listDiscoverableDates',{city:'Kuala Lumpur',country:'MY',ageRange:'35-44',prestiges:['$','$$']})).dates.some(x=>x.dateId===d));
assert.ok(!(await call(guest,'listDiscoverableDates',{city:'Kuala Lumpur',country:'MY',ageRange:'18-24',prestiges:['$']})).dates.some(x=>x.dateId===d));
assert.ok((await call(guest,'listDiscoverableDates',{city:'Kuala Lumpur',country:'MY',ageRanges:['18-24','35-44'],prestiges:['$','$$']})).dates.some(x=>x.dateId===d));
assert.ok(!(await call(guest,'listDiscoverableDates',{city:'Kuala Lumpur',country:'MY',ageRanges:['18-24','55+']})).dates.some(x=>x.dateId===d));
assert.equal((await cover(guest,'get',{dateId:d})).type,'image/jpeg');
await assert.rejects(cover(null,'get',{dateId:d}),direct?{code:'unauthenticated'}:{status:'UNAUTHENTICATED'});
await assert.rejects(cover(guest,'update',{dateId:d,photo:null}),direct?{code:'not-found'}:{status:'NOT_FOUND'});
const directListing=await call(guest,'getDiscoverableDate',{dateId:d});
assert.equal(directListing.placeId,undefined);assert.equal(directListing.profile.displayName,'Host');
await call(guest,'applyForDate',{dateId:d,requestId:crypto.randomUUID(),message:'Hello'});
const acceptance={dateId:d,guestId:guest.localId,requestId:crypto.randomUUID()};
await call(host,'acceptApplicant',acceptance);await call(host,'acceptApplicant',acceptance);
assert.equal((await call(guest,'getMyRelatedDate',{dateId:d})).venue,undefined);
await call(guest,'confirmDate',{dateId:d,requestId:crypto.randomUUID()});
assert.equal((await call(guest,'getMyRelatedDate',{dateId:d})).locationNote,'Use the side entrance.');
assert.equal((await call(host,'getMyDate',{dateId:d})).photoEditable,true);
await cover(host,'update',{dateId:d,photo:null});
await assert.rejects(cover(guest,'get',{dateId:d}),direct?{code:'not-found'}:{status:'NOT_FOUND'});
assert.equal((await call(host,'getMyDate',{dateId:d})).hasCoverPhoto,false);
await cover(host,'update',{dateId:d,photo:coverPhoto});
assert.equal((await cover(guest,'get',{dateId:d})).type,'image/jpeg');
console.log('Date cover smoke: create, eligible read, age/price filters, guest write denial, confirmed-date photo removal and replacement passed.');
assert.ok((await call(guest,'getMyRelatedDate',{dateId:d})).venue);
assert.equal((await call(host,'getMyTokenWallet')).balance,19);
assert.equal((await share(host,'status',{dateId:d})).hasLink,false);
const hostShare=await share(host,'create',{dateId:d}),guestShare=await share(guest,'create',{dateId:d});
assert.notEqual(hostShare.token,guestShare.token);
assert.equal(hostShare.expiresAt,start+7*86400000);
const linked=await view(hostShare.token);
assert.equal(linked.status,'scheduled');assert.equal(linked.venue,'Demo Café (fictional)');
assert.equal(linked.locationNote,'Use the side entrance.');
assert.deepEqual(linked.people,[{displayName:'Host',photoCount:1,photoVerified:[false],profileVerified:false},{displayName:'Guest',photoCount:1,photoVerified:[false],profileVerified:false}]);
assert.equal((await view(hostShare.token,'photo',{person:1,index:0})).type,'image/png');
assert.equal((await view(guestShare.token)).items.length,0);
await assert.rejects(call(null,'getVenueDetails',{placeId:'demo-kuala-lumpur-cafe'}),{status:'UNAUTHENTICATED'});
await assert.rejects(share(null,'create',{dateId:d}),{status:'UNAUTHENTICATED'});
await assert.rejects(view('a'.repeat(21)+'A'),{status:'NOT_FOUND'});
if(!direct){
 const http=await fetch(base+'getVenueDetails',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({data:{shareView:{token:hostShare.token,operation:'details'}}})});
 assert.equal(http.status,200);
 assert.match(http.headers.get('cache-control')??'',/no-store/);
}
console.log('Share My Date smoke: independent links, anonymous recipient details and photo, no-store and signed-in writes passed.');
assert.equal((await call(guest,'getMyTokenWallet')).balance,19);
await call(guest,'cancelDate',{dateId:d,requestId:crypto.randomUUID()});
assert.equal((await call(host,'getMyTokenWallet')).balance,20);
assert.equal((await call(guest,'getMyRelatedDate',{dateId:d})).venue,undefined);
assert.equal((await call(host,'getMyDate',{dateId:d})).state,'cancelled');
assert.equal((await view(hostShare.token)).status,'cancelled');
assert.equal((await view(hostShare.token)).expiresAt,hostShare.expiresAt);
console.log('Emulator smoke: Auth, Storage, dates, hidden venue, tokens, cancellation passed.');

// Emulator-only clock simulation: create a real confirmed date through the API,
// then move its scheduled start into the 30-minute window without touching production.
const dbEnv=process.env.FIRESTORE_EMULATOR_HOST;
assert.match(dbEnv??'',/^(127\.0\.0\.1|localhost):\d+$/);
const {getApps,initializeApp}=localRequire('firebase-admin/app');
if(!getApps().length)initializeApp({projectId:'demo-instadate2'});
const db=localRequire('firebase-admin/firestore').getFirestore();
const d2=(await call(host,'createDate',{requestId:crypto.randomUUID(),date:{startsAt:start+3*3600000,localTime:new Date(start+11*3600000).toISOString().slice(0,16),timeZone:'Asia/Kuala_Lumpur',placeId:'demo-kuala-lumpur-cafe',country:'MY',city:'Kuala Lumpur',area:'Bukit Bintang',dateType:'Meal',whoPays:'Split',openTo:'Both',prestige:'$'}})).dateId;
await call(guest,'applyForDate',{dateId:d2,requestId:crypto.randomUUID()});
await call(host,'acceptApplicant',{dateId:d2,guestId:guest.localId,requestId:crypto.randomUUID()});
await call(guest,'confirmDate',{dateId:d2,requestId:crypto.randomUUID()});
const eHost=await share(host,'create',{dateId:d2}),eGuest=await share(guest,'create',{dateId:d2});
const early=Date.now()+20*60000;
await db.doc('dates/'+d2).update({startsAt:early,dueAt:early});
for(const u of [host,guest])await db.doc('schedules/'+u.localId+'/confirmed/'+d2).update({startsAt:early});
for(const u of [host,guest])assert.equal((await share(u,'active')).dateId,d2);
const pin=()=>({latitude:3.1,longitude:101.6,accuracy:10,capturedAt:Date.now()});
const fixturePhoto={type:'image/jpeg',data:(await localRequire('sharp')({create:{width:64,height:64,channels:3,background:'#3d6331'}}).jpeg().toBuffer()).toString('base64')};
const checkId=crypto.randomUUID();
await assert.rejects(share(host,'checkIn',{dateId:d2,requestId:checkId}),/GPS/);
await share(host,'checkIn',{dateId:d2,requestId:checkId,location:pin(),photo:fixturePhoto});
await share(host,'checkIn',{dateId:d2,requestId:checkId,location:pin(),photo:fixturePhoto});
await share(guest,'checkIn',{dateId:d2,requestId:crypto.randomUUID(),location:pin()});
assert.equal((await view(eHost.token)).items.length,1);
assert.deepEqual(await view(eHost.token,'checkInPhoto',{photoKey:checkId}),fixturePhoto);
await assert.rejects(view(eGuest.token,'checkInPhoto',{photoKey:checkId}),/unavailable/);
const started=Date.now()-60000;
await db.doc('dates/'+d2).update({startsAt:started,dueAt:started});
for(const u of [host,guest])await db.doc('schedules/'+u.localId+'/confirmed/'+d2).update({startsAt:started});
const conclusion=await share(host,'conclude',{dateId:d2,photo:fixturePhoto});
assert.equal(conclusion.expiresAt,conclusion.concludedAt+7*86400000);
assert.equal((await view(eHost.token)).status,'concluded');
assert.deepEqual(await view(eHost.token,'checkInPhoto',{photoKey:'conclusion'}),fixturePhoto);
assert.equal(await share(host,'active'),null);assert.equal((await share(guest,'active')).dateId,d2);
console.log('Active Date: both participants early check-in, GPS required, private link photo, retry, conclusion and expiry verified.');
