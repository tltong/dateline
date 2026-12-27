import {icon} from '../../../utils/ui/icons.js';
import {pageHref,pages} from '../../../utils/navigation/routes.mjs';
import {profileGallery,profileRows,profileBadge} from './components/photos.js';
import {profileVideoMarkup} from './components/profile_video_markup.js';

export const connectionCall=(call,operation,payload={})=>
 call('datelineApi',{version:1,operation:'profileConnections.'+operation,payload}).then(r=>r.result);

export function connectionActions({E},context){
 const keys=['dateId','guestId','targetUid'];
 return '<div class="actions" data-profile-connections '+keys.filter(k=>context[k]).map(k=>'data-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+'="'+E(context[k])+'"').join(' ')+'></div>';
}
export async function loadConnectionActions(node,{call,ui,current}){
 const context=connectionContext(node);
 try{
  const r=await connectionCall(call,'status',context);
  if(!current())return;
  node.innerHTML='<button type="button" data-action="toggleFavorite" aria-pressed="'+!!r.favorite+'">'+icon(r.favorite?'saved':'favorite')+(r.favorite?'Remove favorite':'Add to Favorites')+'</button><button type="button" data-action="block" data-guest="'+ui.E(r.targetUid)+'">'+icon('block')+'Block profile</button>';
 }catch{
  if(current())node.innerHTML=ui.btn('retryProfileActions','Load Favorite and Block actions');
 }
}
export const connectionContext=node=>Object.fromEntries(['dateId','guestId','targetUid'].filter(k=>node.dataset[k]).map(k=>[k,node.dataset[k]]));

export async function renderConnections({view,ctx,call,ui,current}){
 const {E,btn}=ui, favorites=view==='favorites';
 const r=await connectionCall(call,favorites?'listFavorites':'listBlocked',ctx.before?{after:ctx.before}:{});
 if(!current())return '';
 const list=r.items.map(item=>'<article class="card contact-card"><div class="contact-avatar">'+icon('person')+(favorites?'<img alt="" data-contact-photo="'+E(item.targetUid)+'" data-index="'+E(item.mainPhotoIndex??0)+'">':'')+'</div><h2>'+E(item.displayName)+'</h2>'+
  (favorites?(item.city?'<p>'+E(item.city)+'</p>':'')+
    '<a href="'+E(pageHref('favoriteProfile',{targetUid:item.targetUid}))+'">View profile</a>':
    btn('unblockContact','Unblock','data-id="'+E(item.targetUid)+'"'))+'</article>').join('');
 return '<h1>My Contacts</h1><div class="subtabs" aria-label="Contact lists"><a href="'+E(pageHref('favorites'))+'"'+(favorites?' aria-current="page"':'')+'>Favorites</a><a href="'+E(pageHref('blockedContacts'))+'"'+(!favorites?' aria-current="page"':'')+'>Blocked</a></div><div class="grid contacts-grid">'+
  (list||'<p class="empty">'+(favorites?'No favorite profiles on this page.':'No blocked contacts.')+'</p>')+'</div>'+
  (r.next?btn('nextRefs','Next page','data-before="'+E(r.next)+'"'):'');
}

export async function renderConnectionProfile({view,ctx,call,ui,current}){
 const {E}=ui,saved=view==='favoriteProfile';
 const context=saved?{targetUid:ctx.targetUid}:{dateId:ctx.dateId};
 const p=saved?await connectionCall(call,'getFavorite',context):await call('getDiscoveryHostProfile',context);
 if(!current())return '';
 const fallback=saved?'favorites':'discover';
 const back=history.length>1&&document.referrer&&new URL(document.referrer).origin===location.origin&&
   (saved?new URL(document.referrer).pathname===pages.favorites:[pages.discover,pages.datePreview,pages.dateDetail,pages.chat].includes(new URL(document.referrer).pathname));
 return '<h1>Profile</h1><div class="original-layout profile-layout"><div class="profile-back">'+
   (back?ui.btn('backToProfiles',saved?'Back to Favorites':'Back to dates'):'<a href="'+E(pageHref(fallback))+'">'+(saved?'Back to Favorites':'Back to Discovery')+'</a>')+'</div><div class="panel profile-showcase"><div class="profile-media">'+
   profileGallery(p.photos,()=>saved?'data-favorite-photo="'+E(ctx.targetUid)+'"':'data-date-photo="'+E(ctx.dateId)+'"','Profile',p.photoVerified)+
   profileVideoMarkup(E,saved?{uid:ctx.targetUid}:{dateId:ctx.dateId})+
   '</div><div class="profile-info"><h2 class="profile-name">'+E(p.displayName)+'</h2>'+profileBadge(p.profileVerified)+profileRows(p,E)+
   connectionActions(ui,context)+'</div></div>'+(saved?'':'<section class="panel hosted-dates"><h2>Hosted dates</h2><div class="grid discovery-grid">'+(p.hostedDates?.length?ui.rowDates(p.hostedDates,'datePreview',{compact:true,omitHost:true}):'<p class="fine">No other available dates.</p>')+'</div></section>')+'</div>';
}
