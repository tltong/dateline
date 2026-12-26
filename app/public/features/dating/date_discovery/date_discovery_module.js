import {icon} from '../../../utils/ui/icons.js';
import {profileVideoMarkup} from '../../accounts/profile_management/components/profile_video_markup.js';
import {pageHref} from '../../../utils/navigation/routes.mjs';
import {profileGallery,profileRows,profileBadge} from '../../accounts/profile_management/components/photos.js';
export async function renderDiscovery({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   filter.country=state.draft?.country||filter.country;
   if(!state.draft?.country)return '<h1>Discovery</h1><p>Set your country in Profile to find dates.</p>';
   const cities=new Set();let after=null;
   do{const page=await call('listDiscoverableDates',{country:filter.country,city:'',...(after?{after}:{})});if(!current())return '';for(const city of page.cities??[])cities.add(city);after=page.next;}while(after);
   if(!cities.has(filter.city))filter.city='';
   const r=filter.city?await call('listDiscoverableDates',filter):{dates:[],next:null};
   if(!current())return "";
   ctx.pageCount=1;
   const restored=ctx.restoreDiscovery;
   while(restored&&r.next&&ctx.pageCount<restored.pages){
     const page=await call('listDiscoverableDates',{...filter,after:r.next});
     if(!current())return "";
     r.dates.push(...page.dates);r.next=page.next;ctx.pageCount++;
   }
   ctx.cursor=r.next;ctx.matching=r.dates;
   html='<h1>Discovery</h1><div class="discovery-filterbar"><p class="fine discovery-country">'+icon('pin')+E(({MY:'Malaysia',SG:'Singapore'})[filter.country]??filter.country)+'</p>'+form('filters',
     select('city','City',[...cities].sort((a,b)=>a.localeCompare(b)),filter.city,true)+
     '<details class="optional-filters"'+(['fromDisplay','toDisplay','dateType','whoPays','prestige'].some(k=>filter[k])?' open':'')+'><summary>Filters</summary>'+fields(inpt('from','From',filter.fromDisplay||'','type="date"')+inpt('to','To',filter.toDisplay||'','type="date"')+select('dateType','Date Type',T,filter.dateType)+select('whoPays','Who Pays',PAY,filter.whoPays)+select('prestige','Prestige',PRE,filter.prestige))+'</details>',
     'Apply filters')+'</div><div id="results" class="grid discovery-grid">'+(filter.city?rowDates(r.dates,'datePreview'):'<p class="empty">'+(cities.size?'Choose a city to find dates.':'No compatible dates are available right now.')+'</p>')+'</div><div id="more">'+(r.next?btn('more','More dates'):'')+'</div>';

 return html;
}

export async function renderDatePreview({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const d=await call('getDiscoverableDate',{dateId:ctx.dateId});
   const profile=d.profile;
   ctx.date=d;
   if(!current())return "";
   html='<h1>'+E(d.customDateType||d.dateType)+'</h1><div class="original-layout profile-layout"><div class="panel profile-showcase"><div class="profile-media">'+
   profileGallery(profile.photos,()=> 'data-date-photo="'+E(d.dateId)+'"','Host',profile.photoVerified)+
   profileVideoMarkup(E,{dateId:d.dateId})+'</div><div class="profile-info"><h2 class="profile-name"><a href="'+E(pageHref('hostProfile',{dateId:d.dateId}))+'">'+E(profile.displayName)+'</a></h2>'+profileBadge(profile.profileVerified)+profileRows(profile,E)+'<hr>'+
   '<p class="date-meta">'+icon('calendar')+E(fmt(d.startsAt,d.timeZone))+'</p><p class="date-meta approximate-area" title="Approximate area">'+icon('pin')+'Near '+E(d.area)+', '+E(d.city)+'</p><p>'+tag(d.whoPays)+tag(d.openTo)+tag(d.prestige)+tag(d.status)+'</p><p>'+E(d.comment)+'</p></div></div>'+
   (state.complete&&(!d.status||['invited','invite_declined'].includes(d.status))?actionForm('Apply','applyForDate'):(!state.complete?'<p>Complete your profile to apply.</p>':btn('dateDetail','See your application','data-id="'+E(d.dateId)+'"')))+
   (d.status==='invited'?actionForm('Decline invitation','declineInvitation'):'')+btn('reportDate','Report listing')+'</div>';

 return html;
}
