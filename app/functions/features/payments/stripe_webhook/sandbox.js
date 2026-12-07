'use strict';
const {webhooks}=require('stripe');
function createHandler({secret=()=>process.env.STRIPE_TEST_WEBHOOK_SECRET??'',fulfill=async()=> 'verified_test_event_no_credit'}={}){
 return async (req,res)=>{
  res.set('Cache-Control','no-store');
  if(req.method!=='POST')return res.set('Allow','POST').status(405).json({status:'method_not_allowed'});
  const key=secret();
  if(!key.startsWith('whsec_'))return res.status(503).json({status:'stripe_webhook_not_configured'});
  const signature=req.get('stripe-signature');
  if(!signature||!Buffer.isBuffer(req.rawBody))return res.status(400).json({status:'missing_stripe_signature'});
  let event;
  try{event=webhooks.constructEvent(req.rawBody,signature,key);}
  catch{return res.status(400).json({status:'invalid_stripe_signature'});}
  if(event.livemode!==false)return res.status(400).json({status:'sandbox_events_only'});
  if(event.type!=='checkout.session.completed')return res.status(200).json({status:'ignored_test_event'});
  if(event.data?.object?.object!=='checkout.session')return res.status(400).json({status:'invalid_checkout_session'});
  try{return res.status(200).json({status:await fulfill(event.data.object)});}
  catch{return res.status(503).json({status:'sandbox_fulfillment_retry'});}
 };
}
module.exports={createHandler};
