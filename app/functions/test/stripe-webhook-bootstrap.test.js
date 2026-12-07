'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {handle}=require('../features/payments/stripe_webhook/bootstrap');
function invoke(method){
  const result={headers:{}};
  const res={set(k,v){result.headers[k]=v;return this;},status(v){result.code=v;return this;},json(v){result.body=v;return this;}};
  handle({method,get body(){throw Error('Bootstrap must not read the event');}},res);
  return result;
}
test('Stripe bootstrap rejects POST without processing or acknowledging an event',()=>{
  assert.deepEqual(invoke('POST'),{headers:{'Cache-Control':'no-store'},code:503,body:{status:'stripe_webhook_not_configured'}});
});
test('Stripe bootstrap rejects ordinary browser GET',()=>{
  assert.equal(invoke('GET').code,405);
  assert.equal(invoke('GET').headers.Allow,'POST');
});
