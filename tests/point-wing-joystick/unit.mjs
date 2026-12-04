import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {joystickVector,STICK_RADIUS,STICK_DEAD_ZONE,Controls} from '../../titles/point-wing/input.mjs';
import {Engine} from '../../titles/point-wing/engine.mjs';
const report={samples:0,checks:[]};
for(let x=-160;x<=160;x+=2)for(let y=-160;y<=160;y+=2){const v=joystickVector(x,y);assert.ok(Math.hypot(v.x,v.y)<=1+1e-12);assert.ok(Math.hypot(v.knobX,v.knobY)<=STICK_RADIUS+1e-9);if(Math.hypot(x,y)<=STICK_DEAD_ZONE)assert.equal(v.strength,0);if(Math.hypot(x,y)>=STICK_RADIUS)assert.equal(v.strength,1);assert.equal(Math.sign(v.x)||0,Math.sign(x)*Number(v.strength>0)||0);report.samples++;}
for(const [x,y] of [[NaN,1],[Infinity,0],[0,-Infinity],[0,0]])assert.equal(joystickVector(x,y).strength,0);
assert.equal(joystickVector(24,0).strength,.5);assert.equal(joystickVector(42,0).strength,1);
report.checks.push('radial dead zone, proportional speed, circular saturation, finite input');
function simulate(v,keys=[]){const e=new Engine({seed:7});e.p.x=e.p.tx=240;e.p.y=e.p.ty=380;e.p.inv=100;const ctl={active:()=>true,engine:()=>e,keys:new Set(keys),vector:v,stop(){e.p.tx=e.p.x;e.p.ty=e.p.y;}};const before={x:e.p.x,y:e.p.y};for(let i=0;i<12;i++){Controls.prototype.update.call(ctl,1/60);e.step(1/60);}return {e,ctl,distance:Math.hypot(e.p.x-before.x,e.p.y-before.y)};}
const full=simulate(joystickVector(42,0)),half=simulate(joystickVector(24,0)),diagonal=simulate(joystickVector(42,42));assert.ok(Math.abs(full.distance-half.distance*2)<1e-8);assert.ok(Math.abs(full.distance-diagonal.distance)<1e-8);
report.checks.push('half deflection = half speed; diagonal speed equals axial speed');
const still=simulate(joystickVector(0,0));assert.equal(still.distance,0);full.ctl.vector=joystickVector(0,0);const x=full.e.p.x,y=full.e.p.y;for(let i=0;i<30;i++){Controls.prototype.update.call(full.ctl,1/60);full.e.step(1/60);}assert.equal(full.e.p.x,x);assert.equal(full.e.p.y,y);
const keyboard=simulate(joystickVector(-42,0),['ArrowRight']);assert.ok(keyboard.e.p.x>240);report.checks.push('neutral immediately stops; keyboard takes priority');
const old=new Engine({seed:7}).serialize();old.p.tx=430;old.p.ty=100;const restored=Engine.restore(old);assert.equal(restored.phase,'paused');assert.equal(restored.p.x,old.p.x);await fs.writeFile(new URL('./old-run-fixture.json',import.meta.url),JSON.stringify({version:1,id:'legacy-1.0.0',engine:old}));
report.pass=true;await fs.writeFile(new URL('./unit-report.json',import.meta.url),JSON.stringify(report,null,2));console.log('JOYSTICK UNIT PASS',JSON.stringify(report));
