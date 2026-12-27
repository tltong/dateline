import {createMediaLoading} from '../../../../utils/ui/media_player/loading.js';
import {mediaUrl,mediaUrlAsync,uploadProfileVideo} from '../../../../utils/video/video-transfer.js';
const editor=()=>import('../../../../utils/video/dist/profile-video-editor.js');
const api=(call,verb,payload={})=>call('datelineApi',{version:1,operation:'profileVideo.'+verb,payload}).then(r=>r.result);

export function attachProfileVideo(wrapper,call){
 const controller=new AbortController();
 const {signal}=controller;
 const $=s=>wrapper.querySelector(s);
 const player=$('[data-video-player]'), play=$('[data-video-play]'), poster=$('[data-video-poster]'), clip=$('[data-video-clip]');
 const dialog=$('.video-fullscreen');
 const file=$('[data-video-file]'), start=$('[data-video-start]'), trim=$('[data-video-trim]'), stamp=$('[data-video-stamp]');
 const preview=$('[data-video-preview]'), save=$('[data-video-save]'), remove=$('[data-video-remove]'), status=$('[data-video-status]');
 const target=wrapper.dataset.videoUid?{uid:wrapper.dataset.videoUid}:wrapper.dataset.videoDate?{dateId:wrapper.dataset.videoDate}:{};
 let currentFile, localPreview, posterUrl, clipUrl, posterRevision=0, selectionRevision=0, clipRevision=0;
 function disposeUrl(url){if(url)URL.revokeObjectURL(url);}
 function clearClip(){clip.pause();clip.removeAttribute('src');clip.load();clip.hidden=true;disposeUrl(clipUrl);clipUrl=null;}
 function clearSelection(){
  if(!file)return;
  ++selectionRevision;currentFile=null;file.value='';save.disabled=true;trim.hidden=true;
  preview.pause();preview.removeAttribute('src');preview.load();preview.hidden=true;disposeUrl(localPreview);localPreview=null;
 }
 async function updatePlayer(){
  const revision=++posterRevision;
  try{
   const result=await api(call,'read',{...target,asset:'poster'});
   if(signal.aborted||revision!==posterRevision)return;
   clearClip();disposeUrl(posterUrl);posterUrl=null;poster.removeAttribute('src');
   if(result.hasVideo){posterUrl=mediaUrl(result,'image/jpeg');poster.src=posterUrl;}
   player.hidden=!result.hasVideo;play.hidden=false;
   if(remove)remove.hidden=!result.hasVideo;
  }catch{if(!signal.aborted&&file)status.textContent='Could not load the current video. You can still pick a new one.';}
 }
 const loading=createMediaLoading($('[data-video-loading]'),{retry:()=>void loadClip()});
 async function loadClip(){
  const revision=++clipRevision,current=()=>!signal.aborted&&dialog.open&&clipRevision===revision;
  clearClip();loading.loading();
  try{
   const r=await api(call,'read',{...target,asset:'clip'});
   if(!current())return;
   if(!r.hasVideo)throw Error('Video no longer available.');
   loading.loading('Preparing video…');
   const url=await mediaUrlAsync(r,'video/mp4',current);
   if(!url||!current()){disposeUrl(url);return;}
   clipUrl=url;clip.src=clipUrl;clip.hidden=false;
   clip.play().catch(()=>{if(current()&&!clip.error)loading.info('Tap Play to start the video.');});
  }catch(e){if(current())loading.error(e?.code==='functions/not-found'?'Video unavailable.':'Could not load that video.');}
 }
 play.addEventListener('click',()=>{
  if(dialog.open)return;
  dialog.showModal();void loadClip();
 },{signal});
 clip.addEventListener('playing',()=>{if(dialog.open&&clipUrl)loading.clear();},{signal});
 clip.addEventListener('waiting',()=>{if(dialog.open&&clipUrl)loading.loading('Buffering video…');},{signal});
 clip.addEventListener('error',()=>{if(dialog.open&&clipUrl)loading.error('Video could not play.');},{signal});
 dialog.querySelector('[data-video-close]').addEventListener('click',()=>dialog.close(),{signal});
 dialog.addEventListener('close',()=>{clipRevision++;loading.clear();clearClip();if(play.isConnected)play.focus({preventScroll:true});},{signal});
 if(file){
  file.addEventListener('change',async()=>{
   const candidate=file.files?.[0];clearSelection();
   if(!candidate){status.textContent='';return;}
   status.textContent='Checking video duration…';
   const revision=selectionRevision;
   try{
    const duration=await (await editor()).durationOf(candidate);
    if(signal.aborted||revision!==selectionRevision)return;
    currentFile=candidate;
    localPreview=URL.createObjectURL(candidate);preview.src=localPreview;preview.hidden=false;
    trim.hidden=duration<=15;start.max=String(Math.max(0,duration-15));start.value='0';stamp.textContent='Start at 0 seconds';
    save.disabled=false;
    status.textContent=duration>15?'Choose the start of the 15-second clip.':candidate.size>5_000_000?'This clip will be compressed on your device.':'Ready to prepare and upload.';
   }catch(e){if(!signal.aborted&&revision===selectionRevision)status.textContent=e.message||'Choose another video.';}
  },{signal});
  start.addEventListener('input',()=>{
   const seconds=Number(start.value);stamp.textContent='Start at '+seconds.toFixed(1)+' seconds';
   if(preview.readyState>=1)preview.currentTime=seconds;
  },{signal});
  save.addEventListener('click',async()=>{
   if(!currentFile||save.disabled)return;
   save.disabled=file.disabled=start.disabled=remove.disabled=true;
   try{
    const prepared=await (await editor()).prepareClip(currentFile,Number(start.value),n=>{
      if(!signal.aborted)status.textContent='Preparing video on this device… '+Math.min(100,Math.round(n*100))+'%';
    },signal);
    if(signal.aborted)return;
    status.textContent='Uploading prepared video…';
    await uploadProfileVideo(call,prepared);
    if(signal.aborted)return;
    clearSelection();await updatePlayer();
    if(!signal.aborted)status.textContent='Profile video saved.';
   }catch(e){if(!signal.aborted)status.textContent=e.message||'Could not save the video.';}
   finally{file.disabled=start.disabled=remove.disabled=false;save.disabled=!currentFile;}
  },{signal});
  remove.addEventListener('click',async()=>{
   if(remove.disabled||!globalThis.confirm('Remove your profile video?'))return;
   remove.disabled=file.disabled=save.disabled=true;
   try{
    await api(call,'remove');
    if(signal.aborted)return;
    await updatePlayer();
    status.textContent='Profile video removed.';
   }catch(e){if(!signal.aborted)status.textContent=e.message||'Could not remove the video.';}
   finally{remove.disabled=file.disabled=false;save.disabled=!currentFile;}
  },{signal});
 }
 void updatePlayer();
 return ()=>{clipRevision++;controller.abort();if(dialog.open)dialog.close();clearClip();clearSelection();disposeUrl(posterUrl);};
}
