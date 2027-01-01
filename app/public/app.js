import {confirmAction} from './utils/ui/confirm_dialog/confirm_dialog.js';
import {icon} from './utils/ui/icons.js';
import {connectionCall,connectionContext,loadConnectionActions,renderConnections,renderConnectionProfile} from './features/accounts/profile_management/profile_connections_module.js';
import {prepareProfilePhoto} from './features/accounts/profile_management/components/photo_upload.js';
import {attachPhotoVerification} from './features/accounts/photo_verification/verification_ui.js';
import {attachProfilePhotos,collectProfilePhotos,profileBadge} from './features/accounts/profile_management/components/photos.js';
import {renderProfile,renderDeletion} from './features/accounts/profile_management/profile_management_module.js';
import {renderNewDate,renderEditDate,renderMyDates,dateTypeLabel,openToLabel,dateCoverImage,coverCall,collectDateCover,loadDateCover,attachDateCoverEditor,attachHostAvatarViewer} from './features/dating/date_objects/date_objects_module.js';
import {attachVenuePicker,handleVenuePick} from './features/dating/date_objects/components/venue_picker.js';
import {renderDiscovery,renderDatePreview} from './features/dating/date_discovery/date_discovery_module.js';
import {renderInteractions,renderDateDetails,renderGuestProfile} from './features/dating/date_lifecycle/date_lifecycle_module.js';
import {renderWallet,tokenWalletContext,safeCheckoutUrl} from './features/payments/token_wallet/token_wallet_module.js?v=dateline-ui-2';
import {renderInbox} from './features/notifications/notifications_module.js';
import {renderBlock,renderAdmin} from './features/safety/safety_module.js';
import {isNativeShell,notifyNativeSignedOut} from './features/platform/native_session/native_session_module.js';
import {createClient,useEmulators} from './utils/firebase/firebase-client.js';
import {pageHref,readRoute,safeReturnPath} from './utils/navigation/routes.mjs';
const root=document.querySelector('#page'),nav=document.querySelector('#nav'),status=document.querySelector('#status');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const E=esc;
const T=['Drinks','Meal','Active','Movie / Show','Other'], PAY=['Host pays','Guest pays','Split'], OPEN=['Men','Women','Both'], PRE=['$','$$','$$$'];
let client,user,state,admin=false,version=0,rendering=false,signedOut=false;
let {view,ctx}=readRoute(location.href);
const historyNavigation=performance.getEntriesByType('navigation')[0]?.type;
if(view==='discover'&&historyNavigation==='back_forward'&&history.state?.discovery?.url===location.href)
 ctx.restoreDiscovery=history.state.discovery;
function savedDiscovery(){try{const x=JSON.parse(sessionStorage.getItem('dateline:discovery')||'null');return x&&x.uid===user?.uid?x:null;}catch{return null;}}
function savedDiscoveryHref(){const s=savedDiscovery();return s?safeReturnPath(s.url,location.origin)||pageHref('discover'):pageHref('discover');}
function rememberDiscovery(){
 if(view==='discover'&&user){const snapshot={uid:user.uid,url:location.href,scroll:scrollY,pages:ctx.pageCount??1};history.replaceState({...history.state,discovery:snapshot},'');try{sessionStorage.setItem('dateline:discovery',JSON.stringify(snapshot));}catch{}}
}
addEventListener('pagehide',()=>{rememberDiscovery();if(['mine','dateDetail','favorites','blockedContacts'].includes(view))history.replaceState({...history.state,screenScroll:{url:location.href,scroll:scrollY}},'');});
addEventListener('pageshow',e=>{
 if(!e.persisted||!user||!['discover','hostProfile','favoriteProfile','guestProfile','datePreview','favorites','blockedContacts','mine','dateDetail'].includes(view))return;
 if(view==='discover'&&history.state?.discovery?.url===location.href)ctx.restoreDiscovery=history.state.discovery;
 render();
});
let filter={country:'MY',city:'',...ctx.filters};delete filter.openTo;
const call=(n,d)=>client.call(n,d), rid=()=>crypto.randomUUID();
const btn=(a,label,extra='')=>'<button type="button" data-action="'+E(a)+'" '+extra+'>'+E(label)+'</button>';
const inpt=(k,label,v='',attrs='')=>'<label>'+E(label)+'<input name="'+E(k)+'" value="'+E(v)+'" '+attrs+'></label>';
const select=(k,label,opts,v='',required=false)=>'<label>'+E(label)+'<select name="'+k+'" '+(required?'required':'')+'><option value="">'+(required?'Choose':'Any')+'</option>'+opts.map(x=>'<option '+(x===v?'selected':'')+'>'+E(x)+'</option>').join('')+'</select></label>';
const form=(id,content,button)=>'<form id="'+id+'">'+content+'<div class="actions"><button type="submit">'+E(button)+'</button></div></form>';
const fields=x=>'<div class="fields">'+x+'</div>';
const data=f=>Object.fromEntries(new FormData(f).entries());
const fmt=(ms,z)=>new Date(ms).toLocaleString(undefined,{timeZone:z||'Asia/Kuala_Lumpur',dateStyle:'medium',timeStyle:'short'});
const thumb=(d,i=0)=>'<img class="thumb" alt="" data-date-photo="'+E(d)+'" data-index="'+i+'">';
const tag=t=>t?'<span class="tag">'+E(t)+'</span>':'';
const card=(d,action,{compact=false,omitHost=false}={})=>{
 const profileUrl=action==='datePreview'?E(pageHref('hostProfile',{dateId:d.dateId})):null;
 const portrait=d.host?.photo?thumb(d.dateId,d.host.mainPhotoIndex??0):'';
 const picture=portrait?'<button type="button" class="host-avatar" data-open-host-avatar="'+E(d.dateId)+'" data-index="'+E(d.host.mainPhotoIndex??0)+'" data-verified="'+!!(d.host.preferredPhotoVerified??d.host.mainPhotoVerified)+'" aria-label="Enlarge host photo">'+icon('person')+portrait+'</button>':'<span class="host-avatar">'+icon('person')+'</span>';
 const displayName=E(d.host?.displayName||'Host')+(Number.isInteger(d.host?.age)?', '+E(d.host.age):'');
 const name=d.viewerIsHost?'You’re hosting':profileUrl?'<a href="'+profileUrl+'">'+displayName+'</a>':displayName;
 const nameLabel=d.viewerIsHost?'':'Hosted by ';
 const day=Number.isFinite(d.startsAt)?new Intl.DateTimeFormat('en-GB',{timeZone:d.timeZone||'Asia/Kuala_Lumpur',day:'numeric',month:'short'}).format(d.startsAt):'';
 return '<article class="card discovery-card '+(compact?'compact-hosted-card':'')+'"><h3 class="discovery-type">'+dateTypeLabel(d,E)+'</h3><div class="date-first-cover">'+dateCoverImage(d)+'<span class="date-day-chip">'+E(day)+'</span></div>'+
 '<div class="discovery-card-info"><div class="date-tags">'+tag(d.prestige)+tag(d.whoPays)+openToLabel(d.openTo)+tag(d.status||d.state)+tag(Number.isInteger(d.applicationCount)?d.applicationCount+' applicant'+(d.applicationCount===1?'':'s'):'')+'</div><p class="date-meta">'+icon('calendar')+E(fmt(d.startsAt,d.timeZone))+'</p>'+
 (d.area?'<p class="date-meta approximate-area" title="Approximate area; exact venue is shared only after confirmation">'+icon('pin')+'Near '+E(d.area)+(d.city?', '+E(d.city):'')+'</p>':'')+(d.comment?'<p class="date-comment">'+E(d.comment)+'</p>':'')+
 (!omitHost?'<div class="compact-host-row">'+picture+'<div><span class="fine">'+nameLabel+'</span><div>'+name+' '+profileBadge(d.host?.profileVerified)+'</div></div></div>':'')+btn(action,'View date','class="card-open primary" data-id="'+E(d.dateId)+'"')+'</div></article>';
};
function setNav(){
 if(!user){nav.replaceChildren();return;}
 const links=[['discover','Discovery','search'],['mine','Dates','calendar'],['wallet','Tokens','coin'],['profile','Profile','person'],['favorites','My Contacts','people']];
 const groups={discover:['discover','datePreview','hostProfile'],mine:['mine','newDate','editDate','dateDetail','guestProfile','applications','invites','chat','safetyDashboard','inbox'],wallet:['wallet'],profile:['profile','deleteConfirm'],favorites:['favorites','blockedContacts','favoriteProfile','blockConfirm']};
 nav.innerHTML=links.map(([a,b,i])=>a==='out'?btn(a,b):'<a data-page="'+E(a)+'" href="'+E(a==='discover'?savedDiscoveryHref():pageHref(a))+'"'+(groups[a]?.includes(view)?' aria-current="page"':'')+'>'+icon(i)+'<span>'+E(b)+'</span></a>').join('');
 refreshDateBadge();
}
// Refresh the existing lightweight badge without replacing the page, form or
// current conversation. The server remains authoritative; no event data enters JS.
let badgeGeneration=0;
function refreshDateBadge(){
 const generation=++badgeGeneration,uid=user?.uid;
 if(!uid||!state?.eligible)return;
 call('countUnreadNotifications').then(r=>{
   if(generation!==badgeGeneration||user?.uid!==uid)return;
   const x=nav.querySelector('[data-page="mine"]');if(!x)return;
   x.querySelector('.nav-badge')?.remove();
   const count=r.attentionCount??r.count;
   if(count){const badge=document.createElement('span');badge.className='nav-badge';badge.textContent=count>100?'100+':count;badge.setAttribute('aria-label',count+' dates need attention');x.append(badge);}
 }).catch(()=>{});
}
let lastNativeRefresh=0;
addEventListener('dateline:native-update',()=>{
 if(!isNativeShell()||Date.now()-lastNativeRefresh<2000)return;
 lastNativeRefresh=Date.now();refreshDateBadge();
});
function screen(v,x={}){
 const destination=pageHref(v,x);
 if(destination===location.pathname+location.search){ctx={...ctx,...x};return render();}
 location.assign(destination);
}
function replace(v,x={}){location.replace(pageHref(v,x));}
function restoreDestination(){
 try {const key='instadate2:return-to',v=sessionStorage.getItem(key);sessionStorage.removeItem(key);return safeReturnPath(v,location.origin);}
 catch{return null;}
}
function rememberDestination(){
 if(signedOut||view==='login')return;
 try{sessionStorage.setItem('instadate2:return-to',pageHref(view,ctx));}catch{}
}
function show(markup){
 const fragment=document.createElement('template');fragment.innerHTML=markup;
 const heading=fragment.content.firstElementChild;
 if(heading?.tagName==='H1'){document.querySelector('#page-title').textContent=heading.textContent;heading.remove();}
 root.replaceChildren(fragment.content);
}
function photo(target,asset){if(target&&asset?.data&&['image/jpeg','image/png','image/webp'].includes(asset.type))target.src='data:'+asset.type+';base64,'+asset.data;}
function loadThumbs(){
 const pending=[...root.querySelectorAll('[data-date-photo]:not([data-profile-image]),[data-contact-photo],[data-date-cover]')];
 const observer=new IntersectionObserver(entries=>{
  for(const row of entries)if(row.isIntersecting){const img=row.target;observer.unobserve(img);if(img.dataset.dateCover){void loadDateCover(call,img);continue;}(img.dataset.contactPhoto?connectionCall(call,'favoritePhoto',{targetUid:img.dataset.contactPhoto,index:Number(img.dataset.index??0)}):call('getDateProfilePhoto',{dateId:img.dataset.datePhoto,index:Number(img.dataset.index??0),...(img.dataset.guest?{guestId:img.dataset.guest}:{})})).then(r=>photo(img,r)).catch(()=>img.remove());}
 });
 for(const img of pending)observer.observe(img);
}
function timezoneMoment(local,zone){
 const base=Date.parse(local+'Z');
 if(!Number.isFinite(base))throw new Error('Choose a date and time.');
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const match=[];
 for(let i=-14*60;i<=14*60;i+=15){
   const t=base+i*60000,p=fmt.formatToParts(t).reduce((a,x)=>(a[x.type]=x.value,a),{});
   if(local===p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute)match.push(t);
 }
 if(match.length!==1)throw new Error('That local time is ambiguous or invalid. Choose a different time.');
 return match[0];
}
const venueUi={root,status,call,btn,E,rid};
function rowDates(rows,a,options){return rows.map(d=>card(d,a,options)).join('')||'<p class="empty">No dates to show.</p>';}
let safetyModule;
async function loadSafetyModule(){
 return safetyModule??=await import('./features/safety/share_my_date/owner.js');
}
const renderMine=async args=>renderMyDates({...args,safety:await loadSafetyModule()});
const renderers={favorites:renderConnections,blockedContacts:renderConnections,hostProfile:renderConnectionProfile,favoriteProfile:renderConnectionProfile,profile:renderProfile,deleteConfirm:renderDeletion,discover:renderDiscovery,datePreview:renderDatePreview,
 safetyDashboard:async args=>(await loadSafetyModule()).renderSafetyDashboard(args),mine:renderMine,newDate:renderNewDate,editDate:renderEditDate,dateDetail:renderDateDetails,guestProfile:renderGuestProfile,
 applications:renderInteractions,invites:renderInteractions,chat:renderDateDetails,wallet:renderWallet,inbox:renderInbox,
 blockConfirm:renderBlock,admin:renderAdmin};
let releaseProfilePhotos=()=>{},activeDateTimer;
async function render(){
 clearTimeout(activeDateTimer);releaseProfilePhotos();releaseProfilePhotos=()=>{};
 const seq=++version, renderUser=user;status.textContent='';setNav();
 if(!user){
  try{sessionStorage.removeItem('dateline:discovery');}catch{}
  if(view!=='login'){rememberDestination();replace('login');return;}
  const login=document.querySelector('#sign-in-form');
  if(login){root.replaceChildren(login.content.cloneNode(true));const auth=root.querySelector('#auth');auth?.addEventListener('change',e=>{if(e.target.name!=='mode')return;const registering=e.target.value==='register';auth.querySelector('.auth-heading').textContent=registering?'Create your account':'Welcome back';auth.querySelector('.auth-intro').textContent=registering?'Start with your email and a password.':'Enter your details to continue.';auth.elements.password.autocomplete=registering?'new-password':'current-password';auth.querySelector('[type=submit]').textContent=registering?'Create account':'Sign in';});}
  return;
 }
 if(!state?.eligible&&!['profile','deleteConfirm'].includes(view)){replace('profile');return;}
 root.innerHTML='<p>Loading…</p>';
 try{
  if(['editDate','guestProfile'].includes(view)&&!ctx.date){
   ctx.date=await call('getMyRelatedDate',{dateId:ctx.dateId});
  }
  const current=()=>seq===version&&user===renderUser;
  const renderer=renderers[view];
  if(!renderer){replace('discover');return;}
  const ui={E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE};
  if(view==='discover'&&!ctx.restoreDiscovery){const saved=savedDiscovery();if(saved?.url===location.href)ctx.restoreDiscovery=saved;}
  const html=await renderer({view,ctx,state,user,filter,call,current,useEmulators,nativeShell:isNativeShell(),ui});
  if(!current())return;
  show(html);
  if(view==='mine'){
   const dialog=root.querySelector('.attention-dialog');
   if(dialog){
    const key='dateline:attention:'+renderUser.uid,signature=dialog.dataset.attentionKey;
    let seen=false;try{seen=sessionStorage.getItem(key)===signature;}catch{}
    if(!seen){dialog.showModal();try{sessionStorage.setItem(key,signature);}catch{}}
   }
  }
  if(view==='mine'&&Number.isFinite(ctx.nextCheckInAt))activeDateTimer=setTimeout(()=>{if(current()&&!root.querySelector('[data-safety-photo]')?.files?.length)void render();},Math.min(2147483647,Math.max(0,ctx.nextCheckInAt-Date.now()+200)));
  if(['dateDetail','chat'].includes(view))call('listMyNotifications').then(async rows=>{const matched=rows.filter(r=>!r.data.readAt&&r.data.dateId===ctx.dateId&&(!ctx.date?.viewerIsHost||!r.data.guestId||r.data.guestId===ctx.guestId));await Promise.all(matched.map(row=>call('markNotificationRead',{notificationId:row.id})));if(current()&&matched.length)setNav();}).catch(()=>{});
  if(view==='discover'){root.querySelector('[name=city]')?.addEventListener('change',e=>e.target.form.requestSubmit());if(matchMedia('(min-width: 901px)').matches)root.querySelector('.optional-filters')?.setAttribute('open','');}
  if(view==='profile'&&!root.querySelector('[data-action=out]'))root.insertAdjacentHTML('beforeend',btn('out','Sign out'));
  if(admin&&view==='profile')root.insertAdjacentHTML('beforeend','<p><a href="'+E(pageHref('admin'))+'">Admin</a></p>');
  if(historyNavigation==='back_forward'&&history.state?.screenScroll?.url===location.href)requestAnimationFrame(()=>{if(current())window.scrollTo(0,history.state.screenScroll.scroll);});
  if(ctx.restoreDiscovery){
   const {scroll}=ctx.restoreDiscovery;delete ctx.restoreDiscovery;
   requestAnimationFrame(()=>{if(current())window.scrollTo(0,scroll);});
  }
  for(const node of root.querySelectorAll('[data-profile-connections]')){
   loadConnectionActions(node,{call,ui,current:()=>current()&&node.isConnected});
  }
  const shareTarget=['dateDetail','chat'].includes(view)?root.querySelector('[data-date-sharing]'):null;
  if(shareTarget){
   const stillVisible=()=>current()&&shareTarget.isConnected;
   loadSafetyModule().then(module=>{
    if(stillVisible())return module.loadDateSharing(shareTarget,{call,ui,current:stillVisible});
   }).catch(()=>{
    if(stillVisible()&&shareTarget.dataset.dateState==='confirmed')shareTarget.textContent='Share My Date is temporarily unavailable.';
   });
  }
  loadThumbs();attachVenuePicker(venueUi);const releasePhotos=attachProfilePhotos(root,call),releaseDateEditor=attachDateCoverEditor(root),releaseAvatar=attachHostAvatarViewer(root,call);
  const releaseVerification=view==='profile'?attachPhotoVerification(root,{state,call,onVerified:async()=>{
    try{
      if(ctx.editProfile||!state.complete){
        await refresh();
        // Refresh badge controls without losing unsaved form fields or file inputs.
        for(const tile of root.querySelectorAll('[data-photo-slot]')){
          if(!state.photoVerified?.[Number(tile.dataset.photoSlot)])continue;
          const button=tile.querySelector('[data-verify-photo]');
          if(!button||button.hidden)continue;
          const badge=document.createElement('span');badge.className='tag';badge.dataset.photoVerified='';badge.textContent='Photo verified';button.replaceWith(badge);
        }
      }else{await refresh();await render();}
    }catch{status.textContent='Verification saved. Reload to see your badge.';}
  }}):()=>{};
  let releaseVideo=()=>{};
  const video=root.querySelector('[data-profile-video]');
  if(video)import('./features/accounts/profile_management/components/profile_video_ui.js').then(module=>{
   if(current()&&video.isConnected)releaseVideo=module.attachProfileVideo(video,call);
  }).catch(()=>{if(current()&&video.isConnected)video.querySelector('[data-video-status]').textContent='Profile video is unavailable.';});
  releaseProfilePhotos=()=>{releaseVerification();releasePhotos();releaseDateEditor();releaseAvatar();releaseVideo();};
 }catch(e){if(seq===version){root.innerHTML='<p class="empty">'+E(e.message)+'</p>';}}
}
function showTokenDialog(wallet){const dialog=document.createElement('dialog');dialog.className='token-alert';dialog.innerHTML='<h2>Not enough tokens</h2><p>You need one token to complete this action.</p><div class="actions"><button type="button" data-close>Close</button><a class="dl-btn-primary" href="'+E(pageHref('wallet',wallet))+'">Open token wallet</a></div>';document.body.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();}
function actionForm(title,action,guest=''){
 return form('lifecycle','<input type="hidden" name="call" value="'+E(action)+'"><input type="hidden" name="guestId" value="'+E(guest)+'">'+inpt('message','Optional short note','','maxlength="600"'),title);
}
async function refresh(){state=await call('getMyOnboarding');}
async function click(b){
 const a=b.dataset.action;
 if(safetyModule?.safetyActions.has(a)){
  const actionUser=user?.uid,actionVersion=version;
  return safetyModule.handleSafetyAction(a,b,{call,render,status,ui:{E,fmt,btn},current:()=>!!actionUser&&user?.uid===actionUser&&version===actionVersion&&b.isConnected});
 }
 if(['discover','mine','applications','invites','wallet','profile','admin','inbox','newDate'].includes(a))return screen(a);
 if(a==='out'){signedOut=true;restoreDestination();try{sessionStorage.removeItem('dateline:discovery');}catch{}await client.out();notifyNativeSignedOut();return;}
 if(a==='togglePassword'){const input=b.closest('form').elements.password;const show=input.type==='password';input.type=show?'text':'password';b.textContent=show?'Hide':'Show';b.setAttribute('aria-label',show?'Hide password':'Show password');b.setAttribute('aria-pressed',String(show));return;}
 if(a==='retryProfileActions'){const node=b.closest('[data-profile-connections]');return loadConnectionActions(node,{call,ui:{E,btn},current:()=>node.isConnected});}
 if(a==='google')return client.google();
 if(a==='complete'){
   const editor=root.querySelector('form#profile');
   if(editor&&!editor.reportValidity())return;
   // Complete saves the form as shown, including a newly chosen photo.
   if(editor)await saveProfileForm(data(editor),false,true);
   const r=await call('completeProfile');
   if(!r.complete)throw new Error('Still needed: '+r.missing.map(x=>x==='photo'?'one profile photo':x).join(', '));
   await refresh();return screen('discover');
 }
 if(a==='nextRefs')return screen(view,{before:b.dataset.before});
 if(a==='datePreview')return screen('datePreview',{dateId:b.dataset.id});
 if(a==='dateDetail')return screen('dateDetail',{dateId:b.dataset.id});
 if(a==='editDate')return screen('editDate',{date:ctx.date});
 if(a==='guestProfile')return screen('guestProfile',{date:ctx.date,guestId:b.dataset.guest});
 if(a==='chat'||a==='selectThread')return screen('dateDetail',{date:ctx.date,guestId:b.dataset.guest});
 if(a==='older')return screen('dateDetail',{...ctx,guestId:b.dataset.guest||ctx.guestId,before:JSON.parse(b.dataset.cursor)});
 if(a==='seed'){if(isNativeShell())return;await call('seedMyTestTokens',{requestId:rid()});return render();}
 if(a==='refreshWallet')return render();
 if(a==='buyTestTokens'){
   if(isNativeShell())return;
   if(!window.confirm('This is a test purchase. No real money will be charged. Continue?'))return;
   const r=await call('startTokenPurchase',{packId:b.dataset.pack,requestId:b.dataset.requestId??=rid(),
    ...(ctx.dateId?{dateId:ctx.dateId}:{}),...(ctx.guestId?{guestId:ctx.guestId}:{})});
   const url=safeCheckoutUrl(r.url);
   if(!r.sandbox||!url)throw new Error('Test checkout is unavailable.');
   return location.assign(url);
 }
 if(a==='tick'){await call('tickDemoDates');return render();}
 if(a==='markAll'){await call('markAllNotificationsRead');return render();}
 if(a==='notice'){await call('markNotificationRead',{notificationId:b.dataset.id});return screen('dateDetail',{dateId:b.dataset.date});}
 if(a==='backToProfiles')return history.back();
 if(a==='toggleFavorite'){
   const node=b.closest('[data-profile-connections]'),favorite=b.getAttribute('aria-pressed')!=='true';
   if(!favorite&&!await confirmAction({title:'Remove favorite?',message:'This profile will no longer appear in your Favorites. You can add it again later.',confirmLabel:'Remove favorite'}))return;
   await connectionCall(call,'setFavorite',{...connectionContext(node),favorite});
   if(!favorite&&view==='favoriteProfile')return replace('favorites');
   b.innerHTML=icon(favorite?'saved':'favorite')+(favorite?'Remove favorite':'Add to Favorites');
   b.setAttribute('aria-pressed',String(favorite));return;
 }
 if(a==='unblockContact'){
   if(!await confirmAction({title:'Unblock contact?',message:'This won’t restore cancelled dates or Favorites.',confirmLabel:'Unblock'}))return;
   await call('unblockUser',{targetUid:b.dataset.id,confirmed:true});return render();
 }
 if(a==='cancelBlock')return document.referrer&&new URL(document.referrer).origin===location.origin?history.back():screen('blockedContacts');
 if(a==='block'){
   const targetUid=b.dataset.guest;
   const preview=await call('previewBlock',{targetUid});
   const count=preview.dates.length;
   if(!await confirmAction({title:'Block profile?',message:'You won’t be able to contact each other.'+
     (count?' '+count+' upcoming confirmed '+(count===1?'date will':'dates will')+' be cancelled for both of you.':'')+
     ' They’ll be removed from your Favorites if saved.',confirmLabel:'Block profile',danger:true}))return;
   await call('blockUser',{targetUid,confirmed:true});return replace('blockedContacts');
 }
 if(a==='confirmBlock'){await call('blockUser',{targetUid:ctx.targetUid,confirmed:true});return replace('blockedContacts');}
 if(a==='deletePreview')return screen('deleteConfirm');
 if(a==='confirmDelete'){await call('deleteMyAccount',{confirmed:true});signedOut=true;try{await client.out();}finally{notifyNativeSignedOut();}return;}
 if(a==='moderate'){await call('moderateReport',{reportId:b.dataset.id,action:b.dataset.kind});return render();}
 if(a==='reportProfile'){
    const reason=prompt('Why are you reporting this?');
    if(reason?.trim()){await call('reportAbuse',{kind:'profile',dateId:ctx.date.dateId,guestId:ctx.guestId,reason:reason.slice(0,80),requestId:rid()});status.textContent='Report submitted privately.';}return;
 }
 if(a==='quickDateType'){filter.dateType=T.includes(b.dataset.type)?b.dataset.type:'';return screen('discover',{filters:filter});}
 if(a==='more'){
   const r=await call('listDiscoverableDates',{...filter,after:ctx.cursor});ctx.cursor=r.next;ctx.pageCount=(ctx.pageCount??1)+1;ctx.matching.push(...r.dates);
   const results=root.querySelector('#results');if(r.dates.length){results.querySelector('.empty')?.remove();results.insertAdjacentHTML('beforeend',r.dates.map(d=>card(d,'datePreview')).join(''));}
   root.querySelector('#more').innerHTML=r.next?btn('more','More dates'):'';loadThumbs();return;
 }
 if(a==='editProfileView'||a==='viewProfile'){ctx.editProfile=a==='editProfileView';return render();}
 if(['clearVenue','venue','discoveryArea'].includes(a))return handleVenuePick(venueUi,a,b);

}
async function saveProfileForm(fields,editing,requirePhoto=editing){
 status.textContent='Saving profile…';
 const photos=await collectProfilePhotos(state.draft?.photos??[],fields,
   async file=>client.upload(await prepareProfilePhoto(file)),requirePhoto);
 const profile=Object.fromEntries(Object.entries(fields).filter(([k])=>k!=='birthYear'&&!/^(photo|removePhoto|mainPhoto)/.test(k)));
 await call(editing?'updateMyProfile':'saveProfileDraft',{profile:{...profile,photos}});
 status.textContent='';
}
async function submit(f){
 const x=data(f);
 if(f.id==='auth'){const error=f.querySelector('#auth-error');error.hidden=true;try{return await client[x.mode](x.email,x.password);}catch(e){error.textContent=x.mode==='signIn'?'Unable to sign in. Check your email and password and try again.':'Unable to create account. Check your details and try again.';error.hidden=false;return;}}
 if(f.id==='age'){
   await call(state.registered?'updateBirthYear':'initializeAccount',{birthYear:Number(x.birthYear)});await refresh();return screen(state.eligible&&!state.complete?'profile':state.eligible?'discover':'profile');
 }
 if(f.id==='profile'){
   if(x.birthYear&&Number(x.birthYear)!==state.birthYear){await call('updateBirthYear',{birthYear:Number(x.birthYear)});await refresh();if(!state.eligible){ctx.editProfile=false;return render();}}
   const previousCountry=state.draft?.country;
   await saveProfileForm(x,state.complete);await refresh();
   if(state.draft?.country!==previousCountry)try{sessionStorage.removeItem('dateline:discovery');}catch{}
   ctx.editProfile=false;return render();
 }
 if(f.id==='filters'){
   const {from,to,prestiges,ageRanges,...rest}=x;filter={...rest,prestiges:new FormData(f).getAll('prestiges'),ageRanges:new FormData(f).getAll('ageRanges'),country:state.draft?.country||filter.country,fromDisplay:from,toDisplay:to};
   if(from&&to&&to<from)throw new Error('Choose an end date on or after the start date.');
   if(from)filter.from=Date.parse(from+'T00:00:00+08:00')-1;
   if(to)filter.to=Date.parse(to+'T23:59:59+08:00');
   return screen('discover',{filters:filter});
 }
 if(f.id==='date'){
   const {day,time,countryDisplay,coverPhoto:ignoredCover,removeCover,...details}=x;
   const coverPhoto=await collectDateCover(f);
   if(!details.placeId)throw new Error('Select a venue from the Google Maps suggestions.');
   if(!details.area.trim())throw new Error('Confirm a neighbourhood or district for Discovery.');
   const localTime=day+'T'+time;
   const date={...details,manualArea:true,city:details.city.trim(),area:details.area.trim(),localTime,startsAt:timezoneMoment(localTime,details.timeZone)};
   const r=await call(view==='editDate'?'updateMyDate':'createDate',{date,dateId:ctx.date?.dateId,requestId:f.dataset.requestId??=rid(),...(coverPhoto!==undefined?{coverPhoto}:{})});
   return screen('dateDetail',{dateId:r.dateId??ctx.date.dateId});
 }
 if(f.id==='dateCover'){const photo=await collectDateCover(f);if(photo===undefined)return screen('dateDetail',{dateId:ctx.date.dateId});await coverCall(call,'update',{dateId:ctx.date.dateId,photo});return screen('dateDetail',{dateId:ctx.date.dateId});}
 if(f.id==='lifecycle'){
   if(x.call==='cancelDate'&&!window.confirm('Cancel this date or your participation?'))return;
   let r;try{r=await call(x.call,{dateId:ctx.date.dateId,guestId:x.guestId||undefined,message:x.message,requestId:f.dataset.requestId??=rid()});}catch(error){const wallet=tokenWalletContext(error,x.call,ctx.date.dateId,x.guestId||ctx.guestId);if(!wallet)throw error;return showTokenDialog(wallet);}
   return screen('dateDetail',{dateId:ctx.date.dateId,guestId:x.guestId||ctx.guestId});
 }
 if(f.id==='invite'){const ids=new FormData(f).getAll('guestId');if(!ids.length)throw new Error('Select at least one favorite contact.');if(!window.confirm('Invite '+ids.length+' contact'+(ids.length===1?'':'s')+' to apply?'))return;let done=0;for(const guestId of ids){try{await call('inviteToDate',{dateId:ctx.date.dateId,guestId,message:x.message,requestId:rid()});done++;}catch(e){await render();status.textContent=done+' invited. '+e.message;return;}}return render();}
 if(f.id==='completed'){
   const photoId=x.photo?.size?await client.upload(await prepareProfilePhoto(x.photo)):null;
   await call('postCompletedDateEntry',{dateId:ctx.date.dateId,guestId:x.guestId||ctx.guestId,text:x.text,photoId});return render();
 }
 if(f.id==='reportMessage'){
   await call('reportAbuse',{kind:'message',dateId:ctx.date.dateId,guestId:ctx.guestId,messageId:x.messageId,reason:x.reason,requestId:f.dataset.requestId??=rid()});status.textContent='Report submitted privately.';return;
 }
 if(f.id==='packs'){await call('setTokenPacks',{packs:JSON.parse(x.packs)});return render();}
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||rendering)return;
 if(b.dataset.action==='explainVerification'){
  const dialog=document.createElement('dialog');dialog.className='verification-explanation';dialog.setAttribute('aria-label','Profile verified');dialog.innerHTML='<h2>Profile verified</h2><p>Profile verified means at least one profile photo matched a live selfie, giving you greater confidence that the person looks like their photo. It is not a full identity or safety check.</p><form method="dialog"><button class="primary">Got it</button></form>';document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();return;
 }
 if(!b.dataset.action&&!b.dataset.photoMessage&&!b.dataset.reportMessage)return;
 try{
   rendering=true;b.disabled=true;
   if(b.dataset.photoMessage){
     const m=await call('getDateMessagePhoto',{dateId:ctx.date.dateId,guestId:b.dataset.guest||ctx.guestId,messageId:b.dataset.photoMessage});const img=document.createElement('img');img.alt='Photo shared in the date thread';photo(img,m);b.replaceWith(img);
   }else if(b.dataset.reportMessage){const reason=prompt('Why are you reporting this message?');if(reason?.trim()){await call('reportAbuse',{kind:'message',dateId:ctx.date.dateId,guestId:b.dataset.guest||ctx.guestId,messageId:b.dataset.reportMessage,reason:reason.slice(0,80),requestId:rid()});status.textContent='Report submitted privately.';}}
   else await click(b);
 }catch(err){status.textContent=err.message;}finally{rendering=false;b.disabled=false;}
});
root.addEventListener('submit',async e=>{
 if(e.target.method==='dialog')return;
 e.preventDefault();if(rendering)return;const f=e.target;const b=f.querySelector('button[type=submit]');
 try{rendering=true;if(b)b.disabled=true;await submit(f);}catch(err){status.textContent=err.message;}finally{rendering=false;if(b)b.disabled=false;}
});
try{
 client=createClient({nativeSession:isNativeShell()});
 client.observe(async u=>{
   user=u;state=null;admin=false;
   if(!u&&notifyNativeSignedOut())return; // Firebase session lost or explicitly signed out: native clears its session too.
   if(u){
     try{
       await refresh();admin=(await u.getIdTokenResult()).claims.admin===true;
       if(state.draft?.country)filter.country=state.draft.country;
       if(view==='login'){
         const destination=restoreDestination();
         if(state.eligible&&destination){location.replace(destination);return;}
         replace(state.eligible?'discover':'profile');return;
       }
     }catch(e){status.textContent=e.message;return;}
   }
   await render();
 });
}catch(e){root.textContent=e.message;}
