import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getHostedFirebaseConfig} from '../public/utils/firebase/hosting-config.mjs';

const config = {projectId:'dateline-bb0ff',apiKey:'public-web-value',authDomain:'dateline-bb0ff.firebaseapp.com',appId:'test-app',storageBucket:'dateline-bb0ff.firebasestorage.app'};
const approved = {enabled:true,firebaseProject:config.projectId};
function simulate(gate,settings) {
  const calls=[];
  const fetcher=async url=>{
    calls.push(url);
    if (url==='/dateline-release.json') return {ok:gate!==null,json:async()=>gate};
    return {ok:true,json:async()=>settings};
  };
  return {calls,fetcher};
}
test('hosted app is disabled without a release file',async()=>{
  const s=simulate(null,config);
  assert.equal(await getHostedFirebaseConfig(s.fetcher),null);
  assert.deepEqual(s.calls,['/dateline-release.json']);
});
test('reads Hosting configuration for the approved Firebase project',async()=>{
  const s=simulate(approved,config);
  assert.deepEqual(await getHostedFirebaseConfig(s.fetcher),config);
  assert.deepEqual(s.calls,['/dateline-release.json','/__/firebase/init.json']);
});
test('rejects mismatched projects and a missing bucket',async()=>{
  assert.equal(await getHostedFirebaseConfig(simulate(approved,{...config,projectId:'another-project'}).fetcher),null);
  assert.equal(await getHostedFirebaseConfig(simulate(approved,{...config,storageBucket:''}).fetcher),null);
});

test('slow responses do not share a five-second deadline',async(t)=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const signals=[];
  const load = getHostedFirebaseConfig((url,{signal,cache})=>new Promise((resolve,reject)=>{
    assert.equal(cache,'no-store');
    signals.push(signal);
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
    setTimeout(()=>resolve({ok:true,json:async()=>url==='/dateline-release.json'?approved:config}),4000);
  }));
  t.mock.timers.tick(4000);
  // Let the first JSON body resolve and the second request start.
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(signals.length,2);
  assert.notEqual(signals[0],signals[1]);
  t.mock.timers.tick(4000);
  assert.deepEqual(await load,config);
});

test('loads on browsers without AbortSignal.timeout',async(t)=>{
  t.mock.method(AbortSignal,'timeout',()=>{throw new Error('Unsupported');});
  assert.deepEqual(await getHostedFirebaseConfig(simulate(approved,config).fetcher),config);
});

test('still fails closed when a request hangs',async(t)=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const load = getHostedFirebaseConfig((url,{signal})=>new Promise((_,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  }));
  t.mock.timers.tick(12_000);
  assert.equal(await load,null);
});
