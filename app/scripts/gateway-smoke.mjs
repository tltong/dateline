import assert from 'node:assert/strict';
const gateway='http://127.0.0.1:5001/demo-instadate2/asia-southeast1/datelineApi';
const auth='http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts';
async function post(url,body,token){
 const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 return {status:res.status,body:await res.json()};
}
const ping={data:{version:1,operation:'system.ping',payload:{}}};
const anonymous=await post(gateway,ping);
assert.equal(anonymous.status,401);
assert.equal(anonymous.body.error.status,'UNAUTHENTICATED');
const login=await post(auth+':signUp?key=demo-key',{
 email:'gateway-'+crypto.randomUUID()+'@example.test',password:'Emulator-only-42',returnSecureToken:true});
assert.equal(login.status,200);
const token=login.body.idToken;
assert.ok(token);
const ok=await post(gateway,ping,token);
assert.equal(ok.status,200);
assert.deepEqual(ok.body,{result:{version:1,result:{ok:true}}});
assert.equal((await post(gateway,{data:{version:1,operation:'profile.manage'}},token)).status,404);
assert.equal((await post(gateway,{data:{...ping.data,payload:{uid:'spoof'}}},token)).status,400);
assert.equal((await post(auth+':delete?key=demo-key',{idToken:token})).status,200);
console.log('Gateway via HTTP: anonymous rejection, signed-in ping, unknown and malformed requests passed.');
