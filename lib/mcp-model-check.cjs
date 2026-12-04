'use strict';
// Fixed child process; accepts bytes on stdin, never a path, URL or executable from a client.
const fs=require('fs');
const {pathToFileURL}=require('url');
const path=require('path');
const LIMITS=Object.freeze({file_bytes:8388608,nodes:512,meshes:128,primitives:512,skins:32,joints_per_skin:128,animations:64,channels:8192,accessors:8192,buffer_views:8192,vertices:500000,triangles:500000,images:32,texture_edge:4096,decoded_bytes:100663296});
const SUPPORTED=['EXT_meshopt_compression','KHR_mesh_quantization','EXT_texture_webp','KHR_materials_unlit'];
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
const integer=(n,min,max,label)=>{if(!Number.isSafeInteger(n)||n<min||n>max)fail('INVALID_MODEL',label);return n;};
function packGLB(doc,bin){const j=Buffer.from(JSON.stringify(doc));const jp=Buffer.alloc(Math.ceil(j.length/4)*4,32);j.copy(jp);const bp=Buffer.alloc(Math.ceil(bin.length/4)*4);bin.copy(bp);const h=Buffer.alloc(20);h.write('glTF');h.writeUInt32LE(2,4);h.writeUInt32LE(28+jp.length+bp.length,8);h.writeUInt32LE(jp.length,12);h.writeUInt32LE(0x4e4f534a,16);const bh=Buffer.alloc(8);bh.writeUInt32LE(bp.length);bh.writeUInt32LE(0x004e4942,4);return Buffer.concat([h,jp,bh,bp]);}
function parseGLB(b){
 if(b.length<28||b.length>LIMITS.file_bytes||b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||b.readUInt32LE(8)!==b.length)fail('INVALID_MODEL','GLB v2 magic/version/container length');
 let off=12,doc,bin;for(let index=0;off<b.length;index++){
  if(index>1||off+8>b.length)fail('INVALID_MODEL','Only JSON + BIN chunks are supported');const n=b.readUInt32LE(off),type=b.readUInt32LE(off+4);off+=8;
  if(n%4||n<4||off+n>b.length)fail('INVALID_MODEL','Truncated or unaligned GLB chunk');
  if(index===0&&type===0x4e4f534a){try{doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b.subarray(off,off+n)));}catch{fail('INVALID_MODEL','UTF-8 glTF JSON required');}}
  else if(index===1&&type===0x004e4942)bin=b.subarray(off,off+n);else fail('INVALID_MODEL','GLB chunk order/type');off+=n;
 }
 if(!doc||!bin||doc.asset?.version!=='2.0'||!Array.isArray(doc.buffers)||!doc.buffers.length)fail('INVALID_MODEL','Self-contained GLB 2.0 with a BIN buffer required');
 return {doc,bin};
}
async function inspect(b){
 const {doc,bin}=parseGLB(b);const cap=(key,max)=>{if(doc[key]!==undefined&&!Array.isArray(doc[key]))fail('INVALID_MODEL',key+' must be an array');if((doc[key]||[]).length>max)fail('MODEL_LIMIT',key+' limit '+max);return doc[key]||[];};
 const nodes=cap('nodes',LIMITS.nodes),meshes=cap('meshes',LIMITS.meshes),skins=cap('skins',LIMITS.skins),animations=cap('animations',LIMITS.animations),views=cap('bufferViews',LIMITS.buffer_views),accessors=cap('accessors',LIMITS.accessors),images=cap('images',LIMITS.images);cap('materials',256);cap('textures',64);cap('scenes',64);cap('cameras',32);cap('samplers',64);cap('buffers',16);
 const ext=[...new Set([...(doc.extensionsUsed||[]),...(doc.extensionsRequired||[])])];if(ext.some(e=>!SUPPORTED.includes(e)))fail('UNSUPPORTED_EXTENSION','Unsupported model extensions: '+ext.filter(e=>!SUPPORTED.includes(e)).join(', '));
 // Reject every URI, including data URIs and nested extension payloads. Embedded BIN image bufferViews are allowed.
 const visit=(v,depth=0)=>{if(depth>64)fail('MODEL_LIMIT','JSON nesting limit');if(v&&typeof v==='object')for(const [k,x]of Object.entries(v)){if(k==='uri')fail('EXTERNAL_RESOURCE','Self-contained GLB only: URI resources are unsupported');if(k==='extensions'&&x&&Object.keys(x).some(e=>!SUPPORTED.includes(e)))fail('UNSUPPORTED_EXTENSION','Unsupported nested extension');visit(x,depth+1);}};visit(doc);
 integer(doc.buffers[0].byteLength,1,bin.length,'BIN byteLength');if(bin.length-doc.buffers[0].byteLength>3)fail('INVALID_MODEL','BIN padding');
 let decodedBytes=0;for(const [i,v]of doc.buffers.entries()){integer(v.byteLength,1,LIMITS.decoded_bytes,'Buffer length');if(i&&!v.extensions?.EXT_meshopt_compression?.fallback)fail('INVALID_MODEL','Additional buffers require meshopt fallback');decodedBytes+=v.byteLength;}if(decodedBytes>LIMITS.decoded_bytes)fail('MODEL_LIMIT','Decoded buffer memory');
 for(const a of accessors){integer(a.count,1,1000000,'Accessor count');const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16}[a.type],width={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}[a.componentType];if(!components||!width||a.count*components*width>LIMITS.decoded_bytes)fail('MODEL_LIMIT','Accessor decoded size/type');if(a.sparse)integer(a.sparse.count,1,a.count,'Sparse accessor count');}
 let primitiveCount=0,vertices=0,triangles=0,channelCount=0;
 for(const mesh of meshes){if(!Array.isArray(mesh.primitives)||!mesh.primitives.length)fail('INVALID_MODEL','Mesh primitives');primitiveCount+=mesh.primitives.length;for(const p of mesh.primitives){const a=accessors[p.attributes?.POSITION];if(!a)fail('INVALID_MODEL','POSITION accessor required');vertices+=integer(a.count,1,LIMITS.vertices,'Vertex count');const n=p.indices===undefined?a.count:accessors[p.indices]?.count;integer(n,1,LIMITS.triangles*3,'Index count');const mode=p.mode??4;if(mode===4)triangles+=Math.floor(n/3);else if(mode===5||mode===6)triangles+=Math.max(0,n-2);if((p.targets||[]).length>16)fail('MODEL_LIMIT','Morph targets');}}
 if(primitiveCount>LIMITS.primitives||vertices>LIMITS.vertices||triangles>LIMITS.triangles)fail('MODEL_LIMIT','Geometry budget');
 for(const s of skins)if(!Array.isArray(s.joints)||!s.joints.length||s.joints.length>LIMITS.joints_per_skin)fail('MODEL_LIMIT','Skin joint budget');
 for(const a of animations){if(!Array.isArray(a.channels)||!Array.isArray(a.samplers))fail('INVALID_MODEL','Animation channels/samplers');channelCount+=a.channels.length;if(a.samplers.length>LIMITS.channels)fail('MODEL_LIMIT','Animation samplers');}if(channelCount>LIMITS.channels)fail('MODEL_LIMIT','Animation channel budget');
 // Decode meshopt in the same bounded child, then validate the actual decoded data with Khronos Validator.
 let decoder;const blocks=[];let cursor=0;const normalized=structuredClone(doc);
 for(const [i,v]of views.entries()){
  const size=integer(v.byteLength,1,LIMITS.decoded_bytes,'bufferView byteLength');const bi=integer(v.buffer,0,doc.buffers.length-1,'bufferView buffer');const start=integer(v.byteOffset??0,0,doc.buffers[bi].byteLength,'bufferView offset');if(start+size>doc.buffers[bi].byteLength)fail('INVALID_MODEL','bufferView outside buffer');
  const m=v.extensions?.EXT_meshopt_compression;let block;
  if(m){if(!decoder){decoder=(await import(pathToFileURL(path.join(__dirname,'model-codecs/meshopt_decoder.mjs')).href)).MeshoptDecoder;await decoder.ready;}
   integer(m.buffer,0,0,'meshopt compressed buffer');const ms=integer(m.byteOffset??0,0,bin.length,'meshopt offset'),ml=integer(m.byteLength,1,bin.length,'meshopt bytes'),count=integer(m.count,1,LIMITS.decoded_bytes,'meshopt count'),stride=integer(m.byteStride,1,256,'meshopt stride');if(ms+ml>doc.buffers[0].byteLength||count*stride!==size)fail('INVALID_MODEL','meshopt range/decoded length');
   if(!['ATTRIBUTES','TRIANGLES','INDICES'].includes(m.mode)||!['NONE','OCTAHEDRAL','QUATERNION','EXPONENTIAL'].includes(m.filter||'NONE'))fail('INVALID_MODEL','meshopt mode/filter');
   block=Buffer.alloc(size);try{decoder.decodeGltfBuffer(block,count,stride,bin.subarray(ms,ms+ml),m.mode,m.filter||'NONE');}catch{fail('INVALID_MODEL','meshopt decode failed');}
  }else{if(bi!==0)fail('INVALID_MODEL','Uncompressed view must reference BIN');block=bin.subarray(start,start+size);}
  if(cursor+size>LIMITS.decoded_bytes)fail('MODEL_LIMIT','Decoded bufferViews budget');normalized.bufferViews[i]={...v,buffer:0,byteOffset:cursor};if(m){delete normalized.bufferViews[i].extensions.EXT_meshopt_compression;if(!Object.keys(normalized.bufferViews[i].extensions).length)delete normalized.bufferViews[i].extensions;}
  blocks.push(block,Buffer.alloc((4-size%4)%4));cursor+=size+(4-size%4)%4;
 }
 normalized.buffers=[{byteLength:cursor}];for(const k of ['extensionsUsed','extensionsRequired'])if(normalized[k])normalized[k]=normalized[k].filter(e=>e!=='EXT_meshopt_compression');const normalizedBin=Buffer.concat(blocks);
 // Fully decode each embedded raster with existing fixed codec; enforce aggregate GPU texture estimate.
 let textureBytes=0;const textures=[];for(const im of images){integer(im.bufferView,0,views.length-1,'Image bufferView');if(!['image/png','image/jpeg','image/webp'].includes(im.mimeType))fail('UNSUPPORTED_EXTENSION','Only PNG/JPEG/WebP textures');const v=normalized.bufferViews[im.bufferView];const cp=require('child_process').spawnSync(process.execPath,['--max-old-space-size=192',path.join(__dirname,'mcp-image-check.cjs'),im.mimeType],{input:normalizedBin.subarray(v.byteOffset,v.byteOffset+v.byteLength),timeout:5000,maxBuffer:2048,windowsHide:true});if(cp.status!==0)fail('INVALID_MODEL','Embedded texture decode failed: '+String(cp.stderr||'').slice(0,120));const info=JSON.parse(cp.stdout);textureBytes+=Math.ceil(info.width*info.height*4*4/3);textures.push(info);if(textureBytes+cursor>LIMITS.decoded_bytes)fail('MODEL_LIMIT','Decoded textures + buffers exceed 96MiB');}
 const validator=require('./model-codecs/node_modules/gltf-validator');const report=await validator.validateBytes(new Uint8Array(packGLB(normalized,normalizedBin)),{maxIssues:40,externalResourceFunction:()=>Promise.reject(Error('EXTERNAL_RESOURCE'))});
 if(report.issues.numErrors)fail('INVALID_MODEL','glTF validation: '+report.issues.messages.filter(m=>m.severity===0).slice(0,5).map(m=>m.code+': '+m.pointer).join('; '));
 return {kind:'model',format:'glb',validator:'Khronos gltf-validator 2.0.0-dev.3.10 + bounded meshopt/image decoding',nodes:nodes.length,meshes:meshes.length,primitives:primitiveCount,skins:skins.length,joints:skins.map(s=>s.joints.length),animations:animations.map((a,i)=>({name:a.name||'animation-'+i,channels:a.channels.length})),vertices,triangles,extensions:ext,textures,estimated_decoded_bytes:cursor+textureBytes,warnings:report.issues.messages.filter(m=>m.severity===1).map(m=>m.code).slice(0,20),browser_play_verified:false};
}
if(require.main===module)inspect(fs.readFileSync(0)).then(info=>process.stdout.write(JSON.stringify(info))).catch(e=>{process.stderr.write(JSON.stringify({code:e.code||'INVALID_MODEL',message:e.message.slice(0,600)}));process.exitCode=1;});
module.exports={inspect,parseGLB,packGLB,LIMITS,SUPPORTED};
