'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createEmitter,push,clearPushDevices,feature}=require('../features/notifications/notifications_module');
const {gateway}=require('../features/platform/api_gateway/api_gateway_module');
const {devicePath,outbox}=require('../features/notifications/infrastructure/push_repository');
function setup(){
 const records=new Map(),T=Date.parse('2026-12-30T10:00:00Z');let now=T,enabled=true,sendError;
 const clock=()=>now,clone=v=>v===undefined?null:structuredClone(v),sent=[];
 const list=async(p,{where=[],order=[],limit}={})=>[...records]
  .filter(([path])=>path.startsWith(p+'/')&&!path.slice(p.length+1).includes('/'))
  .map(([path,data])=>({id:path.slice(p.length+1),data:clone(data)}))
  .filter(x=>where.every(([k,op,v])=>op==='=='?x.data[k]===v:x.data[k]<=v))
  .sort((a,b)=>order.length?(a.data[order[0][0]]-b.data[order[0][0]]):0).slice(0,limit);
 const store={get:async p=>clone(records.get(p)),list,atomic:async fn=>fn({...store,set:(p,d)=>records.set(p,clone(d)),del:p=>records.delete(p)})};
 const p=push({store,clock,enabled:()=>enabled,send:async m=>{if(sendError)throw sendError;sent.push(m);}});
 const call=gateway(u=>store.get('accounts/'+u),p.operations);
 const invoke=(uid,operation,payload)=>call({auth:uid?{uid,token:{}}:null,data:{version:1,operation:'notifications.'+operation,payload}});
 const put=(p,d)=>records.set(p,d);
 const remove=p=>records.delete(p);
 const active={status:'active',complete:true,birthYear:1990};
 for(const u of ['host','guest','stranger'])put('accounts/'+u,active);
 put('dates/date1',{hostUid:'host',selectedGuest:'guest',state:'confirmed'});
 put('dates/date1/participants/guest',{status:'confirmed'});
 const emit=createEmitter(()=>enabled);
 const event=async(type='confirmed',uid='host',key='event1',extra={guestId:'guest'})=>store.atomic(t=>emit(t,uid,key,type,'date1',now,extra));
 const read=async(uid='host',key='event1')=>store.get('inboxes/'+uid+'/items/'+key);
 return {store,p,invoke,event,read,sent,put,remove,clock,advance:ms=>now+=ms,disable:()=>enabled=false,error:code=>sendError={code}};
}
const token='synthetic-device:'+ 'T'.repeat(28);
test('opt-in registry ownership, input schema and kill switch fail closed',async()=>{
 const h=setup(),{invoke}=h;
 await assert.rejects(invoke(null,'registerDevice',{token}),{code:'unauthenticated'});
 await assert.rejects(invoke('host','registerDevice',{token,uid:'guest'}),{code:'invalid-argument'});
 await assert.rejects(invoke('host','registerDevice',{token:'bad'}),{code:'invalid-argument'});
 await invoke('host','registerDevice',{token});
 assert.equal((await h.store.get(devicePath(token))).uid,'host');
 await invoke('guest','unregisterDevice',{token});
 assert.equal((await h.store.get(devicePath(token))).uid,'host');
 await invoke('guest','registerDevice',{token});
 await invoke('host','unregisterDevice',{token});
 assert.equal((await h.store.get(devicePath(token))).uid,'guest');
 h.disable();
 await assert.rejects(invoke('host','registerDevice',{token}),{code:'failed-precondition'});
 await invoke('guest','unregisterDevice',{token});
 assert.equal(await h.store.get(devicePath(token)),null);
});
test('only live opted-in targets queue; inbox shape and idempotence preserved',async()=>{
 const h=setup();
 await h.event();
 assert.equal((await h.store.list(outbox)).length,0);
 assert.equal((await h.read()).pushRef,undefined);
 await h.invoke('host','registerDevice',{token});
 await h.event('confirmed','host','event2');await h.event('confirmed','host','event2');
 assert.equal((await h.store.list(outbox)).length,1);
 const rows=await feature(h.store,h.clock).listMyNotifications('host');
 assert.ok(rows.every(r=>!Object.hasOwn(r.data,'pushRef')));
 h.advance(31*86400000);
 await h.event('confirmed','host','stale');
 assert.equal((await h.store.list(outbox)).length,1);
 await h.p.prune();assert.equal(await h.store.get(devicePath(token)),null);
});
test('generic background payload, authenticated opaque reference and rechecked block authorization',async()=>{
 const h=setup();await h.invoke('host','registerDevice',{token});await h.event();
 const n=await h.read();
 assert.deepEqual(await h.p.dispatch(),{sent:1,failed:0});
 assert.deepEqual(await h.p.dispatch(),{sent:0,failed:0});
 const [message]=h.sent;
 assert.deepEqual(message.data,{kind:'date-update',ref:n.pushRef});
 assert.deepEqual(message.notification,{title:'Seven for Two',body:'You have a new update.'});
 assert.equal(message.android.notification.visibility,'private');
 assert.equal(message.android.notification.channelId,'dateline_updates');
 assert.ok(message.android.ttl<=600000);
 assert.equal(JSON.stringify(message).includes('date1'),false);
 assert.equal(JSON.stringify(message).includes('guest'),false);
 assert.equal(message.android.restrictedPackageName,'com.dasseviatechnologies.sevenfortwo');
 assert.equal((await h.invoke('host','resolvePush',{ref:n.pushRef,token})).result.dateId,'date1');
 await assert.rejects(h.invoke('guest','resolvePush',{ref:n.pushRef,token}),{code:'not-found'});
 await assert.rejects(h.invoke('host','resolvePush',{ref:n.pushRef,token:'synthetic-other:'+ 'U'.repeat(28)}),{code:'not-found'});
 h.put('blocks/host/users/guest',{at:h.clock()});
 await assert.rejects(h.invoke('host','resolvePush',{ref:n.pushRef,token}),{code:'not-found'});
 await h.event('confirmed','host','blocked');
 assert.equal((await h.p.dispatch()).sent,0);
});
test('no send on revoked or transferred device, expired event, hidden date or read inbox',async()=>{
 const h=setup();await h.invoke('host','registerDevice',{token});await h.event();
 await h.invoke('guest','registerDevice',{token});
 assert.equal((await h.p.dispatch()).sent,0);
 await h.invoke('host','registerDevice',{token});await h.event('confirmed','host','old');
 h.advance(16*60000);assert.equal((await h.p.dispatch()).sent,0);
 await h.event('confirmed','host','read');
 h.put('inboxes/host/items/read',{...(await h.read('host','read')),readAt:h.clock()});
 assert.equal((await h.p.dispatch()).sent,0);
 await h.event('confirmed','host','hidden');
 h.put('dates/date1',{hostUid:'host',selectedGuest:'guest',hidden:true});
 assert.equal((await h.p.dispatch()).sent,0);
});
test('invalid registration pruned, account deletion clears registry/outbox and disabled dispatch discards',async()=>{
 const h=setup();await h.invoke('host','registerDevice',{token});await h.event();
 h.error('messaging/registration-token-not-registered');
 assert.deepEqual(await h.p.dispatch(),{sent:0,failed:1});
 assert.equal(await h.store.get(devicePath(token)),null);
 await h.invoke('host','registerDevice',{token});await h.event('confirmed','host','delete');
 await clearPushDevices(h.store,'host');assert.equal(await h.store.get(devicePath(token)),null);
 assert.equal((await h.store.list(outbox)).length,0);
 await h.invoke('host','registerDevice',{token});await h.event('confirmed','host','disabled');
 h.disable();await h.event('confirmed','host','noqueue');assert.equal((await h.read('host','noqueue')).pushRef,undefined);
 assert.deepEqual(await h.p.dispatch(),{sent:0,failed:0});
 assert.equal((await h.store.list(outbox)).length,1);
 h.advance(16*60000);await h.p.prune();assert.equal((await h.store.list(outbox)).length,0);
});
