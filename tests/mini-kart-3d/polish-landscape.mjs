import fs from 'node:fs';
const root='<repo-root>/titles/mini-kart/';
function edit(f,fn){const p=root+f;fs.writeFileSync(p,fn(fs.readFileSync(p,'utf8')));}
edit('world3d.mjs',s=>{
 s=s.replace('const vertices=[],indices=[],colors=[],rings=24','const vertices=[],indices=[],colors=[],uvs=[],rings=24');
 s=s.replace('vertices.push(x,h,z);','vertices.push(x,h,z);uvs.push(x/14,z/14);');
 s=s.replace("geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();return new T.Mesh(geo,material(0xffffff,{vertexColors:true,side:T.DoubleSide}));",`geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();
  const rng=random(track.def.seed+13),grain=texture(256,256,(g,w,h)=>{g.fillStyle='#bcc3b0';g.fillRect(0,0,w,h);for(let i=0;i<15000;i++){const b=Math.floor(140+rng()*90);g.strokeStyle='rgb('+b+','+(b+4)+','+b+')';g.lineWidth=.6+rng();g.beginPath();const x=rng()*w,y=rng()*h;g.moveTo(x,y);g.lineTo(x+rng()*2-1,y+2+rng()*4);g.stroke();}});grain.wrapS=grain.wrapT=T.RepeatWrapping;
  return new T.Mesh(geo,material(0xffffff,{vertexColors:true,side:T.DoubleSide,map:grain,bumpMap:grain,bumpScale:.07}));`);
 s=s.replace('const waterMat=new T.MeshStandardMaterial({color:theme.water,roughness:.25,metalness:.65,envMapIntensity:.6});',`const ripple=texture(128,128,(g,w,h)=>{const image=g.createImageData(w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,a=x/w*Math.PI*2,b=y/h*Math.PI*2;image.data[i]=128+Math.sin(a*6+b*3)*27+Math.cos(a*3-b*4)*12;image.data[i+1]=128+Math.cos(a*6+b*3)*18+Math.sin(a*4+b*7)*15;image.data[i+2]=245;image.data[i+3]=255;}g.putImageData(image,0,0);});ripple.colorSpace=T.NoColorSpace;ripple.wrapS=ripple.wrapT=T.RepeatWrapping;ripple.repeat.set(185,185);
    const waterMat=new T.MeshStandardMaterial({color:theme.night?0x103751:0x256a83,roughness:.34,metalness:.12,envMapIntensity:.42,normalMap:ripple,normalScale:new T.Vector2(.7,.7)});`);
 const anchor="const mt=mountainGeometry(track.def.seed),mountainMat=";
 const foliage=`// 路肩外側に独立作成の草の束を配置する。
    if(track.def.theme==='garden'){
      const blade=new T.BufferGeometry(),verts=[],ind=[];for(let b=0;b<4;b++){const a=b*Math.PI/4,dx=Math.cos(a)*.22,dz=Math.sin(a)*.22,j=b*3;verts.push(-dx,0,-dz,dx,0,dz,Math.sin(b)*.17,.65+Math.cos(b)*.13,Math.cos(b)*.18);ind.push(j,j+1,j+2);}blade.setAttribute('position',new T.Float32BufferAttribute(verts,3));blade.setIndex(ind);blade.computeVertexNormals();const grassMat=material(0x526936,{side:T.DoubleSide,roughness:1});
      for(let i=0;i<450;i++){const d=rng()*track.length,side=rng()>.5?-1:1,p=track.at(d,side*(track.width*(.92+rng()*.6))),near=track.nearest(p.x,p.y);if(near.distance<track.width*.87)continue;const v=worldPoint(p.x,p.y,heightAt(track,near.d)-.15);batch.add('grass',blade,grassMat,[v.x,v.y,v.z],[.6+rng(),.6+rng()*.6,.6+rng()],[0,rng()*6,0],null,false);}
    }
    `;
 s=s.replace(anchor,foliage+anchor);
 s=s.replace('this.sun.position.set(p.x-65,p.y+90,p.z-65);','if(this.water.material.normalMap){this.water.material.normalMap.offset.x=performance.now()*.000002;this.water.material.normalMap.offset.y=performance.now()*.000001;}\n    this.sun.position.set(p.x-65,p.y+90,p.z-65);');
 s=s.replace('路肩外側に独立作成の草の束を配置する。','노견 바깥에 독립 제작한 잔디 다발을 배치한다.');return s;
});
edit('render.mjs',s=>s.replace('new T.Vector2(800,600),.28,.32,1.05','new T.Vector2(800,600),.22,.32,1.35'));
console.log('Water ripples / grass texture / verge foliage / restrained bloom polished');