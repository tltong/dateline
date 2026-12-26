import {currentPosition} from '../../../utils/location/geolocation.js';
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
export function shareControls(ui,item){
 if(!item?.canCreate&&!item?.hasLink&&!item?.canConclude)return '';
 const {E,btn,fmt}=ui;
 return '<section class="panel" aria-label="Share My Date"><h2>Share My Date</h2>'+
 (item.token?'<p>Link expires '+E(fmt(item.expiresAt,item.timeZone))+'.</p><div class="actions">'+linkButtons(ui,item)+'</div>':
  item.hasLink||!item.canCreate?'': '<p>Share the venue, both participants’ display names and profile photos, and your check-ins with someone you trust. Anyone who gets the link can open it. It cannot be closed early and expires '+E(fmt(item.expiresAt,item.timeZone))+'.</p>'+
   btn('createSafetyLink','Create share link',idAttr(E,item.dateId)))+
 (item.hasLink&&!item.token?'<p>Link expired.</p>':'')+
 (item.canCheckIn?'<div class="actions">'+btn('safetyCheckIn','Check in without location',idAttr(E,item.dateId))+btn('safetyCheckInPin','Check in & share my location',idAttr(E,item.dateId))+'</div>':'')+
 (item.canConclude?'<div class="actions">'+btn('concludeSafetyDate','Mark date complete',idAttr(E,item.dateId))+'</div>':'')+'</section>';
}
export async function loadDateSharing(target,{call,ui,current}){
 const {dateSharing:dateId,dateState}=target.dataset;
 try{
  const item=await shareOperation(call,'status',{dateId});
  if(current())target.innerHTML=shareControls(ui,item);
 }catch(e){
  if(current()&&dateState==='confirmed'&&e.code!=='functions/not-found'&&e.code!=='not-found'){
   target.textContent='Share My Date is temporarily unavailable.';
  }
 }
}
export async function renderSafetyDashboard({ctx,state,call,current,ui}){
 const {btn,E,fmt}=ui;
 let html='<h1>Date dashboard</h1>';
 if(!state.complete)return html+'<p>Complete your profile to use date check-ins.</p>';
 const d=await shareOperation(call,'dashboard',ctx.before?{before:ctx.before}:{});
 if(!current())return '';
 if(!ctx.before){
  html+='<section class="panel"><h2>Active Date</h2>'+btn('refreshSafetyDashboard','Refresh');
  if(!d.active)html+='<p>No date in progress.</p>';
  else{
   const a=d.active,params=idAttr(E,a.dateId);
   let where=a.area||a.city||'';
   let note='';
   try{
    const details=await call('getMyRelatedDate',{dateId:a.dateId});
    where=[details.venue?.venue,details.venue?.address].filter(Boolean).join(' · ')||where;
    note=details.locationNote??'';
   }catch{/* Check-in can still work if the details lookup is offline. */}
   if(!current())return '';
   html+='<h3>'+E(a.dateType)+'</h3><p>'+E(fmt(a.startsAt,a.timeZone))+' · '+E(where)+'</p>'+
    (note?'<p>'+E(note)+'</p>':'')+
    (a.lastCheckIn?'<p>Last check-in: '+E(fmt(a.lastCheckIn.at,a.timeZone))+(a.lastCheckIn.locationShared?' (location shared)':' (no location shared)')+'.</p>':'')+
    (a.canCheckIn?'<div class="actions">'+btn('safetyCheckInPin','Check in & share my location',params)+'</div>'+
     '<div class="actions">'+btn('safetyCheckIn','Check in without location',params)+'</div>':
     '<p>'+(a.hasLink?'Share link expired.':'To share check-ins, create a link in the date details first.')+'</p>')+
    '<div class="actions">'+btn('dateDetail','Open date details',params)+btn('concludeSafetyDate','Mark date complete',params)+'</div>';
  }
  html+='</section>';
 }
 html+='<section class="panel"><h2>Past Dates</h2>'+
 (d.past.map(item=>'<article class="card"><h3>'+E(item.dateType)+'</h3><p>'+E(fmt(item.startsAt,item.timeZone))+
 ' · '+E(item.area||item.city)+'</p><div class="actions">'+btn('dateDetail','Open date details',idAttr(E,item.dateId))+linkButtons(ui,item)+'</div></article>').join('')||
  '<p>No past dates to show.</p>')+
 (d.next?'<a href="'+E(pageHref('safetyDashboard',{before:d.next}))+'">Older dates</a>':'')+
 (ctx.before?'<p><a href="'+pageHref('safetyDashboard')+'">Back to Active Date</a></p>':'')+'</section>';
 return html;
}
export async function handleSafetyAction(action,button,{call,render,status}){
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
 if(action==='concludeSafetyDate'){
  if(!globalThis.confirm('Mark this date complete? You won’t be able to check in again. Your existing link stays active until its original expiry.'))return;
  await shareOperation(call,'conclude',{dateId});return render();
 }
 const withPin=action==='safetyCheckInPin';
 let location;
 if(withPin){
  status.textContent='Getting your location…';
  try{location=await currentPosition();}catch{/* Record a timestamp even when location is unavailable. */}
 }
 const r=await shareOperation(call,'checkIn',{dateId,requestId:crypto.randomUUID(),...(location?{location}:{})});
 await render();
 status.textContent=r.locationShared?'Checked in. Location shared.':'Checked in. Location not shared.';
}
export const safetyActions=new Set(['refreshSafetyDashboard','copySafetyLink','shareSafetyLink','createSafetyLink','concludeSafetyDate','safetyCheckIn','safetyCheckInPin']);
