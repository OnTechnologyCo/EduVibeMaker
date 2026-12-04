'use strict';
// 고정된 자식 프로세스: 파일/URL 인자 없음. stdin의 바이트만 디코딩한다.
const fs=require('fs'),path=require('path'),{pathToFileURL}=require('url');
const b=fs.readFileSync(0),mime=process.argv[2];
const bounds=(w,h)=>{if(!w||!h||w>4096||h>4096||w*h>16000000)throw Error('PIXEL_LIMIT');};
(async()=>{
 let image;
 if(mime==='image/png'){
  if(b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||b.length<33)throw Error('PNG_SIGNATURE');bounds(b.readUInt32BE(16),b.readUInt32BE(20));
  let i=8,ended=false;while(i+12<=b.length){const n=b.readUInt32BE(i),t=b.toString('ascii',i+4,i+8);if(t==='acTL')throw Error('ANIMATION_UNSUPPORTED');i+=n+12;if(i>b.length)throw Error('TRUNCATED');if(t==='IEND'){ended=true;break;}}if(!ended||i!==b.length)throw Error('PNG_TRAILING_OR_TRUNCATED');
  image=require('./image-codecs/node_modules/pngjs').PNG.sync.read(b,{checkCRC:true});
 }else if(mime==='image/jpeg'){
  if(b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)throw Error('JPEG_SIGNATURE');
  image=require('./image-codecs/node_modules/jpeg-js').decode(b,{useTArray:true,tolerantDecoding:false,maxResolutionInMP:16,maxMemoryUsageInMB:192});
 }else if(mime==='image/webp'){
  if(b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WEBP'||b.readUInt32LE(4)+8!==b.length)throw Error('WEBP_SIGNATURE');
  let i=12,w=0,h=0;while(i+8<=b.length){const t=b.toString('ascii',i,i+4),n=b.readUInt32LE(i+4),s=i+8;if(s+n>b.length)throw Error('WEBP_TRUNCATED');if(t==='ANIM'||t==='ANMF')throw Error('ANIMATION_UNSUPPORTED');
   if(t==='VP8X'){if(n<10||(b[s]&2))throw Error('ANIMATION_UNSUPPORTED');w=1+b.readUIntLE(s+4,3);h=1+b.readUIntLE(s+7,3);bounds(w,h);}
   if(t==='VP8 '){if(n<10||b.toString('hex',s+3,s+6)!=='9d012a')throw Error('VP8_SIGNATURE');w=b.readUInt16LE(s+6)&16383;h=b.readUInt16LE(s+8)&16383;bounds(w,h);}
   if(t==='VP8L'){if(n<5||b[s]!==47)throw Error('VP8L_SIGNATURE');const bits=b.readUInt32LE(s+1);w=1+(bits&16383);h=1+((bits>>>14)&16383);bounds(w,h);}i=s+n+(n%2);
  }if(i!==b.length)throw Error('WEBP_TRAILING');bounds(w,h);
  const dir=path.join(__dirname,'image-codecs/node_modules/@jsquash/webp');const dec=await import(pathToFileURL(path.join(dir,'decode.js')));const module=await WebAssembly.compile(fs.readFileSync(path.join(dir,'codec/dec/webp_dec.wasm')));await dec.init(module);image=await dec.default(b);
 }else throw Error('FORMAT_UNSUPPORTED');
 bounds(image.width,image.height);if(!image.data||image.data.length!==image.width*image.height*4)throw Error('DECODE_FAILED');
 let alpha=false;for(let i=3;i<image.data.length;i+=4)if(image.data[i]!==255){alpha=true;break;}
 process.stdout.write(JSON.stringify({width:image.width,height:image.height,alpha}));
})().catch(e=>{process.stderr.write(e.message.slice(0,180));process.exitCode=1;});
