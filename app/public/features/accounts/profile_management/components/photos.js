const indexes=[0,1,2];
const mediaTypes='image/jpeg,image/png,image/webp';
const thumbs=(i,attrs)=>'<img alt="" data-profile-image '+attrs+' data-index="'+i+'">';
export const profileBadge=on=>on?'<span class="tag" title="At least one profile photo matches a live selfie.">Profile verified</span>':'';
const photoBadge=on=>on?'<span class="tag" data-photo-verified>Photo verified</span>':'';
export function profileGallery(indexes,attrs=()=>'',title='Profile',verified=[]){
 return indexes.length?'<div class="profile-carousel profile-carousel--'+indexes.length+'" aria-label="'+title+' photos">'+indexes.map(i=>
  '<button class="profile-slide" type="button" data-open-photo aria-label="Enlarge photo '+(i+1)+'">'+thumbs(i,attrs(i))+photoBadge(verified[i])+'</button>').join('')+'</div>':
  '<p class="fine">No photos uploaded.</p>';
}
export function profileEditorPhotos(saved,verified=[],canVerify=false){
 return '<section class="editor-photos"><h2>Photos</h2><p class="fine">One photo is required. You can add up to three. Choose which photo appears first.</p><div class="photo-tiles">'+
 indexes.map(i=>'<div class="photo-tile" data-photo-slot="'+i+'"><button type="button" class="photo-tile-preview" data-open-photo aria-label="Enlarge photo '+(i+1)+'"'+(saved[i]?'':' hidden')+'>'+
 thumbs(i,saved[i]?'data-own-photo':'')+'</button><label class="photo-pick">'+(saved[i]?'Replace':'Add')+' '+(i===0?'main photo':'photo '+(i+1))+
 '<input type="file" name="photo'+i+'" accept="'+mediaTypes+'"></label><button type="button" data-remove-photo'+(saved[i]?'':' hidden')+'>Remove</button>'+photoBadge(saved[i]&&verified[i])+(saved[i]&&canVerify&&!verified[i]?'<button type="button" data-verify-photo="'+i+'">Verify photo</button>':'')+'<label class="main-photo-choice"'+(saved[i]?'':' hidden')+'><input type="radio" name="mainPhoto" value="'+i+'"'+(i===0?' checked':'')+'> '+(i===0?'Main photo':'Make main photo')+'</label><input name="removePhoto'+i+'" type="hidden" value=""></div>').join('')+'</div></section>';
}
export function profileRows(p,E,labels={}){
 const rows=Object.entries({age:'Age this year',gender:'Gender',height:'Height',education:'Education',occupation:'Occupation',religion:'Religion',datingPreference:'Dating preference',country:'Country',city:'City',aboutMe:'About',...labels});
 const display=(k,v)=>k==='height'?v+' cm':k==='country'?({MY:'Malaysia',SG:'Singapore'}[v]??v):k==='gender'?({Man:'Male',Woman:'Female'}[v]??v):v;
 return '<dl class="profile-details">'+rows.filter(([k])=>p[k]!==null&&p[k]!==undefined&&p[k]!=='').map(([k,label])=>'<div><dt>'+E(label)+'</dt><dd>'+E(display(k,p[k]))+'</dd></div>').join('')+'</dl>';
}
export async function collectProfilePhotos(saved,fields,upload,requirePhoto){
 const plan=indexes.map(i=>fields['photo'+i]?.size?fields['photo'+i]:fields['removePhoto'+i]?null:saved[i]);
 if(requirePhoto&&!plan.some(Boolean))throw new Error('Keep at least one profile photo, or add a replacement before saving.');
 return Promise.all(plan.map(async (item,i)=>{
  if(!item||typeof item==='string')return item;
  try{return await upload(item);}catch(error){throw new Error('Photo '+(i+1)+': '+(error?.message||'Upload failed. Please try again.'));}
 })).then(items=>{const chosen=fields.mainPhoto===undefined?0:Number(fields.mainPhoto);if(Number.isInteger(chosen)&&chosen>=0&&chosen<items.length&&items[chosen])items.unshift(...items.splice(chosen,1));return items.filter(Boolean);});
}
const allowed=new Set(mediaTypes.split(','));
function mediaUrl(r){return allowed.has(r?.type)&&r.data?'data:'+r.type+';base64,'+r.data:null;}
export function attachProfilePhotos(root,call){
 const urls=new Set(),loads=new WeakMap(),editor=root.querySelector('.editor-photos');
 const load=img=>{
  if(img.getAttribute('src'))return Promise.resolve(img.src);
  if(!loads.has(img)){
   const index=Number(img.dataset.index);
   const request=img.hasAttribute('data-own-photo')?call('getMyOnboarding',{photoIndex:index}):
    img.dataset.favoritePhoto?call('datelineApi',{version:1,operation:'profileConnections.favoritePhoto',payload:{targetUid:img.dataset.favoritePhoto,index}}).then(x=>x.result):
    call('getDateProfilePhoto',{dateId:img.dataset.datePhoto,index,...(img.dataset.guest?{guestId:img.dataset.guest}:{})});
   loads.set(img,request.then(mediaUrl).then(src=>{
    if(src&&img.isConnected&&!img.getAttribute('src')&&!img.closest('[hidden]'))img.src=src;
    return src;
   }).catch(()=>null));
  }
  return loads.get(img);
 };
 for(const img of root.querySelectorAll('[data-profile-image]:not(.photo-tile img),[data-profile-image][data-own-photo]'))load(img);
 if(editor){
  for(const tile of editor.querySelectorAll('[data-photo-slot]')){
   const file=tile.querySelector('input[type=file]'),removed=tile.querySelector('input[type=hidden]'),mainChoice=tile.querySelector('.main-photo-choice'),pic=tile.querySelector('img'),preview=tile.querySelector('[data-open-photo]'),remove=tile.querySelector('[data-remove-photo]');
   const release=()=>{if(urls.delete(pic.src))URL.revokeObjectURL(pic.src);};
   const hideVerification=()=>{for(const el of tile.querySelectorAll('[data-verify-photo],[data-photo-verified]'))el.hidden=true;};
   file.addEventListener('change',()=>{if(!file.files.length)return;hideVerification();release();const blob=URL.createObjectURL(file.files[0]);urls.add(blob);pic.src=blob;preview.hidden=false;remove.hidden=false;if(mainChoice)mainChoice.hidden=false;removed.value='';});
   remove.addEventListener('click',()=>{hideVerification();release();file.value='';pic.removeAttribute('src');preview.hidden=true;remove.hidden=true;if(mainChoice)mainChoice.hidden=true;removed.value='1';});
  }
 }
 if(!root.querySelector('[data-open-photo]'))return ()=>{};
 const dialog=document.createElement('dialog');dialog.className='photo-viewer';dialog.setAttribute('aria-label','Full-size profile photo');
 dialog.innerHTML='<div class="photo-viewer-controls"><button type="button" data-close>Close</button><button type="button" data-prev aria-label="Previous photo">‹</button><span aria-live="polite"></span><button type="button" data-next aria-label="Next photo">›</button><button type="button" data-zoom aria-pressed="false">Zoom</button></div><div class="photo-stage"><img alt=""><p role="status"></p></div>';
 root.append(dialog);
 const stage=dialog.querySelector('.photo-stage'),display=stage.querySelector('img'),caption=dialog.querySelector('span'),status=stage.querySelector('p'),zoom=dialog.querySelector('[data-zoom]');
 let photos=[],index=0,seq=0,touch=null;
 function setZoom(on){stage.classList.toggle('zoomed',on);zoom.setAttribute('aria-pressed',String(on));if(!on)stage.scrollTo(0,0);}
 async function showAt(next){
  if(next<0||next>=photos.length)return;
  const turn=++seq;index=next;setZoom(false);display.removeAttribute('src');status.textContent='Loading photo…';
  caption.textContent=(index+1)+' / '+photos.length;display.alt='Profile photo '+(index+1);
  dialog.querySelector('[data-prev]').disabled=index===0;dialog.querySelector('[data-next]').disabled=index===photos.length-1;
  const src=await load(photos[index]);
  if(turn!==seq||!dialog.open)return;
  if(src){display.src=src;status.textContent='';}else status.textContent='Photo unavailable.';
 }
 const onOpen=e=>{
  const b=e.target.closest('[data-open-photo]');if(!b||b.hidden)return;
  photos=[...b.closest('.profile-carousel,.editor-photos').querySelectorAll('[data-open-photo]:not([hidden]) img')];
  dialog.showModal();showAt(photos.indexOf(b.querySelector('img')));
 };
 root.addEventListener('click',onOpen);
 dialog.addEventListener('click',e=>{
  if(e.target.closest('[data-close]'))dialog.close();
  if(e.target.closest('[data-prev]'))showAt(index-1);
  if(e.target.closest('[data-next]'))showAt(index+1);
  if(e.target.closest('[data-zoom]'))setZoom(!stage.classList.contains('zoomed'));
 });
 dialog.addEventListener('keydown',e=>{if(!stage.classList.contains('zoomed')){if(e.key==='ArrowLeft')showAt(index-1);if(e.key==='ArrowRight')showAt(index+1);}});
 dialog.addEventListener('close',()=>{seq++;display.removeAttribute('src');});
 stage.addEventListener('touchstart',e=>{touch=e.touches.length===1?e.touches[0].clientX:null;},{passive:true});
 stage.addEventListener('touchend',e=>{if(touch!==null&&!stage.classList.contains('zoomed')){const dx=e.changedTouches[0].clientX-touch;if(Math.abs(dx)>45)showAt(index+(dx<0?1:-1));}touch=null;},{passive:true});
 return ()=>{seq++;root.removeEventListener('click',onOpen);for(const url of urls)URL.revokeObjectURL(url);};
}
