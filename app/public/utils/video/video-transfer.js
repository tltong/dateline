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
export async function uploadProfileVideo(call,{file,poster}){
 const [video,image]=await Promise.all([encodeMedia(file),encodeMedia(poster)]);
 return call('datelineApi',{version:1,operation:'profileVideo.save',payload:{video,poster:image}}).then(r=>r.result);
}
