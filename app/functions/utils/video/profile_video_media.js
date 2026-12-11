'use strict';
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {mkdtemp,writeFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {id,need}=require('../../shared/errors');
const MAX_VIDEO_BYTES=5_000_000, MAX_POSTER_BYTES=120_000, MAX_DURATION=15;
const MAX_REQUEST_BYTES=4*Math.ceil(MAX_VIDEO_BYTES/3)+4*Math.ceil(MAX_POSTER_BYTES/3)+1024;
const run=promisify(execFile);

function decode(encoded,max){
  need(typeof encoded==='string'&&encoded.length>0&&encoded.length<=4*Math.ceil(max/3),'invalid-argument','Media is missing or too large.');
  const data=Buffer.from(encoded,'base64');
  need(data.length>0&&data.length<=max&&data.toString('base64')===encoded,'invalid-argument','Invalid media encoding or size.');
  return data;
}
async function validateVideo(data){
  need(data.length>12&&data.length<=MAX_VIDEO_BYTES&&data.toString('ascii',4,8)==='ftyp','invalid-argument','Choose an MP4 video up to 5 MB.');
  const dir=await mkdtemp(join(tmpdir(),'dateline-clip-'));
  try{
    const path=join(dir,'clip.mp4');
    await writeFile(path,data);
    const ffprobe=join(__dirname,'ffprobe');
    let probe;
    try{
      const out=await run(ffprobe,['-v','error','-protocol_whitelist','file','-f','mov','-enable_drefs','0','-use_absolute_path','0','-show_streams','-show_format','-show_packets',
        '-show_entries','format=duration:stream=index,codec_type,codec_name,width,height,duration:stream_disposition=attached_pic:packet=stream_index,pts_time,duration_time','-of','json',path],
        {timeout:4000,maxBuffer:768*1024});
      if(out.stderr.trim())throw Error('Corrupt video');
      probe=JSON.parse(out.stdout);
    }catch(e){if(e?.code==='ENOENT'||e?.code==='EACCES')throw e;need(false,'invalid-argument','This video could not be validated. Choose another clip.');}
    const video=probe.streams?.filter(s=>s.codec_type==='video')??[];
    const audio=probe.streams?.filter(s=>s.codec_type==='audio')??[];
    need(video.length===1&&audio.length<=1&&video.length+audio.length===probe.streams.length&&
        video[0].codec_name==='h264'&&!video[0].disposition?.attached_pic&&audio.every(a=>a.codec_name==='aac')&&
        [video[0].width,video[0].height].every(n=>Number.isSafeInteger(n)&&n>0)&&
        Math.min(video[0].width,video[0].height)<=720&&Math.max(video[0].width,video[0].height)<=1280,
        'invalid-argument','Choose a supported profile video at 720p or lower.');
    const duration=Number(probe.format?.duration);
    const actual=(probe.packets??[]).filter(p=>p.stream_index===video[0].index);
    need(actual.length>0&&Number.isFinite(duration)&&duration>0&&duration<=MAX_DURATION&&
        (probe.packets??[]).every(p=>p.pts_time!==undefined&&Number.isFinite(Number(p.pts_time))&&
          Number(p.pts_time)+Number(p.duration_time??0)<=MAX_DURATION+0.001)&&
        probe.streams.every(s=>!s.duration||Number(s.duration)<=MAX_DURATION),
        'invalid-argument','The video must be at most 15 seconds.');
    return duration;
  }finally{await rm(dir,{recursive:true,force:true});}
}
async function validatePoster(data){
  try{
    const image=require('sharp')(data,{limitInputPixels:640*640});
    const meta=await image.metadata();
    if(meta.format!=='jpeg'||!meta.width||!meta.height)throw Error('Invalid poster');
    const poster=await image.rotate().resize(480,480,{fit:'inside',withoutEnlargement:true}).jpeg({quality:76}).toBuffer();
    if(poster.length>MAX_POSTER_BYTES)throw Error('Poster too large');
    return poster;
  }catch{need(false,'invalid-argument','Could not prepare the video still. Choose another clip.');}
}
function createVideoMedia(bucket){
  const file=(u,key,part)=>bucket.file('profile-videos/'+id(u)+'/'+id(key)+'/'+(part==='poster'?'poster.jpg':'clip.mp4'));
  const partType=part=>part==='poster'?'image/jpeg':'video/mp4';
  function write(u,key,part,buffer){
    return file(u,key,part).save(buffer,{resumable:false,preconditionOpts:{ifGenerationMatch:0},
      metadata:{contentType:partType(part),cacheControl:'private, no-store'}});
  }
  return {
    validateVideo,validatePoster,
    async write(u,key,video,poster){
      await write(u,key,'poster',poster);
      await write(u,key,'clip',video);
    },
    async read(u,key,part){
      try{
        const [b]=await file(u,key,part).download();
        need(b.length>0&&b.length<=(part==='poster'?MAX_POSTER_BYTES:MAX_VIDEO_BYTES),'not-found','Video unavailable.');
        return {type:partType(part),data:b.toString('base64')};
      }catch(e){if(Number(e.code)===404)need(false,'not-found','Video unavailable.');throw e;}
    },
    async remove(u,key){
      await Promise.all(['poster','clip'].map(part=>file(u,key,part).delete({ignoreNotFound:true})));
    },
  };
}
module.exports={MAX_VIDEO_BYTES,MAX_POSTER_BYTES,MAX_DURATION,MAX_REQUEST_BYTES,decode,validateVideo,validatePoster,createVideoMedia};
