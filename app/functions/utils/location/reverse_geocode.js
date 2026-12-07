'use strict';
const {need}=require('../../shared/errors');
function coordinates({latitude,longitude}){
 need(Number.isFinite(latitude)&&Math.abs(latitude)<=90&&Number.isFinite(longitude)&&Math.abs(longitude)<=180,
  'invalid-argument','Invalid location coordinates.');
 return {latitude:Number(latitude.toFixed(3)),longitude:Number(longitude.toFixed(3))};
}
function cityAndCountry(results){
 const components=results.flatMap(r=>r.address_components??[]);
 const component=type=>components.find(c=>Array.isArray(c.types)&&c.types.includes(type));
 const country=component('country')?.short_name;
 if(!/^[A-Z]{2}$/.test(country??''))return null;
 const city=country==='SG'?'Singapore':(component('locality')??component('postal_town'))?.long_name;
 return {country,city:typeof city==='string'?city.trim().slice(0,120):''};
}
function createReverseGeocoder({fetcher=globalThis.fetch,key=()=>process.env.GEOCODING_API_KEY}={}){
 return async input=>{
  const {latitude,longitude}=coordinates(input);
  const apiKey=key();
  need(apiKey,'unavailable','Location lookup is unavailable. Enter your city and country manually.');
  const url=new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.search=new URLSearchParams({latlng:latitude+','+longitude,language:'en',key:apiKey});
  let response,body;
  try {
   response=await fetcher(url,{signal:AbortSignal.timeout(8000)});
   if(response.ok)body=await response.json();
  } catch {
   // Do not propagate provider errors, URLs or request coordinates to application logs.
  }
  if(body?.status==='ZERO_RESULTS')return null;
  need(body?.status==='OK'&&Array.isArray(body.results),'unavailable','Location lookup is unavailable. Enter your city and country manually.');
  return cityAndCountry(body.results);
 };
}
module.exports={createReverseGeocoder,coordinates,cityAndCountry};
