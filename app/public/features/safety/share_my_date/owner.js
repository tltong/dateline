import {currentPosition} from '../../../utils/location/geolocation.js';
import {preparePhoto} from '../../../utils/photo/prepare_photo.js';
import {dateTypeLabel} from '../../dating/date_objects/date_objects_module.js';
import {pageHref} from '../../../utils/navigation/routes.mjs';
export function shareOperation(call,operation,payload={}){
 return call('datelineApi',{version:1,operation:'shareDate.'+operation,payload}).then(r=>r.result);
}
export const shareUrl=(token,origin=globalThis.location.origin)=>new URL('/share/#'+token,origin).href;
const idAttr=(E,dateId)=>'data-id="'+E(dateId)+'"';
function linkButtons({btn,E},item){
 if(!item.token)return '<span class="fine">'+(item.hasLink?'Link expired':'No link created')+'</span>';
 const attrs='data-token="'+E(item.token)+'"';
 return btn('copySafetyLink','Copy link',attrs)+btn('shareSafetyLink','Share',attrs);
}
const expiryText=(ui,item)=>(item.status==='concluded'||item.expiryAfterConclusion===false)?'Link expires '+ui.E(ui.fmt(item.expiresAt,item.timeZone))+'.':
 'If you do not conclude, the link expires '+ui.E(ui.fmt(item.expiresAt,item.timeZone))+'. New links remain active for seven days after conclusion.';
function linkSection(ui,item){
 const {E,btn}=ui;
 if(item.token)return '<p class="fine">This link contains date details and check-ins. Share it with someone you trust. '+expiryText(ui,item)+'</p><div class="actions">'+linkButtons(ui,item)+'</div>';
 if(item.hasLink)return '<p class="fine">Link expired.</p>';
 if(!item.canCreate)return '';
 return '<p>This link contains date details, profile photos and check-ins. Share with someone you trust. Anyone who gets the link can open it. It cannot be closed early. '+expiryText(ui,item)+'</p>'+
  btn('createSafetyLink','Create safety link',idAttr(E,item.dateId));
}
const photoInput='<label class="safety-photo-label">Optional photo<input type="file" data-safety-photo accept="image/jpeg,image/png,image/webp"></label>';
function checkInControls(ui,item){
 const {E,btn}=ui,attrs=idAttr(E,item.dateId);
 return '<div data-safety-actions>'+ (item.canCheckIn?'<p class="fine"><strong>Every check-in shares your current GPS location</strong> with anyone holding your safety link. No background tracking.</p>'+photoInput+
  '<div class="actions">'+btn('safetyCheckInPin','Check in',attrs)+'</div>':'<p class="fine">Create a safety link first to share check-ins.</p>')+
  (item.canConclude?'<div class="actions">'+btn('concludeSafetyDate','Conclude Date',attrs)+'</div>':'')+'</div>';
}
export function shareControls(ui,item){
 if(!item?.canCreate&&!item?.hasLink&&!item?.canConclude)return '';
 return '<section class="panel" aria-label="Safety link"><h2>Safety link</h2>'+linkSection(ui,item)+
 (item.canCheckIn||item.canConclude?checkInControls(ui,item):'')+'</section>';
}
export async function loadDateSharing(target,{call,ui,current}){
 const {dateSharing:dateId,dateState}=target.dataset;
 try{
  const item=await shareOperation(call,'status',{dateId});
  if(current())target.innerHTML=shareControls(ui,item);
 }catch(e){
  if(current()&&dateState==='confirmed'&&e.code!=='functions/not-found'&&e.code!=='not-found'){
   target.textContent='Safety link is temporarily unavailable.';
  }
 }
}
function historyItems(ui,items,zone){
 return items.map(x=>'<li>'+ui.E(x.kind==='conclusion'?'Concluded':'Checked in')+' '+ui.E(ui.fmt(x.at,zone))+
  (x.position?' · GPS shared':x.kind==='conclusion'?'':' · Location not shared')+(x.photoKey?' · Photo attached':'')+'</li>').join('');
}
export async function renderActiveCard(a,{call,current,ui}){
 const {btn,E,fmt}=ui,params=idAttr(E,a.dateId);
 let where=a.area||a.city||'Venue unavailable';
 try{
  const details=await call('getMyRelatedDate',{dateId:a.dateId});
  where=[details.venue?.venue,details.venue?.address].filter(Boolean).join(' · ')||where;
 }catch{/* Still permit check-ins when venue lookup is offline. */}
 if(!current())return '';
 const person=a.participant;
 const portrait=person?.photo?'<img class="chat-avatar-image" alt="" data-date-photo="'+E(a.dateId)+'" data-index="'+E(person.mainPhotoIndex??0)+'"'+(a.viewerIsHost?' data-guest="'+E(a.guestId)+'"':'')+'>':'';
 return '<section class="panel active-date-card" aria-label="Active Date"><h2>Active Date</h2><div class="active-date-person">'+
 (portrait?'<span class="chat-avatar">'+portrait+'</span>':'')+'<div><strong>'+E(person?.displayName||'Participant')+'</strong><p>'+dateTypeLabel(a,E)+' · '+E(fmt(a.startsAt,a.timeZone))+'</p></div></div>'+
 '<p>'+E(where)+'</p>'+ (a.lastCheckIn?'<p class="fine">Last check-in: '+E(fmt(a.lastCheckIn.at,a.timeZone))+(a.lastCheckIn.locationShared?' · GPS shared':' · Location not shared')+'</p>':'<p class="fine">No check-ins yet.</p>')+
 checkInControls(ui,a)+
 (a.items?.length?'<details class="safety-history"><summary>Check-in history</summary><ol data-checkin-history>'+historyItems(ui,a.items,a.timeZone)+'</ol>'+
  (a.next?btn('olderSafetyCheckIns','Older check-ins',params+' data-before="'+E(JSON.stringify(a.next))+'" data-zone="'+E(a.timeZone)+'"'):'')+'</details>':'')+
 (a.canCreate?'<div class="safety-link-details">'+linkSection(ui,a)+'</div>':'<details class="safety-link-details"><summary>Safety link</summary>'+linkSection(ui,a)+'</details>')+
 '<div class="actions">'+btn('dateDetail','Open date',params)+'</div></section>';
}
export async function renderSafetyDashboard({ctx,state,call,current,ui}){
 const {btn,E,fmt}=ui;
 let html='<h1>Date dashboard</h1>';
 if(!state.complete)return html+'<p>Complete your profile to use date check-ins.</p>';
 const d=await shareOperation(call,'dashboard',ctx.before?{before:ctx.before}:{});
 if(!current())return '';
 if(!ctx.before)html+=d.active?await renderActiveCard(d.active,{call,current,ui}):'<section class="panel"><h2>Active Date</h2><p>No date in progress.</p></section>';
 html+='<section class="panel"><h2>Past Dates</h2>'+
 (d.past.map(item=>'<article class="card"><h3>'+dateTypeLabel(item,E)+'</h3><p>'+E(fmt(item.startsAt,item.timeZone))+
 ' · '+E(item.area||item.city)+'</p><div class="actions">'+btn('dateDetail','Open date details',idAttr(E,item.dateId))+linkButtons(ui,item)+'</div></article>').join('')||
  '<p>No past dates to show.</p>')+
 (d.next?'<a href="'+E(pageHref('safetyDashboard',{before:d.next}))+'">Older dates</a>':'')+
 (ctx.before?'<p><a href="'+pageHref('safetyDashboard')+'">Back to Active Date</a></p>':'')+'</section>';
 return html;
}
async function prepareEventPhoto(file){
 if(!file?.size)return undefined;
 const blob=await preparePhoto(file,{forceReencode:true,maxBytes:180*1024,edges:[960,720,480],qualities:[.78,.60,.45]});
 const bytes=new Uint8Array(await blob.arrayBuffer());
 let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return {type:'image/jpeg',data:btoa(str)};
}
export async function handleSafetyAction(action,button,{call,render,status,ui}){
 const dateId=button.dataset.id;
 if(action==='refreshSafetyDashboard')return render();
 if(action==='copySafetyLink'||action==='shareSafetyLink'){
  const url=shareUrl(button.dataset.token);
  if(action==='shareSafetyLink'&&navigator.share){await navigator.share({title:'Share My Date',url});return;}
  if(navigator.clipboard?.writeText){
   try{await navigator.clipboard.writeText(url);status.textContent='Link copied.';return;}catch{/* Manual copy fallback. */}
  }
  const field=document.createElement('input');field.type='text';field.readOnly=true;field.value=url;
  field.setAttribute('aria-label','Copy the share link');status.replaceChildren(field);field.select();return;
 }
 if(action==='createSafetyLink'){await shareOperation(call,'create',{dateId});return render();}
 if(action==='olderSafetyCheckIns'){
  const page=await shareOperation(call,'ownerHistory',{dateId,before:JSON.parse(button.dataset.before)});
  button.closest('details').querySelector('[data-checkin-history]').insertAdjacentHTML('beforeend',historyItems(ui,page.items,button.dataset.zone));
  if(page.next)button.dataset.before=JSON.stringify(page.next);else button.remove();
  return;
 }
 const file=button.closest('[data-safety-actions]')?.querySelector('[data-safety-photo]')?.files?.[0];
 const photo=await prepareEventPhoto(file);
 if(action==='concludeSafetyDate'){
  if(!globalThis.confirm('Conclude this date? You won’t be able to check in again. New safety links stay active for seven days after conclusion. No GPS location is collected by this action.'))return;
  await shareOperation(call,'conclude',{dateId,...(photo?{photo}:{})});return render();
 }
 status.textContent='Getting your location…';
 let location;
 try{location=await currentPosition();}catch{throw new Error('Location unavailable. Allow GPS access and try again. No check-in was saved.');}
 const area=button.closest('[data-safety-actions]');
 const requestId=area?.dataset.requestId||crypto.randomUUID();
 if(area)area.dataset.requestId=requestId;
 const r=await shareOperation(call,'checkIn',{dateId,requestId,location,...(photo?{photo}:{})});
 await render();
 status.textContent=r.locationShared?'Checked in. Location shared.':'Check-in was not shared.';
}
export const safetyActions=new Set(['refreshSafetyDashboard','copySafetyLink','shareSafetyLink','createSafetyLink','concludeSafetyDate','safetyCheckInPin','olderSafetyCheckIns']);
