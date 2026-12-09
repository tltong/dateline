'use strict';
const {randomUUID}=require('node:crypto');
const {GoogleAuth}=require('google-auth-library');
const {STSClient,AssumeRoleWithWebIdentityCommand,AssumeRoleCommand}=require('@aws-sdk/client-sts');
const {RekognitionClient,CreateFaceLivenessSessionCommand,GetFaceLivenessSessionResultsCommand,CompareFacesCommand}=require('@aws-sdk/client-rekognition');
const sharp=require('sharp');

const LIVENESS_MIN=95, MATCH_MIN=99;
async function comparisonImage(photo){
  // Decode with bounded memory, normalize orientation, and strip metadata. Do not
  // overwrite the uploaded original or write any generated image to disk.
  return sharp(Buffer.from(photo.data,'base64'),{limitInputPixels:24_000_000,page:0,pages:1})
    .rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true})
    .jpeg({quality:88}).toBuffer();
}

function createRekognitionVerifier(config,makeGoogleAuth=()=>new GoogleAuth()){
  const {region,backendRoleArn,cameraRoleArn,audience,projectId}=config;
  const role=/^arn:aws:iam::(\d{12}):role\/DatelinePhotoVerificationBackend(-[a-zA-Z0-9-]{1,24})?$/.exec(backendRoleArn??'');
  if(region!=='ap-southeast-5'||!role||!/^[a-z][a-z0-9-]{4,29}$/.test(projectId??''))
    throw Error('Invalid AWS photo verification configuration.');
  const [,account,suffix='']=role;
  if(cameraRoleArn!=='arn:aws:iam::'+account+':role/DatelinePhotoVerificationCamera'+suffix||
     audience!==projectId+'-photo-verification-'+account)
    throw Error('Invalid AWS photo verification configuration.');

  const identity=makeGoogleAuth();
  const send=(c,cmd)=>c.send(cmd,{abortSignal:AbortSignal.timeout(12000)});
  const credentials=c=>{
    if(!c?.AccessKeyId||!c.SecretAccessKey||!c.SessionToken||!c.Expiration)throw Error('AWS credentials unavailable.');
    return {accessKeyId:c.AccessKeyId,secretAccessKey:c.SecretAccessKey,sessionToken:c.SessionToken,expiration:c.Expiration};
  };
  const gateway=new STSClient({region,maxAttempts:1});
  let cached,renewing;
  function backendCredentials(){
    if(cached?.expiration.getTime()>Date.now()+60000)return Promise.resolve(cached);
    if(!renewing)renewing=(async()=>{
      const tokenClient=await identity.getIdTokenClient(audience);
      const token=await tokenClient.idTokenProvider.fetchIdToken(audience);
      const r=await send(gateway,new AssumeRoleWithWebIdentityCommand({
        RoleArn:backendRoleArn,RoleSessionName:'dateline-firebase',WebIdentityToken:token,DurationSeconds:900
      }));
      return (cached=credentials(r.Credentials));
    })().finally(()=>{renewing=null;});
    return renewing;
  }
  const aws=new RekognitionClient({region,credentials:backendCredentials,maxAttempts:1});
  const signer=new STSClient({region,credentials:backendCredentials,maxAttempts:1});
  return {
    region,
    async startLivenessSession(requestId=randomUUID()){
      const r=await send(aws,new CreateFaceLivenessSessionCommand({
        ClientRequestToken:requestId,Settings:{AuditImagesLimit:0}
      }));
      if(!r.SessionId)throw Error('Liveness session unavailable.');
      return r.SessionId;
    },
    async getCameraCredentials(){
      const r=await send(signer,new AssumeRoleCommand({
        RoleArn:cameraRoleArn,RoleSessionName:'dateline-camera',DurationSeconds:900,
        Policy:JSON.stringify({Version:'2012-10-17',Statement:[{
          Effect:'Allow',Action:'rekognition:StartFaceLivenessSession',Resource:'*',
          Condition:{StringEquals:{'aws:RequestedRegion':region}}
        }]})
      }));
      const c=credentials(r.Credentials);
      return {...c,expiration:c.expiration.toISOString()};
    },
    async getLivenessResult(sessionId){
      const r=await send(aws,new GetFaceLivenessSessionResultsCommand({SessionId:sessionId}));
      if(['CREATED','IN_PROGRESS'].includes(r.Status))return {status:'pending'};
      if(r.Status!=='SUCCEEDED'||!(r.Confidence>=LIVENESS_MIN)||!r.ReferenceImage?.Bytes?.length)return {status:'failed'};
      return {status:'passed',reference:r.ReferenceImage.Bytes};
    },
    async compareFaces(reference,photo){
      let bytes;
      try{bytes=await comparisonImage(photo);}catch{return false;}
      try{
        const r=await send(aws,new CompareFacesCommand({
          SourceImage:{Bytes:reference},TargetImage:{Bytes:bytes},
          SimilarityThreshold:0,QualityFilter:'NONE'
        }));
        const matches=r.FaceMatches??[], others=r.UnmatchedFaces??[];
        return matches.length===1&&others.length===0&&matches[0].Similarity>=MATCH_MIN;
      }catch(e){
        if(['InvalidParameterException','InvalidImageFormatException'].includes(e.name))return false;
        throw e;
      }
    }
  };
}
module.exports={createRekognitionVerifier,comparisonImage};
