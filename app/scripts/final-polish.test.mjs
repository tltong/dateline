import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pageHref,readRoute} from '../public/utils/navigation/routes.mjs';
import {applicationSteps} from '../public/features/dating/date_objects/components/date-presentation.js';
import {dateCoverFields,collectDateCover} from '../public/features/dating/date_objects/components/date-cover.js';
import {profileVideoMarkup} from '../public/features/accounts/profile_management/components/profile_video_markup.js';
import {mediaUrlAsync} from '../public/utils/video/video-transfer.js';
const read=f=>readFile(new URL('../public/'+f,import.meta.url),'utf8');
test('multi-select age union round-trips and retains legacy filter links',()=>{
 const url=pageHref('discover',{filters:{ageRanges:['18-24','55+','18-24','invalid'],prestiges:['$','$$']}});
 assert.deepEqual(readRoute(url).ctx.filters.ageRanges,['18-24','55+']);
 assert.deepEqual(readRoute(url).ctx.filters.prestiges,['$','$$']);
 assert.equal(readRoute(pageHref('discover',{filters:{ageRange:'35-44'}})).ctx.filters.ageRange,'35-44');
});
test('only the completed selected date reaches concluded, expired or cancelled does not',()=>{
 for(const status of ['completed','confirmed'])assert.match(applicationSteps(status,'completed',false),/aria-current="step"><span class="step-number">5<\/span>Date concluded/);
 assert.match(applicationSteps('completed','completed',true),/aria-current="step"><span class="step-number">5<\/span>Date concluded/);
 assert.match(applicationSteps('confirmed','confirmed',false),/aria-current="step"><span class="step-number">4<\/span>Date confirmed/);
 for(const [status,state] of [['applied','applied'],['accepted','accepted'],['confirmed','confirmed'],['cancelled','cancelled'],['closed','completed']]){const steps=applicationSteps(status,state,false);assert.doesNotMatch(steps,/Date concluded/);assert.equal([...steps.matchAll(/<li /g)].length,4);}
 for(const status of ['cancelled','expired','closed'])assert.doesNotMatch(applicationSteps(status,'completed',false),/aria-current/);
});
test('new and existing date photo editors offer category photo reversal',async()=>{
 assert.match(dateCoverFields({dateType:'Meal'}),/data-use-category-photo/);
 assert.match(dateCoverFields({dateType:'Meal',hasCoverPhoto:true}),/name="removeCover"/);
 const form={elements:{coverPhoto:{files:[]},removeCover:{checked:true}}};
 assert.equal(await collectDateCover(form),null);
 assert.equal(await collectDateCover({elements:{coverPhoto:{files:[]}}}),undefined);
});
test('shared video loading appears immediately and private clip conversion yields and can cancel',async()=>{
 const data=Buffer.from('sample clip').toString('base64');const url=await mediaUrlAsync({type:'video/mp4',data},'video/mp4');
 assert.equal(await (await fetch(url)).text(),'sample clip');URL.revokeObjectURL(url);
 assert.equal(await mediaUrlAsync({type:'video/mp4',data},'video/mp4',()=>false),null);
 assert.match(profileVideoMarkup(String,{owner:true}),/data-video-loading role="status"/);
 const ui=await read('features/accounts/profile_management/components/profile_video_ui.js');
 assert.match(ui,/dialog.showModal\(\);void loadClip\(\)/);assert.match(ui,/clipRevision\+\+/);
 const promo=await read('utils/ui/promo_video/promo_video.js');assert.match(promo,/createMediaLoading/);
 const css=await read('utils/ui/styles.css');assert.match(css,/media-loading-panel progress/);assert.match(css,/profile-video-picker input\[type=file\]\{[^}]*max-width:100%/);assert.match(profileVideoMarkup(String,{owner:true,editing:true}),/class="profile-video-picker"/);
});
test('verification choices use saved photo thumbnails and short consent text',async()=>{
 const s=await read('features/accounts/photo_verification/verification_ui.js');
 assert.match(s,/verify your photo with a live selfie/i);assert.match(s,/verify-photo-choice/);assert.match(s,/expectedPhotoId:item.id/);
 assert.match(s,/href="\/privacy\/photo-verification.html"/);assert.match(s,/Agree &amp; open camera/);assert.match(s,/call\('startPhotoVerification',\{photoId:item.id\}\)/);assert.doesNotMatch(s,/About this optional check|Amazon Web Services|verify-privacy|sent to our verification provider/);
 const notice=await read('privacy/photo-verification.html');assert.match(notice,/Facial biometric processing/);assert.match(notice,/AWS Rekognition/);assert.match(notice,/Bahasa Melayu/);
 const app=await read('app.js');assert.match(app,/not a full identity or safety check/);
});
test('Google sign in keeps its existing action and shows a local official mark',async()=>{
 const s=await read('features/accounts/onboarding/pages/sign-in/sign-in.html');assert.match(s,/data-action="google"><img src="\/assets\/icons\/google-sign-in.png"/);
});

test('verified badge explains the real selfie match without technical or demo wording',async()=>{
 const app=await read('app.js');
 const dialog=app.split("if(b.dataset.action==='explainVerification')")[1].split('dialog.showModal()')[0];
 assert.ok(dialog.includes('Profile verified means at least one profile photo matched a live selfie, giving you greater confidence that the person looks like their photo. It is not a full identity or safety check.'));
 assert.doesNotMatch(dialog,/demo/i);
});
