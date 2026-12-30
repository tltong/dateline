'use strict';
const {need}=require('../../../shared/errors');
const VERSION=1;
const MAX_BYTES=16*1024, MAX_MEDIA_REQUEST=7_000_000;
const policies=new Set(['signed-in','active-account','admin']);
const isRecord=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const operationName=/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*){1,3}$/;
const own=(o,k)=>Object.hasOwn(o,k);

function buildGateway({getAccount,operations}){
  const registry=new Map();
  for(const [name,op] of Object.entries(operations)){
    if(name.length>64||!operationName.test(name)||!policies.has(op.policy)||
       typeof op.parse!=='function'||typeof op.run!=='function'||
       (op.maxBytes!==undefined&&(!Number.isSafeInteger(op.maxBytes)||op.maxBytes<MAX_BYTES||op.maxBytes>MAX_MEDIA_REQUEST)))
      throw new Error('Invalid Dateline gateway operation definition.');
    registry.set(name,Object.freeze({...op}));
  }
  return async function call(request){
    const uid=request.auth?.uid;
    need(typeof uid==='string'&&uid.length>0,'unauthenticated','Sign in first.');
    const data=request.data;
    need(isRecord(data)&&Object.keys(data).every(k=>['version','operation','payload'].includes(k))
      &&own(data,'version')&&own(data,'operation'),'invalid-argument','Invalid gateway request.');
    const bytes=request.rawRequest?.rawBody?.length??Buffer.byteLength(JSON.stringify(data));
    need(data.version===VERSION,'failed-precondition','Unsupported Dateline API version.');
    const name=data.operation;
    need(typeof name==='string'&&name.length<=64&&operationName.test(name),'invalid-argument','Invalid operation.');
    const action=registry.get(name);
    need(bytes<=(action?.maxBytes??MAX_BYTES),'invalid-argument','Request is too large.');
    need(action,'not-found','Unknown Dateline operation.');
    const admin=request.auth.token?.admin===true;
    if(action.policy==='admin')need(admin,'permission-denied','Administrator access required.');
    if(action.policy!=='signed-in'){
      const account=await getAccount(uid);
      need(account?.status==='active','permission-denied','An active Dateline account is required.');
    }
    const payload=own(data,'payload')?data.payload:{};
    need(isRecord(payload),'invalid-argument','Expected an object payload.');
    const input=action.parse(payload);
    const result=await action.run(input,Object.freeze({uid,admin,authAt:Number(request.auth.token?.auth_time)*1000,signInProvider:request.auth.token?.firebase?.sign_in_provider}));
    return {version:VERSION,result:result??null};
  };
}

function gateway(getAccount,additional={}){
  return buildGateway({getAccount,operations:{
    ...additional,
    'system.ping':{
      policy:'signed-in',
      parse(payload){
        need(Object.keys(payload).length===0,'invalid-argument','Ping takes no arguments.');
        return {};
      },
      run(){return {ok:true};}
    }
  }});
}
module.exports={buildGateway,gateway};
