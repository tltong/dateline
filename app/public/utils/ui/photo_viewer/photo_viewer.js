// A shared, data-source-independent, fullscreen photo viewer.
// The supplied loader remains responsible for access-controlled image retrieval.
export function createPhotoViewer({container=document.body,load}){
 const dialog=document.createElement('dialog');dialog.className='photo-viewer immersive-photo';dialog.setAttribute('aria-label','Full screen photos');
 dialog.innerHTML='<button type="button" class="viewer-close" data-close aria-label="Close photo">×</button><button type="button" class="viewer-prev" data-prev aria-label="Previous photo">‹</button><button type="button" class="viewer-next" data-next aria-label="Next photo">›</button><div class="photo-stage"><img alt=""><p role="status"></p></div><span class="viewer-verified" hidden>Photo verified</span>';
 container.append(dialog);
 const stage=dialog.querySelector('.photo-stage'),image=stage.querySelector('img'),status=stage.querySelector('p'),verified=dialog.querySelector('.viewer-verified');
 let photos=[],index=0,seq=0,scale=1,x=0,y=0,start=null,pinch=null;
 const reset=()=>{scale=1;x=0;y=0;transform();};const transform=()=>{image.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';};
 function zoom(next){scale=Math.max(1,Math.min(5,next));if(scale===1){x=0;y=0;}else{const mx=stage.clientWidth*(scale-1)/2,my=stage.clientHeight*(scale-1)/2;x=Math.max(-mx,Math.min(mx,x));y=Math.max(-my,Math.min(my,y));}transform();}
 async function at(i){
  if(i<0||i>=photos.length)return;
  const turn=++seq;index=i;reset();image.removeAttribute('src');status.textContent='Loading photo…';verified.hidden=!photos[i].verified;
  dialog.querySelector('[data-prev]').hidden=i===0;dialog.querySelector('[data-next]').hidden=i===photos.length-1;
  try{const src=await load(photos[i]);if(turn!==seq||!dialog.open)return;if(!src)throw Error('Photo unavailable.');image.src=src;image.alt='Profile photo';status.textContent='';}catch{if(turn===seq)status.textContent='Photo unavailable.';}
 }
 const open=(items,i=0)=>{if(!items.length)return;photos=items;if(!dialog.open)dialog.showModal();void at(i);};
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 dialog.querySelector('[data-prev]').onclick=()=>at(index-1);dialog.querySelector('[data-next]').onclick=()=>at(index+1);
 dialog.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')at(index-1);if(e.key==='ArrowRight')at(index+1);});
 dialog.addEventListener('close',()=>{seq++;image.removeAttribute('src');reset();});
 const distance=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
 stage.addEventListener('touchstart',e=>{if(e.touches.length===2){pinch={distance:distance(e.touches),scale};start=null;}else if(e.touches.length===1){start={x:e.touches[0].clientX,y:e.touches[0].clientY,panX:x,panY:y};}},{passive:true});
 stage.addEventListener('touchmove',e=>{if(e.touches.length===2&&pinch){e.preventDefault();zoom(pinch.scale*distance(e.touches)/Math.max(1,pinch.distance));}else if(e.touches.length===1&&start&&scale>1){e.preventDefault();x=start.panX+e.touches[0].clientX-start.x;y=start.panY+e.touches[0].clientY-start.y;zoom(scale);}},{passive:false});
 stage.addEventListener('touchend',e=>{if(pinch){if(!e.touches.length)pinch=null;start=null;return;}if(start&&scale===1&&!e.touches.length){const delta=e.changedTouches[0].clientX-start.x;if(Math.abs(delta)>42)at(index+(delta<0?1:-1));}start=null;},{passive:true});
 stage.addEventListener('dblclick',()=>zoom(scale===1?2.5:1));stage.addEventListener('wheel',e=>{if(e.ctrlKey){e.preventDefault();zoom(scale*Math.exp(-e.deltaY*.008));}},{passive:false});
 return {open,dispose(){seq++;if(dialog.open)dialog.close();dialog.remove();}};
}
