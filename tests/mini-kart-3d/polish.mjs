import fs from 'node:fs';
const root='<repo-root>/titles/mini-kart/';
function edit(f,fn){const p=root+f;fs.writeFileSync(p,fn(fs.readFileSync(p,'utf8')));}
edit('game.mjs',s=>s.replace("import {Renderer,showroom,drawKart}","import {RaceAudio} from './audio3d.mjs';\nimport {Renderer,showroom,drawKart}").replace(/class Sound \{[\s\S]*?const sound=new Sound\(\);/,"const sound=new RaceAudio(()=>save.sound);").replace('updateHUD();return debug.snapshot();','renderer.cameraReady=false;updateHUD();return debug.snapshot();'));
edit('render.mjs',s=>s.replace('if(!this.cameraReady){this.camera.position.copy(desired);','if(this.camera.position.distanceTo(desired)>30)this.cameraReady=false;\n    if(!this.cameraReady){this.camera.position.copy(desired);'));
edit('car3d.mjs',s=>s.replace('lineTube(body,arc,.055,paint);',`const fv=[],fi=[];
      for(let k=0;k<=24;k++){const a=Math.PI*k/24;for(const x of [side*.82,side*1.19])fv.push(x,.49+Math.sin(a)*.59,z+Math.cos(a)*.64);if(k<24){const q=k*2;if(side>0)fi.push(q,q+1,q+2,q+1,q+3,q+2);else fi.push(q,q+2,q+1,q+1,q+2,q+3);}}
      const fg=new T.BufferGeometry();fg.setAttribute('position',new T.Float32BufferAttribute(fv,3));fg.setIndex(fi);fg.computeVertexNormals();mesh(body,fg,paint);
      lineTube(body,arc,.027,paint);`));
edit('world3d.mjs',s=>{
 const begin=s.indexOf('function mountainGeometry('),end=s.indexOf('\nfunction signTexture',begin);
 if(begin<0||end<0)throw Error('mountain anchor');
 s=s.slice(0,begin)+`// 여러 능선을 가진 완만한 산맥. 반복 원뿔/피라미드 형태를 피한다.
function mountainGeometry(seed){const v=[],idx=[],nx=40,nz=26;for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const x=i/nx*2-1,z=j/nz*2-1;const envelope=Math.pow(Math.max(0,1-x*x),.7)*Math.pow(Math.max(0,1-z*z),.7);const ridge=.4+.25*Math.sin(x*5.1+seed)+.15*Math.sin(x*11.7+z*3)+.15*Math.cos(z*7-x*3);v.push(x,envelope*Math.max(.1,ridge),z);if(i<nx&&j<nz){const a=j*(nx+1)+i;idx.push(a,a+nx+1,a+1,a+1,a+nx+1,a+nx+2);}}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(idx);g.computeVertexNormals();return g;}`+s.slice(end);
 s=s.replace('for(let i=0;i<24;i++){const a=i/24*Math.PI*2,r=310+rng()*220;batch.add(\'mountains\',mt,mountainMat,[Math.cos(a)*r,-3,Math.sin(a)*r],[45+rng()*65,35+rng()*85,45+rng()*65],[0,rng()*6,0],null,false);}',"for(let i=0;i<10;i++){const a=Math.PI*(1.01+i/10*.92),r=320+rng()*170;batch.add('mountains',mt,mountainMat,[Math.cos(a)*r,-3,Math.sin(a)*r],[68+rng()*64,track.def.theme==='dunes'?65+rng()*70:35+rng()*50,48+rng()*58],[0,rng(),0],null,false);}");
 // 両面看板では裏から文字が反転するため、背面を別の面で正向きに配置する。
 s=s.replace('const sign=mesh(root,new T.PlaneGeometry(7.4,2.6),new T.MeshBasicMaterial({map:tx,side:T.DoubleSide}),s.x,s.y+3.3,s.z);sign.rotation.y=-p.angle;',`const boardMat=new T.MeshBasicMaterial({map:tx});
      const sign=mesh(root,new T.PlaneGeometry(7.4,2.6),boardMat,s.x,s.y+3.3,s.z);sign.rotation.y=-p.angle;
      const reverse=sign.clone();reverse.rotation.y+=Math.PI;root.add(reverse);`);
 return s;
});
console.log('Camera snap, vehicle fenders, ridged landscape, layered engine audio updated');