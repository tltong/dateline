'use strict';
module.exports={...require('./application/notifications'),push:(...args)=>require('./application/push').feature(...args),clearPushDevices:(...args)=>require('./application/push').clearDevices(...args)};
