'use strict';
const {need}=require('../../../../shared/errors');
const AREA_TYPES=['neighborhood','sublocality_level_1','sublocality_level_2','sublocality','administrative_area_level_3'];
const NARROW=['route','street_address','street_number','premise','subpremise','point_of_interest','establishment','postal_code','plus_code','shopping_mall'];
const TOO_WIDE=['locality','postal_town','country','administrative_area_level_1','administrative_area_level_2'];
const key=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const component=(place,t)=>place.addressComponents?.find(c=>c.types?.includes(t));
const name=(place,t)=>component(place,t)?.longText??'';
const cityOf=(place,country)=>name(place,'locality')||name(place,'postal_town')||(country==='SG'?'Singapore':name(place,'administrative_area_level_2'));
const allowed=t=>t?.some(x=>AREA_TYPES.includes(x))&&!t.some(x=>NARROW.includes(x)||TOO_WIDE.includes(x));
const sensible=(label,place,city)=>typeof label==='string'&&label.trim().length<=100&&!!key(label)&&
 ![city,place.displayName?.text,...(place.addressComponents??[]).filter(c=>c.types?.some(t=>NARROW.includes(t)||TOO_WIDE.includes(t))).map(c=>c.longText)].some(n=>key(n)===key(label))&&
 !/\b(?:shopping mall|mall|plaza|tower|hotel|terminal|jalan|lorong|persiaran|lebuh|street|avenue|road)\b/i.test(label);
function suggestedArea(place,country){
 const city=cityOf(place,country);
 for(const type of AREA_TYPES){
   const c=(place.addressComponents??[]).find(c=>c.types?.includes(type)&&allowed(c.types)&&sensible(c.longText,place,city));
   if(c)return c.longText;
 }
 return '';
}
function areaResult(area,country){
 const label=area.displayName?.text??'';
 // The area's own component often has the same name as the result; only use
 // broader components and type tags here to reject cities and named premises.
 need(allowed(area.types)&&(!area.primaryType||AREA_TYPES.includes(area.primaryType))&&
   sensible(label,{addressComponents:area.addressComponents},cityOf(area,country)),
   'invalid-argument','Choose a neighbourhood or district, not a city, street, mall or venue.');
 return {label,city:cityOf(area,country)};
}
function distanceKm(a,b){
 if(![a?.latitude,a?.longitude,b?.latitude,b?.longitude].every(Number.isFinite))return Infinity;
 const rad=x=>x*Math.PI/180,dlat=rad(b.latitude-a.latitude),dlon=rad(b.longitude-a.longitude);
 const h=Math.sin(dlat/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(dlon/2)**2;
 return 12742*Math.asin(Math.sqrt(Math.min(1,h)));
}
function resolveArea({venue,candidate,country,area,manualArea=false}){
 let expected=suggestedArea(venue,country),city=cityOf(venue,country);
 if(candidate){
   const result=areaResult(candidate,country);
   need(candidate.id!==venue.id&&name(candidate,'country')&&component(candidate,'country')?.shortText===country&&
     distanceKm(venue.location,candidate.location)<=8&&(!city||!result.city||key(city)===key(result.city)),
     'invalid-argument','Choose a neighbourhood near the venue in the same city.');
   expected=result.label;city||=result.city;
   need(sensible(expected,venue,city),'invalid-argument','Choose a broad area that does not identify the venue.');
 }
 if(manualArea){
   const {revealsVenue}=require('../../date_objects/domain/location_privacy');
   need(city&&sensible(area,venue,city)&&/^[\p{L}\p{M}\p{N} .,'’()&-]+$/u.test(area)&&!revealsVenue(area,venueTerms(venue)), 'invalid-argument','Choose a broad neighbourhood, not the venue, street or address.');
   return {area,city};
 }
 need(city&&expected&&area.normalize('NFC').toLowerCase().replace(/\s+/g,' ')===expected.trim().normalize('NFC').toLowerCase().replace(/\s+/g,' '),'invalid-argument','Review and enter the neighbourhood shown in the Google Maps suggestions.');
 return {area,city};
}
function venueTerms(place){
 return [place.displayName?.text,place.formattedAddress,
   ...(place.addressComponents??[]).filter(c=>c.types?.some(t=>['route','premise','subpremise','point_of_interest','establishment'].includes(t))).map(c=>c.longText)];
}
module.exports={AREA_TYPES,component,cityOf,suggestedArea,areaResult,resolveArea,venueTerms};
