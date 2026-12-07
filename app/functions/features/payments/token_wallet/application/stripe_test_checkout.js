'use strict';
const {createHash}=require('node:crypto');
const {id,need}=require('../../../../shared/errors');
const {accounts,eligible,requireComplete}=require('../../../accounts/onboarding/onboarding_module');
const {packDoc,stripeTestOrder}=require('../infrastructure/token_wallet_repository');
const {wallet,move,defaultPacks}=require('./token_wallet');
const PREFIX='dateline_sandbox_tokens_v1';
const MAX_AGE_MS=30*60*1000;
const idFor=(uid,requestId)=>createHash('sha256').update(id(uid)+':'+id(requestId)).digest('hex');
const safeUrl=value=>{
 try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='checkout.stripe.com'&&!url.username&&!url.password;}catch{return false;}
};
function feature({store,clock,stripe,enabled,origin='https://dateline-bb0ff.web.app'}){
 const checkoutParams=(orderId,order)=>{
  const back=new URL('/features/payments/token_wallet/pages/wallet/wallet.html',origin);
  back.searchParams.set('orderId',orderId);
  if(order.dateId)back.searchParams.set('dateId',order.dateId);
  if(order.guestId)back.searchParams.set('guestId',order.guestId);
  back.searchParams.set('checkout','success');const success_url=back.href;
  back.searchParams.set('checkout','cancel');const cancel_url=back.href;
  return {mode:'payment',allowed_payment_method_types:['card','link'],success_url,cancel_url,
    client_reference_id:orderId,metadata:{purpose:PREFIX,orderId},
    line_items:[{quantity:1,price_data:{currency:'usd',unit_amount:order.amountMinor,
      product_data:{name:order.tokens+' Dateline test token'+(order.tokens===1?'':'s')}}}]};
 };
 async function startTokenPurchase(uid,{packId,requestId,dateId,guestId}){
  need(enabled(uid),'failed-precondition','Sandbox checkout is disabled.');
  const orderId=idFor(uid,requestId),path=stripeTestOrder(orderId), selected=id(packId);
  const context={dateId:dateId?id(dateId):null,guestId:guestId?id(guestId):null};
  const order=await store.atomic(async t=>{
   const now=clock();requireComplete(await t.get(accounts(uid)),now);
   const found=await t.get(path);
   if(found){
    need(found.uid===uid&&found.packId===selected&&found.dateId===context.dateId&&found.guestId===context.guestId,
      'invalid-argument','Start a new purchase to change the selected pack.');
    need(found.status==='pending'&&now-found.createdAt<MAX_AGE_MS,'failed-precondition','Start a new checkout for this pack.');
    return found;
   }
   const pack=((await t.get(packDoc))?.packs??defaultPacks).find(x=>x.id===selected&&x.active);
   need(pack&&pack.currency==='USD'&&Number.isSafeInteger(pack.amountMinor)&&pack.amountMinor>0&&
    Number.isSafeInteger(pack.tokens)&&pack.tokens>0,'not-found','This token pack is unavailable.');
   const quotaPath='stripeTestCheckoutUsage/'+id(uid),day=Math.floor(now/86400000);
   const quota=await t.get(quotaPath),count=quota?.day===day?quota.count:0;
   need(count<10,'resource-exhausted','You have reached today’s sandbox checkout limit.');
   t.set(quotaPath,{day,count:count+1});
   const next={uid,packId:selected,tokens:pack.tokens,amountMinor:pack.amountMinor,currency:'USD',...context,
    status:'pending',createdAt:now};
   t.set(path,next);return next;
  });
  let session;
  try{session=await stripe().checkout.sessions.create(checkoutParams(orderId,order),{idempotencyKey:'dateline_test_'+orderId});}
  catch{need(false,'unavailable','Could not start Stripe sandbox checkout. Try again.');}
  need(session.livemode===false&&typeof session.id==='string'&&session.id.startsWith('cs_test_')&&safeUrl(session.url),
    'unavailable','Could not start a sandbox checkout.');
  await store.atomic(async t=>{
   const current=await t.get(path);
   need(current&&current.status==='pending'&&(!current.sessionId||current.sessionId===session.id),
    'failed-precondition','Start a new checkout for this pack.');
   t.set(path,{...current,sessionId:session.id});
  });
  return {orderId,url:session.url,sandbox:true};
 }
 async function getMyPaymentStatus(uid,{orderId}){
  if(!orderId)return {liveCheckout:false};
  const order=await store.get(stripeTestOrder(orderId));
  need(order?.uid===uid,'not-found','Test purchase not found.');
  return {status:order.status,tokens:order.tokens,currency:order.currency,amountMinor:order.amountMinor,
    balance:(await store.get(wallet(uid)))?.balance??0};
 }
 async function fulfill(session){
  if(session?.metadata?.purpose!==PREFIX)return 'verified_test_event_no_credit';
  const orderId=session.metadata.orderId;
  if(typeof orderId!=='string'||!/^[0-9a-f]{64}$/.test(orderId)||session.client_reference_id!==orderId)return 'ignored_test_event';
  if(session.livemode!==false||session.mode!=='payment'||session.payment_status!=='paid'||session.status!=='complete')return 'test_payment_not_paid';
  return store.atomic(async t=>{
   const path=stripeTestOrder(orderId),order=await t.get(path);
   if(!order||order.sessionId!==session.id||session.amount_total!==order.amountMinor||session.currency!=='usd')return 'ignored_test_event';
   if(order.status==='credited')return 'test_tokens_already_credited';
   if(order.status!=='pending')return 'ignored_test_event';
   const now=clock(),account=await t.get(accounts(order.uid)),balance=await t.get(wallet(order.uid));
   if(!eligible(account,now)||!account.complete||balance?.closed){
    t.set(path,{...order,status:'not_credited',updatedAt:now});return 'test_tokens_not_credited';
   }
   await move(t,order.uid,'stripe_test_'+orderId,order.tokens,'stripe_test_purchase',null,now);
   t.set(path,{...order,status:'credited',updatedAt:now});
   return 'test_tokens_credited';
  });
 }
 return {startTokenPurchase,getMyPaymentStatus,fulfill};
}
module.exports={feature};
