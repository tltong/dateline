import {pageHref} from '../../../utils/navigation/routes.mjs';
export const tokenActions=new Set(['acceptApplicant','confirmDate']);
export function tokenWalletContext(error,action,dateId,guestId){
 if(!tokenActions.has(action)||!dateId||
   (error?.details?.reason!=='insufficient_tokens'&&error?.message!=='Not enough tokens.'))return null;
 return {dateId,guestId,needTokens:true};
}
export function safeCheckoutUrl(value){
 try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='checkout.stripe.com'&&!u.username&&!u.password?u.href:null;}
 catch{return null;}
}
export async function renderWallet({ctx,call,useEmulators,ui}){
 const {E,btn}=ui;
 const [wallet,tx,packs]=await Promise.all([call('getMyTokenWallet'),call('listMyTokenTransactions'),call('listTokenPacks')]);
 let payment=null;
 if(ctx.orderId&&ctx.checkout==='success'){
   try{payment=await call('getMyPaymentStatus',{orderId:ctx.orderId});}
   catch{payment={status:'unavailable'};}
 }
 const note=ctx.needTokens?'<p>You need 1 token for that date action. Get a token below, then go back to the date.</p>':'';
 const back=ctx.dateId?'<p><a href="'+E(pageHref('dateDetail',{dateId:ctx.dateId,guestId:ctx.guestId}))+'">Back to date</a></p>':'';
 let paymentNote='';
 if(ctx.checkout==='cancel')paymentNote='<p>Checkout cancelled. No tokens were added from this attempt.</p>';
 if(payment?.status==='credited')paymentNote='<p>'+E(payment.tokens)+' test token(s) added. You can now return to your date.</p>';
 if(payment?.status==='pending'||payment?.status==='unavailable')paymentNote='<p>Waiting for Stripe to confirm this test purchase.</p>'+btn('refreshWallet','Check again');
 if(payment?.status==='not_credited')paymentNote='<p>The test tokens couldn’t be added to this account.</p>';
 const testNotice=wallet.testCheckout?'<p>Stripe sandbox. Use test card details only. No real charges.</p>':
   wallet.testCheckoutAvailable?'<p>Complete your profile to buy test tokens. Live checkout is off.</p>':'<p>Checkout is currently disabled.</p>';
 return '<h1>Token Wallet</h1><p><strong>'+E(wallet.balance)+'</strong> tokens</p>'+note+paymentNote+back+testNotice+'<div class="grid">'+
   packs.map(p=>'<div class="card">'+E(p.tokens)+' token(s) · US$'+(p.amountMinor/100).toFixed(2)+
   (wallet.testCheckout?'<div class="actions">'+btn('buyTestTokens','Buy test tokens','data-pack="'+E(p.id)+'"')+'</div>':'')+'</div>').join('')+'</div>'+
   (useEmulators?btn('seed','Add 20 test tokens'):'')+'<h2>History</h2>'+tx.map(x=>'<p>'+E(x.data.amount)+' · '+E(x.data.reason)+'</p>').join('');
}
