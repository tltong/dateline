'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {buildGateway,gateway}=require('../features/platform/api_gateway/api_gateway_module');
const request=(operation,payload={},auth={uid:'account-a',token:{}})=>({auth,data:{version:1,operation,payload}});
const shouldNotRead=()=>assert.fail('Unexpected account read');
test('ping requires sign-in and returns no identity or account data',async()=>{
 const call=gateway(shouldNotRead);
 await assert.rejects(call(request('system.ping',{},null)),{code:'unauthenticated'});
 assert.deepEqual(await call(request('system.ping')),{version:1,result:{ok:true}});
});
test('dispatcher rejects unknown routes, inherited names, body identities, versions and oversized requests',async()=>{
 const call=gateway(shouldNotRead);
 for(const name of ['profiles.remove','system.toString'])await assert.rejects(call(request(name)),{code:'not-found'});
 for(const name of ['__proto__','constructor'])await assert.rejects(call(request(name)),{code:'invalid-argument'});
 await assert.rejects(call(request('system.ping',{uid:'spoof',admin:true})),{code:'invalid-argument'});
 await assert.rejects(call(request('system.ping',null)),{code:'invalid-argument'});
 const bad=request('system.ping');bad.data.version=2;
 await assert.rejects(call(bad),{code:'failed-precondition'});
 await assert.rejects(call(request('system.ping',{data:'a'.repeat(17000)})),{code:'invalid-argument'});
});
test('missing policy prevents registry construction',()=>{
 assert.throws(()=>buildGateway({getAccount:shouldNotRead,operations:{'test.read':{parse:()=>{},run:()=>{}}}}));
});
test('active-account and admin checks are based on verified actor and current account',async()=>{
 let status='suspended',calls=0;
 const operation=policy=>({policy,parse:()=>({}),run:async(_,actor)=>{calls++;return actor.uid;}});
 const call=buildGateway({getAccount:async uid=>uid==='account-a'?{status}:undefined,
 operations:{'test.active':operation('active-account'),'test.admin':operation('admin')}});
 await assert.rejects(call(request('test.active')),{code:'permission-denied'});
 await assert.rejects(call(request('test.admin',{}, {uid:'account-a',token:{admin:true}})),{code:'permission-denied'});
 status='active';
 await assert.rejects(call(request('test.admin',{admin:true})),{code:'permission-denied'});
 await assert.rejects(call(request('test.active',{}, {uid:'unknown'})),{code:'permission-denied'});
 assert.equal(calls,0);
 assert.equal((await call(request('test.active'))).result,'account-a');
 assert.equal((await call(request('test.admin',{}, {uid:'account-a',token:{admin:true}}))).result,'account-a');
});
