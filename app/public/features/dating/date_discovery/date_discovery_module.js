import {dateTypeLabel,openToLabel,applicationSteps,dateCoverImage} from '../date_objects/date_objects_module.js';
import {icon} from '../../../utils/ui/icons.js';
import {profileVideoMarkup} from '../../accounts/profile_management/components/profile_video_markup.js';
import {pageHref,HOST_AGE_RANGES} from '../../../utils/navigation/routes.mjs';
import {profileGallery,profileRows,profileBadge} from '../../accounts/profile_management/components/photos.js';
export async function renderDiscovery({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';
 const promo='<footer class="discovery-promo"><button type="button" class="promo-video-trigger" data-open-promo-video aria-haspopup="dialog"><span class="promo-play" aria-hidden="true"></span>How Dateline works</button></footer>';

   filter.country=state.draft?.country||filter.country;
   if(!state.draft?.country)return '<h1>Discovery</h1><p>Set your country in Profile to find dates.</p>'+promo;
   const cities=new Set();let after=null;
   do{const page=await call('listDiscoverableDates',{country:filter.country,city:'',...(after?{after}:{})});if(!current())return '';for(const city of page.cities??[])cities.add(city);after=page.next;}while(after);
   if(!cities.has(filter.city))filter.city=[...cities].sort((a,b)=>a.localeCompare(b))[0]||'';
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
   const countryName=({MY:'Malaysia',SG:'Singapore'})[filter.country]??filter.country;
   const countryHeading='<div class="discovery-scope"><p class="discovery-country">'+icon('pin')+'Dates in '+E(countryName)+'</p><p class="fine">To see dates in another country, open <a href="'+E(pageHref('profile'))+'">Profile</a>, choose Edit Profile, and change your country setting.</p></div>';
   if(!cities.size)return '<h1>Discovery</h1>'+countryHeading+'<section class="discovery-empty-country"><span class="discovery-empty-icon" aria-hidden="true">'+icon('calendar')+'</span><div><h2>No dates here yet.</h2><p>Be the first to create one in '+E(countryName)+'.</p><a class="dl-btn-primary" href="'+E(pageHref(state.complete?'newDate':'profile'))+'">'+(state.complete?'Create a date':'Complete your profile')+'</a></div></section>'+promo;
   const choices=filter.prestiges??(filter.prestige?[filter.prestige]:[]);
   const prestige='<fieldset class="prestige-filter"><legend>Prestige</legend><div>'+PRE.map(level=>'<label><input type="checkbox" name="prestiges" value="'+E(level)+'"'+(choices.includes(level)?' checked':'')+'>'+E(level)+'</label>').join('')+'</div><small>All levels if none selected</small></fieldset>';
   const selectedAges=filter.ageRanges??(filter.ageRange?[filter.ageRange]:[]);
   const ages='<fieldset class="age-filter prestige-filter"><legend>Host age</legend><div>'+HOST_AGE_RANGES.map(range=>'<label><input type="checkbox" name="ageRanges" value="'+E(range)+'"'+(selectedAges.includes(range)?' checked':'')+'>'+E(range)+'</label>').join('')+'</div><small>Any age if none selected</small></fieldset>';
   const quickTypes=[['','All dates',''],['Meal','Meal','meal'],['Drinks','Drinks','drinks'],['Active','Active','active'],['Movie / Show','Movie / Show','movie'],['Other','Other','other']];
   const quick=cities.size?'<div class="quick-date-types" aria-label="Date type filter">'+quickTypes.map(([value,label,symbol])=>'<button type="button" data-action="quickDateType" data-type="'+E(value)+'" aria-pressed="'+((filter.dateType||'')===value)+'">'+icon(symbol)+E(label)+'</button>').join('')+'</div>':'';
   html='<h1>Discovery</h1>'+countryHeading+quick+'<div class="discovery-filterbar">'+form('filters',
     select('city','City',[...cities].sort((a,b)=>a.localeCompare(b)),filter.city,true)+
     '<details class="optional-filters"'+(['fromDisplay','toDisplay','dateType','whoPays','prestige','prestiges','hostGender','ageRange','ageRanges'].some(k=>Array.isArray(filter[k])?filter[k].length:filter[k])?' open':'')+'><summary>Filters</summary>'+fields('<details class="date-range"><summary>'+E(filter.fromDisplay||filter.toDisplay?[filter.fromDisplay||'Any start',filter.toDisplay||'Any end'].join(' – '):'Select date range')+'</summary><div class="range-fields">'+inpt('from','Start date',filter.fromDisplay||'','type="date"')+inpt('to','End date',filter.toDisplay||'','type="date"')+'</div></details>'+select('dateType','Date Type',T,filter.dateType)+select('whoPays','Who Pays',PAY,filter.whoPays)+prestige+ages+'<label>Host gender<select name="hostGender"><option value="">Any</option><option value="Man"'+(filter.hostGender==='Man'?' selected':'')+'>Male</option><option value="Woman"'+(filter.hostGender==='Woman'?' selected':'')+'>Female</option></select></label>')+'</details>',
     'Apply filters')+'</div><div id="results" class="grid discovery-grid">'+rowDates(r.dates,'datePreview')+'</div><div id="more">'+(r.next?btn('more','More dates'):'')+'</div>'+promo;

 return html;
}

export async function renderDatePreview({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const d=await call('getDiscoverableDate',{dateId:ctx.dateId});
   const profile=d.profile;
   ctx.date=d;
   if(!current())return "";
   const next=(state.complete&&(!d.status||['invited','invite_declined'].includes(d.status))?actionForm('Apply','applyForDate'):(!state.complete?'<p>Complete your profile to apply.</p>':btn('dateDetail','See your application','data-id="'+E(d.dateId)+'"')))+(d.status==='invited'?actionForm('Decline invitation','declineInvitation'):'');
   html='<h1>'+E(d.customDateType||d.dateType)+'</h1><div class="original-layout profile-layout"><section class="panel date-summary"><h2>Date details</h2>'+dateTypeLabel(d,E)+dateCoverImage(d,{className:'date-preview-cover'})+
   '<p class="date-meta">'+icon('calendar')+E(fmt(d.startsAt,d.timeZone))+'</p><p class="date-meta approximate-area" title="Approximate area">'+icon('pin')+'Near '+E(d.area)+', '+E(d.city)+'</p><p>'+tag(d.prestige)+tag(d.whoPays)+openToLabel(d.openTo)+tag(Number.isInteger(d.applicationCount)?d.applicationCount+' applicant'+(d.applicationCount===1?'':'s'):'')+'</p><p>'+E(d.comment)+'</p><p class="fine">Exact venue is revealed after confirmation.</p>'+applicationSteps(d.status,d.state,false)+'<div class="next-application-action">'+next+'</div></section><section class="panel host-summary"><h2>Hosted by <a href="'+E(pageHref('hostProfile',{dateId:d.dateId}))+'">'+E(profile.displayName)+(Number.isInteger(profile.age)?', '+E(profile.age):'')+'</a></h2>'+profileBadge(profile.profileVerified)+profileGallery(profile.photos,()=> 'data-date-photo="'+E(d.dateId)+'"','Host',profile.photoVerified)+'</section>'+
   '</div>';

 return html;
}
