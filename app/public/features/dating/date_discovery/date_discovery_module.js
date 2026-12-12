import {profileVideoMarkup} from '../../accounts/profile_management/components/profile_video_markup.js';
import {pageHref} from '../../../utils/navigation/routes.mjs';
import {profileGallery,profileRows,profileBadge} from '../../accounts/profile_management/components/photos.js';
export async function renderDiscovery({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const r=await call('listDiscoverableDates',filter);
   if(!current())return "";
   ctx.pageCount=1;
   const restored=ctx.restoreDiscovery;
   while(restored&&r.next&&ctx.pageCount<restored.pages){
     const page=await call('listDiscoverableDates',{...filter,after:r.next});
     if(!current())return "";
     r.dates.push(...page.dates);r.next=page.next;ctx.pageCount++;
   }
   ctx.cursor=r.next;ctx.matching=r.dates;
   html='<h1>Discovery</h1>'+form('filters',fields(inpt('city','City',filter.city,'required')+inpt('country','Country code',filter.country,'required maxlength="2"')+
     inpt('from','From',filter.fromDisplay||'','type="date"')+inpt('to','To',filter.toDisplay||'','type="date"')+
     select('dateType','Date Type',T,filter.dateType)+select('whoPays','Who Pays',PAY,filter.whoPays)+select('prestige','Prestige',PRE,filter.prestige)+select('openTo','Open To',OPEN,filter.openTo)),
     'Filter')+'<div id="results" class="grid">'+rowDates(r.dates,'datePreview')+'</div><div id="more">'+(r.next?btn('more','More dates'):'')+'</div>';

 return html;
}

export async function renderDatePreview({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const d=await call('getDiscoverableDate',{dateId:ctx.dateId});
   const profile=d.profile;
   ctx.date=d;
   if(!current())return "";
   html='<h1>'+E(d.customDateType||d.dateType)+'</h1><div class="original-layout"><div class="panel">'+
   profileGallery(profile.photos,()=> 'data-date-photo="'+E(d.dateId)+'"','Host',profile.photoVerified)+
   profileVideoMarkup(E,{dateId:d.dateId})+'<h2 class="profile-name"><a href="'+E(pageHref('hostProfile',{dateId:d.dateId}))+'">'+E(profile.displayName)+'</a></h2>'+profileBadge(profile.profileVerified)+profileRows(profile,E)+'<hr>'+
   '<p>'+E(fmt(d.startsAt,d.timeZone))+' · '+E(d.area)+', '+E(d.city)+'</p><p>'+tag(d.whoPays)+tag(d.openTo)+tag(d.prestige)+tag(d.status)+'</p><p>'+E(d.comment)+'</p></div>'+
   (state.complete&&(!d.status||['invited','invite_declined'].includes(d.status))?actionForm('Apply','applyForDate'):(!state.complete?'<p>Complete your profile to apply.</p>':btn('dateDetail','See your application','data-id="'+E(d.dateId)+'"')))+
   (d.status==='invited'?actionForm('Decline invitation','declineInvitation'):'')+btn('reportDate','Report listing')+'</div>';

 return html;
}
