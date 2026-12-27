import {chatView,participantRow} from '../../chat/chat_module.js';
import {dateDisplayState,dateLabel,needsDateAction} from '../date_objects/date_objects_module.js';
import {connectionCall,connectionActions} from '../../accounts/profile_management/profile_connections_module.js';
import {profileVideoMarkup} from '../../accounts/profile_management/components/profile_video_markup.js';
import {profileGallery,profileRows,profileBadge} from '../../accounts/profile_management/components/photos.js';
export async function renderInteractions({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const r=await call('listMyInteractions',{before:ctx.before});
   const dates=r.dates.filter(d=>view==='invites'?['invited','invite_declined'].includes(d.status):!['invited','invite_declined'].includes(d.status));
   html='<h1>'+(view==='invites'?'Invitations':'Applications')+'</h1><div class="grid">'+rowDates(dates,'dateDetail')+'</div>'+(r.next?btn('nextRefs','Next page','data-before="'+E(r.next)+'"'):'');

 return html;
}

export function applicationSteps(status,state,viewerIsHost){
 const finished=['cancelled','expired','closed','declined','withdrawn','invite_declined'].includes(status)||['cancelled','expired'].includes(state);
 const stage=finished?-1:state==='completed'||status==='confirmed'||state==='confirmed'&&viewerIsHost?3:status==='accepted'||state==='accepted'&&viewerIsHost?2:status==='applied'||state==='applied'&&viewerIsHost?1:0;
 return '<ol class="application-steps" aria-label="Application progress">'+['Open for application','Application submitted','Host accepted','Date confirmed'].map((name,i)=>'<li class="'+(stage===i?'current':stage>i?'done':'')+'"'+(stage===i?' aria-current="step"':'')+'><span class="step-number">'+(stage>i?'✓':i+1)+'</span>'+name+'</li>').join('')+'</ol>';
}
const open=d=>['active','applied'].includes(d.state)&&Date.now()<d.cutoff;
const eligibleGender=(gender,openTo)=>openTo==='Both'||openTo==='Men'&&gender==='Man'||openTo==='Women'&&gender==='Woman';
async function favoritesForDate(call,d,existing){
 const contacts=[];let after;do{const page=await connectionCall(call,'listFavorites',after?{after}:{});contacts.push(...page.items);after=page.next;}while(after);
 return contacts.filter(p=>!existing.has(p.targetUid)&&eligibleGender(p.gender,d.openTo));
}
export async function renderDateDetails({ctx,state,user={uid:''},call,current,ui}){
 const {E,form,inpt,btn,tag,fmt,actionForm}=ui;
 const d=await call('getMyRelatedDate',{dateId:ctx.dateId});if(!current())return '';ctx.date=d;
 const me=user.uid,host=d.viewerIsHost,active=open(d),cutoff=Date.now()<d.cutoff,peopleRows=[];
 if(host){let before;do{const r=await call('listDateApplicants',{dateId:d.dateId,...(before?{before}:{})});peopleRows.push(...r.items);before=r.next;}while(before);}
 const guestId=host?(peopleRows.some(p=>p.guestId===ctx.guestId)?ctx.guestId:d.selectedGuest&&peopleRows.some(p=>p.guestId===d.selectedGuest)?d.selectedGuest:peopleRows[0]?.guestId):me;
 if(guestId)ctx.guestId=guestId;
 const applicant=peopleRows.find(x=>x.guestId===guestId);
 const threads=new Map();
 const ids=host?peopleRows.map(p=>p.guestId):guestId?[guestId]:[];
 await Promise.all(ids.map(async id=>{try{const t=await call('listDateMessages',{dateId:d.dateId,guestId:id,...(id===guestId&&ctx.before?{before:ctx.before}:{})});if(Array.isArray(t.messages))threads.set(id,t);}catch(e){if(e.code!=='functions/not-found'&&e.code!=='not-found')throw e;}}));
 const thread=threads.get(guestId);
 if(!current())return '';
 const title=E(d.customDateType||d.dateType||'Date'),context={me,dateId:d.dateId,guestId,hostUid:d.hostUid};
 const own={uid:me,displayName:state?.draft?.displayName||'You',photo:!!state?.draft?.photos?.length,available:true};
 const fallback=[host?own:{uid:d.hostUid,displayName:d.host?.displayName||'Host',photo:!!d.host?.photo,available:true},host?(applicant?{uid:applicant.guestId,displayName:applicant.displayName,photo:applicant.photo,available:applicant.profileAvailable}:null):own].filter(Boolean);
 const persons=thread?.people??fallback;
 let html='<h1>'+title+'</h1><div class="unified-date"><section class="panel date-summary"><h2>Date and time</h2><p>'+E(fmt(d.startsAt,d.timeZone))+'</p><p>'+tag(dateLabel(dateDisplayState(d)))+tag(Number.isInteger(d.applicationCount)?d.applicationCount+' applicant'+(d.applicationCount===1?'':'s'):'')+(needsDateAction(d)?'<span class="attention-badge">Action Required'+(host?' · Someone has applied to your date':'')+'</span>':'')+'</p>'+
 (d.venue?'<p>'+E(d.venue.venue||'')+' '+E(d.venue.address||'')+'</p>':'')+
 (d.locationNote?'<p class="date-location-note"><strong>Location note:</strong> '+E(d.locationNote)+'</p>':'')+(d.comment?'<p>'+E(d.comment)+'</p>':'')+(d.state==='confirmed'&&(host||d.status==='confirmed')?'<p class="confirmed-banner">Congratulations! Your date is confirmed.</p>':'')+applicationSteps(host?d.state:d.status,d.state,host)+(!host&&d.status==='accepted'?'<p>The exact venue appears after you confirm.</p><p>Confirm by '+E(fmt(d.cutoff,d.timeZone))+'.</p>':'')+'</section>'+
 '<section class="panel"><h2>Participants</h2>'+persons.map(p=>participantRow(p,context)).join('')+(!guestId?'<p class="fine">Waiting for an applicant.</p>':'')+'</section>';
 function conversation(id,person,t){
  let controls='';
  if(host&&active&&person?.status==='applied')controls+=actionForm('Accept for 1 token','acceptApplicant',id);
  if(!host&&cutoff&&d.state==='accepted'&&d.status==='accepted')controls+=actionForm('Confirm for 1 token','confirmDate')+actionForm('Decline','declineAcceptance');
  if(!host&&active&&d.status==='invited')controls+=actionForm('Apply','applyForDate')+actionForm('Decline invitation','declineInvitation');
  return (t?chatView(t,me,d.dateId):'<div class="thread date-thread"><p class="empty">Date updates will appear here.</p></div>')+
   (t?.next?btn('older','Older messages','data-guest="'+E(id)+'" data-cursor="'+E(JSON.stringify(t.next))+'"'):'')+(controls?'<div class="thread-actions">'+controls+'</div>':'')+
   (t?.canPost?'<div class="thread-actions">'+form('completed','<input type="hidden" name="guestId" value="'+E(id)+'">'+inpt('text','One post-date message','','required maxlength="600"')+'<label>Optional photo<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>','Post entry')+'</div>':'');
 }
 if(host&&peopleRows.length){
  html+='<section class="panel applicant-conversations"><h2>Applicant Conversations</h2>'+
   peopleRows.map(p=>'<details class="applicant-thread"'+(p.guestId===guestId?' open':'')+'><summary>'+E(p.displayName)+' '+tag(dateLabel(p.status))+(active&&p.status==='applied'?'<span class="attention-badge">Action Required</span>':'')+'</summary>'+applicationSteps(p.status,d.state,false)+conversation(p.guestId,p,threads.get(p.guestId))+'</details>').join('')+'</section>';
 }else html+='<section class="conversation-panel"><h2>Conversation</h2>'+conversation(guestId,applicant,thread)+'</section>';
 if(['confirmed','completed','cancelled'].includes(d.state)&&(host||d.status==='confirmed'||d.status==='cancelled'))html+='<div data-date-sharing="'+E(d.dateId)+'" data-date-state="'+E(d.state)+'" aria-live="polite"></div>';
 if(host&&active&&!d.locked)html+=btn('editDate','Edit date');
 if(host&&active){html+='<details class="panel invite-contacts"><summary>Invite Contacts</summary>';try{const contacts=await favoritesForDate(call,d,new Set(peopleRows.map(p=>p.guestId)));html+=contacts.length?form('invite',contacts.map(p=>'<label class="contact-choice"><input type="checkbox" name="guestId" value="'+E(p.targetUid)+'"> '+E(p.displayName)+'</label>').join('')+inpt('message','Optional note','','maxlength="600"'),'Invite selected contacts'):'<p>No eligible Favorites to invite.</p>';}catch{html+='<p>Contacts are temporarily unavailable.</p>';}html+='</details>';}
 const canCancel=host?(active||d.state==='accepted'&&cutoff||d.state==='confirmed'&&Date.now()<d.startsAt):(cutoff&&['invited','applied','accepted'].includes(d.status)&&['active','applied','accepted'].includes(d.state)||d.state==='confirmed'&&d.status==='confirmed'&&Date.now()<d.startsAt);
 if(canCancel)html+='<section class="panel cancel-date"><h2>Cancel date</h2><p class="fine">Cancel your participation or this date.</p>'+actionForm('Cancel Date','cancelDate')+'</section>';
 return html+'</div>';
}

export async function renderGuestProfile({view,ctx,state,user,filter,call,current,useEmulators,ui}){
 const {E,form,fields,inpt,select,btn,tag,fmt,rowDates,actionForm,T,PAY,OPEN,PRE}=ui;
 let html='';

   const p=await call('getApplicantProfile',{dateId:ctx.date.dateId,guestId:ctx.guestId});
   html='<h1>Profile</h1><div class="original-layout profile-layout"><div class="profile-back">'+btn('backToProfiles','Back to date')+'</div><section class="panel profile-showcase"><div class="profile-media">'+
    profileGallery(p.photos.map((_,i)=>i),()=> 'data-guest="'+E(ctx.guestId)+'" data-date-photo="'+E(ctx.date.dateId)+'"','Applicant',p.photoVerified)+
    profileVideoMarkup(E,{uid:ctx.guestId})+'</div><div class="profile-info"><h2 class="profile-name">'+E(p.displayName)+'</h2>'+profileBadge(p.profileVerified)+profileRows(p,E)+
    connectionActions(ui,{dateId:ctx.date.dateId,guestId:ctx.guestId})+'<div class="actions">'+btn('reportProfile','Report profile')+'</div></div></section></div>';
 return html;
}
