const LIMIT=2*1024*1024; // Same limit as Firebase Storage and the media reader.
const INPUT_LIMIT=25*1024*1024;
async function imageType(file){
 const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if([137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x))return 'image/png';
 if([82,73,70,70].every((x,i)=>bytes[i]===x)&&[87,69,66,80].every((x,i)=>bytes[i+8]===x))return 'image/webp';
 return null;
}
async function decodePhoto(blob){
 if(typeof createImageBitmap==='function'){
  try{
   const bitmap=await createImageBitmap(blob);
   return {image:bitmap,width:bitmap.width,height:bitmap.height,release:()=>bitmap.close()};
  }catch{/* Some browsers decode supported photos only via Image. */}
 }
 const url=URL.createObjectURL(blob);
 try{
  const img=new Image();
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});
  return {image:img,width:img.naturalWidth,height:img.naturalHeight,release:()=>URL.revokeObjectURL(url)};
 }catch(error){URL.revokeObjectURL(url);throw error;}
}
const canvasBlob=(canvas,quality)=>new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
export async function preparePhoto(file,{decode=decodePhoto,createCanvas=()=>document.createElement('canvas'),maxBytes=LIMIT,forceReencode=false,edges=[1600,1100,800],qualities=[.85,.67]}={}){
 if(!file?.size||file.size>INPUT_LIMIT)throw new Error('Choose a photo under 25 MB.');
 const type=await imageType(file);
 if(!type)throw new Error('Choose a JPEG, PNG, or WebP photo.');
 const input=file.type===type?file:file.slice(0,file.size,type);
 if(!forceReencode&&input.size<=maxBytes)return input;
 let decoded;
 try{decoded=await decode(input);}catch{throw new Error('This image couldn’t be opened. Try another photo.');}
 try{
  const {image,width,height}=decoded;
  if(!width||!height)throw new Error('This image couldn’t be opened. Try another photo.');
  const canvas=createCanvas(),ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Photo resizing isn’t available in this browser.');
  for(const edge of edges){
   const ratio=Math.min(1,edge/Math.max(width,height));
   canvas.width=Math.max(1,Math.round(width*ratio));canvas.height=Math.max(1,Math.round(height*ratio));
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of qualities){
    const photo=await canvasBlob(canvas,quality);
    if(photo?.size&&photo.size<=maxBytes&&photo.type==='image/jpeg')return photo;
   }
  }
  throw new Error('This photo is too large to upload. Try a smaller photo.');
 }finally{decoded.release();}
}
