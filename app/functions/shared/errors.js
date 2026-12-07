'use strict';
class AppError extends Error { constructor(code,message,details){super(message);this.code=code;this.details=details;} }
function need(ok,code,message,details){if(!ok)throw new AppError(code,message,details);}
function id(v){need(typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v),'invalid-argument','Invalid identifier.');return v;}
function str(v,max=120,required=true){need(typeof v==='string'&&v.trim().length<=max&&(!required||v.trim().length>0),'invalid-argument','Invalid text.');return v.trim();}
const optional=(v,max)=>str(v??'',max,false);
module.exports={AppError,need,id,str,optional};
