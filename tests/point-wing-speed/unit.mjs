import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {Engine,SHIPS} from '../../titles/point-wing/engine.mjs';
import {Controls,joystickVector,FLIGHT_SPEED_SCALE} from '../../titles/point-wing/input.mjs';
const baseline=JSON.parse((await fs.readFile(new URL('./baseline.json',import.meta.url),'utf8')).replace(/^\uFEFF/,''));
const old=await import(pathToFileURL(baseline.backup+'/source/input.mjs'));
assert.equal(FLIGHT_SPEED_SCALE,.5);const report={comparisons:[],checks:[]};
function simulate(C,vector,ship,keys=[]){const e=new Engine({ship,seed:19,autoNova:false});Object.assign(e.p,{x:240,tx:240,y:380,ty:380,inv:20});const ctl={active:()=>true,engine:()=>e,keys:new Set(keys),vector,stop(){e.p.tx=e.p.x;e.p.ty=e.p.y;}};for(let i=0;i<12;i++){C.prototype.update.call(ctl,1/60);e.step(1/60);}return {distance:Math.hypot(e.p.x-240,e.p.y-380),e,ctl};}
for(const s of SHIPS)for(const [label,vector,keys] of [['full',joystickVector(42,0),[]],['half',joystickVector(24,0),[]],['diagonal',joystickVector(-42,-42),[]],['keyboard',joystickVector(0,0),['ArrowUp']]]){const before=simulate(old.Controls,vector,s.id,keys),after=simulate(Controls,vector,s.id,keys);assert.ok(Math.abs(after.distance/before.distance-.5)<1e-9);report.comparisons.push({ship:s.id,input:label,oldDistance:before.distance,newDistance:after.distance,ratio:after.distance/before.distance});after.ctl.vector=joystickVector(0,0);after.ctl.keys.clear();const p={x:after.e.p.x,y:after.e.p.y};for(let i=0;i<60;i++){Controls.prototype.update.call(after.ctl,1/60);after.e.step(1/60);}assert.equal(after.e.p.x,p.x);assert.equal(after.e.p.y,p.y);assert.equal(after.e.p.speed,SHIPS.find(x=>x.id===s.id).speed);}
for(const x of [0,3,6])assert.equal(simulate(Controls,joystickVector(x,0),'falcon').distance,0);
const e=new Engine();e.p.tx=400;const restored=Engine.restore(e.serialize());restored.resume();const ctl={active:()=>true,engine:()=>restored,keys:new Set(),vector:joystickVector(0,0),stop(){restored.p.tx=restored.p.x;restored.p.ty=restored.p.y;}};Controls.prototype.update.call(ctl,1/60);const x=restored.p.x;restored.step(1/60);assert.equal(restored.p.x,x);
report.checks=['3 ships × 4 input types exactly 50% of 1.0.1 speed','neutral/dead-zone/release stop without inertia','saved base ship speed preserved; stale absolute target discarded'];report.pass=true;await fs.writeFile(new URL('./unit-report.json',import.meta.url),JSON.stringify(report,null,2));console.log('SPEED UNIT PASS',JSON.stringify(report));
