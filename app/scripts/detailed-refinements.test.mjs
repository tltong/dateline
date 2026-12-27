import test from 'node:test';
import assert from 'node:assert/strict';
import {profileGallery} from '../public/features/accounts/profile_management/components/photos.js';
import {applicationSteps} from '../public/features/dating/date_lifecycle/date_lifecycle_module.js';
import {renderDatePreview,renderDiscovery} from '../public/features/dating/date_discovery/date_discovery_module.js';
import {pageHref,readRoute} from '../public/utils/navigation/routes.mjs';
import {renderWallet} from '../public/features/payments/token_wallet/token_wallet_module.js';
const E=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const ui={E,fmt:()=> 'Tomorrow',tag:x=>'<span>'+E(x)+'</span>',btn:(a,b)=>'<button data-action="'+E(a)+'">'+E(b)+'</button>',actionForm:(a,b)=>'<form data-action="'+E(b)+'">'+E(a)+'</form>'};
test('verified-first viewer preserves photo indices and all original photos',()=>{
 const h=profileGallery([0,1,2],()=> 'data-own-photo','Profile',[false,true,false]);
 assert.deepEqual([...h.matchAll(/data-index="(\d+)"/g)].map(m=>Number(m[1])),[1,0,2]);
 assert.match(h,/data-verified="true".*data-index="1".*Photo verified/);
});
test('progress marks the applicant current stage, closed application never appears confirmed',()=>{
 assert.match(applicationSteps('accepted','accepted',false),/aria-current="step"><span class="step-number">3/);
 assert.doesNotMatch(applicationSteps('closed','confirmed',false),/aria-current/);
 assert.match(applicationSteps('confirmed','confirmed',false),/aria-current="step"><span class="step-number">4/);
});
test('date preview leads with date, age and applicant count, no self-reported profile details or precise venue',async()=>{
 const data={dateId:'date1',dateType:'Meal',openTo:'Women',applicationCount:2,area:'Bangsar',city:'KL',profile:{displayName:'Host',age:31,photos:[0,1],photoVerified:[false,true],occupation:'Hidden job'},venue:'Private venue'};
 const html=await renderDatePreview({ctx:{dateId:'date1'},state:{complete:true},call:async()=>data,current:()=>true,ui});
 assert.ok(html.indexOf('Date details')<html.indexOf('Hosted by'));
 assert.match(html,/Open to women/);assert.match(html,/2 applicants/);assert.match(html,/Host, 31/);
 assert.doesNotMatch(html,/Hidden job|Private venue/);
});
test('host gender selection survives navigation independently of Open To',()=>{
 const url=pageHref('discover',{filters:{city:'KL',hostGender:'Woman',fromDisplay:'2027-01-01',toDisplay:'2027-01-31'}});
 assert.equal(readRoute('https://test.invalid'+url).ctx.filters.hostGender,'Woman');
 assert.equal(readRoute('https://test.invalid'+url).ctx.filters.fromDisplay,'2027-01-01');
});
test('token ledger shows dated purchase and consumption without suggesting live checkout',async()=>{
 const html=await renderWallet({ctx:{},call:async n=>n==='getMyTokenWallet'?{balance:7,testCheckout:false}:n==='listMyTokenTransactions'?[{data:{reason:'stripe_purchase',amount:8,at:Date.UTC(2027,0,1)}},{data:{reason:'date_accept',amount:-1,at:Date.UTC(2027,0,2)}}]:[],ui});
 assert.match(html,/Token purchase/);assert.match(html,/Accepted applicant/);assert.match(html,/2027/);assert.doesNotMatch(html,/buyTestTokens/);
});

test('new date preview shows first arrow stage and hides listing report',async()=>{
 const data={dateId:'date1',dateType:'Meal',state:'active',openTo:'Both',area:'KL',city:'KL',profile:{displayName:'Host',photos:[],photoVerified:[]}};
 const html=await renderDatePreview({ctx:{dateId:'date1'},state:{complete:true},call:async()=>data,current:()=>true,ui});
 assert.match(html,/Date type:/);assert.match(html,/Open to men and women/);assert.match(html,/aria-current="step"><span class="step-number">1/);assert.equal((html.match(/class="pending"/g)||[]).length,3);assert.doesNotMatch(html,/Report listing|data-action="reportDate"/);
});
