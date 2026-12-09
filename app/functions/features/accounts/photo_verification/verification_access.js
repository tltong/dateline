'use strict';
// Fail closed when the backend is deployed without a rollout configuration.
function photoVerificationAccess(env,uid){
  if(!uid||env.DATELINE_PHOTO_VERIFICATION_ENABLED!=='true')return false;
  if(env.DATELINE_PHOTO_VERIFICATION_PUBLIC==='true')return true;
  return (env.DATELINE_PHOTO_VERIFICATION_PILOT_UIDS??'').split(',').map(x=>x.trim()).includes(uid);
}
module.exports={photoVerificationAccess};
