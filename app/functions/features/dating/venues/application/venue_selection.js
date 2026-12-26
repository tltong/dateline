'use strict';
const {need,str}=require('../../../../shared/errors');
const {accounts,profiles,requireComplete}=require('../../../accounts/onboarding/onboarding_module');
const {createPlacesClient}=require('../../../../utils/location/google_places');
const {AREA_TYPES,component,cityOf,suggestedArea,areaResult,resolveArea,venueTerms}=require('./discovery_area');
const zone={MY:'Asia/Kuala_Lumpur',SG:'Asia/Singapore'};
const cc=country=>({types:['country'],shortText:country,longText:country==='MY'?'Malaysia':'Singapore'});
const fixtureVenue={id:'demo-kuala-lumpur-cafe',displayName:{text:'Demo Café (fictional)'},formattedAddress:'123 Demo Lane',
 addressComponents:[cc('MY'),{types:['locality'],longText:'Kuala Lumpur'},{types:['neighborhood'],longText:'Bukit Bintang'}]};
const venueMask='id,displayName,formattedAddress,addressComponents';
const areaMask='id,displayName,types,primaryType,addressComponents,location';
function feature(store,clock,client=createPlacesClient()){
 const fixture=()=>process.env.FUNCTIONS_EMULATOR==='true'&&/^demo-/.test(process.env.GCLOUD_PROJECT??'');
 async function profileCountry(u){
   requireComplete(await store.get(accounts(u)),clock());
   const country=(await store.get(profiles(u)))?.country;
   need(['MY','SG'].includes(country),'failed-precondition','Set your profile country first.');
   return country;
 }
 async function details(placeId,country,mask,sessionToken){
   str(placeId,300);
   const p=fixture()&&placeId===fixtureVenue.id?fixtureVenue:await client.details(placeId,mask,sessionToken);
   need(p.id===placeId&&component(p,'country')?.shortText===country,'invalid-argument','Choose a place in your profile country.');
   return p;
 }
 return {
   searchVenues:async(u,{input,sessionToken,kind})=>{
     const country=await profileCountry(u),q=str(input,150);
     need(kind===undefined||kind==='area','invalid-argument','Unknown place search.');
     if(q.length<3)return [];
     if(fixture())return kind==='area'?[]:[{placeId:fixtureVenue.id,label:fixtureVenue.displayName.text}];
     const mask='suggestions.placePrediction.placeId,suggestions.placePrediction.text.text';
     const data=await client.autocomplete({input:q,includedRegionCodes:[country.toLowerCase()],sessionToken:str(sessionToken,64),
       ...(kind==='area'?{includedPrimaryTypes:AREA_TYPES}:{})},mask);
     return (data.suggestions??[]).flatMap(s=>s.placePrediction?[{placeId:s.placePrediction.placeId,label:s.placePrediction.text.text}]:[]);
   },
   getVenueDetails:async(u,{placeId,sessionToken,kind})=>{
     const country=await profileCountry(u);
     need(kind===undefined||kind==='area','invalid-argument','Unknown place lookup.');
     const p=await details(placeId,country,kind==='area'?areaMask:venueMask,sessionToken);
     if(kind==='area')return {placeId,...areaResult(p,country)};
     return {placeId,venue:p.displayName?.text??'',address:p.formattedAddress??'',city:cityOf(p,country),suggestedArea:suggestedArea(p,country),country,timeZone:zone[country]};
   },
   resolveVenueForDate:async(u,{placeId,area,areaPlaceId,manualArea})=>{
     const country=await profileCountry(u);
     const venue=await details(placeId,country,venueMask+(areaPlaceId?',location':''));
     const candidate=areaPlaceId?await details(areaPlaceId,country,areaMask):null;
     return {placeId,country,timeZone:zone[country],...resolveArea({venue,candidate,country,area,manualArea:manualArea===true}),venueTerms:venueTerms(venue)};
   },
   // The date feature authorizes this lookup before calling it.
   venueForGuest:async placeId=>{
     const d=fixture()&&placeId===fixtureVenue.id?fixtureVenue:await client.details(placeId,'displayName,formattedAddress');
     return {venue:d.displayName?.text??'',address:d.formattedAddress??''};
   }
 };
}
module.exports={feature};
