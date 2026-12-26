'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {suggestedArea,resolveArea,AREA_TYPES}=require('../features/dating/venues/application/discovery_area');
const {feature}=require('../features/dating/venues/venues_module');
const c=(type,longText,shortText=longText)=>({types:[type,'political'],longText,shortText});
const kl=c('locality','Kuala Lumpur'),my=c('country','Malaysia','MY'),sg=c('country','Singapore','SG');
const point=(latitude,longitude)=>({latitude,longitude});
const venue={id:'cafe',displayName:{text:'Secret Coffee'},formattedAddress:'12 Jalan Example',location:point(3.149,101.711),
 addressComponents:[my,kl,c('premise','Example Plaza'),c('route','Jalan Example'),c('neighborhood','Bukit Bintang')]};
const candidate={id:'area',types:['neighborhood','political'],displayName:{text:'Imbi'},location:point(3.143,101.711),addressComponents:[my,kl]};
test('structured venue data yields a district for a mall or a shop lot without another request',async()=>{
 const store={get:async path=>path.startsWith('accounts/')?{complete:true,status:'active',birthYear:1990}:{country:'MY'}};
 const calls=[],places=feature(store,()=>new Date('2026-12-09').valueOf(),{details:async(p,m)=>{calls.push([p,m]);return venue;}});
 assert.equal((await places.getVenueDetails('host',{placeId:'cafe'})).suggestedArea,'Bukit Bintang');
 const saved=await places.resolveVenueForDate('host',{placeId:'cafe',area:'Bukit Bintang'});
 assert.equal(saved.area,'Bukit Bintang');assert.equal(saved.city,'Kuala Lumpur');assert.equal(calls.length,2);
 assert.ok(calls.every(([,mask])=>!mask.includes('location')));
 assert.equal(suggestedArea({...venue,displayName:{text:'Example Plaza'}},'MY'),'Bukit Bintang');
 assert.equal(suggestedArea({...venue,addressComponents:[sg,c('sublocality_level_1','Queenstown')]},'SG'),'Queenstown');
});
test('malformed, city-wide, and unapproved area text fails closed',()=>{
 for(const value of ['Kuala Lumpur','Secret Coffee','Example Plaza','Jalan Example','Bukit Bintang !!!',''])
   assert.throws(()=>resolveArea({venue,country:'MY',area:value}),{code:'invalid-argument'});
 assert.equal(suggestedArea({...venue,addressComponents:[my,kl,c('neighborhood','Example Plaza'),c('neighborhood','Kuala Lumpur')]},'MY'),'');
});
test('manual fallback must be a nearby regional Google result, not a venue or different city',()=>{
 const v={...venue,addressComponents:[my,kl]};
 assert.deepEqual(resolveArea({venue:v,candidate,country:'MY',area:'Imbi'}),{area:'Imbi',city:'Kuala Lumpur'});
 for(const a of [{...candidate,primaryType:'restaurant'},{...candidate,types:['locality']},
  {...candidate,location:point(2,101.711)},{...candidate,addressComponents:[sg,kl]},{...candidate,id:'cafe'},
  {...candidate,addressComponents:[my,c('locality','Petaling Jaya')]}])
   assert.throws(()=>resolveArea({venue:v,candidate:a,country:'MY',area:'Imbi'}),{code:'invalid-argument'});
 assert.throws(()=>resolveArea({venue:v,country:'MY',area:'Kuala Lumpur'}),{code:'invalid-argument'});
});
test('fallback autocomplete is restricted to area types and host country',async()=>{
 const s={get:async path=>path.startsWith('accounts/')?{complete:true,status:'active',birthYear:1990}:{country:'SG'}};
 const p=feature(s,()=>new Date('2026-12-09').valueOf(),{autocomplete:async x=>{
  assert.deepEqual(x.includedPrimaryTypes,AREA_TYPES);assert.deepEqual(x.includedRegionCodes,['sg']);return {suggestions:[]};
 }});
 assert.deepEqual(await p.searchVenues('host',{input:'Queenstown',sessionToken:'sample',kind:'area'}),[]);
});
test('manual broad area allowed but exact venue, city and address denied',()=>{
 assert.deepEqual(resolveArea({venue,country:'MY',area:'Imbi',manualArea:true}),{area:'Imbi',city:'Kuala Lumpur'});
 assert.deepEqual(resolveArea({venue:{...venue,addressComponents:[my,kl]},country:'MY',area:'Imbi',manualArea:true}),{area:'Imbi',city:'Kuala Lumpur'});
 for(const area of ['Kuala Lumpur','Secret Coffee','Example Plaza','12 Jalan Example','https://example.com',''])assert.throws(()=>resolveArea({venue,country:'MY',area,manualArea:true}),{code:'invalid-argument'});
});
