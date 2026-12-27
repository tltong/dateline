import {icon} from '../../../../utils/ui/icons.js';
const types={Drinks:'drinks',Meal:'meal',Active:'active','Movie / Show':'movie',Other:'other'};
export function dateTypeLabel(d,E){
 return '<span class="date-type-label">'+icon(types[d.dateType]||'other')+'<span><small>Date type:</small> '+E(d.customDateType||d.dateType||'Date')+'</span></span>';
}
export function dateIllustration(d){
 const files={Drinks:'cafe',Meal:'dining','Movie / Show':'jazz',Other:'gallery'};
 const file=files[d.dateType];return file?'<div class="date-illustration"><img loading="lazy" src="/assets/images/date-type-'+file+'.webp" alt=""><small>Illustration</small></div>':'<div class="date-illustration date-illustration--icon" aria-hidden="true">'+icon(types[d.dateType]||'other')+'</div>';
}
export function openToLabel(value){
 const values={Men:['men','Open to men'],Women:['women','Open to women'],Both:['both','Open to men and women']};
 const item=values[value];return item?'<span class="tag open-to open-to--'+item[0]+'">'+item[1]+'</span>':'';
}
export function applicationSteps(status,state,viewerIsHost){
 const finished=['cancelled','expired','closed','declined','withdrawn','invite_declined'].includes(status)||['cancelled','expired'].includes(state);
 const stage=finished?-1:state==='completed'||status==='confirmed'||state==='confirmed'&&viewerIsHost?3:status==='accepted'||state==='accepted'&&viewerIsHost?2:status==='applied'||state==='applied'&&viewerIsHost?1:0;
 return '<ol class="application-steps" aria-label="Application progress">'+['Open for application','Application submitted','Host accepted','Date confirmed'].map((name,i)=>'<li class="'+(stage===i?'current':stage>i?'done':'pending')+'"'+(stage===i?' aria-current="step"':'')+'><span class="step-number">'+(stage>i?'✓':i+1)+'</span>'+name+'</li>').join('')+'</ol>';
}
export function attentionInstruction(d){
 return d.viewerIsHost?'Review the new application'+((d.applicationCount??0)>1?'s':'')+' and choose whether to accept.':d.status==='accepted'?'Confirm or decline the host’s acceptance.':'Review the invitation and decide whether to apply.';
}
