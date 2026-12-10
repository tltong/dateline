'use strict';
const {randomBytes,createHash}=require('node:crypto');
// 16 bytes in canonical unpadded base64url form (only four valid final characters).
const validShareToken=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{21}[AQgw]$/.test(value);
const newShareToken=()=>randomBytes(16).toString('base64url');
const hash=value=>createHash('sha256').update(value).digest('hex');
module.exports={validShareToken,newShareToken,hash};
