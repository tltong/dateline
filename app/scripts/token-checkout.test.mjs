import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pageHref,readRoute,safeReturnPath} from '../public/utils/navigation/routes.mjs';
import {tokenWalletContext,safeCheckoutUrl,renderWallet} from '../public/features/payments/token_wallet/token_wallet_module.js';
test('only a token shortage on acceptance or confirmation routes to the wallet',()=>{
 for(const name of ['acceptApplicant','confirmDate'])assert.deepEqual(tokenWalletContext({details:{reason:'insufficient_tokens'}},name,'date1','guest2'),{dateId:'date1',guestId:'guest2',needTokens:true});
 assert.equal(tokenWalletContext({message:'Not enough tokens.'},'applyForDate','date1'),null);
 assert.equal(tokenWalletContext({code:'functions/failed-precondition',message:'Date closed.'},'confirmDate','date1'),null);
});
test('wallet return survives sign-in and cannot redirect to another host',()=>{
 const context={dateId:'date1',guestId:'guest2',orderId:'test1',checkout:'success',needTokens:true};
 const href=pageHref('wallet',context),origin='https://dateline-bb0ff.web.app';
 assert.deepEqual(readRoute(href).ctx,context);assert.equal(safeReturnPath(href,origin),href);
 assert.equal(safeReturnPath('https://untrusted.example'+href,origin),null);
 assert.equal(safeCheckoutUrl('https://checkout.stripe.com.evil.example/c/pay'),null);
 assert.equal(safeCheckoutUrl('https://checkout.stripe.com/c/pay/cs_test_foo'),'https://checkout.stripe.com/c/pay/cs_test_foo');
});
test('checkout return shows credit only when server reports it, and offers back to date',async()=>{
 const values={getMyTokenWallet:{balance:0,testCheckout:true},listMyTokenTransactions:[],listTokenPacks:[{id:'one',tokens:1,amountMinor:150}],getMyPaymentStatus:{status:'pending'}};
 const ui={E:String,btn:(a,t)=>t},ctx={orderId:'one',checkout:'success',dateId:'date1'};
 const render=()=>renderWallet({ctx,call:n=>values[n],ui});
 assert.match(await render(),/Waiting for purchase confirmation.*Back to date.*Buy tokens/);
 assert.match(await render(),/Test checkout only: no real money is charged/);
 values.getMyPaymentStatus={status:'credited',tokens:1};values.getMyTokenWallet.balance=1;
 assert.match(await render(),/1 tokens added.*Back to date/);
});
