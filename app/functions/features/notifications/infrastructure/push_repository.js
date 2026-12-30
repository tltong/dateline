'use strict';
const crypto=require('node:crypto');
const {id}=require('../../../shared/errors');
const devices='nativePushDevices',outbox='nativePushOutbox';
const devicePath=token=>devices+'/'+crypto.createHash('sha256').update(token).digest('hex');
const deliveryPath=ref=>outbox+'/'+id(ref);
const userDevices=(store,uid)=>store.list(devices,{where:[['uid','==',uid]],limit:12});
module.exports={devices,outbox,devicePath,deliveryPath,userDevices};
