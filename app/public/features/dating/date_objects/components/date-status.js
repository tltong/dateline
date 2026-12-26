const terminal=new Set(['completed','expired','cancelled','closed','declined','invite_declined','withdrawn']);
const labels={active:'Open for applications',applied:'Pending application',accepted:'Pending confirmation',confirmed:'Confirmed',completed:'Completed',expired:'Expired',cancelled:'Cancelled',closed:'Application closed',declined:'Declined',invite_declined:'Invitation declined',withdrawn:'Cancelled',invited:'Invitation received'};
export function dateDisplayState(d){if(d.viewerIsHost)return d.state;if(['withdrawn','declined','invite_declined','closed'].includes(d.status))return d.status;return ['completed','expired','cancelled'].includes(d.state)?d.state:d.status||d.state;}
export const dateLabel=s=>labels[s]??'Date';
export const isPastDate=d=>terminal.has(dateDisplayState(d));
export function needsDateAction(d,now=Date.now()){if(isPastDate(d)||!(now<(d.cutoff??d.startsAt-3600000)))return false;if(d.viewerIsHost)return ['active','applied'].includes(d.state)&&(d.applicationCount??0)>0;return d.status==='invited'&&['active','applied'].includes(d.state)||d.status==='accepted'&&d.state==='accepted';}
