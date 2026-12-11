import {MP4,QTFF,WEBM,MATROSKA,BlobSource,Input,BufferTarget,Output,Mp4OutputFormat,Conversion,canEncodeAudio} from 'mediabunny';
import {registerAacEncoder} from '@mediabunny/aac-encoder';
let aacChecked;
function ensureAac(){return aacChecked??=canEncodeAudio('aac').then(supported=>{if(!supported)registerAacEncoder();});}
export const MAX_BYTES=5_000_000, MAX_SECONDS=15;
const fail=()=>new Error('This browser couldn’t prepare this clip. Try a smaller MP4 or skip the video.');
function open(file){return new Input({formats:[MP4,QTFF,WEBM,MATROSKA],source:new BlobSource(file)});}
async function inspect(input){
  const track=await input.getPrimaryVideoTrack();
  if(!track)throw fail();
  const duration=await input.computeDuration();
  if(!Number.isFinite(duration)||duration<=0)throw fail();
  return {duration,track};
}
export async function durationOf(file){
  const input=open(file);
  try{return (await inspect(input)).duration;}
  finally{input.dispose();}
}
async function still(blob){
  const url=URL.createObjectURL(blob),v=document.createElement('video');
  v.muted=true;v.playsInline=true;v.preload='auto';
  try{
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(fail()),7000);
      v.onloadeddata=()=>{clearTimeout(timer);resolve();};
      v.onerror=()=>{clearTimeout(timer);reject(fail());};
      v.src=url;v.load();
    });
    const scale=Math.min(1,480/Math.max(v.videoWidth,v.videoHeight));
    const c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(v.videoWidth*scale));c.height=Math.max(1,Math.round(v.videoHeight*scale));
    c.getContext('2d').drawImage(v,0,0,c.width,c.height);
    const jpg=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.72));
    if(!jpg||jpg.size>120_000)throw fail();
    return jpg;
  }finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(url);}
}
export async function prepareClip(file,selectedStart=0,progress=()=>{},signal){
  const input=open(file);
  try{
    const {duration,track}=await inspect(input), hasAudio=!!await input.getPrimaryAudioTrack();
    if(hasAudio)await ensureAac();
    const cut=duration>MAX_SECONDS;
    const start=cut?Math.max(0,Math.min(Number(selectedStart)||0,duration-MAX_SECONDS)):0;
    const [w,h]=await Promise.all([track.getDisplayWidth(),track.getDisplayHeight()]);
    const tries=[{short:720,long:1280,bitrate:2_050_000},{short:480,long:854,bitrate:1_200_000}];
    for(const {short,long,bitrate} of tries){
      signal?.throwIfAborted();
      const scale=Math.min(1,short/Math.min(w,h),long/Math.max(w,h));
      const even=x=>Math.max(2,Math.floor(x/2)*2);
      let conversion;
      const onAbort=()=>{if(conversion)void conversion.cancel().catch(()=>{});};
      try{
        const output=new Output({format:new Mp4OutputFormat({fastStart:'in-memory'}),target:new BufferTarget()});
        const recode=cut||file.size>MAX_BYTES||scale<1;
        conversion=await Conversion.init({input,output,tracks:'primary',tags:{},showWarnings:false,
          copy:{boundaryPolicy:'shrink',boundaryTolerance:.05},
          ...(cut?{trim:{start,end:start+14.9}}:{}),
          video:{codec:'avc',bitrate,...(recode?{forceTranscode:true,width:even(w*scale),height:even(h*scale),fit:"contain",frameRate:30,allowTransformationMetadata:false}:{})},
          audio:{codec:'aac',bitrate:96_000}});
        if(!conversion.isValid||conversion.discardedTracks.some(({track:t})=>t===track||(hasAudio&&t.type==='audio')))continue;
        conversion.onProgress=progress;
        signal?.addEventListener('abort',onAbort,{once:true});
        signal?.throwIfAborted();
        await conversion.execute();
        signal?.throwIfAborted();
        const fileOut=new Blob([output.target.buffer],{type:'video/mp4'});
        if(!fileOut.size||fileOut.size>MAX_BYTES)continue;
        const seconds=await durationOf(fileOut);
        if(seconds>MAX_SECONDS)continue;
        const poster=await still(fileOut);
        signal?.throwIfAborted();
        return {file:fileOut,poster,seconds};
      }catch(e){if(signal?.aborted)throw e;}
      finally{signal?.removeEventListener('abort',onAbort);}
    }
    throw fail();
  }finally{input.dispose();}
}
