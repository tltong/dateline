import {icon} from '../../../../utils/ui/icons.js';
import {createPhotoViewer} from '../../../../utils/ui/photo_viewer/photo_viewer.js';
const indexes=[0,1,2];
const mediaTypes='image/jpeg,image/png,image/webp';
const thumbs=(i,attrs)=>'<img alt="" data-profile-image '+attrs+' data-index="'+i+'">';
export const profileBadge=on=>on?'<button type="button" class="tag profile-verified-badge" data-action="explainVerification" aria-haspopup="dialog">'+icon('verified')+'Profile verified</button>':'';
const photoBadge=on=>on?'<span class="tag" data-photo-verified>Photo verified</span>':'';
export function profileGallery(indexes,attrs=()=>'',title='Profile',verified=[]){
 const ordered=[...indexes].sort((a,b)=>Number(!!verified[b])-Number(!!verified[a]));
 return ordered.length?'<div class="profile-carousel profile-carousel--'+ordered.length+'" aria-label="'+title+' photos">'+ordered.map(i=>
  '<button class="profile-slide" type="button" data-open-photo data-verified="'+!!verified[i]+'" aria-label="Enlarge photo '+(i+1)+'">'+thumbs(i,attrs(i))+photoBadge(verified[i])+'</button>').join('')+'</div>':
  '<p class="fine">No photos uploaded.</p>';
}
export function profileEditorPhotos(saved,verified=[],canVerify=false){
 return '<section class="editor-photos"><h2>Photos</h2><p class="fine">One photo is required. You can add up to three. Choose which photo appears first.</p><div class="photo-tiles">'+
 indexes.map(i=>'<div class="photo-tile" data-photo-slot="'+i+'"><button type="button" class="photo-tile-preview" data-open-photo data-verified="'+!!verified[i]+'" aria-label="Enlarge photo '+(i+1)+'"'+(saved[i]?'':' hidden')+'>'+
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
   const hideVerification=()=>{preview.dataset.verified='false';for(const el of tile.querySelectorAll('[data-verify-photo],[data-photo-verified]'))el.hidden=true;};
   file.addEventListener('change',()=>{if(!file.files.length)return;hideVerification();release();const blob=URL.createObjectURL(file.files[0]);urls.add(blob);pic.src=blob;preview.hidden=false;remove.hidden=false;if(mainChoice)mainChoice.hidden=false;removed.value='';});
   remove.addEventListener('click',()=>{hideVerification();release();file.value='';pic.removeAttribute('src');preview.hidden=true;remove.hidden=true;if(mainChoice)mainChoice.hidden=true;removed.value='1';});
  }
 }
 if(!root.querySelector('[data-open-photo]'))return ()=>{};
 const viewer=createPhotoViewer({container:root,load:item=>load(item.img)});
 const onOpen=e=>{
  const b=e.target.closest('[data-open-photo]');if(!b||b.hidden)return;
  const buttons=[...b.closest('.profile-carousel,.editor-photos').querySelectorAll('[data-open-photo]:not([hidden])')];
  viewer.open(buttons.map(x=>({img:x.querySelector('img'),verified:x.dataset.verified==='true'&&!x.querySelector('[data-photo-verified][hidden]')})),buttons.indexOf(b));
 };
 root.addEventListener('click',onOpen);
 return ()=>{viewer.dispose();root.removeEventListener('click',onOpen);for(const url of urls)URL.revokeObjectURL(url);};
}
