'use strict';
// Local abuse protection. Bounded memory; no durable IP logs or promise of a global rate.
function requestBudget({clock=Date.now,perClient=72,perInstance=600,windowMs=60000}={}){
 let window=-1,total=0;
 const counts=new Map();
 return key=>{
  const start=Math.floor(clock()/windowMs);
  if(start!==window){window=start;total=0;counts.clear();}
  if(total>=perInstance)return false;
  const n=counts.get(key)??0;
  if(n>=perClient)return false;
  total++;counts.set(key,n+1);return true;
 };
}
module.exports={requestBudget};
