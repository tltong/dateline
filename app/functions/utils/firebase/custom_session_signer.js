'use strict';
const {GoogleAuth}=require('google-auth-library');
const AUDIENCE='https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';

// No downloaded keys. A deliberately narrow remote signing permission on this
// exact same-project service account is a separate deployment prerequisite.
function createCustomSessionSigner({signer,project,clientFactory=()=>new GoogleAuth({scopes:['https://www.googleapis.com/auth/cloud-platform']}).getClient()}){
 let client;
 return async({uid,issuedAt,expiresAt})=>{
  if(project!=='dateline-bb0ff'||signer!=='dateline-native-session-signer@'+project+'.iam.gserviceaccount.com')throw new Error('Native session signer is not configured.');
  if(typeof uid!=='string'||!uid||uid.length>128||!Number.isSafeInteger(issuedAt)||
     !Number.isSafeInteger(expiresAt)||expiresAt/1000-issuedAt!==90)throw new Error('Invalid native session claims.');
  const payload={iss:signer,sub:signer,aud:AUDIENCE,iat:issuedAt,exp:expiresAt/1000,uid};
  const credentials=await (client??=clientFactory());
  const response=await credentials.request({
   url:'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'+encodeURIComponent(signer)+':signJwt',
   method:'POST',data:{payload:JSON.stringify(payload)},timeout:10_000
  });
  if(typeof response.data?.signedJwt!=='string')throw new Error('Native session signature unavailable.');
  return response.data.signedJwt;
 };
}
module.exports={createCustomSessionSigner,AUDIENCE};
