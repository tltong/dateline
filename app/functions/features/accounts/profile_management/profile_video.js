'use strict';
const {randomUUID}=require('node:crypto');
const {need,id}=require('../../../shared/errors');
const {accounts,profiles,requireEligible,eligible}=require('../onboarding/onboarding_module');
const {blocked}=require('../../safety/infrastructure/block_repository');
const {MAX_VIDEO_BYTES,MAX_POSTER_BYTES,MAX_REQUEST_BYTES,decode}=require('../../../utils/video/profile_video_media');
const activePath=u=>'profileVideos/'+id(u);
const assetPath=key=>'profileVideoAssets/'+id(key);
const expire=(t,u,active,now)=>{if(active)t.set(assetPath(active.key),{uid:u,key:active.key,deleteAfter:now});};
const detach=async(t,u,now)=>{
  const active=await t.get(activePath(u));
  expire(t,u,active,now);t.del(activePath(u));
  return active;
};
function feature({store,media,clock=Date.now,logFailure=()=>{}}){
  async function erase(entry){
    if(!entry)return;
    try{
      await media.remove(entry.uid,entry.key);
      await store.atomic(async t=>t.del(assetPath(entry.key)));
    }catch(e){logFailure(e);}
  }
  async function owner(t,u){return requireEligible(await t.get(accounts(u)),clock());}
  async function authorize(t,u,v){
    await owner(t,u);
    if(u!==v){
      const [a,p,isBlocked]=await Promise.all([t.get(accounts(v)),t.get(profiles(v)),blocked(t,u,v)]);
      need(eligible(a,clock())&&a.complete===true&&p&&!p.hidden&&!isBlocked,'not-found','Video unavailable.');
    }
    return t.get(activePath(v));
  }
  async function save(u,{video,poster}){
    await owner(store,u);
    video=decode(video,MAX_VIDEO_BYTES);poster=decode(poster,MAX_POSTER_BYTES);
    const key=randomUUID();
    await store.atomic(async t=>{
      await owner(t,u);
      const rate='profileVideoUploadLimits/'+u, now=clock(), last=await t.get(rate);
      need(!last||now-last.at>=5000,'resource-exhausted','Wait a few seconds before uploading again.');
      t.set(rate,{at:now});
      t.set(assetPath(key),{uid:u,key,deleteAfter:now+3600000});
    });
    let duration,previous;
    try{
      duration=await media.validateVideo(video);
      poster=await media.validatePoster(poster);
      await media.write(u,key,video,poster);
    }catch(e){await erase({uid:u,key});throw e;}
    // Do not delete an upload if the transaction outcome is uncertain. Its
    // staged cleanup record will expire only if it never became active.
    previous=await store.atomic(async t=>{
      await owner(t,u);
      const staged=await t.get(assetPath(key)),old=await t.get(activePath(u));
      need(staged?.uid===u&&staged.deleteAfter>clock(),'aborted','Upload expired. Choose the video again.');
      t.set(activePath(u),{uid:u,key,duration});
      t.set(assetPath(key),{uid:u,key});
      expire(t,u,old,clock());
      return old;
    });
    await erase(previous);
    return {hasVideo:true,duration};
  }
  async function remove(u){
    const old=await store.atomic(async t=>{await owner(t,u);return detach(t,u,clock());});
    await erase(old);return {hasVideo:false};
  }
  async function read(u,{uid,dateId,asset}){
    let v=uid??u;
    if(dateId){
      const d=await store.get('dates/'+id(dateId));
      need(d?.hostUid,'not-found','Video unavailable.');
      v=d.hostUid;
    }
    const video=await authorize(store,u,v);
    if(!video)return {hasVideo:false};
    const data=await media.read(v,video.key,asset);
    const current=await authorize(store,u,v);
    need(current?.key===video.key,'not-found','Video unavailable.');
    return {hasVideo:true,duration:video.duration,...data};
  }
  const keys=(p,allowed)=>need(Object.keys(p).every(k=>allowed.includes(k)),'invalid-argument','Invalid profile video request.');
  const operations={
    'profileVideo.save':{policy:'active-account',maxBytes:MAX_REQUEST_BYTES,parse(p){keys(p,['video','poster']);return p;},run:(x,a)=>save(a.uid,x)},
    'profileVideo.read':{policy:'active-account',parse(p){keys(p,['uid','dateId','asset']);need(!(p.uid&&p.dateId)&&['poster','clip'].includes(p.asset),'invalid-argument','Invalid video request.');return {...p,...(p.uid!==undefined?{uid:id(p.uid)}:{}),...(p.dateId!==undefined?{dateId:id(p.dateId)}:{})};},run:(x,a)=>read(a.uid,x)},
    'profileVideo.remove':{policy:'active-account',parse(p){keys(p,[]);return p;},run:(_,a)=>remove(a.uid)}
  };
  return {operations,erase,cleanup:async()=>{
    const entries=await store.list('profileVideoAssets',{where:[['deleteAfter','<=',clock()]],order:[['deleteAfter','asc']],limit:30});
    for(let i=0;i<entries.length;i+=5)await Promise.all(entries.slice(i,i+5).map(e=>erase(e.data)));
  }};
}
module.exports={feature,detach};
