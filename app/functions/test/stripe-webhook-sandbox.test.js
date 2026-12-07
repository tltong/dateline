'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {webhooks}=require('stripe');
const {createHandler}=require('../features/payments/stripe_webhook/sandbox');
const secret='whsec_test_fixture_not_a_real_secret';
const event={id:'evt_local_test',livemode:false,type:'checkout.session.completed',data:{object:{object:'checkout.session',id:'cs_test_local',payment_status:'paid'}}};
async function send(overrides={},options={}){
 const payload=JSON.stringify({...event,...overrides});
 const signature=options.unsigned?'':webhooks.generateTestHeaderString({payload,secret:options.signWith??secret,
  ...(options.timestamp?{timestamp:options.timestamp}:{})});
 const req={method:options.method??'POST',rawBody:Buffer.from(options.tampered?payload+' ':payload),get:key=>key==='stripe-signature'?signature:null};
 const out={};
 const res={set(){return this;},status(code){out.code=code;return this;},json(data){out.data=data;return this;}};
 await createHandler({secret:()=>options.configured===false?'':secret})(req,res);
 return out;
}
test('valid signed sandbox checkout is acknowledged without crediting any tokens',async()=>{
 assert.deepEqual(await send(),{code:200,data:{status:'verified_test_event_no_credit'}});
});
test('unsigned, wrong-secret, stale and altered requests are rejected',async()=>{
 for(const options of [{unsigned:true},{signWith:'whsec_other'},{tampered:true},{timestamp:Date.now()/1000-601}])assert.equal((await send({},options)).code,400);
});
test('signed live events, non-POST methods and unconfigured endpoints fail closed',async()=>{
 assert.equal((await send({livemode:true})).code,400);
 assert.equal((await send({}, {method:'GET'})).code,405);
 assert.equal((await send({}, {configured:false})).code,503);
 assert.equal((await send({type:'account.updated'})).data.status,'ignored_test_event');
});
