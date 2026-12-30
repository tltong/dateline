'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Accounts=require('../features/accounts/onboarding/onboarding_module'), Wallet=require('../features/payments/token_wallet/token_wallet_module'), Life=require('../features/dating/date_lifecycle/date_lifecycle_module'), Dates=require('../features/dating/date_objects/date_objects_module'), Safety=require('../features/safety/safety_module'), Chat=require('../features/chat/chat_module'), P=require('../features/dating/date_objects/date_objects_module');
function memory() {
 let records=new Map();
 const copy=v=>v==null?null:structuredClone(v);
 const read=(map,p)=>copy(map.get(p));
 const list=async(map,path,{where=[],order=[],after,limit}={})=>{
   const f=(x,k)=>k==='__name__'?x.id:x.data[k];
   const compare=(x,y)=>x===y?0:x<y?-1:1;
   const op=(x,o,v)=>o==='=='?x===v:o==='in'?v.includes(x):o==='>'?x>v:o==='>='?x>=v:o==='<'?x<v:x<=v;
   let rows=[...map].filter(([p])=>p.startsWith(path+'/')&&!p.slice(path.length+1).includes('/'))
    .map(([p,v])=>({id:p.slice(path.length+1),data:copy(v)})).filter(x=>where.every(([k,o,v])=>op(f(x,k),o,v)));
   if(order.length)rows.sort((a,b)=>order.reduce((n,[k,d])=>n||compare(f(a,k),f(b,k))*(d==='desc'?-1:1),0));
   if(after)rows=rows.filter(r=>order.reduce((n,[k,d],i)=>n||compare(f(r,k),after[i])*(d==='desc'?-1:1),0)>0);
   return limit?rows.slice(0,limit):rows;
 };
 let queue=Promise.resolve();
 return { get:async p=>read(records,p),list:(p,o)=>list(records,p,o),
  atomic(fn){const action=queue.then(async()=>{
   const snapshot=new Map(records);
   const v=await fn({get:async p=>read(snapshot,p),list:(p,o)=>list(snapshot,p,o),set:(p,v)=>snapshot.set(p,copy(v)),del:p=>snapshot.delete(p)});
   records=snapshot;return v;
  });queue=action.catch(()=>{});return action;}
 };
}
const T=Date.parse('2026-12-06T12:00:00Z'), H=3600000, PHOTOS=[1,2,3].map(n=>String(n).repeat(36));
async function setup({withoutTokens=[]}={}){
 const db=memory();let now=T,n=0;
 const clock=()=>now, media={check:async()=>true,read:async()=>({type:'image/jpeg',data:'fake'})},a=Accounts.feature(db,media,clock);
 const events=Life.feature(db,clock),dates=Dates.feature(db,{resolveVenueForDate:async(u,{placeId,area})=>({placeId,area,city:'KL',country:'MY',timeZone:'Asia/Kuala_Lumpur',venueTerms:['Test (private)','123 Venue St']}),
    venueForGuest:async()=>({venue:'Test (private)',address:'123 Venue St'})},media,events,clock);
 const discovery=require('../features/dating/date_discovery/date_discovery_module').feature(db,clock);
 const chat=Chat.feature(db,media,clock);
 const safety=Safety.feature(db,events,{delete:async()=>{}},clock);
 async function user(u,fields={},birthYear=1990,complete=true){
   await a.initializeAccount(u,{birthYear});
   if(!complete)return;
   await a.saveProfileDraft(u,{profile:{displayName:u,fullName:u+' Private',gender:u==='host'?'Man':'Woman',country:'MY',city:'KL',photos:PHOTOS,...fields}});
   assert.equal((await a.completeProfile(u)).complete,true);
   if(!withoutTokens.includes(u))await db.atomic(t=>Wallet.move(t,u,'seed',3,'test',null,clock()));
 }
 for(const u of ['host','guest','guest2','host2'])await user(u);
 async function create(u='host',hours=4,extra={}){
   const startsAt=T+hours*H,localTime=new Date(startsAt+8*H).toISOString().slice(0,16);
   return (await dates.createDate(u,{requestId:'create'+(++n),date:{startsAt,localTime,timeZone:'Asia/Kuala_Lumpur',city:'KL',country:'MY',area:'Centre',placeId:'test',dateType:'Meal',whoPays:'Split',openTo:'Both',prestige:'$',...extra}})).dateId;
 }
 const run=(f,u,d,extra={})=>events[f](u,{dateId:d,requestId:'action'+(++n),...extra});
 const bal=async u=>(await db.get(Wallet.wallet(u)))?.balance??0;
 const browse=(u='guest',x={})=>discovery.listDiscoverableDates(u,{country:'MY',city:'KL',...x});
 return {db,a,events,dates,discovery,chat,safety,clock,at:x=>now=x,user,create,run,bal,browse};
}
test('calendar-year eligibility updates quickly and required fields and photos enforced',async()=>{
 const h=await setup();
 await h.user('young',{},2008,false);
 assert.equal((await h.a.getMyOnboarding('young')).eligible,false);
 await assert.rejects(h.browse('young'),{code:'permission-denied'});
 await h.a.updateBirthYear('young',{birthYear:2007});
 assert.equal((await h.a.getMyOnboarding('young')).eligible,true);
 assert.equal((await h.a.completeProfile('young')).complete,false);
 const d=await h.create();
 assert.equal((await h.browse('young')).dates.length,1);
 await assert.rejects(h.run('applyForDate','young',d),{code:'failed-precondition'});
});
test('discovery redacts venue and private profile fields, keeps own applied badge',async()=>{
 const h=await setup(),d=await h.create();
 assert.deepEqual((await h.browse('host')).dates,[]);
 assert.deepEqual((await h.browse('guest',{whoPays:'Guest pays'})).dates,[]);
 const [v]=(await h.browse()).dates;
 assert.equal(v.dateId,d);assert.equal(v.placeId,undefined);assert.equal(v.host.displayName,'host');
 const p=await h.discovery.getDiscoveryHostProfile('guest',{dateId:d});
 assert.equal(p.fullName,undefined);assert.equal(p.birthYear,undefined);assert.equal(p.age,36);
 const preview=await h.discovery.getDiscoverableDate('guest',{dateId:d});assert.equal(preview.profile.age,36);assert.equal(preview.profile.birthYear,undefined);assert.equal(preview.host.age,36);assert.equal(preview.host.birthYear,undefined);assert.equal(v.host.age,36);assert.equal(v.host.birthYear,undefined);assert.equal(v.applicationCount,0);assert.equal((await h.browse('guest',{hostGender:'Man'})).dates.length,1);assert.equal((await h.browse('guest',{hostGender:'Woman'})).dates.length,0);assert.ok(p.hostedDates.some(row=>row.dateId===d&&!row.placeId));
 assert.equal((await h.a.getMyOnboarding('host')).age,36);
 await h.run('applyForDate','guest',d);
 const applicant=await h.dates.getApplicantProfile('host',{dateId:d,guestId:'guest'});assert.equal(applicant.age,36);assert.equal(applicant.birthYear,undefined);assert.equal(applicant.fullName,undefined);
 assert.equal((await h.browse()).dates[0].status,'applied');assert.equal((await h.browse()).dates[0].applicationCount,1);
 await h.run('acceptApplicant','host',d,{guestId:'guest'});
 assert.deepEqual((await h.browse('guest2')).dates,[]);
 await assert.rejects(h.dates.getMyRelatedDate('guest2',{dateId:d}),{code:'not-found'});
 assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).venue,undefined);
 await h.run('confirmDate','guest',d);
 assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).venue.address,'123 Venue St');
});
test('accept and confirm charge once and cancellation credits only counterparty',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d,{message:'Hello'});
 const accept={dateId:d,guestId:'guest',requestId:'same1'};
 await Promise.all([h.events.acceptApplicant('host',accept),h.events.acceptApplicant('host',accept)]);
 assert.equal(await h.bal('host'),2);
 const confirm={dateId:d,requestId:'same2'};
 await Promise.all([h.events.confirmDate('guest',confirm),h.events.confirmDate('guest',confirm)]);
 assert.equal(await h.bal('guest'),2);
 const c={dateId:d,requestId:'same3'};
 await Promise.all([h.events.cancelDate('guest',c),h.events.cancelDate('guest',c)]);
 assert.equal(await h.bal('guest'),2);assert.equal(await h.bal('host'),3);
 assert.equal((await h.db.get(P.datePath(d))).state,'cancelled');
});
test('selected guest decline reopens once and leaves the other applicant valid',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d);await h.run('applyForDate','guest2',d);
 await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('declineAcceptance','guest',d);
 assert.equal(await h.bal('host'),3);
 const r=await h.db.get(P.datePath(d));assert.equal(r.state,'applied');assert.equal(r.locked,true);
 await h.run('acceptApplicant','host',d,{guestId:'guest2'});
 assert.equal((await h.db.get(P.datePath(d))).selectedGuest,'guest2');assert.equal(await h.bal('host'),2);
});
test('conflicting dates block before debit, exactly two hours is allowed',async()=>{
 const h=await setup(),d=await h.create(),near=await h.create('host2',5.5),edge=await h.create('host2',6);
 for(const x of [d,near,edge])await h.run('applyForDate','guest',x);
 await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('confirmDate','guest',d);
 await assert.rejects(h.run('acceptApplicant','host2',near,{guestId:'guest'}),{code:'failed-precondition'});
 assert.equal(await h.bal('host2'),3);
 await h.run('acceptApplicant','host2',edge,{guestId:'guest'});assert.equal(await h.bal('host2'),2);
 assert.equal(P.slotConflict(0,2*H),false);
});
test('reminder is sent once, late confirm is rejected, expiry returns host token once',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d);await h.run('acceptApplicant','host',d,{guestId:'guest'});
 h.at(T+2.5*H);await h.events.advanceDueDate(d);await h.events.advanceDueDate(d);
 let items=await h.db.list('inboxes/guest/items');
 assert.equal(items.filter(r=>r.data.type==='confirmation_reminder').length,1);
 h.at(T+3*H);await assert.rejects(h.run('confirmDate','guest',d),{code:'failed-precondition'});
 await h.events.advanceDueDate(d);await h.events.advanceDueDate(d);
 assert.equal((await h.db.get(P.datePath(d))).state,'expired');assert.equal(await h.bal('host'),3);
});
test('insufficient balance leaves acceptance untouched',async()=>{
 const h=await setup({withoutTokens:['host']}),d=await h.create();
 await h.run('applyForDate','guest',d);
 await assert.rejects(h.run('acceptApplicant','host',d,{guestId:'guest'}),{code:'failed-precondition'});
 assert.equal((await h.db.get(P.datePath(d))).state,'applied');assert.equal(await h.bal('host'),0);
});
test('block cancels upcoming confirmed date, credits counterpart, preserves private thread',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d,{message:'Allowed action note'});
 await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('confirmDate','guest',d);
 await h.safety.blockUser('guest',{targetUid:'host',confirmed:true});
 assert.equal((await h.db.get(P.datePath(d))).state,'cancelled');assert.equal(await h.bal('host'),3);
 const history=(await h.chat.listDateMessages('guest',{dateId:d,guestId:'guest'})).messages;assert.deepEqual(new Set(history.map(m=>m.type)),new Set(['apply','accept','confirm','cancel']));assert.ok(history.some(m=>m.text==='Allowed action note'));
 await assert.rejects(h.chat.listDateMessages('guest2',{dateId:d,guestId:'guest'}),{code:'not-found'});
});
test('account deletion credits counterpart, closes wallet and strips dating profile',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d);await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('confirmDate','guest',d);
 await h.safety.deleteMyAccount('host',{confirmed:true},{authAt:T});
 assert.equal(await h.db.get('profiles/host'),null);assert.equal((await h.a.getMyOnboarding('host')).status,'deleted');
 assert.equal(await h.bal('host'),0);assert.equal(await h.bal('guest'),3);
 assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).host.displayName,'Deleted account');
});
test('only one completed entry per participant, never before start',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d);await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('confirmDate','guest',d);
 const data={dateId:d,guestId:'guest',text:'A post-date note',photoId:PHOTOS[0]};
 await assert.rejects(h.chat.postCompletedDateEntry('guest',data),{code:'failed-precondition'});
 h.at(T+4*H);await h.events.advanceDueDate(d);
 await h.chat.postCompletedDateEntry('guest',data);
 await assert.rejects(h.chat.postCompletedDateEntry('guest',data),{code:'already-exists'});
});
test('checkout stays disabled',async()=>{
 const h=await setup(),w=Wallet.feature(h.db,h.clock);
 await assert.rejects(w.startTokenPurchase(),{code:'failed-precondition'});
 assert.equal((await w.listTokenPacks('guest'))[3].amountMinor,1500);
});

test('direct Discovery detail obeys the same privacy and visibility rules',async()=>{
 const h=await setup(),d=await h.create();
 assert.equal((await h.discovery.getDiscoverableDate('guest',{dateId:d})).placeId,undefined);
 await assert.rejects(h.discovery.getDiscoverableDate('host',{dateId:d}),{code:'not-found'});
 await h.run('applyForDate','guest',d);await h.run('acceptApplicant','host',d,{guestId:'guest'});
 await assert.rejects(h.discovery.getDiscoverableDate('guest2',{dateId:d}),{code:'not-found'});
});
test('onboarding and profile edits accept only Malaysia and Singapore',async()=>{
 const h=await setup();
 await h.user('newUser',{},1990,false);
 await assert.rejects(h.a.saveProfileDraft('newUser',{profile:{country:'TH'}}),{code:'invalid-argument'});
 assert.equal((await h.a.saveProfileDraft('newUser',{profile:{country:'sg'}})).draft.country,'SG');
 assert.equal((await h.a.saveProfileDraft('newUser',{profile:{country:'MY'}})).draft.country,'MY');
 await h.db.atomic(t=>t.set(Accounts.drafts('newUser'),{country:'TH'}));
 assert.ok((await h.a.completeProfile('newUser')).missing.includes('country'));
 const old=(await h.a.getMyOnboarding('host')).draft;
 await assert.rejects(h.a.updateMyProfile('host',{profile:{...old,country:'TH'}}),{code:'invalid-argument'});
 assert.equal((await h.a.updateMyProfile('host',{profile:{...old,country:'SG'}})).draft.country,'SG');
});
test('country-only profiles can complete and create dates, and legacy city is retained only for the same country',async()=>{
 const h=await setup();
 await h.user('countryOnly',{},1990,false);
 await assert.rejects(h.create('countryOnly'),{code:'failed-precondition'});
 const profile={name:'Country only',gender:'Man',country:'MY',photos:[PHOTOS[0]]};
 assert.equal((await h.a.saveProfileDraft('countryOnly',{profile})).draft.city,'');
 assert.deepEqual(await h.a.completeProfile('countryOnly'),{complete:true,missing:[]});
 assert.ok(await h.create('countryOnly'));
 const old=(await h.a.getMyOnboarding('host')).draft;
 assert.equal(old.city,'KL');
 const {city,...withoutCity}=old;
 assert.equal((await h.a.updateMyProfile('host',{profile:withoutCity})).draft.city,'KL');
 const edited=await h.a.updateMyProfile('host',{profile:{...withoutCity,country:'SG'}});
 assert.equal(edited.draft.country,'SG');assert.equal(edited.draft.city,'');
 assert.equal((await h.discovery.listDiscoverableDates('host',{country:'MY',city:''})).cities.length,0);
});
test('Discovery returns ordered pages of ten without repeats or skipped results',async()=>{
 const h=await setup(),expected=[];
 for(let n=0;n<23;n++)expected.push(await h.create('host',4+n));
 const first=await h.browse(),second=await h.browse('guest',{after:first.next}),third=await h.browse('guest',{after:second.next});
 assert.equal(first.dates.length,10);assert.equal(second.dates.length,10);assert.equal(third.dates.length,3);
 assert.deepEqual([...first.dates,...second.dates,...third.dates].map(d=>d.dateId),expected);
 assert.equal(third.next,null);
});
test('host and guest can top up through matched sandbox sessions, then accept and confirm exactly once',async()=>{
 const h=await setup({withoutTokens:['host','guest']}),dateId=await h.create();
 const {feature}=require('../features/payments/token_wallet/application/stripe_test_checkout');
 const sessions=new Map();let lastParams;
 const billing=feature({store:h.db,clock:h.clock,enabled:()=>true,
  stripe:()=>({checkout:{sessions:{create:async(params,{idempotencyKey})=>{
   lastParams=params;
   if(!sessions.has(idempotencyKey))sessions.set(idempotencyKey,{id:'cs_test_'+sessions.size,livemode:false,
     url:'https://checkout.stripe.com/c/pay/cs_test_'+sessions.size,mode:'payment',status:'complete',
     payment_status:'paid',currency:'usd',amount_total:params.line_items[0].price_data.unit_amount,
     client_reference_id:params.client_reference_id,metadata:params.metadata});
   return sessions.get(idempotencyKey);
  }}}})
 });
 const pack={packId:'one',dateId,guestId:'guest'};
 await h.user('incomplete',{},1990,false);
 await assert.rejects(billing.startTokenPurchase('incomplete',{...pack,requestId:'incomplete'}),{code:'failed-precondition'});
 await h.run('applyForDate','guest',dateId);
 const insufficient={code:'failed-precondition',details:{reason:'insufficient_tokens'}};
 await assert.rejects(h.run('acceptApplicant','host',dateId,{guestId:'guest'}),insufficient);
 const order=await billing.startTokenPurchase('host',{...pack,requestId:'order_host'});
 assert.deepEqual(await billing.startTokenPurchase('host',{...pack,requestId:'order_host'}),order);
 assert.equal(sessions.size,1);
 assert.deepEqual(lastParams.allowed_payment_method_types,['card','link']);
 assert.equal(new URL(lastParams.success_url).searchParams.get('dateId'),dateId);
 assert.equal(new URL(lastParams.cancel_url).searchParams.get('checkout'),'cancel');
 assert.equal((await billing.getMyPaymentStatus('host',{orderId:order.orderId})).status,'pending');
 await assert.rejects(billing.getMyPaymentStatus('guest',{orderId:order.orderId}),{code:'not-found'});
 const hostSession=[...sessions.values()][0];
 assert.equal(await billing.fulfill({...hostSession,amount_total:151}),'ignored_test_event');
 assert.equal(await billing.fulfill({...hostSession,id:'cs_test_wrong'}),'ignored_test_event');
 assert.equal(await billing.fulfill({...hostSession,payment_status:'unpaid'}),'test_payment_not_paid');
 assert.equal(await billing.fulfill({...hostSession,livemode:true}),'test_payment_not_paid');
 assert.equal(await h.bal('host'),0);
 assert.equal(await billing.fulfill(hostSession),'test_tokens_credited');
 assert.equal(await billing.fulfill(hostSession),'test_tokens_already_credited');
 assert.equal(await h.bal('host'),1);
 await h.run('acceptApplicant','host',dateId,{guestId:'guest'});
 await assert.rejects(h.run('confirmDate','guest',dateId),insufficient);
 const guestOrder=await billing.startTokenPurchase('guest',{packId:'one',dateId,requestId:'order_guest'});
 assert.equal(await billing.fulfill([...sessions.values()][1]),'test_tokens_credited');
 assert.equal((await billing.getMyPaymentStatus('guest',guestOrder)).status,'credited');
 await h.run('confirmDate','guest',dateId);
 assert.equal((await h.db.get(P.datePath(dateId))).state,'confirmed');
 assert.equal(await h.bal('host'),0);assert.equal(await h.bal('guest'),0);
 const another=await billing.startTokenPurchase('guest2',{packId:'one',requestId:'no_invite_id_required'});
 assert.equal(another.sandbox,true);
 for(let i=0;i<9;i++)await billing.startTokenPurchase('guest2',{packId:'one',requestId:'extra_'+i});
 await assert.rejects(billing.startTokenPurchase('guest2',{packId:'one',requestId:'over_limit'}),{code:'resource-exhausted'});
 assert.deepEqual(await billing.startTokenPurchase('guest2',{packId:'one',requestId:'no_invite_id_required'}),another);

});
test('private profile previews use the authenticated owner and only a saved photo slot',async()=>{
 const active={status:'active',birthYear:1990};
 const db=memory();
 await db.atomic(t=>{
  t.set(Accounts.accounts('owner'),active);
  t.set(Accounts.drafts('owner'),{photos:PHOTOS});
  t.set(Accounts.accounts('other'),active);
  t.set(Accounts.accounts('suspended'),{...active,status:'suspended'});
  t.set(Accounts.drafts('suspended'),{photos:PHOTOS});
 });
 const seen=[],a=Accounts.feature(db,{read:async(...args)=>{seen.push(args);return {type:'image/jpeg',data:'fixture'};}},()=>T);
 assert.equal((await a.getMyOnboarding('owner')).draft.photos.length,3);
 assert.deepEqual(await a.getMyOnboarding('owner',{photoIndex:1,uid:'other',photoId:PHOTOS[2]}),{type:'image/jpeg',data:'fixture'});
 await assert.rejects(a.getMyOnboarding('other',{photoIndex:0,uid:'owner'}),{code:'not-found'});
 await assert.rejects(a.getMyOnboarding('suspended',{photoIndex:0}),{code:'permission-denied'});
 await assert.rejects(a.getMyOnboarding('owner',{photoIndex:3}),{code:'invalid-argument'});
 assert.deepEqual(seen,[['owner',PHOTOS[1]]]);
});
test('optional location notes follow venue privacy and remain editable by the host before lock',async()=>{
 const h=await setup();
 const d=await h.create('host',4,{locationNote:'  Meet upstairs.  '});
 assert.equal((await h.dates.getMyDate('host',{dateId:d})).locationNote,'Meet upstairs.');
 assert.equal((await h.browse()).dates[0].locationNote,undefined);
 assert.equal((await h.discovery.getDiscoverableDate('guest',{dateId:d})).locationNote,undefined);
 const {locationNote:_removed,...date}=await h.db.get(P.datePath(d));
 await h.dates.updateMyDate('host',{dateId:d,date});
 assert.equal((await h.dates.getMyDate('host',{dateId:d})).locationNote,'Meet upstairs.');
 await h.dates.updateMyDate('host',{dateId:d,date:{...date,locationNote:''}});
 assert.equal((await h.dates.getMyDate('host',{dateId:d})).locationNote,undefined);
 await h.dates.updateMyDate('host',{dateId:d,date:{...date,locationNote:'Use the side entrance.'}});
 await h.run('applyForDate','guest',d);
 await h.run('applyForDate','guest2',d);
 assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).locationNote,undefined);
 await h.run('acceptApplicant','host',d,{guestId:'guest'});
 assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).locationNote,undefined);
 await h.run('confirmDate','guest',d);
 assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).locationNote,'Use the side entrance.');
 assert.equal((await h.dates.getMyRelatedDate('guest2',{dateId:d})).locationNote,undefined);
 await assert.rejects(h.create('host',5,{locationNote:'x'.repeat(301)}),{code:'invalid-argument'});
});

const Verification=require('../features/accounts/photo_verification/photo_verification_module');
const {verificationPath}=require('../features/accounts/photo_verification/verification_records');
const ids=[1,2,3,4].map(i=>'aa00000'+i+'-a000-4000-b000-000000000000');
async function verificationSetup(){
 const h=await setup();
 const form={displayName:'host',fullName:'Name',country:'MY',city:'KL',gender:'Man',photos:ids.slice(0,3)};
 await h.a.updateMyProfile('host',{profile:form});const calls=[];
 const reference=Buffer.from('do not store this selfie');
 const aws={region:'ap-southeast-5',
   async getCameraCredentials(){calls.push('credentials');return {sessionToken:'do not store these credentials'};},
   async startLivenessSession(){calls.push('start');return 'aws-session';},
   async getLivenessResult(s){assert.equal(s,'aws-session');calls.push('liveness');return {status:'passed',reference};},
   async compareFaces(image,photo){assert.equal(image,reference);assert.deepEqual(photo,{type:'image/webp',data:'asset'});calls.push('compare');return true;}
 };
 const feature=(enabled=()=>true)=>Verification.feature({store:h.db,clock:h.clock,enabled,provider:()=>aws,
   media:{async read(u,p){assert.equal(u,'host');assert.ok(ids.includes(p));return {type:'image/webp',data:'asset'};}}});
 return {...h,form,feature,aws,calls};
}
test('verification is opt-in, authorizes the saved photo, and throttles rapid session creation',async()=>{
 const h=await verificationSetup(),f=h.feature();
 await assert.rejects(h.feature(()=>false).startPhotoVerification('host',{photoId:ids[0]}),{code:'failed-precondition'});
 await assert.rejects(f.startPhotoVerification('guest',{photoId:ids[0]}),{code:'not-found'});
 await assert.rejects(f.startPhotoVerification('host',{photoId:ids[3]}),{code:'not-found'});
 assert.deepEqual(h.calls,[]);
 await f.startPhotoVerification('host',{photoId:ids[0]});
 await assert.rejects(f.startPhotoVerification('host',{photoId:ids[0]}),{code:'resource-exhausted'});
 assert.deepEqual(h.calls,['credentials','start']);
});
test('liveness is checked before matching; pending and failure cannot award a badge',async()=>{
 const h=await verificationSetup(),f=h.feature();
 const {sessionId}=await f.startPhotoVerification('host',{photoId:ids[0]});
 h.aws.getLivenessResult=async()=>({status:'pending'});
 assert.deepEqual(await f.finishPhotoVerification('host',{sessionId}),{status:'pending'});
 h.aws.getLivenessResult=async()=>({status:'failed'});
 assert.deepEqual(await f.finishPhotoVerification('host',{sessionId}),{status:'not_verified'});
 assert.equal(h.calls.includes('compare'),false);
 assert.equal((await h.a.getMyOnboarding('host')).profileVerified,false);
});
test('verification is user-bound, applies to just the selected photo, and does not expose or retain sensitive artifacts',async()=>{
 const h=await verificationSetup(),f=h.feature(),dateId=await h.create();
 const {sessionId}=await f.startPhotoVerification('host',{photoId:ids[1]});
 await assert.rejects(f.finishPhotoVerification('guest',{sessionId}),{code:'not-found'});
 const races=await Promise.all([f.finishPhotoVerification('host',{sessionId}),f.finishPhotoVerification('host',{sessionId})]);
 assert.ok(races.some(r=>r.status==='verified'));
 assert.deepEqual(await f.finishPhotoVerification('host',{sessionId}),{status:'verified'});
 assert.equal(h.calls.filter(x=>x==='compare').length,1);
 assert.deepEqual((await h.a.getMyOnboarding('host')).photoVerified,[false,true,false]);
 const state=await h.db.get(verificationPath('host'));
 assert.doesNotMatch(JSON.stringify(state),/aws-session|credentials|selfie|asset/);
 const [card]=(await h.browse()).dates;
 assert.equal(card.host.profileVerified,true);assert.equal(card.host.mainPhotoVerified,false);assert.equal(card.host.mainPhotoIndex,1);assert.equal(card.host.preferredPhotoVerified,true);
 const preview=await h.discovery.getDiscoverableDate('guest',{dateId});
 assert.deepEqual(preview.profile.photoVerified,[false,true,false]);
 assert.equal(preview.profile.verifiedPhotos,undefined);
 assert.deepEqual(preview.profile.photos,[0,1,2]);
});
test('reordering keeps the matching photo badge; replacement or account deletion removes it',async()=>{
 const h=await verificationSetup(),f=h.feature();
 const {sessionId}=await f.startPhotoVerification('host',{photoId:ids[1]});
 await f.finishPhotoVerification('host',{sessionId});
 assert.deepEqual((await h.a.updateMyProfile('host',{profile:{...h.form,photos:[ids[1],ids[0],ids[2]]}})).photoVerified,[true,false,false]);
 assert.equal((await h.a.updateMyProfile('host',{profile:{...h.form,photos:[ids[3],ids[0],ids[2]]}})).profileVerified,false);
 assert.deepEqual((await h.db.get(verificationPath('host'))).verified,{});
 const replacement=await (h.at(T+13000),f.startPhotoVerification('host',{photoId:ids[3]}));
 await h.safety.deleteMyAccount('host',{confirmed:true},{authAt:h.clock()});
 assert.equal(await h.db.get(verificationPath('host')),null);
 await assert.rejects(f.finishPhotoVerification('host',{sessionId:replacement.sessionId}),{code:'not-found'});
});
test('replacing a photo during verification or finishing after expiry cannot create a badge',async()=>{
 const h=await verificationSetup(),f=h.feature();
 const {sessionId}=await f.startPhotoVerification('host',{photoId:ids[0]});
 const compare=h.aws.compareFaces;
 h.aws.compareFaces=async(...args)=>{
   await h.a.updateMyProfile('host',{profile:{...h.form,photos:[ids[3],ids[1],ids[2]]}});
   return compare(...args);
 };
 await assert.rejects(f.finishPhotoVerification('host',{sessionId}),{code:'aborted'});
 assert.equal((await h.a.getMyOnboarding('host')).profileVerified,false);
 h.at(T+13000);
 const later=await f.startPhotoVerification('host',{photoId:ids[3]});
 h.at(T+200000);
 await assert.rejects(f.finishPhotoVerification('host',{sessionId:later.sessionId}),{code:'failed-precondition'});
});
test('WebP photos are converted in memory to the JPEG format accepted by Rekognition',async()=>{
 const sharp=require('sharp'), {comparisonImage}=require('../utils/rekognition/photo_verifier');
 const webp=await sharp({create:{width:2,height:2,channels:3,background:'#abcdef'}}).webp().toBuffer();
 const converted=await comparisonImage({type:'image/webp',data:webp.toString('base64')});
 assert.equal((await sharp(converted).metadata()).format,'jpeg');
 await assert.rejects(comparisonImage({type:'image/webp',data:'not an image'}));
});
test('photo verification rollout is off by default and pilot access is scoped to exact UIDs',async()=>{
 const {photoVerificationAccess}=require('../features/accounts/photo_verification/verification_access');
 const env={DATELINE_PHOTO_VERIFICATION_ENABLED:'true',DATELINE_PHOTO_VERIFICATION_PILOT_UIDS:'host,guest'};
 assert.equal(photoVerificationAccess({},'host'),false);
 assert.equal(photoVerificationAccess({DATELINE_PHOTO_VERIFICATION_ENABLED:'true'},'host'),false);
 assert.equal(photoVerificationAccess(env,'host2'),false);
 assert.equal(photoVerificationAccess(env,'host'),true);
 const h=await verificationSetup(),gate=u=>photoVerificationAccess(env,u),f=h.feature(gate);
 await assert.rejects(f.startPhotoVerification('guest2',{photoId:ids[0]}),{code:'failed-precondition'});
 const own=Accounts.feature(h.db,{check:async()=>true},h.clock,gate);
 assert.equal((await own.getMyOnboarding('host')).photoVerificationAvailable,true);
 assert.equal((await own.getMyOnboarding('host2')).photoVerificationAvailable,false);
});

test('one uploaded photo completes a profile, and the only saved photo can be replaced',async()=>{
 const db=memory();
 let allowed=new Set(PHOTOS.slice(0,2));
 const a=Accounts.feature(db,{check:async(_,id)=>allowed.has(id)},()=>T);
 const profile={displayName:'One',fullName:'Private',gender:'Man',country:'MY',city:'KL'};
 await a.initializeAccount('solo',{birthYear:1990});
 await a.saveProfileDraft('solo',{profile});
 assert.deepEqual(await a.completeProfile('solo'),{complete:false,missing:['photo']});
 await a.saveProfileDraft('solo',{profile:{...profile,photos:[PHOTOS[0]]}});
 assert.equal((await a.completeProfile('solo')).complete,true);
 await assert.rejects(a.updateMyProfile('solo',{profile:{...profile,photos:[]}}),/at least one/);
 await assert.rejects(a.updateMyProfile('solo',{profile:{...profile,photos:[PHOTOS[2]]}}),{code:'failed-precondition'});
 assert.deepEqual((await a.getMyOnboarding('solo')).draft.photos,[PHOTOS[0]]);
 assert.deepEqual((await a.updateMyProfile('solo',{profile:{...profile,photos:[PHOTOS[1]]}})).draft.photos,[PHOTOS[1]]);
 assert.deepEqual((await db.get(Accounts.profiles('solo'))).photos,[PHOTOS[1]]);
 await assert.rejects(a.updateMyProfile('solo',{profile:{...profile,photos:[...PHOTOS,'4'.repeat(36)]}}),/up to three/);
});

test('venue privacy applies to related lists, confirmed history and cancellation',async()=>{
 const h=await setup(),d=await h.create('host',4,{locationNote:'Blue entrance.',comment:'Coffee and a chat.'});
 const privateFields=['placeId','venue','locationNote','areaPlaceId'];
 const assertRedacted=row=>{for(const k of privateFields)assert.ok(!(k in row),k+' was exposed');};
 const publicRow=(await h.browse()).dates[0];
 assert.equal(publicRow.area,'Centre');assert.equal(publicRow.comment,'Coffee and a chat.');assertRedacted(publicRow);
 await h.run('applyForDate','guest',d);
 await h.run('applyForDate','guest2',d);
 await assert.rejects(h.run('acceptApplicant','host',d,{guestId:'guest',message:'Blue entrance.'}),{code:'invalid-argument'});
 await h.run('acceptApplicant','host',d,{guestId:'guest',message:'See you soon.'});
 assertRedacted((await h.dates.listMyInteractions('guest',{})).dates[0]);
 const t=await h.chat.listDateMessages('guest',{dateId:d,guestId:'guest'});
 assert.equal(t.messages.find(m=>m.type==='accept').text,'See you soon.');
 assert.ok(!JSON.stringify(t).includes('Blue entrance.'));
 await h.run('confirmDate','guest',d);
 assert.equal((await h.dates.listMyInteractions('guest',{})).dates[0].locationNote,'Blue entrance.');
 assertRedacted(await h.dates.getMyRelatedDate('guest2',{dateId:d}));
 await h.run('cancelDate','host',d);
 assertRedacted(await h.dates.getMyRelatedDate('guest',{dateId:d}));
 assert.equal((await h.dates.getMyDate('host',{dateId:d})).locationNote,'Blue entrance.');
});

test('legacy unreviewed area is not exposed even when it contains the venue',async()=>{
 const h=await setup(),d=await h.create();
 await h.run('applyForDate','guest',d);
 await h.db.atomic(async t=>{const path=P.datePath(d),v=await t.get(path);
  t.set(path,{...v,areaReviewed:false,area:'Private Mall',comment:'Private Mall',customDateType:'Private Mall'});
 });
 assert.deepEqual((await h.browse()).dates,[]);
 await assert.rejects(h.discovery.getDiscoverableDate('guest',{dateId:d}),{code:'not-found'});
 const related=await h.dates.getMyRelatedDate('guest',{dateId:d});
 assert.equal(related.area,'');assert.equal(related.city,'');assert.equal(related.comment,'');assert.equal(related.customDateType,'');
 assert.equal((await h.dates.getMyDate('host',{dateId:d})).placeId,'test');
});

test('public free-text fields reject explicit venue identifiers, addresses and pin links',async()=>{
 const h=await setup();
 for(const fields of [{comment:'Meet at Test (private).'}, {comment:'https://maps.app.goo.gl/demo'},
   {comment:'Meet near 31 Jalan Test'}, {comment:'1.2868, 103.8520'}, {dateType:'Other',customDateType:'Test private'}])
  await assert.rejects(h.create('host',4,fields),{code:'invalid-argument'});
});

const {feature:ShareDates,ownerOperations,recipientEndpoint}=require('../features/safety/share_my_date/share_my_date_module');
const {gateway}=require('../features/platform/api_gateway/api_gateway_module');
const {validShareToken}=require('../utils/security/share_token');

async function safetyFixture(){
 const h=await setup();
 const fetched=[];
 const share=ShareDates({store:h.db,clock:h.clock,
  places:{venueForGuest:async()=>({venue:'Safety Test Café',address:'12 Test Road'})},
  media:{read:async(uid,photoId)=>{fetched.push([uid,photoId]);return {type:'image/png',data:'test-fixture'};}}});
 const owner=gateway(uid=>h.db.get(Accounts.accounts(uid)),ownerOperations(share));
 const pub=recipientEndpoint(share,()=>true);
 const execute=(uid,operation,payload)=>owner({auth:uid?{uid,token:{}}:undefined,data:{version:1,operation:'shareDate.'+operation,payload}}).then(x=>x.result);
 const get=(token,operation='details',options={})=>pub({data:{shareView:{token,operation,...options}}});
 async function createConfirmed(u='host',g='guest',hours=4,extra={}){
  const dateId=await h.create(u,hours,extra);
  await assert.rejects(execute(u,'create',{dateId}),{code:'not-found'});
  await h.run('applyForDate',g,dateId);
  await h.run('acceptApplicant',u,dateId,{guestId:g});
  await assert.rejects(execute(g,'create',{dateId}),{code:'not-found'});
  await h.run('confirmDate',g,dateId);
  return dateId;
 }
 return {...h,share,owner,execute,get,createConfirmed,fetched};
}
test('Share My Date is opt-in, idempotent and per participant; no identifying IDs in public results',async()=>{
 const h=await safetyFixture(),dateId=await h.createConfirmed('host','guest',4,{locationNote:'Use the side door'});
 assert.equal((await h.execute('host','status',{dateId})).hasLink,false);
 await assert.rejects(h.execute(null,'create',{dateId}),{code:'unauthenticated'});
 await assert.rejects(h.execute('guest2','create',{dateId}),{code:'not-found'});
 const [one,again]=await Promise.all([h.execute('host','create',{dateId}),h.execute('host','create',{dateId})]);
 const other=await h.execute('guest','create',{dateId});
 assert.equal(validShareToken(one.token),true);assert.equal(one.token,again.token);assert.notEqual(one.token,other.token);
 assert.equal(one.expiresAt,T+4*H+7*86400000);
 const p=await h.get(one.token);
 assert.deepEqual(p.people,[{displayName:'host',photoCount:3,photoVerified:[false,false,false],profileVerified:false},{displayName:'guest',photoCount:3,photoVerified:[false,false,false],profileVerified:false}]);
 assert.equal(p.venue,'Safety Test Café');assert.equal(p.locationNote,'Use the side door');assert.equal(p.status,'scheduled');
 assert.deepEqual(p.items,[]);
 for(const name of ['dateId','token','owner','hostUid','selectedGuest','placeId','fullName'])assert.equal(Object.hasOwn(p,name),false);
 await h.get(one.token,'photo',{person:1,index:2});
 assert.deepEqual(h.fetched,[['guest',PHOTOS[2]]]);
 await assert.rejects(h.get(one.token,'photo',{person:2,index:0}),{code:'not-found'});
 await assert.rejects(h.get('not-a-token'),{code:'not-found'});
});
test('independent owner check-ins, completion, expiry and batched purge',async()=>{
 const h=await safetyFixture(),dateId=await h.createConfirmed(),a=(await h.execute('host','create',{dateId})).token,
  b=(await h.execute('guest','create',{dateId})).token;
 await assert.rejects(h.execute('host','checkIn',{dateId,requestId:'first'}),{code:'failed-precondition'});
 h.at(T+4*H);await h.events.advanceDue();
 const gps={latitude:3.14,longitude:101.67,accuracy:8,capturedAt:h.clock()};
 await h.execute('host','checkIn',{dateId,requestId:'first',location:gps});
 await h.execute('host','checkIn',{dateId,requestId:'first',location:gps}); // retry does not create a row
 await assert.rejects(h.execute('guest','checkIn',{dateId,requestId:'guest-first'}),{code:'invalid-argument'});
 await h.execute('guest','checkIn',{dateId,requestId:'guest-first',location:gps});
 const publicA=await h.get(a),publicB=await h.get(b);
 assert.deepEqual(publicA.items,[{at:h.clock(),position:gps}]);
 assert.deepEqual(publicB.items,[{at:h.clock(),position:gps}]);
 assert.equal((await h.execute('host','dashboard',{})).active.dateId,dateId);
 await h.execute('host','conclude',{dateId});
 await assert.rejects(h.execute('host','checkIn',{dateId,requestId:'another'}),{code:'failed-precondition'});
 assert.equal((await h.get(a)).status,'concluded');assert.equal((await h.get(b)).status,'inProgress');
 await h.execute('guest','checkIn',{dateId,requestId:'guest-second',location:gps});
 assert.equal((await h.get(b)).items.length,2);
 assert.equal((await h.execute('host','dashboard',{})).past[0].token,a);
 h.at(T+4*H+7*86400000);
 await assert.rejects(h.get(a),{code:'not-found'});
 await assert.rejects(h.get(a,'history'),{code:'not-found'});
 await assert.rejects(h.get(a,'photo',{person:0,index:0}),{code:'not-found'});
 await h.share.removeExpiredPins();
 assert.deepEqual(await h.db.list('safetyLinks'),[]);
 assert.equal((await h.execute('host','status',{dateId})).hasLink,true);
 assert.equal((await h.execute('host','status',{dateId})).token,null);
});
test('active card opens exactly thirty minutes early; GPS and optional photos stay with separate links',async()=>{
 const h=await safetyFixture(),dateId=await h.createConfirmed(),host=await h.execute('host','create',{dateId}),guest=await h.execute('guest','create',{dateId});
 const start=T+4*H,lead=30*60000;
 const gps=()=>({latitude:3.14,longitude:101.67,accuracy:8,capturedAt:h.clock()});
 const photo={type:'image/jpeg',data:Buffer.from([255,216,255,1,2,3,255,217]).toString('base64')};
 h.at(start-lead-1);
 assert.equal(await h.execute('host','active',{}),null);
 await assert.rejects(h.execute('host','checkIn',{dateId,requestId:'tooearly',location:gps()}),{code:'failed-precondition'});
 h.at(start-lead);
 for(const user of ['host','guest']){
  const a=await h.execute(user,'active',{});assert.equal(a.dateId,dateId);assert.equal(a.canCheckIn,true);assert.equal(a.canConclude,false);
  assert.equal(a.participant.displayName,user==='host'?'guest':'host');
 }
 await assert.rejects(h.execute('guest2','status',{dateId}),{code:'not-found'});
 await assert.rejects(h.execute('host','conclude',{dateId}),{code:'failed-precondition'});
 await assert.rejects(h.execute('host','checkIn',{dateId,requestId:'bad',location:null}),{code:'invalid-argument'});
 await assert.rejects(h.execute('host','checkIn',{dateId,requestId:'bad',location:{...gps(),capturedAt:h.clock()-300001}}),{code:'invalid-argument'});
 await assert.rejects(h.execute('host','checkIn',{dateId,requestId:'bad',location:gps(),photo:{type:'image/png',data:photo.data}}),{code:'invalid-argument'});
 await h.execute('host','checkIn',{dateId,requestId:'early',location:gps(),photo});
 await h.execute('host','checkIn',{dateId,requestId:'early',location:gps(),photo});
 const page=await h.get(host.token);assert.equal(page.items.length,1);assert.equal(page.items[0].photoKey,'early');
 assert.deepEqual(await h.get(host.token,'checkInPhoto',{photoKey:'early'}),photo);
 await assert.rejects(h.get(guest.token,'checkInPhoto',{photoKey:'early'}),{code:'not-found'});
 assert.equal((await h.execute('host','ownerHistory',{dateId})).items.length,1);
 h.at(start+H);
 await h.execute('host','checkIn',{dateId,requestId:'later',location:gps()});
 h.at(start+H+1);
 const finished=await h.execute('host','conclude',{dateId,photo});
 assert.equal(finished.expiresAt,start+H+1+7*86400000);
 assert.equal((await h.execute('host','conclude',{dateId,photo})).expiresAt,finished.expiresAt);
 assert.equal(await h.execute('host','active',{}),null);
 assert.equal((await h.execute('guest','active',{})).dateId,dateId);
 const p=await h.get(host.token);assert.equal(p.items[0].kind,'conclusion');assert.equal(p.items[0].position,null);assert.equal(p.items.length,3);
 assert.deepEqual(await h.get(host.token,'checkInPhoto',{photoKey:'conclusion'}),photo);
 h.at(start+7*86400000);await assert.rejects(h.get(guest.token),{code:'not-found'});assert.equal((await h.get(host.token)).expiresAt,finished.expiresAt);
 await h.share.removeExpiredPins();
 h.at(finished.expiresAt);await assert.rejects(h.get(host.token,'checkInPhoto',{photoKey:'conclusion'}),{code:'not-found'});
 await h.share.removeExpiredPins();
 const {hash}=require('../utils/security/share_token');const path='safetyDates/'+hash('host|'+dateId);
 assert.deepEqual(await h.db.list(path+'/checkInPhotos'),[]);
 assert.deepEqual(await h.db.list(path+'/checkIns'),[]);
});
test('a legacy link retains the original disclosed deadline after conclusion',async()=>{
 const h=await safetyFixture(),dateId=await h.createConfirmed(),item=await h.execute('host','create',{dateId});
 const {hash}=require('../utils/security/share_token');const path='safetyDates/'+hash('host|'+dateId);
 await h.db.atomic(async t=>{const {expiryVersion,...old}=await t.get(path);t.set(path,old);});
 h.at(T+5*H);const done=await h.execute('host','conclude',{dateId});assert.equal(done.expiresAt,item.expiresAt);
 h.at(item.expiresAt);await assert.rejects(h.get(item.token),{code:'not-found'});
});
test('cancelled links remain readable and reject new check-ins; next date replaces dashboard without false conclusion',async()=>{
 const h=await safetyFixture(),d=await h.createConfirmed('host','guest',4),a=(await h.execute('host','create',{dateId:d})).token;
 await h.run('cancelDate','host',d);
 assert.equal((await h.get(a)).status,'cancelled');
 await assert.rejects(h.execute('guest','create',{dateId:d}),{code:'failed-precondition'});
 await assert.rejects(h.execute('host','checkIn',{dateId:d,requestId:'late'}),{code:'failed-precondition'});
 const old=await h.createConfirmed('host','guest',6),oldLink=(await h.execute('host','create',{dateId:old})).token;
 const next=await h.createConfirmed('host','guest2',9);
 h.at(T+8*H);assert.equal((await h.execute('host','dashboard',{})).active.dateId,old);
 h.at(T+9*H);
 const list=await h.execute('host','dashboard',{});
 assert.equal(list.active.dateId,next);assert.equal(list.past[0].token,oldLink);
 assert.equal((await h.get(oldLink)).status,'inProgress');
 await assert.rejects(h.execute('host','checkIn',{dateId:old,requestId:'old'}),{code:'failed-precondition'});
});

test('Favorites are private, authorized through a profile, and removed when blocking a confirmed date',async()=>{
 const h=await setup(),d=await h.create(),context={dateId:d};
 const {feature,favoritePath}=require('../features/accounts/profile_management/profile_connections');
 const store=h.db,clock=h.clock;
 const ops=feature({store,clock,discovery:h.discovery,media:{read:async()=>({type:'image/png',data:'fixture'})}});
 const use=(uid,name,x={})=>{
   const op=ops['profileConnections.'+name];return op.run(op.parse(x),{uid});
 };
 const saved={targetUid:'host'};
 await assert.rejects(use('guest','getFavorite',saved),{code:'not-found'});
 await assert.rejects(use('guest','setFavorite',{...saved,favorite:true}),{code:'not-found'});
 assert.equal((await use('guest','status',context)).favorite,false);
 await use('guest','setFavorite',{...context,favorite:true});
 assert.equal((await use('guest','status',context)).favorite,true);
 assert.equal((await use('guest','getFavorite',saved)).displayName,'host');
 const favorite=await use('guest','getFavorite',saved);assert.equal(favorite.age,36);assert.equal(favorite.birthYear,undefined);assert.equal(favorite.fullName,undefined);
 assert.equal((await use('guest','favoritePhoto',{...saved,index:0})).type,'image/png');
 assert.deepEqual((await use('guest2','listFavorites')).items,[]);
 await use('guest','setFavorite',{...saved,favorite:false});
 assert.deepEqual((await use('guest','listFavorites')).items,[]);
 await use('guest','setFavorite',{...context,favorite:true});
 await h.run('applyForDate','guest',d);
 await use('host','setFavorite',{dateId:d,guestId:'guest',favorite:true});
 await h.run('acceptApplicant','host',d,{guestId:'guest'});
 await h.run('confirmDate','guest',d);
 await h.safety.blockUser('host',{targetUid:'guest',confirmed:true});
 assert.deepEqual((await use('guest','listFavorites')).items,[]);
 await assert.rejects(use('guest','favoritePhoto',{...saved,index:0}),{code:'not-found'});
 assert.equal(await h.db.get(favoritePath('host','guest')),null);
 assert.equal((await use('host','listBlocked')).items[0].displayName,'guest');
 assert.deepEqual((await use('guest','listBlocked')).items,[]);
 assert.equal((await h.db.get(P.datePath(d))).cancelledBy,'host');
 assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).state,'cancelled');
 await h.safety.unblockUser('host',{targetUid:'guest'});
 assert.deepEqual((await use('host','listFavorites')).items,[]);
 assert.equal((await h.db.get(P.datePath(d))).state,'cancelled');
});
test('city list uses profile country, dating preference and blocking',async()=>{
 const h=await setup(),d=await h.create('host');await h.create('host2');
 await h.a.updateMyProfile('guest',{profile:{name:'Guest',gender:'Woman',country:'MY',city:'KL',datingPreference:'Men',photos:PHOTOS}});
 const r=await h.discovery.listDiscoverableDates('guest',{country:'SG',city:''});assert.deepEqual(r.cities,['KL']);assert.deepEqual(r.dates,[]);
 assert.deepEqual((await h.browse('guest',{country:'SG'})).dates.map(x=>x.dateId),[d]);
 await h.safety.blockUser('guest',{targetUid:'host',confirmed:true});
 assert.deepEqual((await h.discovery.listDiscoverableDates('guest',{country:'MY',city:''})).cities,[]);
});
test('single name preserves legacy private name and reorders photo IDs',async()=>{
 const h=await setup(),before=(await h.a.getMyOnboarding('host')).draft,reordered=[PHOTOS[2],PHOTOS[0],PHOTOS[1]];
 await h.a.updateMyProfile('host',{profile:{name:'New name',gender:'Man',country:'MY',city:'KL',photos:reordered}});
 const after=(await h.a.getMyOnboarding('host')).draft;assert.equal(after.fullName,before.fullName);assert.equal(after.displayName,'New name');assert.deepEqual(after.photos,reordered);assert.equal((await h.db.get(Accounts.profiles('host'))).fullName,undefined);
 await h.a.initializeAccount('nameonly',{birthYear:1990});await h.a.saveProfileDraft('nameonly',{profile:{name:'One name',gender:'Man',country:'MY',city:'KL',photos:[PHOTOS[0]]}});assert.equal((await h.a.completeProfile('nameonly')).complete,true);
});
test('only favorites may be invited and blocking is enforced',async()=>{
 const h=await setup(),d=await h.create(),{favoritePath}=require('../features/accounts/profile_management/profile_connections');
 await assert.rejects(h.run('inviteToDate','host',d,{guestId:'guest'}),{code:'permission-denied'});
 await h.db.atomic(t=>t.set(favoritePath('host','guest'),{at:h.clock()}));await h.run('inviteToDate','host',d,{guestId:'guest'});assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).status,'invited');
 await assert.rejects(h.run('inviteToDate','host',d,{guestId:'guest'}),{code:'failed-precondition'});
 await h.db.atomic(t=>t.set(favoritePath('host','guest2'),{at:h.clock()}));await h.safety.blockUser('guest2',{targetUid:'host',confirmed:true});await assert.rejects(h.run('inviteToDate','host',d,{guestId:'guest2'}),{code:'permission-denied'});
});
test('cancelling pending participation preserves other applications and refunds accepted host token',async()=>{
 const h=await setup(),d=await h.create();await h.run('applyForDate','guest',d);await h.run('applyForDate','guest2',d);await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('cancelDate','guest',d);assert.equal(await h.bal('host'),3);assert.equal((await h.dates.getMyRelatedDate('guest',{dateId:d})).status,'withdrawn');assert.equal((await h.dates.getMyRelatedDate('guest2',{dateId:d})).status,'applied');await h.run('acceptApplicant','host',d,{guestId:'guest2'});await h.run('confirmDate','guest2',d);assert.equal((await h.dates.getMyRelatedDate('guest2',{dateId:d})).state,'confirmed');
});
test('action badge remains after reading notifications and clears after action',async()=>{
 const h=await setup(),d=await h.create(),n=require('../features/notifications/notifications_module').feature(h.db,h.clock);await h.run('applyForDate','guest',d);assert.equal((await n.countUnreadNotifications('host')).attentionCount,1);await n.markAllNotificationsRead('host');assert.deepEqual(await n.countUnreadNotifications('host'),{count:0,attentionCount:1});await h.run('acceptApplicant','host',d,{guestId:'guest'});assert.equal((await n.countUnreadNotifications('host')).attentionCount,0);await n.markAllNotificationsRead('guest');assert.equal((await n.countUnreadNotifications('guest')).attentionCount,1);await h.run('confirmDate','guest',d);assert.equal((await n.countUnreadNotifications('guest')).attentionCount,0);assert.equal((await h.dates.listMyInteractions('guest',{summary:true})).dates[0].venue,undefined);
});
test('private thread persists status with no note; only confirmed pair can post once',async()=>{
 const h=await setup(),d=await h.create();await h.run('applyForDate','guest',d);await h.run('applyForDate','guest2',d);await h.run('acceptApplicant','host',d,{guestId:'guest'});await h.run('confirmDate','guest',d);h.at(T+4*H);await h.events.advanceDueDate(d);
 const thread=await h.chat.listDateMessages('guest',{dateId:d,guestId:'guest'});assert.deepEqual(new Set(thread.messages.map(m=>m.type)),new Set(['apply','accept','confirm','completed']));assert.equal(thread.people.length,2);assert.equal(thread.canPost,true);await assert.rejects(h.chat.listDateMessages('guest2',{dateId:d,guestId:'guest'}),{code:'not-found'});assert.equal((await h.chat.listDateMessages('guest2',{dateId:d,guestId:'guest2'})).canPost,false);await h.chat.postCompletedDateEntry('guest',{dateId:d,guestId:'guest',text:'Thank you'});assert.equal((await h.chat.listDateMessages('guest',{dateId:d,guestId:'guest'})).canPost,false);assert.equal((await h.chat.listDateMessages('host',{dateId:d,guestId:'guest'})).canPost,true);
});

test('calendar age is derived at Malaysia year boundaries, without using private full date',()=>{
 const a={birthYear:1990,status:'active'};
 assert.equal(Accounts.calendarAge(a,Date.parse('2026-12-31T15:59:59Z')),36);
 assert.equal(Accounts.calendarAge(a,Date.parse('2026-12-31T16:00:00Z')),37);
 assert.equal(Accounts.calendarAge({birthYear:2015,status:'active'},T),null);
 assert.equal(Accounts.calendarAge({birthYear:1990,status:'deleted'},T),null);
});

test('date-first Discovery filters age and multiple prestige levels without broadening eligibility',async()=>{
 const h=await setup(),a=await h.create('host',4,{prestige:'$'}),b=await h.create('host2',6,{prestige:'$$$'});
 await h.user('host3',{gender:'Man'},1971);const c=await h.create('host3',8,{prestige:'$$'});
 const rows=await h.browse('guest',{ageRange:'35-44',prestiges:['$','$$$']});
 assert.deepEqual(rows.dates.map(x=>x.dateId),[a,b]);
 assert.deepEqual((await h.browse('guest',{ageRange:'55+',prestiges:['$$']})).dates.map(x=>x.dateId),[c]);
 assert.deepEqual((await h.browse('guest',{ageRanges:['35-44','55+'],prestiges:['$','$$']})).dates.map(x=>x.dateId),[a,c]);
 assert.deepEqual((await h.browse('guest',{ageRanges:[]})).dates.map(x=>x.dateId),[a,b,c]);
 await assert.rejects(h.browse('guest',{ageRanges:['35-44','35-44']}),{code:'invalid-argument'});
 await assert.rejects(h.browse('guest',{ageRanges:['bad']}),{code:'invalid-argument'});
 assert.deepEqual((await h.browse('guest',{prestige:'$$$'})).dates.map(x=>x.dateId),[b]);
 await assert.rejects(h.browse('guest',{ageRange:'18-999'}),{code:'invalid-argument'});
 await assert.rejects(h.browse('guest',{prestiges:['$$$','bad']}),{code:'invalid-argument'});
 await h.safety.blockUser('guest',{targetUid:'host',confirmed:true});
 assert.deepEqual((await h.browse('guest',{ageRange:'35-44',prestiges:['$','$$$']})).dates.map(x=>x.dateId),[b]);
});
test('date cover is private, atomic on create/replace/remove, and editable only before start',async()=>{
 const h=await setup(),sharp=require('sharp'),C=require('../features/dating/date_objects/application/date_cover');
 const jpeg=async color=>({type:'image/jpeg',data:(await sharp({create:{width:80,height:60,channels:3,background:color}}).jpeg().withMetadata().toBuffer()).toString('base64')});
 const first=await jpeg('#903041'),replacement=await jpeg('#d2a777');
 const startsAt=T+4*H,localTime=new Date(startsAt+8*H).toISOString().slice(0,16);
 const payload={requestId:'date-cover-create',date:{startsAt,localTime,timeZone:'Asia/Kuala_Lumpur',city:'KL',country:'MY',area:'Centre',placeId:'test',dateType:'Meal',whoPays:'Split',openTo:'Both',prestige:'$'},coverPhoto:first};
 const {dateId}=await h.dates.createDate('host',payload);
 const ops=C.feature({store:h.db,clock:h.clock,discovery:h.discovery});
 const get=uid=>ops['dateCover.get'].run({dateId},{uid});
 const update=(uid,photo)=>ops['dateCover.update'].run({dateId,photo},{uid});
 assert.equal((await h.dates.createDate('host',payload)).dateId,dateId);
 const [card]=(await h.browse()).dates;assert.equal(card.hasCoverPhoto,true);assert.equal(card.data,undefined);
 const data=await get('guest');assert.equal(data.type,'image/jpeg');assert.equal((await sharp(Buffer.from(data.data,'base64')).metadata()).exif,undefined);
 await assert.rejects(update('guest',replacement),{code:'not-found'});
 await assert.rejects(update('host',{type:'image/jpeg',data:'bad'}),{code:'invalid-argument'});
 assert.deepEqual(await get('guest'),data);
 await h.run('applyForDate','guest',dateId);await h.run('acceptApplicant','host',dateId,{guestId:'guest'});
 await assert.rejects(get('guest2'),{code:'not-found'});
 await h.run('confirmDate','guest',dateId);assert.equal((await h.dates.getMyDate('host',{dateId})).photoEditable,true);
 await update('host',replacement);assert.notEqual((await get('guest')).data,data.data);
 await update('host',null);await assert.rejects(get('guest'),{code:'not-found'});
 assert.equal((await h.dates.getMyDate('host',{dateId})).hasCoverPhoto,false);
 await update('host',first);
 h.at(startsAt);await assert.rejects(update('host',null),{code:'failed-precondition'});
 assert.equal((await h.dates.getMyDate('host',{dateId})).photoEditable,false);
 await h.safety.blockUser('guest',{targetUid:'host',confirmed:true});
 await assert.rejects(get('guest'),{code:'not-found'});
 await h.safety.deleteMyAccount('host',{confirmed:true},{authAt:h.clock()});
 assert.equal(await h.db.get(C.coverPath(dateId)),null);
});
