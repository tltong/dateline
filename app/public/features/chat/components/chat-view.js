import {pageHref} from '../../../utils/navigation/routes.mjs';
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const events={apply:'Application submitted',invite:'Invitation sent',declineInvite:'Invitation declined',accept:'Application accepted',decline:'Acceptance declined',confirm:'Date confirmed',cancel:'Date cancelled',withdraw:'Participation cancelled',closed:'Application closed',expired:'Date expired',completed:'Date completed',completed_entry:'Post-date entry'};
function avatar(person,{me,dateId,guestId,hostUid}){
 const uid=person.uid,isMe=uid===me,profile=person.available!==false&&!isMe&&uid,label=escape(person.displayName||'Participant');
 const image=person.photo?'<img class="chat-avatar-image" alt="" '+(isMe?'data-profile-image data-own-photo':'data-date-photo="'+escape(dateId)+'"'+(uid===hostUid?'':' data-guest="'+escape(guestId)+'"'))+' data-index="'+escape(person.mainPhotoIndex??0)+'">':'';
 const a='<span class="chat-avatar" aria-hidden="true"><span>'+label.slice(0,1)+'</span>'+image+'</span>';
 return profile?'<a class="avatar-link" aria-label="View profile of '+label+'" href="'+escape(pageHref(uid===hostUid?'hostProfile':'guestProfile',{dateId,guestId:uid===hostUid?undefined:guestId}))+'">'+a+'</a>':a;
}
export function participantRow(person,context){
 const own=person.uid===context.me,label=escape(person.displayName||'Participant');
 const url=person.available!==false&&!own&&person.uid?pageHref(person.uid===context.hostUid?'hostProfile':'guestProfile',{dateId:context.dateId,guestId:person.uid===context.hostUid?undefined:context.guestId}):null;
 return '<div class="participant-row">'+avatar(person,context)+(url?'<a href="'+escape(url)+'">'+label+'</a>':'<span>'+label+(own?' (you)':'')+'</span>')+'</div>';
}
export function chatView(thread,me,dateId){
 const context={me,dateId,guestId:thread.guestId,hostUid:thread.hostUid};
 const people=new Map((thread.people??[]).map(p=>[p.uid,p]));
 return '<div class="thread date-thread" aria-label="Date conversation">'+(thread.messages.slice().reverse().map(m=>{
  const system=events[m.type]&&m.type!=='completed_entry',when=escape(new Date(m.at).toLocaleString());
  const notice=system?'<div class="thread-event" role="note">'+escape(events[m.type])+' <time>'+when+'</time></div>':'';
  if(!m.text&&!m.photoId)return notice;
  const p=people.get(m.actor)??{uid:m.actor,displayName:m.actor===me?'You':'Participant',available:false};
  return notice+'<div class="chat-row '+(m.actor===me?'outgoing':'incoming')+'">'+avatar(p,context)+'<article class="bubble '+(m.actor===me?'mine':'')+'"><div>'+escape(m.text)+'</div>'+
   (m.photoId?'<button type="button" data-photo-message="'+escape(m.id)+'" data-guest="'+escape(thread.guestId)+'">View photo</button>':'')+'<small><time>'+when+'</time></small>'+
   (m.actor!==me&&m.actor!=='system'?'<details class="message-menu"><summary aria-label="Message options">⋯</summary><button type="button" data-report-message="'+escape(m.id)+'" data-guest="'+escape(thread.guestId)+'">Report message</button></details>':'')+'</article></div>';
 }).join('')||'<p class="empty">Date updates will appear here.</p>')+'</div>';
}
