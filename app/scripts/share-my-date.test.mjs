import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderDateDetails} from '../public/features/dating/date_lifecycle/date_lifecycle_module.js';
import {currentPosition} from '../public/utils/location/geolocation.js';
import {shareUrl,shareControls,loadDateSharing,renderSafetyDashboard,renderActiveCard,handleSafetyAction} from '../public/features/safety/share_my_date/owner.js';

test('capability stays in the URL fragment, not in the request path or query',()=>{
 const u=new URL(shareUrl('a'.repeat(21)+'A','https://dateline.example'));
 assert.equal(u.pathname,'/share/');assert.equal(u.search,'');assert.equal(u.hash,'#'+'a'.repeat(21)+'A');
});
test('geolocation asks for a single fresh fix without persisting the result',async()=>{
 const p=await currentPosition({provider:{getCurrentPosition(ok,_fail,options){
  assert.deepEqual(options,{enableHighAccuracy:true,timeout:8000,maximumAge:0});
  ok({coords:{latitude:3.1,longitude:101.1,accuracy:10},timestamp:5000});}}});
 assert.deepEqual(p,{latitude:3.1,longitude:101.1,accuracy:10,capturedAt:5000});
 await assert.rejects(currentPosition({provider:null}),/not available/);
});
const ui={E:v=>String(v??''),fmt:()=> 'Friday at 7 pm',btn:(_command,label)=>'<button>'+label+'</button>'};
test('confirmed date link is explicit opt-in and shows forwarding and expiry before creation',()=>{
 const html=shareControls(ui,{dateId:'d',canCreate:true,expiresAt:123});
 assert.match(html,/Anyone who gets the link/);assert.match(html,/cannot be closed early/);assert.match(html,/Create safety link/);
 assert.doesNotMatch(html,/Copy link/);
 assert.match(shareControls(ui,{dateId:'d',token:'token',hasLink:true,expiresAt:123}),/Copy link/);
 assert.equal(shareControls(ui,{dateId:'d',canCreate:false,hasLink:false}),'');
});
test('single dashboard pane renders direct check-ins and a separate linked history',async()=>{
 const html=await renderSafetyDashboard({ctx:{},state:{complete:true},current:()=>true,ui,call:async(n)=>{
  if(n==='getMyRelatedDate')return {venue:{venue:'Venue',address:'Address'}};
  return {result:{active:{dateId:'x',canCheckIn:true,dateType:'Meal'},past:[{dateId:'y',dateType:'Old',token:'test'}]}};
 }});
 assert.match(html,/Active Date[\s\S]*Venue[\s\S]*Every check-in shares[\s\S]*Check in[\s\S]*Past Dates[\s\S]*Copy link/);
 assert.doesNotMatch(html,/Check in without location/);
});
test('recipient HTML has only generic metadata and does not load the signed-in app',async()=>{
 const html=await readFile(new URL('../public/share/index.html',import.meta.url),'utf8');
 assert.match(html,/noindex, nofollow, noarchive/);assert.match(html,/no-referrer/);
 assert.doesNotMatch(html,/src="\/app\.js"|googleapis|og:image/);
});

test('confirmed date details render before the sharing request',async()=>{
 const calls=[];
 const call=async(name)=>{
  calls.push(name);
  if(name==='getMyRelatedDate')return {dateId:'d',startsAt:0,dateType:'Meal',state:'confirmed',status:'confirmed',venue:{venue:'Cafe'},locationNote:'Outside'};
  if(name==='listDateMessages')return {messages:[],people:[],hostUid:'host',guestId:'guest'};
  assert.fail('Unexpected blocking request: '+name);
 };
 const session={ctx:{dateId:'d'},current:()=>true,user:{uid:'guest'},ui:{...ui,tag:()=>'',actionForm:()=>''}};
 const html=await renderDateDetails({...session,call});
 assert.match(html,/Cafe[\s\S]*Outside[\s\S]*data-date-sharing="d"/);
 assert.deepEqual(calls,['getMyRelatedDate','listDateMessages']);
 const accepted=await renderDateDetails({...session,call:async()=>({dateId:'d',state:'accepted',status:'accepted'})});
 const otherApplicant=await renderDateDetails({...session,call:async()=>({dateId:'d',state:'confirmed',status:'applied'})});
 for(const unshared of [accepted,otherApplicant])assert.doesNotMatch(unshared,/data-date-sharing/);
});

test('late sharing controls only populate the still-current signed-in date',async()=>{
 const target={dataset:{dateSharing:'d',dateState:'confirmed'}};
 let resolve;
 const call=(name,payload)=>{
  assert.equal(name,'datelineApi');
  assert.deepEqual(payload,{version:1,operation:'shareDate.status',payload:{dateId:'d'}});
  return new Promise(done=>{resolve=done;});
 };
 let active=true;
 const pending=loadDateSharing(target,{call,ui,current:()=>active});
 assert.equal(target.innerHTML,undefined);
 active=false;
 resolve({result:{dateId:'d',canCreate:true}});
 await pending;
 assert.equal(target.innerHTML,undefined);

 const visible=loadDateSharing(target,{call,ui,current:()=>true});
 resolve({result:{dateId:'d',canCreate:true}});
 await visible;
 assert.match(target.innerHTML,/Create safety link/);
});

test('sharing lookup failure does not replace date details',async()=>{
 const target={dataset:{dateSharing:'d',dateState:'confirmed'}};
 await loadDateSharing(target,{ui,current:()=>true,call:async()=>{throw new Error('offline');}});
 assert.match(target.textContent,/temporarily unavailable/);
});

test('active card includes partner, exact venue, optional photo and one GPS action',async()=>{
 const a={dateId:'d',participant:{displayName:'Guest',photo:true},viewerIsHost:true,guestId:'g',dateType:'Meal',hasLink:true,token:'t',canCheckIn:true,canConclude:true,timeZone:'Asia/Kuala_Lumpur',items:[{at:1,position:{latitude:1},photoKey:'p'}]};
 const html=await renderActiveCard(a,{ui,current:()=>true,call:async()=>({venue:{venue:'Cafe',address:'Address'}})});
 assert.match(html,/Active Date[\s\S]*Guest[\s\S]*Cafe[\s\S]*Every check-in shares[\s\S]*Optional photo[\s\S]*Check in[\s\S]*Conclude Date[\s\S]*Check-in history[\s\S]*Photo attached[\s\S]*Safety link/);
 assert.doesNotMatch(html,/without location/);
});

import {renderMyDates} from '../public/features/dating/date_objects/date_objects_module.js';
import * as safety from '../public/features/safety/share_my_date/owner.js';
test('ongoing date already marked completed by scheduler stays pinned above upcoming and out of completed',async()=>{
 const now=Date.now(),a={dateId:'active-date',dateType:'Meal',startsAt:now-10000,state:'completed',status:'confirmed',viewerIsHost:true,participant:{displayName:'Guest'},canCheckIn:true,canConclude:true,hasLink:true,token:'token'};
 const future={dateId:'future-date',dateType:'Future date',state:'confirmed',viewerIsHost:true,startsAt:now+3*3600000};
 const closed={dateId:'past-date',dateType:'Past date',state:'completed',viewerIsHost:true,startsAt:now-24*3600000};
 const call=async(n)=>n==='listMyDates'?{dates:[a,future,closed]}:n==='listMyInteractions'?{dates:[]}:n==='listMyNotifications'?[]:n==='datelineApi'?{result:a}:n==='getMyRelatedDate'?{venue:{venue:'Cafe'}}:assert.fail(n);
 const runtime={state:{complete:true},call,current:()=>true,ui:{...ui,tag:()=>''},safety};
 const upcoming=await renderMyDates({...runtime,ctx:{}});assert.match(upcoming,/Active Date[\s\S]*Guest[\s\S]*Future date/);assert.doesNotMatch(upcoming,/Past date/);
 const completed=await renderMyDates({...runtime,ctx:{tab:'completed'}});assert.match(completed,/Past date/);assert.doesNotMatch(completed,/Active Date|Future date/);
});
test('browser GPS denial does not save a timestamp-only check-in',async()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{geolocation:{getCurrentPosition(_ok,fail){fail(new Error('Denied'));}}}});
 try{
  const button={dataset:{id:'d'},closest:()=>null};
  await assert.rejects(handleSafetyAction('safetyCheckInPin',button,{call:()=>assert.fail('Should not write without GPS'),render:()=>assert.fail('Should not render success'),status:{}}),/No check-in was saved/);
 }finally{if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator;}
});
