import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareProfilePhoto} from '../public/features/accounts/profile_management/components/photo_upload.js';
const MiB=1024*1024;
const jpeg=(size,type='image/jpeg')=>new Blob([new Uint8Array([255,216,255]),new Uint8Array(size-3)],{type});

test('valid small photo stays unmodified and missing MIME is recovered from the bytes',async()=>{
 const p=jpeg(32);
 assert.equal(await prepareProfilePhoto(p),p);
 assert.equal((await prepareProfilePhoto(jpeg(32,''))).type,'image/jpeg');
 await assert.rejects(prepareProfilePhoto(new Blob(['bad image'],{type:'image/jpeg'})),/JPEG, PNG, or WebP/);
});

test('oversized phone photo is resized and compressed within the upload limit',async()=>{
 let released=false;
 const samples=[jpeg(2*MiB+1),jpeg(1*MiB)];
 const canvas={getContext:()=>({fillRect(){},drawImage(){}}),toBlob(fn){fn(samples.shift());}};
 const p=await prepareProfilePhoto(jpeg(4*MiB),{
   decode:async()=>({image:{},width:4032,height:3024,release(){released=true;}}),
   createCanvas:()=>canvas
 });
 assert.equal(p.size,MiB);
 assert.equal(canvas.width,1600);
 assert.equal(canvas.height,1200);
 assert.equal(released,true);
});
