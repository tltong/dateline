import {icon} from '../../../utils/ui/icons.js';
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
 if(payment?.status==='credited')paymentNote='<p>'+E(payment.tokens)+' test tokens added. You can now return to your date.</p>';
 if(payment?.status==='pending'||payment?.status==='unavailable')paymentNote='<p>Waiting for purchase confirmation.</p>'+btn('refreshWallet','Check again');
 if(payment?.status==='not_credited')paymentNote='<p>The test tokens couldn’t be added to this account.</p>';
 const testNotice=wallet.testCheckout?'':wallet.testCheckoutAvailable?'<p class="fine">Complete your profile before purchasing tokens.</p>':'<p class="fine">Checkout is currently disabled.</p>';
 const reason=x=>({date_accept:'Accepted applicant',date_confirm:'Confirmed date',guest_declined:'Token refunded',stripe_purchase:'Token purchase',test_purchase:'Token purchase (test)'}[x]||String(x||'Token activity').replaceAll('_',' '));
 return '<h1>Token Wallet</h1><section class="wallet-balance"><div>'+icon('coin')+'<strong>'+E(wallet.balance)+' Tokens available</strong><p>1 token to accept or confirm a date.</p></div></section>'+note+paymentNote+back+testNotice+'<h2>Token packs</h2><div class="grid wallet-packs">'+
   packs.map(p=>'<div class="card wallet-pack"><h3>'+E(p.tokens)+' token(s)</h3><strong class="pack-price">US$'+(p.amountMinor/100).toFixed(2)+'</strong>'+
   (wallet.testCheckout?'<div class="actions">'+btn('buyTestTokens','Buy test tokens','data-pack="'+E(p.id)+'"')+'</div>':'')+'</div>').join('')+'</div>'+
   (useEmulators?btn('seed','Add 20 test tokens'):'')+'<h2>Recent activity</h2><section class="panel wallet-history">'+(tx.map(x=>'<div class="wallet-transaction"><span>'+E(reason(x.data.reason))+(Number.isFinite(x.data.at)?'<small class="fine">'+E(new Date(x.data.at).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kuala_Lumpur'}))+'</small>':'')+'</span><strong class="'+(x.data.amount>0?'credit':'')+'">'+(x.data.amount>0?'+':'')+E(x.data.amount)+'</strong></div>').join('')||'<p class="fine">No token transactions yet.</p>')+'</section>';
}
