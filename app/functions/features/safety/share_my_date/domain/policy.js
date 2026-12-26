'use strict';
const {need}=require('../../../../shared/errors');
const LINK_MS=7*86400000, CHECK_IN_LEAD_MS=30*60000;
const MAX_PHOTO_BYTES=180*1024;
const booked=d=>!!d?.selectedGuest&&['confirmed','completed'].includes(d.state);
// Legacy links retain their originally disclosed expiry. New links extend once,
// at conclusion; a forgotten or cancelled date never leaves a link indefinite.
const expiry=(d,own)=>own?.expiryVersion===2&&own.concludedAt?own.concludedAt+LINK_MS:d.startsAt+LINK_MS;
const windowOpen=(date,own,now)=>booked(date)&&now>=date.startsAt-CHECK_IN_LEAD_MS&&now<expiry(date,own)&&!own?.concludedAt;
function phase(date,own,now){
 if(date.state==='cancelled')return 'cancelled';
 if(own?.concludedAt)return 'concluded';
 return now<date.startsAt?'scheduled':'inProgress';
}
function position(input,now){
 need(input&&Object.getPrototypeOf(input)===Object.prototype&&
  Object.keys(input).every(k=>['latitude','longitude','accuracy','capturedAt'].includes(k)),
  'invalid-argument','A fresh GPS location is required to check in.');
 const {latitude,longitude,accuracy,capturedAt}=input;
 need(Number.isFinite(latitude)&&Math.abs(latitude)<=90&&Number.isFinite(longitude)&&Math.abs(longitude)<=180&&
  Number.isFinite(accuracy)&&accuracy>=0&&Number.isSafeInteger(capturedAt)&&capturedAt<=now+60000&&capturedAt>=now-300000,
  'invalid-argument','This location is invalid or no longer fresh.');
 return {latitude,longitude,accuracy,capturedAt};
}
// One small JPEG per event, stored separately from the queryable timeline.
// The client always re-encodes to strip EXIF/GPS metadata.
function eventPhoto(input){
 if(input===undefined||input===null)return null;
 need(input&&Object.getPrototypeOf(input)===Object.prototype&&Object.keys(input).every(k=>['data','type'].includes(k))&&
  input.type==='image/jpeg'&&typeof input.data==='string'&&input.data.length<=Math.ceil(MAX_PHOTO_BYTES/3)*4&&
  /^[A-Za-z0-9+/]+={0,2}$/.test(input.data),'invalid-argument','Choose a JPEG photo under 180 KB.');
 const b=Buffer.from(input.data,'base64');
 need(b.length>=8&&b.length<=MAX_PHOTO_BYTES&&b.toString('base64')===input.data&&b[0]===255&&b[1]===216&&b[2]===255&&
  b[b.length-2]===255&&b[b.length-1]===217,'invalid-argument','Invalid check-in photo.');
 return {type:'image/jpeg',data:input.data};
}
module.exports={booked,expiry,phase,position,eventPhoto,windowOpen,CHECK_IN_LEAD_MS,MAX_PHOTO_BYTES};
