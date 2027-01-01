import test from 'node:test';
import assert from 'node:assert/strict';
import {currentCheckInPosition,nativeLocationAvailable} from '../public/features/safety/share_my_date/native_location.js';
import {handleSafetyAction} from '../public/features/safety/share_my_date/owner.js';
const uuid='12345678-1234-1234-1234-123456789abc';
const origin='https://dateline-bb0ff.web.app';
const path='/features/dating/date_objects/pages/my-dates/my-dates.html';
const time=1700000000000;
const fix={latitude:3.12,longitude:101.7,accuracy:12,capturedAt:time};
function fakeWindow(url=origin+path){
 const w=new EventTarget(),sent=[];
 Object.assign(w,{location:{href:url},sessionStorage:{getItem:()=> '1'},DatelineNative:{postMessage(){}},DatelineLocation:{postMessage:raw=>sent.push(JSON.parse(raw))}});w.top=w;
 return {w,sent,reply:data=>w.dispatchEvent(Object.assign(new Event('dateline-native-location-result'),{detail:data}))};
}
const options=w=>({windowLike:w,cryptoApi:{randomUUID:()=>uuid},now:()=>time,browserPosition:()=>assert.fail('No fallback after native request')});
test('trusted safety pages only; ordinary browser and old shell retain browser path',async()=>{
 const {w}=fakeWindow();assert.equal(nativeLocationAvailable(w),true);
 for(const other of ['/features/accounts/profile_management/pages/profile/profile.html','/share/','/native/session.html'])assert.equal(nativeLocationAvailable(fakeWindow(origin+other).w),false);
 assert.equal(nativeLocationAvailable(fakeWindow('https://example.com'+path).w),false);
 w.top={};assert.equal(nativeLocationAvailable(w),false);w.top=w;delete w.DatelineLocation;
 assert.deepEqual(await currentCheckInPosition({...options(w),browserPosition:async()=>fix}),fix);
});
test('native one-shot request sends only request id and accepts fresh matched result',async()=>{
 const {w,sent,reply}=fakeWindow();const pending=currentCheckInPosition(options(w));
 assert.deepEqual(sent,[{type:'checkInLocation',requestId:uuid}]);
 reply({requestId:'wrong',status:'success',location:fix});
 reply({requestId:uuid,status:'success',location:fix});
 assert.deepEqual(await pending,fix);
});
test('native denial, cancellation, stale and malformed fixes never fall back',async()=>{
 for(const detail of [
  {status:'denied'}, {status:'cancelled'}, {status:'disabled'}, {status:'deniedForever'},
  {status:'success',location:{...fix,capturedAt:time-30_001}},
  {status:'success',location:{...fix,latitude:99}},
  {status:'success',location:{...fix,accuracy:-1}},
 ]){
  const {w,reply}=fakeWindow();const p=currentCheckInPosition(options(w));
  reply({requestId:uuid,...detail});await assert.rejects(p,/No check-in was saved/);
 }
});
test('pagehide cancels pending location; competing request denied',async()=>{
 const {w,reply}=fakeWindow();const p=currentCheckInPosition(options(w));
 await assert.rejects(currentCheckInPosition(options(w)),/No check-in was saved/);
 w.dispatchEvent(new Event('pagehide'));reply({requestId:uuid,status:'success',location:fix});
 await assert.rejects(p,/cancelled/);
});
test('only successful current check-in calls the existing protected backend with measured fix',async()=>{
 const area={dataset:{requestId:uuid},querySelector:()=>null};const button={dataset:{id:'test-date'},closest:()=>area};
 let saved=0,rendered=0;const status={};
 const context={call:async(name,body)=>{saved++;assert.equal(name,'datelineApi');assert.deepEqual(body,{version:1,operation:'shareDate.checkIn',payload:{dateId:'test-date',requestId:uuid,location:fix}});return {result:{locationShared:true}};},render:async()=>{rendered++;},status};
 await handleSafetyAction('safetyCheckInPin',button,{...context,position:async()=>fix});assert.equal(saved,1);assert.equal(rendered,1);assert.match(status.textContent,/Location shared/);
 let current=true;await handleSafetyAction('safetyCheckInPin',button,{...context,current:()=>current,position:async()=>{current=false;return fix;}});assert.equal(saved,1);
 await assert.rejects(handleSafetyAction('safetyCheckInPin',button,{...context,position:async()=>{throw Error('No check-in was saved.');}}),/No check-in was saved/);assert.equal(saved,1);
});
