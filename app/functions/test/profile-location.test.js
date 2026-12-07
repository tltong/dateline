'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const G=require('../utils/location/reverse_geocode');
const L=require('../features/accounts/profile_management/profile_location');
const component=(type,long_name,short_name=long_name)=>({types:[type],short_name,long_name});
const point={latitude:3.139045,longitude:101.686854};
test('reverse geocoder sends rounded coordinates and returns city and country only',async()=>{
 const lookup=G.createReverseGeocoder({key:()=>'test',fetcher:async url=>{
  assert.equal(url.searchParams.get('latlng'),'3.139,101.687');
  return {ok:true,json:async()=>({status:'OK',results:[{formatted_address:'Private street',address_components:[
   component('country','Malaysia','MY'),component('locality','Kuala Lumpur')
  ]}]})};
 }});
 assert.deepEqual(await lookup(point),{city:'Kuala Lumpur',country:'MY'});
 assert.deepEqual(G.cityAndCountry([{address_components:[component('country','Singapore','SG')]}]),{city:'Singapore',country:'SG'});
 await assert.rejects(lookup({latitude:91,longitude:0}),{code:'invalid-argument'});
});
test('provider denial does not leak key or coordinates',async()=>{
 const lookup=G.createReverseGeocoder({key:()=>'test-secret',fetcher:async()=>{throw Error('test-secret 3.139');}});
 await assert.rejects(lookup(point),{code:'unavailable',message:'Location lookup is unavailable. Enter your city and country manually.'});
});
test('profile access precedes lookup, blocks unsupported countries and limits queries without storing coordinates',async()=>{
 const records=new Map([['accounts/eligible',{status:'active',birthYear:1990}]]);
 const store={atomic:f=>f({get:async k=>records.get(k),set:(k,v)=>records.set(k,v)})};
 let calls=0;
 const {suggestProfileLocation:suggest}=L.feature(store,async p=>{
  assert.deepEqual(p,{latitude:3.139,longitude:101.687});
  return ++calls===1?{country:'TH',city:'Hat Yai'}:{country:'MY',city:'Kuala Lumpur'};
 },()=>Date.UTC(2026,11,7));
 await assert.rejects(suggest('no-account',point),{code:'permission-denied'});
 assert.equal(calls,0);
 assert.deepEqual(await suggest('eligible',point),{status:'unsupported'});
 for(let i=1;i<10;i++)assert.deepEqual(await suggest('eligible',point),{status:'found',city:'Kuala Lumpur',country:'MY'});
 await assert.rejects(suggest('eligible',point),{code:'resource-exhausted'});
 assert.deepEqual(Object.keys(records.get('profileLocationUsage/eligible')).sort(),['count','day']);
});
