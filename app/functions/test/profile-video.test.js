'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const V=require('../features/accounts/profile_management/profile_video');
const {gateway}=require('../features/platform/api_gateway/api_gateway_module');
const {MAX_VIDEO_BYTES,decode,validateVideo}=require('../utils/video/profile_video_media');
const NOW=Date.UTC(2026,9,1);
function setup(){
 let now=NOW, writes=0, storageFailure=false;
 const rows=new Map(),blobs=new Map(), removed=[];
 const tx={get:async p=>rows.get(p)??null,set:(p,v)=>rows.set(p,v),del:p=>rows.delete(p)};
 const store={...tx,atomic:async f=>f(tx),list:async(_p)=>[...rows.entries()].filter(([p,v])=>p.startsWith('profileVideoAssets/')&&v.deleteAfter<=now).map(([,data])=>({data}))};
 const media={validateVideo:async data=>{assert.ok(data.length);return 8;},validatePoster:async data=>data,
  write:async (u,k,bytes,poster)=>{if(storageFailure)throw Error('Storage unavailable');writes++;blobs.set(k,{clip:bytes,poster});},
  read:async(_u,k,part)=>({type:part==='clip'?'video/mp4':'image/jpeg',data:blobs.get(k)[part].toString('base64')}),
  remove:async(u,k)=>{removed.push([u,k]);blobs.delete(k);}};
 const v=V.feature({store,media,clock:()=>now});
 const endpoint=gateway(u=>store.get('accounts/'+u),v.operations);
 const call=(uid,verb,payload={})=>endpoint({auth:uid?{uid,token:{}}:undefined,data:{version:1,operation:'profileVideo.'+verb,payload}}).then(r=>r.result);
 for(const u of ['owner','viewer','teen']){rows.set('accounts/'+u,{birthYear:u==='teen'?2015:1990,status:'active',complete:u==='owner'});}
 rows.set('profiles/owner',{displayName:'Owner'});
 return {v,call,rows,blobs,removed,store,advance:()=>{now+=6000;},fail:()=>{storageFailure=true;},writes:()=>writes};
}
const save=(h,x='clip')=>h.call('owner','save',{video:Buffer.from(x).toString('base64'),poster:'c3RpbGw='});
test('owners can save an optional clip before completing onboarding; viewers cannot see it yet',async()=>{
 const h=setup();h.rows.set('accounts/owner',{birthYear:1990,status:'active',complete:false});
 assert.equal((await save(h)).hasVideo,true);
 assert.equal((await h.call('owner','read',{asset:'poster'})).type,'image/jpeg');
 await assert.rejects(h.call('viewer','read',{uid:'owner',asset:'clip'}),{code:'not-found'});
});
test('playback requires sign-in, allows an eligible incomplete viewer, and respects blocks in both directions',async()=>{
 const h=setup();await save(h);
 const payload={uid:'owner',asset:'clip'};
 await assert.rejects(h.call(null,'read',payload),{code:'unauthenticated'});
 await assert.rejects(h.call('teen','read',payload),{code:'permission-denied'});
 assert.equal((await h.call('viewer','read',payload)).data,'Y2xpcA==');
 for(const path of ['blocks/owner/users/viewer','blocks/viewer/users/owner']){
  h.rows.set(path,{});
  for(const asset of ['clip','poster'])await assert.rejects(h.call('viewer','read',{uid:'owner',asset}),{code:'not-found'});
  h.rows.delete(path);
 }
 h.rows.set('profiles/owner',{hidden:true});await assert.rejects(h.call('viewer','read',payload),{code:'not-found'});
});
test('replacement succeeds before deleting the old asset; failures preserve the active video',async()=>{
 const h=setup();await save(h);const first=h.rows.get('profileVideos/owner').key;
 h.advance();await save(h,'new clip');const second=h.rows.get('profileVideos/owner').key;
 assert.notEqual(first,second);assert.deepEqual(h.removed[0],['owner',first]);assert.equal(h.blobs.size,1);
 h.advance();h.fail();await assert.rejects(save(h,'lost upload'),/Storage unavailable/);
 assert.equal(h.rows.get('profileVideos/owner').key,second);
 assert.equal((await h.call('owner','read',{asset:'clip'})).data,Buffer.from('new clip').toString('base64'));
 await h.call('owner','remove');assert.equal(h.blobs.size,0);
 assert.deepEqual(await h.call('owner','read',{asset:'clip'}),{hasVideo:false});
});
test('account deletion can detach a clip atomically and cleanup removes the queued files',async()=>{
 const h=setup();await save(h);const key=h.rows.get('profileVideos/owner').key;
 await V.detach(h.store,'owner',NOW);
 assert.equal(h.rows.has('profileVideos/owner'),false);
 assert.equal(h.blobs.has(key),true);
 await h.v.cleanup();
 assert.equal(h.blobs.has(key),false);
});
test('large upload exception applies only to video save; enforces real bytes and strict base64',async()=>{
 const h=setup(),encoded=Buffer.alloc(MAX_VIDEO_BYTES+1).toString('base64');
 await assert.rejects(h.call('owner','save',{video:encoded,poster:'YQ=='}),{code:'invalid-argument'});
 await assert.rejects(h.call('owner','read',{asset:'clip',uid:'x'.repeat(20000)}),{code:'invalid-argument'});
 assert.throws(()=>decode('YQ\n=',100),{code:'invalid-argument'});
 assert.equal(h.writes(),0);
 await assert.rejects(validateVideo(Buffer.alloc(64)),{code:'invalid-argument'});
});

test('prepared media larger than the ordinary gateway budget reaches video storage',async()=>{
 const h=setup();const sample=Buffer.alloc(90_000,11).toString('base64');
 assert.equal((await h.call('owner','save',{video:sample,poster:'YQ=='})).hasVideo,true);
 assert.equal((await h.call('owner','read',{asset:'clip'})).data,sample);
});
