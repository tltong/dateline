import {preparePhoto} from '../../../../utils/photo/prepare_photo.js';
import {createPhotoViewer} from '../../../../utils/ui/photo_viewer/photo_viewer.js';
const loadedCovers=new WeakMap();
const files={Drinks:'drinks',Meal:'meal',Active:'active','Movie / Show':'movie',Other:'other'};
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const dateFallback=type=>'/assets/images/date-category-'+(Object.hasOwn(files,type)?files[type]:'other')+'.webp';
export function dateCoverImage(d,{className='',lazy=true}={}){
 return '<img class="'+escape(className)+'" src="'+dateFallback(d.dateType)+'" '+(lazy?'loading="lazy" ':'')+
 (d.hasCoverPhoto&&d.dateId?'data-date-cover="'+escape(d.dateId)+'" ':'')+'alt="">';
}
export function dateCoverFields(d={}){
 return '<section class="date-cover-editor" data-date-type="'+escape(d.dateType??'Other')+'"><h2>Date photo <small>(optional)</small></h2>'+
 '<p class="fine">This picture appears on your date card. Use your own photo of the experience, without an address, identifying venue details or people who have not agreed to be shown. If you do not add a photo, we use the date category image.</p>'+
 dateCoverImage(d,{className:'date-cover-preview',lazy:false})+
 '<label>'+(d.hasCoverPhoto?'Replace date photo':'Upload date photo')+'<input type="file" name="coverPhoto" accept="image/jpeg,image/png,image/webp"></label>'+
 '<button type="button" class="dl-btn-secondary" data-use-category-photo>Use category photo</button>'+(d.hasCoverPhoto?'<input type="checkbox" name="removeCover" value="1" hidden>':'')+'</section>';
}
export async function collectDateCover(f){
 const file=f.elements.coverPhoto?.files?.[0];if(!file?.size)return f.elements.removeCover?.checked?null:undefined;
 const blob=await preparePhoto(file,{forceReencode:true,maxBytes:240*1024,edges:[1200,960,720],qualities:[.82,.68,.5]});
 const bytes=new Uint8Array(await blob.arrayBuffer());let data='';
 for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return {type:'image/jpeg',data:btoa(data)};
}
export const coverCall=(call,operation,payload)=>call('datelineApi',{version:1,operation:'dateCover.'+operation,payload}).then(x=>x.result);
const mediaUrl=asset=>asset?.type==='image/jpeg'&&/^[A-Za-z0-9+/]+={0,2}$/.test(asset.data)?'data:image/jpeg;base64,'+asset.data:null;
export async function loadDateCover(call,img){
 if(!img.dataset.dateCover)return;
 try{const asset=await coverCall(call,'get',{dateId:img.dataset.dateCover});const src=mediaUrl(asset);if(src){loadedCovers.set(img,src);if(img.isConnected&&!img.dataset.localPreview)img.src=src;}}catch{/* Generic category photo remains, never a broken image. */}
}
export function attachDateCoverEditor(root){
 const editor=root.querySelector('.date-cover-editor');if(!editor)return ()=>{};
 const form=editor.closest('form'),input=form.elements.coverPhoto,remove=form.elements.removeCover,type=form.elements.dateType,preview=editor.querySelector('img'),useCategory=editor.querySelector('[data-use-category-photo]');
 const initial=preview.src, fallback=()=>dateFallback(type?.value||editor.dataset.dateType||'Other');let url=null;
 const update=()=>{
  if(url){URL.revokeObjectURL(url);url=null;}
  if(input.files?.length){preview.dataset.localPreview='1';url=URL.createObjectURL(input.files[0]);preview.src=url;}
  else if(remove?.checked){preview.dataset.localPreview='1';preview.src=fallback();}
  else if(!preview.dataset.dateCover){preview.dataset.localPreview='1';preview.src=fallback();}
  else{delete preview.dataset.localPreview;preview.src=loadedCovers.get(preview)||initial;}
 };
 useCategory?.addEventListener('click',()=>{input.value='';if(remove)remove.checked=true;update();});
 input.addEventListener('change',()=>{if(remove&&input.files?.length)remove.checked=false;update();});remove?.addEventListener('change',()=>{if(remove.checked)input.value='';update();});type?.addEventListener('change',update);
 return ()=>{if(url)URL.revokeObjectURL(url);};
}
export function attachHostAvatarViewer(root,call){
 let viewer;
 const open=e=>{
  const b=e.target.closest('[data-open-host-avatar]');if(!b)return;
  if(!viewer)viewer=createPhotoViewer({container:root,load:async item=>{
   const a=await call('getDateProfilePhoto',{dateId:item.dateId,index:item.index});
   return a?.data&&['image/jpeg','image/png','image/webp'].includes(a.type)?'data:'+a.type+';base64,'+a.data:null;
  }});
  viewer.open([{dateId:b.dataset.openHostAvatar,index:Number(b.dataset.index||0),verified:b.dataset.verified==='true'}]);
 };
 root.addEventListener('click',open);return ()=>{root.removeEventListener('click',open);viewer?.dispose();};
}
