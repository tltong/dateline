export function encodeMedia(blob){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1));
  reader.onerror=()=>reject(Error('Could not read the prepared video.'));
  reader.readAsDataURL(blob);
 });
}
export function mediaUrl(result,mime){
 if(result.type!==mime||typeof result.data!=='string')throw Error('Video unavailable.');
 const text=atob(result.data), bytes=new Uint8Array(text.length);
 for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);
 return URL.createObjectURL(new Blob([bytes],{type:mime}));
}
// Yield between bounded base64 chunks so opening the private player never blocks
// painting, cancellation, or other UI events for a whole clip.
export async function mediaUrlAsync(result,mime,isCurrent=()=>true){
 if(result.type!==mime||typeof result.data!=='string')throw Error('Video unavailable.');
 const parts=[];
 for(let start=0;start<result.data.length;start+=262144){
  if(!isCurrent())return null;
  const text=atob(result.data.slice(start,start+262144)),bytes=new Uint8Array(text.length);
  for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);
  parts.push(bytes);
  await new Promise(resolve=>setTimeout(resolve,0));
 }
 if(!isCurrent())return null;
 return URL.createObjectURL(new Blob(parts,{type:mime}));
}
export async function uploadProfileVideo(call,{file,poster}){
 const [video,image]=await Promise.all([encodeMedia(file),encodeMedia(poster)]);
 return call('datelineApi',{version:1,operation:'profileVideo.save',payload:{video,poster:image}}).then(r=>r.result);
}
