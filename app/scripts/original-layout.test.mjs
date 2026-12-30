import test from 'node:test';
import assert from 'node:assert/strict';
import {renderNewDate,renderEditDate,selectedVenue} from '../public/features/dating/date_objects/date_objects_module.js';
import {renderProfile} from '../public/features/accounts/profile_management/profile_management_module.js';
import {collectProfilePhotos} from '../public/features/accounts/profile_management/components/photos.js';
const E=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const ui={E,form:(id,body,btn)=>'<form id="'+id+'">'+body+'<button>'+btn+'</button></form>',
 inpt:(key,label,val,attrs)=>'<label>'+label+'<input name="'+key+'" value="'+E(val)+'" '+(attrs??'')+'></label>',
 select:(key,label)=>'<label>'+label+'<select name="'+key+'"></select></label>',btn:(key,label)=>'<button>'+label+'</button>'};
function ordered(html,...parts){
 let last=-1;
 for(const part of parts){const n=html.indexOf(part);assert.ok(n>last,part+' missing or out of order');last=n;}
}
test('Create Date puts time, location and dropdowns in the original order',()=>{
 const html=renderNewDate({state:{complete:true,draft:{country:'SG'}},ui});
 ordered(html,'Select Date &amp; Time','Date Location','Country','City','Enter location','Location note (optional)','Date Type','Who Pays','Open To','Prestige','About this date','>Create Date<');
 assert.match(html,/name="comment" rows="3" maxlength="1000" aria-describedby="date-comment-privacy" placeholder="Tell people what makes this date special\. Give them a reason to join you\."/);
 assert.match(html,/<\/textarea><\/label><p class="fine" id="date-comment-privacy">Do not include the exact address\.<\/p>/);
 assert.match(html,/name="countryDisplay" value="Singapore" readonly/);
 assert.match(html,/name="city" value="" readonly/);
 const els=Object.fromEntries(['placeId','country','city','area','timeZone'].map(k=>[k,{value:''}]));
 selectedVenue({elements:els},{placeId:'venue1',country:'SG',city:'Singapore'});
 assert.equal(els.timeZone.value,'Asia/Singapore');
 assert.equal(els.city.value,'Singapore');assert.equal(els.city.readOnly,true);
 selectedVenue({elements:els},{placeId:'venue2',country:'SG',city:''});assert.equal(els.city.readOnly,false);
});
test('My Profile and Edit Profile put photos first and keep private fields out of the view',()=>{
 const state={eligible:true,registered:true,complete:true,birthYear:1990,draft:{photos:['a','b','c'],displayName:'Public name',fullName:'Private name',city:'KL',country:'MY'}};
 const viewed=renderProfile({state,user:{uid:'user'},ui});
 ordered(viewed,'profile-carousel','Public name','Country','Edit Profile');
 assert.doesNotMatch(viewed,/Private name|>City<|>KL</);
 const edited=renderProfile({state,user:{uid:'user'},ctx:{editProfile:true},ui});
 ordered(edited,'editor-photos','Gender','Name','About you','Location','Save profile');
 assert.equal([...edited.matchAll(/data-open-photo/g)].length,3);
});
test('profile photo edit previews replace or remove the intended slot and preserve required count',async()=>{
 const newFile={size:50},upload=async f=>{assert.equal(f,newFile);return 'next';};
 assert.deepEqual(await collectProfilePhotos(['a','b','c'],{photo1:newFile},upload,true),['a','next','c']);
 assert.deepEqual(await collectProfilePhotos(['a','b','c'],{removePhoto1:'1'},upload,true),['a','c']);
 assert.deepEqual(await collectProfilePhotos(['a'],{photo0:newFile},upload,true),['next']);
 assert.deepEqual(await collectProfilePhotos(['a'],{removePhoto0:'1',photo2:newFile},upload,true),['next']);
 await assert.rejects(collectProfilePhotos(['a'],{removePhoto0:'1'},upload,true),/Keep at least one/);
 await assert.rejects(collectProfilePhotos(['a'],{photo0:newFile},async()=>{throw Error('Storage unavailable.');},true),/Photo 1: Storage unavailable/);
 assert.deepEqual(await collectProfilePhotos(['a','b','c'],{removePhoto1:'1'},upload,false),['a','c']);
});
test('the applicant profile route is wired to its renderer',async()=>{
 const {readFile}=await import('node:fs/promises');
 const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(app,/const renderers=\{[^}]*guestProfile:renderGuestProfile/);
});
test('the optional location note is blank on create and escaped on edit and detail',async()=>{
 const locNote=/<textarea name="locationNote"[^>]* maxlength="300"[^>]*>(.*?)<\/textarea>/;
 const state={complete:true,draft:{country:'MY'}};
 assert.equal(renderNewDate({state,ui}).match(locNote)?.[1],'');
 const note='Meet at <the entrance> & ask for a table';
 const date={dateId:'date1',locationNote:note,state:'active',viewerIsHost:true,photoEditable:true,cutoff:Date.now()+3600000,venue:{venue:'Cafe'}};
 assert.equal(renderEditDate({state,ui,ctx:{date}}).match(locNote)?.[1],E(note));
 date.state='completed';
 const {renderDateDetails}=await import('../public/features/dating/date_lifecycle/date_lifecycle_module.js');
 const view={current:()=>true,ui:{...ui,fmt:()=>'',tag:()=>''},ctx:{dateId:'date1'},call:async n=>n==='listDateApplicants'?{items:[]}:date};
 const html=await renderDateDetails(view);
 ordered(html,'Cafe','Location note:',E(note));
 assert.doesNotMatch(html,/<the entrance>/);
 delete date.locationNote;
 assert.doesNotMatch(await renderDateDetails(view),/Location note:/);
});
test('both own profile views offer verification only for saved unverified photos',()=>{
 const state={eligible:true,registered:true,complete:true,photoVerificationAvailable:true,profileVerified:true,
   photoVerified:[false,true,false],draft:{photos:['main','verified','other'],displayName:'Public name'}};
 const viewed=renderProfile({state,user:{uid:'user'},ui});
 ordered(viewed,'profile-carousel','Verify a photo','Public name','Profile verified');
 assert.equal([...viewed.matchAll(/data-photo-verified/g)].length,1);
 const edited=renderProfile({state,user:{uid:'user'},ctx:{editProfile:true},ui});
 assert.match(edited,/data-verify-photo="0"/);
 assert.doesNotMatch(edited,/data-verify-photo="1"/);
 assert.match(edited,/data-verify-photo="2"/);
 assert.doesNotMatch(renderProfile({state:{...state,photoVerificationAvailable:false},user:{uid:'user'},ui}),/data-verify-photo/);
});

test('date form separates the reviewed public neighbourhood and private note',()=>{
 const state={complete:true,draft:{country:'MY'}};
 const html=renderNewDate({state,ui});
 ordered(html,'Enter location','Location note (optional)','confirmed guest','Area shown in Discovery','Google suggests a broad area','No area is selected.');
 assert.doesNotMatch(html,/Defaults to venue city/);
 const date={dateId:'date1',viewerIsHost:true,state:'active',photoEditable:true,cutoff:Date.now()+3600000,area:'Bukit Bintang',city:'Kuala Lumpur',country:'MY',areaPlaceId:'chosen-area',venue:{venue:'Private cafe'}};
 const edit=renderEditDate({state,ui,ctx:{date}});
 assert.match(edit,/Discovery will show: Bukit Bintang, Kuala Lumpur/);
 assert.doesNotMatch(edit,/Discovery will show:[^<]*Private cafe/);
 const els=Object.fromEntries(['placeId','country','city','area','areaPlaceId','timeZone'].map(k=>[k,{value:'old'}]));
 selectedVenue({elements:els},{placeId:'new',country:'MY',city:'Kuala Lumpur'});
 assert.equal(els.area.value,'');assert.equal(els.areaPlaceId.value,'');
});

test('the accepted guest sees the confirm action without venue or note',async()=>{
 const {renderDateDetails}=await import('../public/features/dating/date_lifecycle/date_lifecycle_module.js');
 const date={dateId:'date1',viewerIsHost:true,state:'active',photoEditable:true,cutoff:Date.now()+3600000,area:'Bukit Bintang',state:'accepted',status:'accepted',viewerIsHost:false,cutoff:Date.now()+60000,hostUid:'host'};
 const html=await renderDateDetails({current:()=>true,ctx:{dateId:'date1'},user:{uid:'guest'},call:async()=>date,
  ui:{...ui,fmt:()=>'',tag:()=>'',actionForm:label=>label}});
 ordered(html,'Application progress','Confirm for 1 token','The exact venue appears after you confirm.','Conversation');assert.doesNotMatch(html,/Bukit Bintang/);
 assert.doesNotMatch(html,/Location note:/);
});

test('direct Create Date requests from incomplete profiles render a link to Profile rather than a form',()=>{
 const html=renderNewDate({state:{complete:false,draft:{country:'MY'}},ui});
 assert.match(html,/Complete your profile before creating a date/);
 assert.match(html,/href="[^"]*profile.html"/);
 assert.doesNotMatch(html,/<form id="date"/);
});
