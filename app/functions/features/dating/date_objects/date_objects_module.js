'use strict';
module.exports={
 ...require('./domain/date_policy'),
 ...require('./infrastructure/date_records'),
 coverOperations:args=>require('./application/date_cover').feature(args),
 clearDateCovers:(...args)=>require('./application/date_cover').clearDateCovers(...args),
 feature:(...args)=>require('./application/manage_dates').feature(...args)
};
