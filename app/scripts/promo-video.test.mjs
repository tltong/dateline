import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {promoSource,promoCaptions} from '../public/utils/ui/promo_video/promo_video.js';
const read = file=>readFile(new URL('../public/'+file,import.meta.url),'utf8');
test('intro selects portrait or landscape on explicit open by viewport orientation',()=>{
 assert.equal(promoSource(390,844),'/assets/videos/dateline-intro-portrait.mp4');
 assert.equal(promoSource(1440,900),'/assets/videos/dateline-intro-landscape.mp4');
 assert.equal(promoSource(844,390),'/assets/videos/dateline-intro-landscape.mp4');
 assert.equal(promoSource(768,1024),'/assets/videos/dateline-intro-portrait.mp4');
});
test('both sign-in and Discovery link to shared player without preloading a video',async()=>{
 for(const f of ['features/accounts/onboarding/pages/sign-in/sign-in.html','features/dating/date_discovery/pages/discover/discover.html']){
  const text=await read(f);assert.match(text,/promo_video\/promo_video.js/);assert.doesNotMatch(text,/<video|\.mp4/);
 }
 const signIn=await read('features/accounts/onboarding/pages/sign-in/sign-in.html');
 assert.match(signIn,/sign-in-hero[\s\S]*?data-open-promo-video[\s\S]*?See how Dateline works/);
 const discovery=await read('features/dating/date_discovery/date_discovery_module.js');
 assert.match(discovery,/discovery-promo.*How Dateline works/);
 assert.match(discovery,/id="more".*\+promo/);
 const source=await read('utils/ui/promo_video/promo_video.js');
 assert.match(source,/controls playsinline preload="none"/);
 assert.doesNotMatch(source,/autoplay/);
 assert.match(source,/video\.pause\(\);video\.removeAttribute\('src'\)/);
});
test('both responsive assets and English captions are local public media',async()=>{
 for(const path of [promoSource(390,844),promoSource(1440,900)]){
  const file=new URL('../public'+path,import.meta.url);const data=await readFile(file);
  assert.equal(data.subarray(4,8).toString(),'ftyp');
  assert.ok(data.indexOf(Buffer.from('moov'))<data.indexOf(Buffer.from('mdat')));
  assert.ok((await stat(file)).size<15000000);
 }
 const captions=await read(promoCaptions.slice(1));assert.match(captions,/^WEBVTT/);assert.match(captions,/00:47.940 --> 00:49.630/);
});
