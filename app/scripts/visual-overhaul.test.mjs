import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {profileRows} from '../public/features/accounts/profile_management/components/photos.js';
import {renderConnections} from '../public/features/accounts/profile_management/profile_connections_module.js';
import {renderWallet} from '../public/features/payments/token_wallet/token_wallet_module.js';
import {icon} from '../public/utils/ui/icons.js';
const E=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const ui={E,btn:(action,label,attrs='')=>'<button data-action="'+action+'" '+attrs+'>'+label+'</button>'};
test('profile shows derived calendar age, never birth year',()=>{const html=profileRows({age:35,birthYear:1991,fullName:'Private',displayName:'Example'},E);assert.match(html,/Age this year<\/dt><dd>35/);assert.doesNotMatch(html,/1991|Private/);});
test('favorites use authorized lazy thumbnails and blocked profiles do not request photos',async()=>{const call=async()=>({result:{items:[{targetUid:'contact',displayName:'Test'}]}});const r={ctx:{},call,ui,current:()=>true};assert.match(await renderConnections({...r,view:'favorites'}),/data-contact-photo="contact"/);assert.doesNotMatch(await renderConnections({...r,view:'blockedContacts'}),/data-contact-photo=/);});
test('shared icon assets are local and icon names allowlisted',async()=>{const svg=await readFile(new URL('../public/assets/icons/dateline-icons-sprite.svg',import.meta.url),'utf8');for(const [key,id] of Object.entries({heart:'icon-heart',pin:'icon-location',calendar:'nav-dates',coin:'nav-tokens',person:'nav-profile',search:'nav-discovery',people:'nav-contacts'})){assert.match(svg,new RegExp('id="'+id+'"'));assert.match(icon(key),new RegExp('/assets/icons/dateline-icons-sprite.svg#'+id));}assert.equal(icon('"><script>'),'');});
test('sign-in keeps existing auth form with real input mode and uses shared hero image',async()=>{const html=await readFile(new URL('../public/features/accounts/onboarding/pages/sign-in/sign-in.html',import.meta.url),'utf8');assert.match(html,/id="auth"/);assert.match(html,/name="mode" value="signIn" checked/);assert.match(html,/name="mode" value="register"/);assert.match(html,/data-action="google"/);const css=await readFile(new URL('../public/utils/ui/styles.css',import.meta.url),'utf8');assert.match(css,/assets\/images\/asset-signin-hero.webp/);const bytes=await readFile(new URL('../public/assets/images/asset-signin-hero.webp',import.meta.url));assert.equal(bytes.subarray(8,12).toString(),'WEBP');assert.ok(bytes.length<250000);});
test('cards visibly mark approximate area, not the exact venue',async()=>{const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');const start=app.indexOf('const card=');const card=app.slice(start,app.indexOf('function setNav',start));assert.match(card,/Near '\+E\(d.area\)/);assert.doesNotMatch(card,/d\.venue|d\.placeId|d\.locationNote/);});
test('wallet keeps sandbox warning and real checkout settings; no fictional pack prices',async()=>{const call=async n=>n==='getMyTokenWallet'?{balance:7,testCheckout:false,testCheckoutAvailable:false}:n==='listMyTokenTransactions'?[]:[{id:'p',tokens:3,amountMinor:421}];const html=await renderWallet({ctx:{},call,ui});assert.match(html,/7 Tokens available/);assert.match(html,/US\$4.21/);assert.match(html,/Checkout is currently disabled/);assert.doesNotMatch(html,/data-action="buyTestTokens"/);});
test('garnet assets and actual date-type icons are local and labels explicit',async()=>{
 const {dateTypeLabel,openToLabel}=await import('../public/features/dating/date_objects/components/date-presentation.js');
 for(const [type,id] of [['Meal','meal'],['Drinks','drinks'],['Active','active'],['Movie / Show','movie'],['Other','glint']]){
  assert.match(dateTypeLabel({dateType:type},E),/Date type:/);assert.match(dateTypeLabel({dateType:type},E),new RegExp('#icon-'+id));
 }
 assert.match(openToLabel('Men'),/open-to--men.*Open to men</);assert.match(openToLabel('Women'),/open-to--women.*Open to women</);assert.match(openToLabel('Both'),/open-to--both.*Open to men and women</);assert.equal(openToLabel('unknown'),'');
 const css=await readFile(new URL('../public/assets/css/dateline-theme.css',import.meta.url),'utf8');assert.match(css,/#830F30/i);assert.match(css,/#FFDAA0/i);assert.match(css,/DM Sans/);
});
test('profile badge is an accessible informational dialog entry and shared safety page explains purpose',async()=>{
 const {profileBadge}=await import('../public/features/accounts/profile_management/components/photos.js');
 assert.match(profileBadge(true),/data-action="explainVerification" aria-haspopup="dialog"/);assert.equal(profileBadge(false),'');
 const h=await readFile(new URL('../public/share/index.html',import.meta.url),'utf8');assert.match(h,/Date Safety Check-in/);assert.match(h,/not live location tracking/);
});
