import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {currentPosition} from '../public/utils/location/geolocation.js';
import {shareUrl,shareControls,renderSafetyDashboard} from '../public/features/safety/share_my_date/owner.js';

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
 assert.match(html,/Anyone who gets the link/);assert.match(html,/cannot be closed early/);assert.match(html,/Create share link/);
 assert.doesNotMatch(html,/Copy link/);
 assert.match(shareControls(ui,{dateId:'d',token:'token',hasLink:true,expiresAt:123}),/Copy link/);
 assert.equal(shareControls(ui,{dateId:'d',canCreate:false,hasLink:false}),'');
});
test('single dashboard pane renders direct check-ins and a separate linked history',async()=>{
 const html=await renderSafetyDashboard({ctx:{},state:{complete:true},current:()=>true,ui,call:async(n)=>{
  if(n==='getMyRelatedDate')return {venue:{venue:'Venue',address:'Address'}};
  return {result:{active:{dateId:'x',canCheckIn:true,dateType:'Meal'},past:[{dateId:'y',dateType:'Old',token:'test'}]}};
 }});
 assert.match(html,/Active Date[\s\S]*Venue[\s\S]*Check in & share my location[\s\S]*Check in without location[\s\S]*Past Dates[\s\S]*Copy link/);
});
test('recipient HTML has only generic metadata and does not load the signed-in app',async()=>{
 const html=await readFile(new URL('../public/share/index.html',import.meta.url),'utf8');
 assert.match(html,/noindex, nofollow, noarchive/);assert.match(html,/no-referrer/);
 assert.doesNotMatch(html,/src="\/app\.js"|googleapis|og:image/);
});
