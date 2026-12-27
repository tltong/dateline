import {createMediaLoading} from '../media_player/loading.js';
// Public, application-owned media. No source is attached until a viewer opens it.
export const promoSource = (width,height) => '/assets/videos/dateline-intro-'+(height>width?'portrait':'landscape')+'.mp4';
export const promoCaptions = '/assets/videos/dateline-intro-en.vtt';

export function openPromoVideo(trigger){
 if(document.querySelector('.promo-video-dialog[open]'))return;
 const dialog=document.createElement('dialog');
 dialog.className='promo-video-dialog';
 dialog.setAttribute('aria-label','See how Dateline works');
 dialog.innerHTML='<button type="button" class="promo-video-close" aria-label="Close video" autofocus>×</button><video controls playsinline preload="none" aria-label="Dateline introduction"></video><div class="promo-video-status" role="status" aria-live="polite" hidden></div>';
 const video=dialog.querySelector('video'),status=dialog.querySelector('.promo-video-status');
 const source=promoSource(window.innerWidth,window.innerHeight);
 const track=document.createElement('track');
 track.kind='captions';track.label='English';track.srclang='en';track.src=promoCaptions;
 video.append(track);
 const loading=createMediaLoading(status,{retry:()=>load()});
 const load=()=>{
  loading.loading();
  video.src=source;
  video.play().catch(()=>{if(dialog.open&&!video.error)loading.info('Tap Play to start the video.');});
 };
 video.addEventListener('playing',()=>loading.clear());
 video.addEventListener('waiting',()=>{if(dialog.open)loading.loading('Buffering video…');});
 video.addEventListener('error',()=>{if(dialog.open)loading.error();});
 const dispose=()=>{
  video.pause();video.removeAttribute('src');track.remove();video.load();dialog.remove();
  if(trigger?.isConnected)trigger.focus({preventScroll:true});
 };
 dialog.querySelector('.promo-video-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',dispose,{once:true});
 document.body.append(dialog);dialog.showModal();load();
}
if(typeof document!=='undefined'){
 document.addEventListener('click',event=>{
  const trigger=event.target.closest?.('[data-open-promo-video]');
  if(trigger){event.preventDefault();openPromoVideo(trigger);}
 });
 window.addEventListener('pagehide',()=>{
  const dialog=document.querySelector('.promo-video-dialog[open]');
  if(dialog){dialog.querySelector('video').pause();dialog.close();}
 });
}
