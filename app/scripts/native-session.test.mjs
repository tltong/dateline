import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
import {startNativeBootstrap,isNativeShell,notifyNativeSignedOut,isTrustedNativeBootstrap} from '../public/features/platform/native_session/native_session_module.js';
import {renderWallet} from '../public/features/payments/token_wallet/token_wallet_module.js';

const trusted='https://dateline-bb0ff.web.app/native/session.html';
const clock=()=>10000;
function setup(href=trusted,bridge=true,topFrame=true){
 const messages=[],items=new Map(),calls=[];
 const windowLike={location:{href},sessionStorage:{setItem:(k,v)=>items.set(k,v),getItem:k=>items.get(k),removeItem:k=>items.delete(k)}};
 windowLike.top=topFrame?windowLike:{};
 if(bridge)windowLike.DatelineNative={postMessage:s=>messages.push(JSON.parse(s))};
 const client={prepareNativeSession:async()=>calls.push('prepare'),out:async()=>calls.push('out'),nativeSignIn:async token=>{calls.push(token);return {user:{uid:'synthetic-uid'}};}};
 const start=()=>startNativeBootstrap({windowLike,client,clock,cryptoApi:webcrypto});
 return {messages,items,calls,windowLike,client,start};
}
test('ordinary website, wrong path, query, hash, host, and child frame never prepare or accept the session',async()=>{
 for(const [href,bridge,top] of [[trusted,false,true],[trusted+'?token=ignored',true,true],[trusted+'?',true,true],[trusted+'#x',true,true],['https://evil.invalid/native/session.html',true,true],[trusted.replace('/session.html','/other.html'),true,true],[trusted,true,false]]){
  const f=setup(href,bridge,top);assert.equal(await f.start(),false);assert.equal(f.messages.length,0);assert.equal(f.calls.length,0);assert.equal(f.windowLike.DatelineNativeSession,undefined);
 }
});
test('native bootstrap accepts one matching challenge only, marks session after SDK exchange, and clears sign-out',async()=>{
 const f=setup();assert.equal(await f.start(),true);assert.equal(f.calls[0],'prepare');assert.equal(isNativeShell(f.windowLike),false);
 const challenge=f.messages[0].challenge;assert.match(challenge,/^[A-Za-z0-9_-]{43}$/);
 assert.equal(await f.windowLike.DatelineNativeSession.accept({challenge,customToken:'one-time-test',expiresAt:clock()+90000}),true);
 assert.deepEqual(f.messages[1],{type:'session-ready',challenge,uid:'synthetic-uid'});
 assert.equal(isNativeShell(f.windowLike),true);assert.deepEqual([...f.items],[['dateline:native-shell','1']]);
 assert.equal(await f.windowLike.DatelineNativeSession.accept({challenge,customToken:'replay',expiresAt:clock()+90000}),false);
 assert.deepEqual(f.calls,['prepare','one-time-test']);
 assert.equal(await f.windowLike.DatelineNativeSession.clear(),true);
 assert.equal(isNativeShell(f.windowLike),false);assert.deepEqual(f.messages.at(-1),{type:'signed-out'});
});
test('wrong challenge, expired credential, or SDK failure never establishes marker or exposes token',async()=>{
 for(const kind of ['wrong','expired','failed','excess']){
  const f=setup();await f.start();if(kind==='failed')f.client.nativeSignIn=async()=>{throw Error('private-token');};
  const c=f.messages[0].challenge;
  assert.equal(await f.windowLike.DatelineNativeSession.accept({challenge:kind==='wrong'?'bad':c,customToken:'private-token',expiresAt:kind==='expired'?clock()-1:kind==='excess'?clock()+3600000:clock()+90000}),false);
  assert.equal(f.items.size,0);assert.equal(f.messages.at(-1).type,'session-error');
  assert.ok(!JSON.stringify(f.messages).includes('private-token'));assert.ok(f.calls.includes('out'));
 }
});
test('native-only web signout posts after a successful mark; ordinary web session is unaffected',async()=>{
 const f=setup();assert.equal(notifyNativeSignedOut(f.windowLike),false);await f.start();
 await f.windowLike.DatelineNativeSession.accept({challenge:f.messages[0].challenge,customToken:'demo',expiresAt:clock()+90_000});
 assert.equal(notifyNativeSignedOut(f.windowLike),true);assert.equal(isNativeShell(f.windowLike),false);
 assert.deepEqual(f.messages.at(-1),{type:'signed-out'});
});
test('wallet keeps native balance and history while suppressing purchase controls and return routes',async()=>{
 const ui={E:String,btn:(a,l)=>'<button data-action="'+a+'">'+l+'</button>'};
 const calls=[],call=async(name)=>{calls.push(name);if(name==='getMyTokenWallet')return {balance:4,testCheckout:true};if(name==='listMyTokenTransactions')return [{data:{amount:2,reason:'test_credit'}}];if(name==='listTokenPacks')return [{id:'pack',tokens:5,amountMinor:100}];return {status:'credited',tokens:10};};
 const args={ctx:{needTokens:true,orderId:'test',checkout:'success'},call,useEmulators:true,ui};
 const native=await renderWallet({...args,nativeShell:true});
 assert.match(native,/4 Tokens available/);assert.match(native,/Token activity/);assert.doesNotMatch(native,/Buy tokens|Token packs|Check again|20 test tokens|tokens added|Get a token below/);
 assert.ok(!calls.includes('listTokenPacks')&&!calls.includes('getMyPaymentStatus'));
 const web=await renderWallet(args);assert.match(web,/Buy tokens/);assert.match(web,/Token packs/);assert.ok(calls.includes('listTokenPacks'));
});
test('bootstrap is static with strict CSP, SDK session persistence, and guarded external checkout',async()=>{
 const source=async path=>readFile(new URL(path,import.meta.url),'utf8');
 const config=JSON.parse(await source('../firebase.json')),headers=config.hosting.headers.find(x=>x.source==='/native/session.html').headers;
 assert.equal(headers.find(x=>x.key==='Cache-Control').value,'private, no-store');
 const csp=headers.find(x=>x.key==='Content-Security-Policy').value;
 assert.match(csp,/frame-src 'none'/);assert.match(csp,/frame-ancestors 'none'/);assert.match(csp,/base-uri 'none'/);assert.doesNotMatch(csp,/unsafe-inline|unsafe-eval/);
 const html=await source('../public/native/session.html');assert.match(html,/noindex/);assert.match(html,/src="\/features\/platform\/native_session\/bootstrap.js"/);
 const firebase=await source('../public/utils/firebase/firebase-client.js');assert.match(firebase,/nativeSession\?initializeAuth\(app,\{persistence:browserSessionPersistence\}\)/);assert.match(firebase,/nativeBootstrap\?initializeAuth/);
 const app=await source('../public/app.js');assert.match(app,/if\(a==='buyTestTokens'\)\{\s*if\(isNativeShell\(\)\)return;/);assert.match(app,/if\(!u&&notifyNativeSignedOut\(\)\)return/);
});
