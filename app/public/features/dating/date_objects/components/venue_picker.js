import {selectedVenue} from '../date_objects_module.js';

const pickers=new WeakMap();
export function attachVenuePicker(ui){
 const {root,status,call,btn,E,rid}=ui,q=root.querySelector('#venueQuery');
 if(!q)return;
 const f=q.form,els=f.elements,areaQuery=f.querySelector('#areaQuery'),venueResults=f.querySelector('#suggestions'),
  areaResults=f.querySelector('#areaSuggestions'),hint=f.querySelector('#areaHint'),preview=f.querySelector('#areaPreview');
 const states={venue:{seq:0,token:rid()},area:{seq:0,token:rid()}};
 const updatePreview=()=>{preview.textContent=els.area.value.trim()
  ?'Discovery will show: '+els.area.value.trim()+(els.city.value?', '+els.city.value:'')
  :'No area is selected.';};
 const updateHint=label=>{hint.textContent=label
  ?'Google Maps suggests '+label+'. Enter the neighbourhood name to confirm what Discovery will show.'
  :'No suitable neighbourhood was found automatically. Search for a nearby neighbourhood or district.';};
 function clearArea(){
  const state=states.area;clearTimeout(state.timer);state.seq++;state.token=rid();
  areaQuery.value='';els.area.value='';els.areaPlaceId.value='';areaResults.replaceChildren();updatePreview();
 }
 function attachSearch(field,results,kind){
  const state=states[kind];
  field.addEventListener('input',()=>{
   clearTimeout(state.timer);const seq=++state.seq;
   results.replaceChildren();
   if(kind==='venue'){
    els.placeId.value='';els.city.value='';els.city.readOnly=true;f.querySelector('#chosenVenue').textContent='';
    clearArea();hint.textContent='Select a venue to get a neighbourhood suggestion.';
   }else{
    els.areaPlaceId.value='';els.area.value='';updatePreview();
    if(!els.placeId.value){results.textContent='Select the exact venue first.';return;}
   }
   if(field.value.trim().length<3)return;
   state.timer=setTimeout(async()=>{
    try{
     const rows=await call('searchVenues',{input:field.value,sessionToken:state.token,...(kind==='area'?{kind}: {})});
     if(!field.isConnected||seq!==state.seq)return;
     results.innerHTML=rows.map(r=>btn(kind==='area'?'discoveryArea':'venue',r.label,'data-place="'+E(r.placeId)+'" data-label="'+E(r.label)+'"')).join('')
       ||(kind==='area'?'No matching neighbourhoods. Try another nearby area.':'No venues found.');
    }catch(e){if(field.isConnected&&seq===state.seq)status.textContent=e.message;}
   },350);
  });
 }
 attachSearch(q,venueResults,'venue');attachSearch(areaQuery,areaResults,'area');
 els.area.addEventListener('input',updatePreview);
 const custom=f.querySelector('[data-custom-type]');
 els.dateType.addEventListener('change',()=>{
  const other=els.dateType.value==='Other';custom.hidden=!other;els.customDateType.required=other;
 });
 els.day.min=new Intl.DateTimeFormat('en-CA',{timeZone:els.timeZone.value||'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 // Existing dates without a reviewed area should get a fresh suggestion.
 if(els.placeId.value&&!els.area.value){
  const venueId=els.placeId.value,seq=states.venue.seq;
  call('getVenueDetails',{placeId:venueId}).then(p=>{
   if(!f.isConnected||seq!==states.venue.seq||states.area.seq!==0||els.area.value)return;
   if(p.city)els.city.value=p.city;
   updateHint(p.suggestedArea);
  }).catch(()=>{/* The host can still reselect the venue or search for an area. */});
 }
 pickers.set(f,{q,els,areaQuery,states,areaResults,venueResults,updateHint,updatePreview,clearArea});
}
export async function handleVenuePick({root,call,rid},action,button){
 const f=root.querySelector('#date'),v=pickers.get(f);if(!v)return;
 if(action==='clearVenue'){
  v.q.value='';v.q.dispatchEvent(new Event('input'));v.states.venue.token=rid();v.q.focus();return;
 }
 const kind=action==='discoveryArea'?'area':'venue',pending=v.states[kind],seq=++pending.seq,venueId=v.els.placeId.value;
 const p=await call('getVenueDetails',{placeId:button.dataset.place,sessionToken:pending.token,...(kind==='area'?{kind}:{})});
 if(!button.isConnected||seq!==pending.seq||kind==='area'&&venueId!==v.els.placeId.value)return;
 pending.token=rid();
 if(kind==='area'){
  v.els.areaPlaceId.value=p.placeId;v.areaQuery.value=p.label;
  if(!v.els.city.value&&p.city)v.els.city.value=p.city;
  v.areaResults.replaceChildren();v.updateHint(p.label);v.els.area.focus();return;
 }
 v.clearArea();selectedVenue(f,p);
 v.q.value=p.venue||button.dataset.label;
 f.querySelector('#chosenVenue').textContent=p.address??'';
 v.venueResults.replaceChildren();v.updateHint(p.suggestedArea);
}
