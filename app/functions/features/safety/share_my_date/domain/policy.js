'use strict';
const {need}=require('../../../../shared/errors');
const LINK_MS=7*86400000;
const booked=d=>!!d?.selectedGuest&&['confirmed','completed'].includes(d.state);
const expiry=d=>d.startsAt+LINK_MS;
function phase(date,own,now){
 if(date.state==='cancelled')return 'cancelled';
 if(own?.concludedAt)return 'concluded';
 return now<date.startsAt?'scheduled':'inProgress';
}
function position(input,now){
 if(input===undefined||input===null)return null;
 need(input&&Object.getPrototypeOf(input)===Object.prototype&&
  Object.keys(input).every(k=>['latitude','longitude','accuracy','capturedAt'].includes(k)),
  'invalid-argument','Invalid location.');
 const {latitude,longitude,accuracy,capturedAt}=input;
 need(Number.isFinite(latitude)&&Math.abs(latitude)<=90&&Number.isFinite(longitude)&&Math.abs(longitude)<=180&&
  Number.isFinite(accuracy)&&accuracy>=0&&Number.isSafeInteger(capturedAt)&&capturedAt<=now+60000&&capturedAt>=now-300000,
  'invalid-argument','This location is invalid or no longer fresh.');
 return {latitude,longitude,accuracy,capturedAt};
}
module.exports={booked,expiry,phase,position};
