'use strict';
const assert=require('assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url');
const {createWorkspace}=require('../../lib/mcp-workspace'),{hash}=require('../../lib/admin-common'),{LIMITS}=require('../../lib/mcp-assets');
const root=process.env.ASSET_TEST_ROOT||fs.mkdtempSync(path.join(os.tmpdir(),'arcade-assets-'));
fs.mkdirSync(path.join(root,'titles'),{recursive:true});fs.mkdirSync(path.join(root,'import'),{recursive:true});
let w=createWorkspace({root,publicUrl:()=> 'http://127.0.0.1:19410',status:()=>({})}),count=0;
const call=(n,a={},owner='client-one')=>w.call(n,a,owner),ok=(v,m)=>{assert.ok(v,m);count++;console.log('PASS '+m);},reject=(f,code)=>{assert.throws(f,e=>!code||e.code===code);count++;};
const png=require('../../lib/image-codecs/node_modules/pngjs').PNG,jpeg=require('../../lib/image-codecs/node_modules/jpeg-js');
const pixels=Buffer.from([10,20,30,0,50,90,120,180,180,90,50,255,70,30,20,255]);
const image=png.sync.write({width:2,height:2,data:pixels});
function begin(p,b,n='hero.png',mime='image/png',request=crypto.randomUUID()){return call('arcade_upload_asset',{action:'begin',project_id:p.project_id,path:'assets/'+n,mime_type:mime,size_bytes:b.length,sha256:hash(b),request_id:request,provenance:'Independent test bytes; not game content. Technical fixture; no external image source.'});}
function chunks(u,b){for(let i=0;i<Math.ceil(b.length/LIMITS.chunk_bytes);i++)call('arcade_upload_asset',{action:'chunk',upload_id:u.upload_id,chunk_index:i,data_base64:b.subarray(i*LIMITS.chunk_bytes,(i+1)*LIMITS.chunk_bytes).toString('base64')});}
const commit=(u,r)=>call('arcade_upload_asset',{action:'commit',upload_id:u.upload_id,expected_revision:r});
(async()=>{try{
 const opened=call('arcade_open_project',{mode:'new',game_id:'asset-probe',title:'Image transfer verification'}),p={project_id:opened.project_id},u=begin(p,image);
 reject(()=>commit(u,0),'INCOMPLETE_UPLOAD');reject(()=>call('arcade_upload_asset',{action:'status',upload_id:u.upload_id},'other'),'NOT_FOUND');
 reject(()=>call('arcade_upload_asset',{action:'chunk',upload_id:u.upload_id,chunk_index:0,data_base64:'%%%'}),'INVALID_BASE64');
 chunks(u,image);chunks(u,image);ok(call('arcade_get_project',p).files.length===0,'temporary chunks are invisible');
 const corrupt=Buffer.from(image);corrupt[20]^=1;reject(()=>chunks(u,corrupt),'CHUNK_CONFLICT');
 const c=commit(u,0);ok(c.revision===1&&c.width===2&&c.height===2&&c.alpha,'PNG full decode and alpha');ok(commit(u,0).revision===1,'commit retry returns durable receipt');
 w=createWorkspace({root,publicUrl:()=> 'http://127.0.0.1:19410',status:()=>({})});ok(commit(u,0).revision===1,'commit retry after restart');
 ok(hash(w.preview(p.project_id,call('arcade_get_project',p).preview_url.split('/')[5],'assets/hero.png'))===hash(image),'preview exact bytes');
 reject(()=>begin(p,image),'PATH_EXISTS');
 for(const n of ['../x.png','a/../../x.png','CON.png','bad.png:ads','x\\z.png'])reject(()=>begin(p,image,n),'INVALID_PATH');
 const u2=begin(p,jpeg.encode({width:2,height:2,data:pixels},85).data,'hero.jpg','image/jpeg');const jpg=jpeg.encode({width:2,height:2,data:pixels},85).data;chunks(u2,jpg);
 call('arcade_write_files',{project_id:p.project_id,expected_revision:1,files:[{path:'note.txt',content:'concurrent edit'}]});reject(()=>commit(u2,1),'REVISION_CONFLICT');ok(commit(u2,2).mime_type==='image/jpeg','JPEG and conflict recovery');
 const wpDir=path.resolve(__dirname,'../../lib/image-codecs/node_modules/@jsquash/webp');const enc=await import(pathToFileURL(path.join(wpDir,'encode.js')));await enc.init(await WebAssembly.compile(fs.readFileSync(path.join(wpDir,'codec/enc/webp_enc.wasm'))));const webp=Buffer.from(await enc.default({width:2,height:2,data:new Uint8ClampedArray(pixels)}));
 const u3=begin(p,webp,'hero.webp','image/webp');chunks(u3,webp);ok(commit(u3,3).alpha,'WebP actual decode preserves alpha');
 for(const [b,m,n]of [[image.subarray(0,40),'image/png','broken.png'],[Buffer.from('<svg/>'),'image/png','fake.png'],[image,'image/jpeg','fake.jpg']]){const z=begin(p,b,n,m);chunks(z,b);reject(()=>commit(z,4),'INVALID_IMAGE');call('arcade_upload_asset',{action:'abort',upload_id:z.upload_id});}
 const big=Buffer.from(image);big.writeUInt32BE(4097,16);const z=begin(p,big,'huge.png');chunks(z,big);reject(()=>commit(z,4),'INVALID_IMAGE');call('arcade_upload_asset',{action:'abort',upload_id:z.upload_id});
 const aborted=begin(p,image,'abort.png');call('arcade_upload_asset',{action:'abort',upload_id:aborted.upload_id});reject(()=>chunks(aborted,image),'UPLOAD_ABORTED');
 const files={'index.html':'<!doctype html><img src="assets/hero.png"><script type="module" src="main.mjs"></script>','main.mjs':'export const n=1;','game.json':JSON.stringify({title:'Image transfer verification',hidden:true}),'CREDITS.txt':'Technical fixture; independent test content.','note.txt':'concurrent edit'};
 files['RIGHTS_MANIFEST.json']=JSON.stringify({files:[...Object.keys(files),...call('arcade_get_project',p).files.filter(f=>!f.editable).map(f=>f.path)].map(path=>({path,method:'Technical fixture original bytes and code'}))});
 const ready=call('arcade_write_files',{project_id:p.project_id,expected_revision:4,files:Object.entries(files).map(([path,content])=>({path,content}))});
 const v=call('arcade_validate_project',p);ok(v.valid,'assets, ES module, paths and rights validate');ok(!call('arcade_get_project',p).needs_validation,'validation is bound to revision');
 const pub=call('arcade_publish_project',{project_id:p.project_id,expected_revision:ready.revision,reviewed:true});const zip=fs.readFileSync(path.join(root,'import',pub.basename+'.zip'));ok(zip.includes(image)&&zip.includes(webp),'ZIP preserves PNG/WebP exact bytes');
 const installed=path.join(root,'titles/asset-probe');fs.mkdirSync(installed);let off=0;while(zip.readUInt32LE(off)===0x04034b50){const size=zip.readUInt32LE(off+18),len=zip.readUInt16LE(off+26),start=off+30+len,name=zip.toString('utf8',off+30,start);const dest=path.join(installed,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,zip.subarray(start,start+size));off=start+size;}
 ok(call('arcade_get_project',p).publication.status==='installed','installed project and revision match');
 const meta=JSON.parse(fs.readFileSync(path.join(installed,'game.json')));meta.studioRevision--;fs.writeFileSync(path.join(installed,'game.json'),JSON.stringify(meta));ok(call('arcade_get_project',p).publication.status!=='installed','old revision never treated as current installation');
 console.log(JSON.stringify({passed:count,root,project_id:p.project_id,revision:ready.revision}));
}finally{if(!process.env.ASSET_TEST_ROOT)fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
