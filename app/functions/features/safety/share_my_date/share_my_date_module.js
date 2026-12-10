'use strict';
const {need,id}=require('../../../shared/errors');
const {feature}=require('./application/share');
const {requestBudget}=require('../../../utils/security/request_budget');
const clean=(value,keys)=>{
 need(value&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).every(k=>keys.includes(k)),
  'invalid-argument','Invalid Share My Date request.');
 return value;
};
const cursor=v=>{
 if(v===undefined)return undefined;
 clean(v,['at','id']);
 need(Number.isSafeInteger(v.at)&&v.at>=0,'invalid-argument','Invalid page.');
 return {at:v.at,id:id(v.id)};
};
function ownerOperations(share){
 const dateOnly=p=>({dateId:id(clean(p,['dateId']).dateId)});
 return Object.freeze({
  'shareDate.status':{policy:'active-account',parse:dateOnly,run:({dateId},{uid})=>share.status(uid,dateId)},
  'shareDate.create':{policy:'active-account',parse:dateOnly,run:({dateId},{uid})=>share.create(uid,dateId)},
  'shareDate.dashboard':{policy:'active-account',parse:p=>({before:cursor(clean(p,['before']).before)}),
   run:({before},{uid})=>share.dashboard(uid,before)},
  'shareDate.checkIn':{policy:'active-account',parse:p=>{
   clean(p,['dateId','requestId','location']);return {dateId:id(p.dateId),requestId:id(p.requestId),location:p.location};},
   run:(p,{uid})=>share.checkIn(uid,p)},
  'shareDate.conclude':{policy:'active-account',parse:dateOnly,run:({dateId},{uid})=>share.conclude(uid,dateId)}
 });
}
function recipientEndpoint(share,budget=requestBudget()){
 // Hosts all anonymous recipient operations in the existing region/function
 // that already has the Places secret. Other callable operations require auth.
 return async request=>{
  const res=request.rawRequest?.res;
  res?.set?.({'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, nofollow',
   'Referrer-Policy':'no-referrer'});
  const data=request.data;
  need((request.rawRequest?.rawBody?.length??Buffer.byteLength(JSON.stringify(data??null)))<=2048,
   'invalid-argument','Invalid shared date request.');
  need(budget(request.rawRequest?.ip??'unknown'),'resource-exhausted','Try opening the link again shortly.');
  clean(data,['shareView']);
  const x=clean(data.shareView,['token','operation','person','index','before']);
  if(x.operation==='details')return share.read(x.token);
  if(x.operation==='history')return share.history(x.token,cursor(x.before));
  if(x.operation==='photo')return share.photo(x.token,x.person,x.index);
  need(false,'invalid-argument','Invalid shared date request.');
 };
}
module.exports={feature,ownerOperations,recipientEndpoint};
