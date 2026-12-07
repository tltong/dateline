'use strict';
function handle(req,res){
  res.set('Cache-Control','no-store');
  if(req.method!=='POST'){
    return res.set('Allow','POST').status(405).json({status:'method_not_allowed'});
  }
  // Fail closed until a second deploy binds the sandbox Stripe signing secret.
  // Do not read or log the incoming event, mutate wallets, or acknowledge delivery.
  return res.status(503).json({status:'stripe_webhook_not_configured'});
}
module.exports={handle};
