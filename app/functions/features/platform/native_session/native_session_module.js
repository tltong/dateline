'use strict';
const {createHash}=require('node:crypto');
const {need,AppError}=require('../../../shared/errors');
const {accounts}=require('../../accounts/onboarding/onboarding_module');

const CHALLENGE=/^[A-Za-z0-9_-]{43}$/;
const AUTH_AGE=5*60_000, TOKEN_AGE=90_000, LEDGER_AGE=7*60_000, RATE_WINDOW=60_000, RATE_LIMIT=3;
const hash=value=>createHash('sha256').update(value).digest('hex');
const ledgerPath=uid=>'nativeSessionUsage/'+hash(uid);
const challengeDigest=challenge=>hash(challenge);

function parse(payload){
 need(Object.keys(payload).length===1&&Object.hasOwn(payload,'challenge')&&
  typeof payload.challenge==='string'&&CHALLENGE.test(payload.challenge),'invalid-argument','Invalid session challenge.');
 // A 32-byte random value has exactly one canonical unpadded base64url spelling.
 const value=Buffer.from(payload.challenge,'base64url');
 need(value.length===32&&value.toString('base64url')===payload.challenge,'invalid-argument','Invalid session challenge.');
 return {challenge:payload.challenge};
}

function freshActor(actor,now){
 need(typeof actor.uid==='string'&&actor.uid.length>0&&actor.uid.length<=128,'unauthenticated','Sign in first.');
 // Never mint further credentials from a transferred custom-token session.
 need(['password','google.com'].includes(actor.signInProvider),'permission-denied','Sign in again on your device.');
 need(Number.isSafeInteger(actor.authAt)&&actor.authAt<=now+1000&&now-actor.authAt<=AUTH_AGE,
  'failed-precondition','Sign in again on your device.');
}
async function validFirebaseUser(getUser,actor){
 let user;
 try{user=await getUser(actor.uid);}
 catch(error){
  if(error?.code==='auth/user-not-found')throw new AppError('unauthenticated','Sign in again on your device.');
  throw new AppError('unavailable','Mobile sign-in is temporarily unavailable.');
 }
 const validAfter=Date.parse(user?.tokensValidAfterTime??'');
 need(user?.uid===actor.uid&&!user.disabled&&Number.isFinite(validAfter)&&actor.authAt>=validAfter,
  'unauthenticated','Sign in again on your device.');
}
function activeOrNew(account){
 // A newly signed-in Firebase user may not have completed age/profile onboarding.
 need(!account||account.status==='active','permission-denied','Account unavailable.');
}
function feature({store,getUser,signToken,clock=Date.now}){
 return {
  operations:{
   'nativeSession.issue':{
    policy:'signed-in',parse,
    async run({challenge},actor){
     const now=clock();
     freshActor(actor,now);
     const path=ledgerPath(actor.uid),digest=challengeDigest(challenge);
     await store.atomic(async t=>{
      activeOrNew(await t.get(accounts(actor.uid)));
      const prior=await t.get(path);
      const history=(prior?.history??[]).filter(x=>Number.isSafeInteger(x.at)&&x.at>now-LEDGER_AGE&&typeof x.digest==='string');
      need(!history.some(x=>x.digest===digest),'failed-precondition','Open a new mobile sign-in session.');
      need(history.filter(x=>x.at>now-RATE_WINDOW).length<RATE_LIMIT,
       'resource-exhausted','Wait a moment before trying again.');
      // Bounded digest-only ledger, reserved before attempting a signature. Failed
      // or concurrent retries must use a fresh challenge; never return a saved token.
      need(history.length<24,'resource-exhausted','Wait a moment before trying again.');
      t.set(path,{updatedAt:now,history:[...history,{digest,at:now}]});
     });
     try{
      await validFirebaseUser(getUser,actor);
      const issuedAt=Math.floor(clock()/1000),expiresAt=(issuedAt+TOKEN_AGE/1000)*1000;
      const customToken=await signToken({uid:actor.uid,issuedAt,expiresAt});
      freshActor(actor,clock());
      // Account deletion or revocation during the external signature call fails closed.
      activeOrNew(await store.get(accounts(actor.uid)));
      await validFirebaseUser(getUser,actor);
      need(typeof customToken==='string'&&customToken.length>0&&customToken.length<8192&&expiresAt>clock(),
       'unavailable','Mobile sign-in is temporarily unavailable.');
      return {customToken,challenge,expiresAt};
     }catch(error){
      if(error instanceof AppError)throw error;
      throw new AppError('unavailable','Mobile sign-in is temporarily unavailable.');
     }
    }
   }
  },
  async removeExpired(){
   const cutoff=clock()-LEDGER_AGE;
   const rows=await store.list('nativeSessionUsage',{where:[['updatedAt','<=',cutoff]],order:[['updatedAt','asc']],limit:200});
   await Promise.all(rows.map(row=>store.atomic(async t=>{
    const path='nativeSessionUsage/'+row.id,record=await t.get(path);
    if(record&&record.updatedAt<=cutoff)t.del(path);
   })));
  }
 };
}
module.exports={feature,ledgerPath,CHALLENGE,AUTH_AGE,LEDGER_AGE,TOKEN_AGE};
