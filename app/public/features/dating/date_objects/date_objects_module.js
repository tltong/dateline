import {dateCoverFields} from './components/date-cover.js';
export {dateCoverImage,coverCall,collectDateCover,loadDateCover,attachDateCoverEditor,attachHostAvatarViewer} from './components/date-cover.js';
import {pageHref} from '../../../utils/navigation/routes.mjs';
import {dateDisplayState,dateLabel,isPastDate,needsDateAction} from './components/date-status.js';
import {dateTypeLabel,openToLabel,attentionInstruction,applicationSteps,dateIllustration} from './components/date-presentation.js';
export {dateTypeLabel,openToLabel,attentionInstruction,applicationSteps,dateIllustration};
export {dateDisplayState,dateLabel,isPastDate,needsDateAction};
const zones={MY:'Asia/Kuala_Lumpur',SG:'Asia/Singapore'};
const countryNames={MY:'Malaysia',SG:'Singapore'};
function dateForm({state,ui},d={}){
 const {E,form,inpt,select,btn,T,PAY,OPEN,PRE}=ui;
 const types=d.dateType&&!(T??[]).includes(d.dateType)?[...(T??[]),d.dateType]:T;
 const country=d.country??state.draft?.country??'';
 let local='';
 if(d.startsAt){const x=new Intl.DateTimeFormat('en-CA',{timeZone:d.timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d.startsAt).reduce((a,p)=>(a[p.type]=p.value,a),{});local=x.year+'-'+x.month+'-'+x.day+'T'+x.hour+':'+x.minute;}
 if(!state.complete&&!d.dateId)return '<h1>Create a Date</h1><section class="panel profile-required"><p>Complete your profile before creating a date.</p><a href="'+E(pageHref('profile'))+'">Complete your profile</a></section>';
 return '<h1>'+(d.dateId?'Edit date':'Create a Date')+'</h1><div class="original-layout">'+form('date',
  '<fieldset><legend>Select Date &amp; Time</legend><div class="date-time-pickers">'+inpt('day','Date',local.slice(0,10),'type="date" required')+
  inpt('time','Time',local.slice(11)||'19:00','type="time" required')+'</div></fieldset><hr>'+
  '<fieldset class="stack-fields"><legend>📍 Date Location</legend>'+
  inpt('countryDisplay','Country',countryNames[country]??country,'readonly')+inpt('city','City',d.city??'','readonly placeholder="Selected automatically"')+
  '<div class="venue-field"><label>Enter location<input id="venueQuery" autocomplete="off" required value="'+E(d.venue?.venue||(d.placeId?'Selected venue':''))+'"></label>'+
  btn('clearVenue','Clear')+'</div><div id="suggestions" class="venue-options" aria-live="polite"></div><p id="chosenVenue" class="fine">'+E(d.venue?.address||'')+'</p>'+
  '<small>Venue search by Google Maps</small>'+
  '<label>Location note (optional)<textarea name="locationNote" rows="2" maxlength="300" aria-describedby="location-note-help" placeholder="e.g. Meet by the entrance">'+E(d.locationNote)+'</textarea></label>'+
  '<small id="location-note-help" class="fine">Only you and the confirmed guest can see this note.</small>'+
  '<div class="stack-fields">'+inpt('area','Area shown in Discovery',d.area??'','maxlength="100" required aria-describedby="areaHint areaPreview" placeholder="Neighbourhood or district"')+
  '<p id="areaHint" class="fine">Google suggests a broad area; review or enter your own. Do not include the exact venue or address.</p>'+
  '<p id="areaPreview" class="fine" aria-live="polite">'+(d.area?'Discovery will show: '+E(d.area)+(d.city?', '+E(d.city):''):'No area is selected.')+'</p>'+
  '<input type="hidden" name="manualArea" value="1"><input type="hidden" name="areaPlaceId" value=""></div>'+
  '<input type="hidden" name="country" value="'+E(country)+'"><input type="hidden" name="placeId" value="'+E(d.placeId??'')+'"><input type="hidden" name="timeZone" value="'+E(d.timeZone??zones[country]??'')+'"></fieldset><hr>'+
  '<div class="stack-fields">'+select('dateType','Date Type',types,d.dateType,true)+'<div data-custom-type'+(d.dateType==='Other'?'':' hidden')+'>'+
  inpt('customDateType','Enter your date type',d.customDateType,'maxlength="60"'+(d.dateType==='Other'?' required':''))+'</div>'+
  select('whoPays','Who Pays',PAY,d.whoPays,true)+select('openTo','Open To',OPEN,d.openTo,true)+select('prestige','Prestige',PRE,d.prestige,true)+
  dateCoverFields(d)+ '<label>About this date <span class="fine">(optional, shown in Discovery)</span><textarea name="comment" rows="3" maxlength="1000" aria-describedby="date-comment-privacy" placeholder="Tell people what makes this date special. Give them a reason to join you.">'+E(d.comment)+'</textarea></label><p class="fine" id="date-comment-privacy">Do not include the exact address.</p></div>',
  d.dateId?'Save changes':'Create Date')+'</div>';
}

export function selectedVenue(form,p){
 const fields=form.elements;
 fields.placeId.value=p.placeId;
 fields.city.value=p.city??'';
 fields.city.readOnly=!!p.city;
 if(!p.city){fields.city.placeholder='Enter the venue city';}
 fields.area.value=p.suggestedArea??'';
 if(fields.areaPlaceId)fields.areaPlaceId.value='';
 fields.timeZone.value=p.timeZone||zones[p.country]||zones[fields.country.value]||'';
}

export const renderNewDate=runtime=>dateForm(runtime);
export const renderEditDate=runtime=>{
 const d=runtime.ctx.date,{E,form}=runtime.ui;
 if(!d?.viewerIsHost)return '<h1>Edit date</h1><p>Only the host can edit a date.</p>';
 if(!d.photoEditable)return '<h1>Edit date</h1><p>This date can no longer be edited.</p>';
 if(d.locked||!['active','applied'].includes(d.state)||Date.now()>=d.cutoff)
  return '<h1>Edit date photo</h1><div class="original-layout"><p>As applications or confirmations are already in progress, the agreed date details remain locked. You can still replace or remove the date photo before the date begins.</p>'+form('dateCover',dateCoverFields(d),'Save date photo')+'</div>';
 return dateForm(runtime,d);
};

async function allDateRefs(call,name){
 const items=[];let before;do{const r=await call(name,{summary:true,...(before?{before}:{})});items.push(...r.dates);before=r.next;}while(before);return items;
}
export async function renderMyDates({ctx,state,call,current,ui,safety}){
 const {E,btn,fmt,tag}=ui,completed=ctx.tab==='completed';
 const [hosted,related,notices,activeResult]=await Promise.all([allDateRefs(call,'listMyDates'),allDateRefs(call,'listMyInteractions'),call('listMyNotifications').catch(()=>[]),state.complete&&safety?safety.shareOperation(call,'active').catch(()=>undefined):null]);
 if(!current())return '';
 const unread=new Set(notices.filter(x=>!x.data.readAt).map(x=>x.data.dateId));
 const all=[...new Map([...hosted,...related].map(d=>[d.dateId,d])).values()];
 const active=activeResult??null;
 const activeHtml=active&&!completed?await safety.renderActiveCard(active,{call,current,ui}):'';
 if(!current())return '';
 ctx.nextCheckInAt=active&&!completed&&active.startsAt>Date.now()?active.startsAt:!active&&!completed?Math.min(...all.filter(d=>d.state==='confirmed'&&(d.viewerIsHost||d.status==='confirmed')&&d.startsAt-30*60000>Date.now()).map(d=>d.startsAt-30*60000)):Infinity;
 const rows=all.filter(d=>d.dateId!==active?.dateId&&isPastDate(d)===completed).sort((a,b)=>completed?b.startsAt-a.startsAt:Number(needsDateAction(b))-Number(needsDateAction(a))||a.startsAt-b.startsAt);
 const toDo=completed?[]:rows.filter(d=>needsDateAction(d));
 const notice=toDo.length?'<dialog class="attention-dialog" aria-labelledby="attention-title" data-attention-key="'+E(JSON.stringify(toDo.map(d=>[d.dateId,dateDisplayState(d),d.applicationCount??0]).sort((a,b)=>a[0].localeCompare(b[0]))))+'"><h2 id="attention-title">Action required</h2><p>These dates need your attention:</p><ul>'+toDo.map(d=>'<li><strong>'+E(d.customDateType||d.dateType)+' · '+E(fmt(d.startsAt,d.timeZone))+'</strong><br>'+E(attentionInstruction(d))+'</li>').join('')+'</ul><form method="dialog"><button class="primary">Go to my dates</button></form></dialog>':'';
 return '<h1>Dates</h1><div class="date-list-toolbar">'+(state.complete?btn('newDate','+ Create Date','class="primary"'):'<p>Complete your profile to create dates. <a href="'+E(pageHref('profile'))+'">Go to Profile</a></p>')+'</div>'+
 '<div class="subtabs" aria-label="Date history"><a href="'+E(pageHref('mine'))+'"'+(!completed?' aria-current="page"':'')+'>Upcoming</a><a href="'+E(pageHref('mine',{tab:'completed'}))+'"'+(completed?' aria-current="page"':'')+'>Past</a></div>'+
 notice+(activeHtml||(!completed&&activeResult===undefined?'<p class="fine">Active Date check-in is temporarily unavailable. '+btn('refreshSafetyDashboard','Refresh')+'</p>':''))+'<div class="date-list">'+(rows.map(d=>'<article class="card '+(needsDateAction(d)?'action-required':'')+'"><h3>'+dateTypeLabel(d,E)+'</h3>'+dateIllustration(d)+'<p>'+E(fmt(d.startsAt,d.timeZone))+'</p><p>'+tag(d.prestige)+tag(dateLabel(dateDisplayState(d)))+tag(d.viewerIsHost?'You’re hosting':d.host?.displayName?'Hosted by '+d.host.displayName+(Number.isInteger(d.host.age)?', '+d.host.age:''):'Guest')+openToLabel(d.openTo)+tag(Number.isInteger(d.applicationCount)?d.applicationCount+' applicant'+(d.applicationCount===1?'':'s'):'')+(d.state==='confirmed'&&(d.viewerIsHost||d.status==='confirmed')?'<span class="confirmed-banner">Congratulations! Your date is confirmed.</span>':'')+(needsDateAction(d)?'<span class="attention-badge">Action Required'+(d.viewerIsHost?' · New application awaiting your response':'')+'</span>':'')+(unread.has(d.dateId)?'<span class="unread-badge">New update</span>':'')+'</p>'+btn('dateDetail','Open date','data-id="'+E(d.dateId)+'"')+'</article>').join('')||(activeHtml?'':'<div class="empty dates-empty"><img src="/assets/images/asset-empty-state-dates.webp" alt=""><h2>'+(completed?'No past dates.':'No upcoming dates.')+'</h2></div>'))+'</div>';
}
