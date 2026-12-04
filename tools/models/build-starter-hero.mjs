// Reproducible derivative of the individually reviewed, locally installed runner model.
// Meshes and existing clips are preserved. An independently authored attack pose sequence is added.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {Quaternion,Vector3} from '../../titles/runner/lib/three.module.min.js';
import {MeshoptDecoder} from '../../lib/model-codecs/meshopt_decoder.mjs';
const require=createRequire(import.meta.url),{parseGLB,packGLB}=require('../../lib/mcp-model-check.cjs');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const {doc,bin}=parseGLB(fs.readFileSync(path.join(root,'titles/runner/lib/models/runner.glb')));
await MeshoptDecoder.ready;
const decoded=new Map();
function firstValue(index){const a=doc.accessors[index],v=doc.bufferViews[a.bufferView],m=v.extensions?.EXT_meshopt_compression;let bytes=decoded.get(a.bufferView);if(!bytes){if(m){bytes=Buffer.alloc(v.byteLength);MeshoptDecoder.decodeGltfBuffer(bytes,m.count,m.byteStride,bin.subarray(m.byteOffset||0,(m.byteOffset||0)+m.byteLength),m.mode,m.filter||'NONE');}else bytes=bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength);decoded.set(a.bufferView,bytes);}if(a.componentType!==5126)throw Error('Expected float animation accessor');const count={SCALAR:1,VEC3:3,VEC4:4}[a.type];return Array.from({length:count},(_,i)=>bytes.readFloatLE((a.byteOffset||0)+i*4));}
const blocks=[bin.subarray(0,doc.buffers[0].byteLength)],times=[0,.12,.24,.34,.55,.7];let cursor=doc.buffers[0].byteLength;
function add(data,type){const pad=(4-cursor%4)%4;if(pad){blocks.push(Buffer.alloc(pad));cursor+=pad;}const bytes=Buffer.alloc(data.length*4);data.forEach((v,i)=>bytes.writeFloatLE(v,i*4));const view=doc.bufferViews.length;doc.bufferViews.push({buffer:0,byteOffset:cursor,byteLength:bytes.length});blocks.push(bytes);cursor+=bytes.length;const idx=doc.accessors.length,components=type==='VEC4'?4:type==='VEC3'?3:1;doc.accessors.push({bufferView:view,componentType:5126,count:data.length/components,type,...(type==='SCALAR'?{min:[Math.min(...data)],max:[Math.max(...data)]}:{})});return idx;}
const input=add(times,'SCALAR'),idle=doc.animations.find(a=>a.name==='idle'),attack={name:'attack',samplers:[],channels:[]};
for(const channel of idle.channels){const sampler=idle.samplers[channel.sampler],a=doc.accessors[sampler.output],base=firstValue(sampler.output),node=doc.nodes[channel.target.node],values=[];for(let i=0;i<times.length;i++){let pose=[...base];if(channel.target.path==='rotation'){
 const curve=[0,-.45,-1.25,1.1,.25,0][i];let axis,amount=0;
 if(node.name==='upperarm_r'){axis=new Vector3(1,0,0);amount=curve;}else if(node.name==='lowerarm_r'){axis=new Vector3(0,1,0);amount=curve*.6;}else if(node.name==='spine_02'){axis=new Vector3(0,1,0);amount=curve*.22;}
 if(axis)pose=new Quaternion(...base).multiply(new Quaternion().setFromAxisAngle(axis,amount)).normalize().toArray();
 }values.push(...pose);}const output=add(values,a.type);attack.channels.push({sampler:attack.samplers.length,target:{...channel.target}});attack.samplers.push({input,output,interpolation:'LINEAR'});}
doc.animations.push(attack);doc.buffers[0].byteLength=cursor;doc.asset.extras={...doc.asset.extras,arcadeStarter:'v1; original meshes/clips preserved; independently authored attack animation by AI-assisted project development, 2026-11-02'};
const dest=path.join(root,'lib/game-kits/action-rpg-v1/files/assets/hero.glb');fs.writeFileSync(dest,packGLB(doc,Buffer.concat(blocks)));console.log(dest);
