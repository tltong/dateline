import {selectedVenue} from '../date_objects_module.js';
const pickers=new WeakMap();
export function attachVenuePicker(ui){
 const {root,status,call,btn,E,rid}=ui,q=root.querySelector('#venueQuery');if(!q)return;
 const f=q.form,els=f.elements,results=f.querySelector('#suggestions'),hint=f.querySelector('#areaHint'),preview=f.querySelector('#areaPreview');
 const state={seq:0,token:rid(),areaEdited:false};
 const updatePreview=()=>{preview.textContent=els.area.value.trim()?'Discovery will show: '+els.area.value.trim()+(els.city.value?', '+els.city.value:''):'No area is selected.';};
 const updateHint=label=>hint.textContent=label?'Google Maps suggests '+label+'. You can edit the area shown in Discovery.':'No suitable area was found automatically. Enter a broad neighbourhood or district.';
 q.addEventListener('input',()=>{clearTimeout(state.timer);const seq=++state.seq;results.replaceChildren();els.placeId.value='';els.city.value='';els.city.readOnly=true;els.area.value='';els.areaPlaceId.value='';state.areaEdited=false;f.querySelector('#chosenVenue').textContent='';updatePreview();
  if(q.value.trim().length<3)return;
  state.timer=setTimeout(async()=>{try{const rows=await call('searchVenues',{input:q.value,sessionToken:state.token});if(!q.isConnected||seq!==state.seq)return;results.innerHTML=rows.map(r=>btn('venue',r.label,'data-place="'+E(r.placeId)+'" data-label="'+E(r.label)+'"')).join('')||'No venues found.';}catch(e){if(q.isConnected&&seq===state.seq)status.textContent=e.message;}},350);
 });
 els.area.addEventListener('input',()=>{state.areaEdited=true;updatePreview();});
 const custom=f.querySelector('[data-custom-type]');els.dateType.addEventListener('change',()=>{const other=els.dateType.value==='Other';custom.hidden=!other;els.customDateType.required=other;});
 els.day.min=new Intl.DateTimeFormat('en-CA',{timeZone:els.timeZone.value||'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 if(els.placeId.value&&!els.area.value){const seq=state.seq;call('getVenueDetails',{placeId:els.placeId.value}).then(p=>{if(!f.isConnected||seq!==state.seq||state.areaEdited||els.area.value)return;if(p.city)els.city.value=p.city;els.area.value=p.suggestedArea??'';updatePreview();updateHint(p.suggestedArea);}).catch(()=>{});}
 pickers.set(f,{q,els,state,results,updateHint,updatePreview});
}
export async function handleVenuePick({root,call,rid},action,button){
 const f=root.querySelector('#date'),v=pickers.get(f);if(!v)return;
 if(action==='clearVenue'){v.q.value='';v.q.dispatchEvent(new Event('input'));v.state.token=rid();v.q.focus();return;}
 const seq=++v.state.seq,p=await call('getVenueDetails',{placeId:button.dataset.place,sessionToken:v.state.token});
 if(!button.isConnected||seq!==v.state.seq)return;
 v.state.token=rid();selectedVenue(f,p);v.q.value=p.venue||button.dataset.label;f.querySelector('#chosenVenue').textContent=p.address??'';v.results.replaceChildren();v.updateHint(p.suggestedArea);v.updatePreview();
}
