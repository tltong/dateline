export const pages=Object.freeze({
  "login": "/features/accounts/onboarding/pages/sign-in/sign-in.html",
  "profile": "/features/accounts/profile_management/pages/profile/profile.html",
  "deleteConfirm": "/features/accounts/profile_management/pages/delete-account/delete-account.html",
  "favorites": "/features/accounts/profile_management/pages/favorites/favorites.html",
  "favoriteProfile": "/features/accounts/profile_management/pages/favorite-profile/favorite-profile.html",
  "blockedContacts": "/features/safety/pages/blocked-contacts/blocked-contacts.html",
  "hostProfile": "/features/dating/date_discovery/pages/host-profile/host-profile.html",
  "discover": "/features/dating/date_discovery/pages/discover/discover.html",
  "datePreview": "/features/dating/date_discovery/pages/date-preview/date-preview.html",
  "safetyDashboard": "/features/safety/share_my_date/pages/dashboard/dashboard.html",
  "mine": "/features/dating/date_objects/pages/my-dates/my-dates.html",
  "newDate": "/features/dating/date_objects/pages/create-date/create-date.html",
  "editDate": "/features/dating/date_objects/pages/edit-date/edit-date.html",
  "dateDetail": "/features/dating/date_lifecycle/pages/date/date.html",
  "guestProfile": "/features/dating/date_lifecycle/pages/guest-profile/guest-profile.html",
  "applications": "/features/dating/date_lifecycle/pages/applications/applications.html",
  "invites": "/features/dating/date_lifecycle/pages/invitations/invitations.html",
  "chat": "/features/chat/pages/thread/thread.html",
  "wallet": "/features/payments/token_wallet/pages/wallet/wallet.html",
  "inbox": "/features/notifications/pages/inbox/inbox.html",
  "blockConfirm": "/features/safety/pages/block/block.html",
  "admin": "/features/safety/pages/admin/admin.html"
});
const byPath=new Map(Object.entries(pages).map(([view,path])=>[path,view]));
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)?value:null;
const stamp=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
const text=value=>typeof value==='string'?value.slice(0,120):'';
export const HOST_AGE_RANGES=Object.freeze(['18-24','25-34','35-44','45-54','55+']);
const filters=['city','country','fromDisplay','toDisplay','dateType','whoPays','prestige','hostGender','ageRange','openTo'];
const filterDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)?v:'';
export function pageHref(view,context={}){
 const path=pages[view];
 if(!path)throw new RangeError('Unknown page.');
 const p=new URLSearchParams();
 for(const key of ['dateId','guestId','targetUid']){
  const value=identifier(context[key]??(key==='dateId'?context.date?.dateId:null));
  if(value)p.set(key,value);
 }
 if(typeof context.before==='string'&&identifier(context.before))p.set('before',context.before);
 if(context.before&&identifier(context.before.id)&&stamp(context.before.at)!==null){
   p.set('beforeId',context.before.id);p.set('beforeAt',context.before.at);
 }
 if(view==='mine'&&context.tab==='completed')p.set('tab','completed');
 if(view==='wallet'){
  if(identifier(context.orderId))p.set('orderId',context.orderId);
  if(['success','cancel'].includes(context.checkout))p.set('checkout',context.checkout);
  if(context.needTokens===true)p.set('needTokens','1');
 }
 if(view==='discover'&&context.filters){for(const k of filters){const v=text(context.filters[k]);if(v)p.set(k,v);}if(Array.isArray(context.filters.ageRanges))for(const v of new Set(context.filters.ageRanges))if(HOST_AGE_RANGES.includes(v))p.append('ageRanges',v);if(Array.isArray(context.filters.prestiges))for(const v of context.filters.prestiges)if(['$','$$','$$$'].includes(v))p.append('prestiges',v);}
 return path+(p.size?'?'+p.toString():'');
}
export function readRoute(href){
 const url=new URL(href,'https://local.invalid');
 const view=byPath.get(url.pathname)??'login',ctx={};
 for(const key of ['dateId','guestId','targetUid']){
   const value=identifier(url.searchParams.get(key));if(value)ctx[key]=value;
 }
 const before=identifier(url.searchParams.get('before')),beforeId=identifier(url.searchParams.get('beforeId'));
 const at=url.searchParams.get('beforeAt');
 if(before)ctx.before=before;
 if(beforeId&&at!==null&&stamp(Number(at))!==null)ctx.before={id:beforeId,at:Number(at)};
 if(view==='mine'&&url.searchParams.get('tab')==='completed')ctx.tab='completed';
 if(view==='wallet'){
   const order=identifier(url.searchParams.get('orderId')),checkout=url.searchParams.get('checkout');
   if(order)ctx.orderId=order;
   if(['success','cancel'].includes(checkout))ctx.checkout=checkout;
   if(url.searchParams.get('needTokens')==='1')ctx.needTokens=true;
 }
 if(view==='discover'){
   const values=Object.fromEntries(filters.map(k=>[k,text(url.searchParams.get(k))]).filter(([,v])=>v));
   const ages=[...new Set(url.searchParams.getAll('ageRanges').filter(v=>HOST_AGE_RANGES.includes(v)))];if(ages.length){values.ageRanges=ages;delete values.ageRange;}
   const ps=[...new Set(url.searchParams.getAll('prestiges').filter(x=>['$','$$','$$$'].includes(x)))];if(ps.length){values.prestiges=ps;delete values.prestige;}
   if(Object.keys(values).length){
     values.fromDisplay=filterDate(values.fromDisplay??'');values.toDisplay=filterDate(values.toDisplay??'');
     if(values.fromDisplay)values.from=Date.parse(values.fromDisplay+'T00:00:00+08:00')-1;
     if(values.toDisplay)values.to=Date.parse(values.toDisplay+'T23:59:59+08:00');
     ctx.filters=values;
   }
 }
 return {view,ctx};
}
export function safeReturnPath(value,origin){
 if(typeof value!=='string'||!value)return null;
 let u;try{u=new URL(value,origin);}catch{return null;}
 if(u.origin!==origin||!byPath.has(u.pathname)||byPath.get(u.pathname)==='login')return null;
 const {view,ctx}=readRoute(u.href);return pageHref(view,ctx);
}
