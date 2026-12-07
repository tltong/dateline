'use strict';
const {accounts,requireEligible}=require('../onboarding/onboarding_module');
const {id,need}=require('../../../shared/errors');
const {coordinates}=require('../../../utils/location/reverse_geocode');
function feature(store,lookup,clock){
 return {async suggestProfileLocation(uid,input){
  const point=coordinates(input);
  await store.atomic(async t=>{
   const now=clock(),day=Math.floor(now/86400000);
   requireEligible(await t.get(accounts(uid)),now);
   const quota='profileLocationUsage/'+id(uid);
   const last=await t.get(quota),count=last?.day===day?last.count:0;
   need(count<10,'resource-exhausted','Location lookup limit reached. Enter your city and country manually.');
   t.set(quota,{day,count:count+1});
  });
  const location=await lookup(point);
  if(!location)return {status:'not-found'};
  if(!['MY','SG'].includes(location.country))return {status:'unsupported'};
  return location.city?{status:'found',city:location.city,country:location.country}:{status:'not-found'};
 }};
}
module.exports={feature};
