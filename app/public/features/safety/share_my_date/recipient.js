import {createPhotoViewer} from '../../../utils/ui/photo_viewer/photo_viewer.js';
import {firebaseConfig,useEmulators} from '../../../utils/firebase/firebase-config.js';
const root=document.querySelector('#shared-date'),status=document.querySelector('#share-status');
const token=location.hash.slice(1);
const valid=/^[A-Za-z0-9_-]{21}[AQgw]$/.test(token);
const route=useEmulators?'http://127.0.0.1:5001/demo-instadate2/asia-southeast1/getVenueDetails':
 firebaseConfig?.projectId==='dateline-bb0ff'?'https://asia-southeast1-dateline-bb0ff.cloudfunctions.net/getVenueDetails':null;
const dom=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
const expiryError='This shared date is unavailable or has expired.';
const unavailable=()=>{root.replaceChildren();status.textContent=expiryError;};
async function read(operation,options={}){
 const res=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',
  cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000),
  body:JSON.stringify({data:{shareView:{operation,token,...options}}})});
 if(!res.ok)throw new Error(res.status===429?'Too many requests. Try again shortly.':expiryError);
 return (await res.json()).result;
}
const when=(ms,z)=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:z}).format(ms);
function section(title){
 const box=dom('section');box.className='panel';box.append(dom('h2',title));root.append(box);return box;
}
function openPin(pin){
 const url=new URL('https://www.google.com/maps/search/');
 url.searchParams.set('api','1');url.searchParams.set('query',pin.latitude+','+pin.longitude);
 const a=dom('a','Open location pin');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function show(d){
 const labels={scheduled:'Date scheduled',inProgress:'Scheduled start time has passed',
  concluded:'Date concluded',cancelled:'Date cancelled. Do not go to the venue.'};
 status.textContent=labels[d.status]??'Shared date';
 const plan=section('Scheduled date');
 plan.append(dom('p',when(d.startsAt,d.timeZone)+' ('+d.timeZone+')'),
  dom('p',[d.venue,d.address].filter(Boolean).join(' · ')||d.area||'Venue details are temporarily unavailable.'));
 if(d.locationNote)plan.append(dom('p','Location note: '+d.locationNote));
 if(d.concludedAt&&d.status==='concluded')plan.append(dom('p','Marked complete at '+when(d.concludedAt,d.timeZone)+'.'));
 const people=section('Participants'),grid=dom('div');grid.className='shared-people';people.append(grid);
 const pictures=[];const viewer=createPhotoViewer({container:root,load:item=>item.img.src});
 for(const [person,p] of d.people.entries()){
  const box=dom('div'),photos=dom('div');photos.className='shared-photos';
  box.append(dom('h3',p.displayName));
  if(p.profileVerified){const badge=dom('span','Profile verified');badge.className='tag';box.append(badge);}
  box.append(photos);grid.append(box);
  const order=Array.from({length:p.photoCount},(_,i)=>i).sort((a,b)=>Number(!!p.photoVerified?.[b])-Number(!!p.photoVerified?.[a]));
  for(const index of order)pictures.push(async()=>{
   const a=await read('photo',{person,index});
   if(!root.contains(photos)||!['image/jpeg','image/png','image/webp'].includes(a.type)||!/^[a-z0-9+/]+={0,2}$/i.test(a.data))return;
   const img=dom('img');img.alt=p.displayName+' profile photo '+(index+1);
   img.src='data:'+a.type+';base64,'+a.data;const tile=dom('div'),button=dom('button');button.type='button';button.className='shared-photo-open';button.setAttribute('aria-label','Open '+img.alt);button.append(img);tile.append(button);button.dataset.verified=String(!!p.photoVerified?.[index]);button.onclick=()=>{const items=[...photos.querySelectorAll('.shared-photo-open')];viewer.open(items.map(x=>({img:x.querySelector('img'),verified:x.dataset.verified==='true'})),items.indexOf(button));};
   if(p.photoVerified?.[index]){const badge=dom('small','Photo verified');badge.className='photo-verification-label';tile.append(badge);}
   photos.append(tile);
  });
 }
 void (async()=>{for(const job of pictures){try{await job();}catch{/* A removed photo does not break the page. */}}})();
 const history=section('Check-ins shared with you'),list=dom('ol');list.className='shared-checkins';history.append(list);
 function add(items){
  for(const row of items){
   const li=dom('li',(row.kind==='conclusion'?'Concluded at ':'Checked in at ')+when(row.at,d.timeZone)+(row.position?'. ':row.kind==='conclusion'?'.':'. No location shared.'));
   if(row.position)li.append(openPin(row.position));
   if(row.photoKey){
    const img=dom('img');img.alt=row.kind==='conclusion'?'Final check-in photo':'Check-in photo';img.className='shared-checkin-photo';img.hidden=true;li.append(img);
    const loadPhoto=async()=>{try{const a=await read('checkInPhoto',{photoKey:row.photoKey});if(!root.contains(li)||a.type!=='image/jpeg'||!/^[a-z0-9+/]+={0,2}$/i.test(a.data))return;img.src='data:image/jpeg;base64,'+a.data;img.hidden=false;}catch{if(root.contains(li)){const note=dom('small','Photo unavailable.');li.append(note);}}};
    // Only fetch photos when their timeline entries approach the viewport.
    if(typeof IntersectionObserver==='function'){const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();void loadPhoto();}},{rootMargin:'120px'});observer.observe(li);}else void loadPhoto();
   }
   list.append(li);
  }
 }
 add(d.items);
 if(!d.items.length)history.append(dom('p','No check-ins shared yet.'));
 let before=d.next;
 if(before){
  const more=dom('button','Older check-ins');more.type='button';history.append(more);
  more.onclick=async()=>{more.disabled=true;try{
   const page=await read('history',{before});add(page.items);before=page.next;
   if(!before)more.remove();
  }catch(e){status.textContent=e.message;}finally{more.disabled=false;}};
 }
 if(d.status==='scheduled'||d.status==='inProgress'){
  const refresh=dom('button','Refresh check-ins');refresh.type='button';history.append(refresh);
  refresh.onclick=()=>{refresh.disabled=true;void load();};
 }
 const notice=dom('p','Location pins are snapshots, not live tracking. '+(d.expiryAfterConclusion&&!d.concludedAt&&d.status!=='cancelled'?'If the date is not concluded, this link expires ':'This link expires ')+when(d.expiresAt,d.timeZone)+'.');
 notice.className='fine';root.append(notice);
 const until=d.expiresAt-Date.now();
 if(until>0)setTimeout(()=>{if(root.contains(notice))void load();},until);
}
async function load(){
 if(!valid||!route)return unavailable();
 try{const d=await read('details');if(!d||Date.now()>=d.expiresAt)return unavailable();
  root.replaceChildren();show(d);
 }catch(e){root.replaceChildren();status.textContent=e.message===expiryError?expiryError:'Could not load the shared date. Try refreshing.';}
}
void load();
