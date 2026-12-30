'use strict';
const {id,need}=require('../../../shared/errors');
const {inbox}=require('../infrastructure/notifications_repository');
const P=require('../../dating/date_objects/date_objects_module');
function createEmitter(enabled){return async function emit(t,uid,key,type,dateId,at,extra={}){
 if(!uid)return;
 const p=inbox(uid)+'/'+id(key);
 if(!(await t.get(p))){
   let ref=null;
   if(enabled()){const candidate=require('node:crypto').randomUUID();if(await require('./push').enqueue(t,uid,key,type,dateId,at,candidate))ref=candidate;}
   t.set(p,{type,dateId,at,readAt:null,...extra,...(ref?{pushRef:ref}:{})});
 }
};}
const emit=createEmitter(()=>require('../config/push_release').enabled);
function feature(store,clock){
 return {
   listMyNotifications:async u=>(await store.list(inbox(u),{order:[['at','desc'],['__name__','desc']],limit:75})).map(({id,data:{pushRef,...data}})=>({id,data})),
   countUnreadNotifications:async u=>{
 const unread=await store.list(inbox(u),{where:[['readAt','==',null]],limit:101});
 const attention=new Set(unread.map(x=>x.data.dateId));
 const refs=async(path,where=[])=>{const ids=[];let after;do{const rows=await store.list(path,{where,order:[['__name__','asc']],limit:100,...(after?{after:[after]}:{})});ids.push(...rows.map(x=>x.id));after=rows.length===100?rows.at(-1).id:null;}while(after);return ids;};
 const [hosted,related]=await Promise.all([refs(P.hostDates(u)),refs(P.related(u),[['status','in',['invited','accepted']]])]);
 const now=clock();
 await Promise.all([...new Set([...hosted,...related])].map(async dateId=>{const d=await store.get(P.datePath(dateId));if(!d||P.terminal(d.state)||now>=P.cutoff(d))return;if(d.hostUid===u&&P.isOpen(d)&&(d.applicationCount??0)>0){attention.add(dateId);return;}if(d.hostUid!==u){const pair=await store.get(P.pair(dateId,u));if(pair?.status==='invited'&&P.isOpen(d)||pair?.status==='accepted'&&d.state==='accepted')attention.add(dateId);}}));
 return {count:unread.length,attentionCount:attention.size};
 },
   markNotificationRead:(u,{notificationId})=>store.atomic(async t=>{
     const p=inbox(u)+'/'+id(notificationId),doc=await t.get(p);need(doc,'not-found','Notification not found.');
     if(doc.readAt===null)t.set(p,{...doc,readAt:clock()});return {ok:true};
   }),
   markAllNotificationsRead:async u=>{
     const cutoff=clock();let changed;
     do {
       changed=await store.atomic(async t=>{
         const rows=await t.list(inbox(u),{where:[['readAt','==',null],['at','<=',cutoff]],limit:200});
         for(const r of rows)t.set(inbox(u)+'/'+r.id,{...r.data,readAt:cutoff});
         return rows.length;
       });
     }while(changed===200);
     return {ok:true};
   }
 };
}
module.exports={emit,feature,createEmitter};
