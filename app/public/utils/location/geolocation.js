// Read one fix only. Persistence and sharing live in the calling feature.
export async function currentPosition({provider=globalThis.navigator?.geolocation,highAccuracy=true,
 timeout=8000,maxAge=0,now=Date.now}={}){
 if(!provider)throw new Error('Location is not available in this browser.');
 const {coords,timestamp}=await new Promise((resolve,reject)=>provider.getCurrentPosition(resolve,reject,{
  enableHighAccuracy:highAccuracy,timeout,maximumAge:maxAge
 }));
 const {latitude,longitude,accuracy}=coords;
 if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||
  !Number.isFinite(accuracy)||accuracy<0)throw new Error('Location is unavailable.');
 const capturedAt=Number.isSafeInteger(timestamp)&&timestamp>0?timestamp:now();
 return {latitude,longitude,accuracy,capturedAt};
}
