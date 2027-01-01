import {nativeLivenessAvailable,startNativeLiveness} from './native_liveness.js';
const cameraUrl=new URL('../../../utils/camera/dist/liveness-camera.js',import.meta.url);
const cameraStyle=new URL('../../../utils/camera/dist/liveness-camera.css',import.meta.url);
const allowed=new Set(['image/jpeg','image/png','image/webp']);
function loadCamera(){
  if(!document.querySelector('link[data-liveness-style]')){
    const link=document.createElement('link');link.rel='stylesheet';link.href=cameraStyle.href;link.dataset.livenessStyle='';
    document.head.append(link);
  }
  return import(cameraUrl.href);
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function attachPhotoVerification(root,{state,call,onVerified,load=loadCamera}){
  if(!state.photoVerificationAvailable)return ()=>{};
  const photos=state.draft?.photos??[];
  const choices=photos.map((id,i)=>({id,i})).filter(({i})=>!state.photoVerified?.[i]);
  if(!choices.length)return ()=>{};
  let dialog,dispose,run=0;
  function stopCamera(){const fn=dispose;dispose=null;if(fn)fn();}
  function close(){
    run++;stopCamera();
    if(dialog?.open)dialog.close();
    dialog?.remove();dialog=null;
  }
  function open(photoIndex){
    close();
    dialog=document.createElement('dialog');
    dialog.className='verify-dialog';
    dialog.setAttribute('aria-label','Verify a profile photo');
    dialog.innerHTML='<h2>Verify a photo</h2><div data-verify-choices></div><img class="verify-preview" alt="Selected profile photo" hidden>'+
      '<p data-verify-consent>Verify your photo with a live selfie. This helps others feel more confident that your profile photos genuinely represent you.</p>'+
      '<p class="fine"><a href="/privacy/photo-verification.html" target="_blank" rel="noopener noreferrer">Privacy notice</a></p>'+
      '<p role="status" aria-live="polite"></p><div data-camera></div><div class="actions">'+
      '<button type="button" data-start-camera>Agree &amp; open camera</button><button type="button" data-done-verify>Cancel</button></div>';
    root.append(dialog);
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    const status=dialog.querySelector('[role=status]'),cam=dialog.querySelector('[data-camera]'),
      start=dialog.querySelector('[data-start-camera]'),image=dialog.querySelector('img'),
      list=dialog.querySelector('[data-verify-choices]'),cancel=dialog.querySelector('[data-done-verify]');
    let chosen;
    const photoLoads=new Map();
    function savedPhoto(item){
      if(!photoLoads.has(item.i)){
        photoLoads.set(item.i,call('getMyOnboarding',{photoIndex:item.i,expectedPhotoId:item.id}).then(p=>{
          if(!allowed.has(p?.type)||typeof p.data!=='string'||!p.data)throw Error('Photo unavailable');
          return 'data:'+p.type+';base64,'+p.data;
        }).catch(e=>{photoLoads.delete(item.i);throw e;}));
      }
      return photoLoads.get(item.i);
    }
    async function choose(item){
      const ticket=++run;chosen=item;start.hidden=false;start.disabled=true;start.textContent='Agree & open camera';
      image.removeAttribute('src');image.hidden=true;status.textContent='Loading the selected photo…';
      for(const b of list.querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.index)===item.i));
      try{
        const src=await savedPhoto(item);
        if(ticket!==run)return;
        image.src=src;image.hidden=false;status.textContent='';start.disabled=false;
      }catch{if(ticket===run)status.textContent='Couldn’t load this saved photo. Reopen verification to try again.';}
    }
    if(photoIndex===undefined){
      const instructions=document.createElement('p');instructions.textContent='Choose a saved photo to verify.';list.append(instructions);
      for(const item of choices){
        const b=document.createElement('button');b.type='button';b.dataset.index=String(item.i);
        b.className='verify-photo-choice';b.setAttribute('aria-label',item.i===0?'Verify main photo':'Verify photo '+(item.i+1));b.setAttribute('aria-pressed','false');
        const thumb=document.createElement('img');thumb.alt='';thumb.hidden=true;const placeholder=document.createElement('span');placeholder.textContent='Loading photo…';b.append(thumb,placeholder);
        savedPhoto(item).then(src=>{if(b.isConnected){thumb.src=src;thumb.hidden=false;placeholder.hidden=true;}}).catch(()=>{if(b.isConnected)placeholder.textContent='Photo unavailable; tap to retry';});
        b.addEventListener('click',()=>choose(item));list.append(b);
      }
      start.hidden=true;
    }
    cancel.addEventListener('click',close);
    start.addEventListener('click',async()=>{
      if(!chosen||start.disabled)return;
      const ticket=++run;
      const item=chosen;
      const current=()=>ticket===run;
      const retry=message=>{
        if(!current())return;
        run++;stopCamera();list.hidden=false;image.hidden=false;
        start.hidden=false;start.disabled=false;start.textContent='Agree & try again';status.textContent=message;
      };
      const native=nativeLivenessAvailable();
      if(!native&&(!globalThis.isSecureContext||!navigator.mediaDevices?.getUserMedia)){
        status.textContent='Camera verification is unavailable in this browser.';return;
      }
      start.disabled=true;list.hidden=true;image.hidden=true;status.textContent='Getting the camera ready…';
      try{
        if(native){
          start.hidden=true;status.textContent='Continue in the app’s camera…';
          dispose=startNativeLiveness(item.id,result=>{
            if(!current())return;
            stopCamera();
            if(result==='verified'){
              // Refresh authoritative server state; native result alone does not set a badge.
              status.textContent='Photo verified.';cancel.textContent='Done';
              cancel.addEventListener('click',onVerified,{once:true});
              dialog.addEventListener('cancel',onVerified,{once:true});
            }else if(result==='cancelled'){close();}
            else retry(result==='notVerified'?'We couldn’t verify this photo. You can try again or go back.':'The camera check couldn’t finish. Check camera permissions and try again.');
          });
          return;
        }
        // Load the SDK before creating the short-lived AWS session.
        const sdk=await load();if(!current())return;
        const session=await call('startPhotoVerification',{photoId:item.id});if(!current())return;
        start.hidden=true;status.textContent='';
        dispose=sdk.mountLivenessCamera(cam,session,{
          onCancel:close,
          onFailure:()=>retry('The camera check couldn’t finish. Check camera permissions and try again.'),
          onComplete:async()=>{
            if(!current())return;
            // Unmount after the SDK callback unwinds.
            queueMicrotask(()=>{if(current())stopCamera();});
            status.textContent='Checking your photo…';
            try{
              for(let i=0;i<5&&current();i++){
                const r=await call('finishPhotoVerification',{sessionId:session.sessionId});
                if(!current())return;
                if(r.status==='verified'){
                  status.textContent='Photo verified.';cancel.textContent='Done';
                  cancel.addEventListener('click',onVerified,{once:true});
                  dialog.addEventListener('cancel',onVerified,{once:true});
                  return;
                }
                if(r.status!=='pending'){
                  retry('We couldn’t verify this photo. You can try again or go back.');return;
                }
                await sleep(1250);
              }
              retry('The check didn’t finish. Please try again.');
            }catch{retry('The check couldn’t finish. Please try again.');}
          }
        });
      }catch(e){
        retry(e?.code==='functions/resource-exhausted'?'Please wait before starting another check.':'Couldn’t start photo verification. Please try again.');
      }
    });
    dialog.showModal();
    if(photoIndex!==undefined){
      const item=choices.find(x=>x.i===photoIndex);
      const tile=root.querySelector('[data-photo-slot="'+photoIndex+'"]');
      if(!item||tile?.querySelector('input[type=file]')?.files.length||tile?.querySelector('input[type=hidden]')?.value){
        status.textContent='Save your changes before verifying this photo.';start.hidden=true;
      }else choose(item);
    }
  }
  const handler=e=>{
    const b=e.target.closest('[data-verify-photo]');if(!b)return;
    open(b.dataset.verifyPhoto===''?undefined:Number(b.dataset.verifyPhoto));
  };
  root.addEventListener('click',handler);
  return ()=>{root.removeEventListener('click',handler);close();};
}
