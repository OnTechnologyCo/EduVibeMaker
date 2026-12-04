const fs=require('fs');
for (const f of process.argv.slice(2)) {
const j=JSON.parse(fs.readFileSync(f,"utf8"));
console.log("==",f);
console.log("images",JSON.stringify(j.images));
console.log("textures",JSON.stringify(j.textures));
console.log("materials",JSON.stringify(j.materials));
console.log("meshes",j.meshes.map(m=>m.name+":"+m.primitives.length+" attrs="+Object.keys(m.primitives[0].attributes)+" mat="+m.primitives.map(p=>p.material)+" n="+m.primitives.map(p=>j.accessors[p.attributes.POSITION].count)));
console.log("meshnodes", j.nodes.filter(n=>n.mesh!=null).map(n=>n.name+" skin="+n.skin));
console.log("skins",(j.skins||[]).map(s=>s.joints.length), "anims", (j.animations||[]).length, "ext", j.extensionsUsed);
}
