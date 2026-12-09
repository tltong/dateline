const zones={MY:'Asia/Kuala_Lumpur',SG:'Asia/Singapore'};
const countryNames={MY:'Malaysia',SG:'Singapore'};
function dateForm({state,ui},d={}){
 const {E,form,inpt,select,btn,T,PAY,OPEN,PRE}=ui;
 const country=d.country??state.draft?.country??'';
 let local='';
 if(d.startsAt){const x=new Intl.DateTimeFormat('en-CA',{timeZone:d.timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d.startsAt).reduce((a,p)=>(a[p.type]=p.value,a),{});local=x.year+'-'+x.month+'-'+x.day+'T'+x.hour+':'+x.minute;}
 if(!state.complete&&!d.dateId)return '<h1>Create a Date</h1><p>Complete your profile before creating a date.</p>';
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
  '<div class="stack-fields"><strong>Area shown in Discovery</strong><p id="areaHint" class="fine">Select a venue to get a neighbourhood suggestion. If it is missing or unsuitable, search for a nearby neighbourhood.</p>'+
  '<label>Find a neighbourhood or district<input id="areaQuery" autocomplete="off" maxlength="150"></label>'+
  '<div id="areaSuggestions" class="venue-options" aria-live="polite"></div>'+
  inpt('area','Confirm the neighbourhood name',d.area??'','maxlength="100" required aria-describedby="areaHint areaPreview"')+
  '<p id="areaPreview" class="fine" aria-live="polite">'+(d.area?'Discovery will show: '+E(d.area)+(d.city?', '+E(d.city):''):'No area is selected.')+'</p>'+
  '<input type="hidden" name="areaPlaceId" value="'+E(d.areaPlaceId??'')+'"></div>'+
  '<input type="hidden" name="country" value="'+E(country)+'"><input type="hidden" name="placeId" value="'+E(d.placeId??'')+'"><input type="hidden" name="timeZone" value="'+E(d.timeZone??zones[country]??'')+'"></fieldset><hr>'+
  '<div class="stack-fields">'+select('dateType','Date Type',T,d.dateType,true)+'<div data-custom-type'+(d.dateType==='Other'?'':' hidden')+'>'+
  inpt('customDateType','Enter your date type',d.customDateType,'maxlength="60"'+(d.dateType==='Other'?' required':''))+'</div>'+
  select('whoPays','Who Pays',PAY,d.whoPays,true)+select('openTo','Open To',OPEN,d.openTo,true)+select('prestige','Prestige',PRE,d.prestige,true)+
  '<label>Other comments <span class="fine">(optional, shown in Discovery)</span><textarea name="comment" rows="3" maxlength="1000" placeholder="Do not include the exact venue, address or a map link">'+E(d.comment)+'</textarea></label></div>',
  d.dateId?'Save changes':'Create Date')+'</div>';
}

export function selectedVenue(form,p){
 const fields=form.elements;
 fields.placeId.value=p.placeId;
 fields.city.value=p.city??'';
 fields.city.readOnly=!!p.city;
 if(!p.city){fields.city.placeholder='Enter the venue city';}
 fields.area.value='';
 if(fields.areaPlaceId)fields.areaPlaceId.value='';
 fields.timeZone.value=p.timeZone||zones[p.country]||zones[fields.country.value]||'';
}

export const renderNewDate=runtime=>dateForm(runtime);
export const renderEditDate=runtime=>dateForm(runtime,runtime.ctx.date);

export async function renderMyDates({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const r=await call('listMyDates',{before:ctx.before});
   html='<h1>My Dates</h1>'+(state.complete?btn('newDate','Create date'):'<p>Complete your profile to create dates.</p>')+'<div class="grid">'+rowDates(r.dates,'dateDetail')+'</div>'+(r.next?btn('nextRefs','Next page','data-before="'+E(r.next)+'"'):'');

 return html;
}
