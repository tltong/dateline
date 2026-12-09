'use strict';
const {need,str}=require('../../shared/errors');
const base='https://places.googleapis.com/v1/';
function createPlacesClient({key=()=>process.env.PLACES_API_KEY,fetcher=fetch}={}){
 async function request(path,method,mask,data){
   const apiKey=key();
   need(apiKey,'failed-precondition','Configure a server-side Google Places key.');
   const res=await fetcher(base+path,{method,signal:AbortSignal.timeout(7000),
     headers:{'content-type':'application/json','x-goog-api-key':apiKey,'x-goog-fieldmask':mask},
     ...(data?{body:JSON.stringify(data)}:{})});
   need(res.ok,'unavailable','Google Maps lookup is temporarily unavailable.');
   return res.json();
 }
 return {
   details:(placeId,mask,sessionToken)=>request('places/'+encodeURIComponent(str(placeId,300))+
      (sessionToken?'?sessionToken='+encodeURIComponent(str(sessionToken,64)):''),'GET',mask),
   autocomplete:(input,mask)=>request('places:autocomplete','POST',mask,input)
 };
}
module.exports={createPlacesClient};
