import assert from 'node:assert/strict';
import { newGame, place, step, goalDone, goalFor, claimMission, validateState, clearFactory, upgrade, tileIndex, MACHINES, PRODUCTS, rowsFor } from '../../titles/mini-factory/engine.mjs';
// 해답을 주입하지 않고 실제 설치 API와 생산 규칙만으로 20개 주문을 해결한다.
const campaign = newGame(), proof = [];
function line(s, product, y = 2) {
  const types = ['miner', 'belt', 'belt', 'belt', 'belt', 'belt', 'belt', 'dock'];
  if (product !== 'ore') types[2] = 'furnace';
  if (product === 'gear' || product === 'robot') types[3] = 'press';
  if (product === 'robot') types[4] = 'assembler';
  for (let x = 0; x < 8; x++) assert.equal(place(s, x, y, types[x], 0).ok, true, `설치 실패 ${product} ${x} money=${s.money}`);
}
for (let n = 0; n < 20; n++) {
  const m = goalFor(campaign);
  for (const [product, target] of Object.entries(m.goals)) {
    line(campaign, product);
    let ticks = 0;
    while ((campaign.delivered[product] || 0) < target && ticks++ < 40000) step(campaign, .05);
    assert.ok(ticks < 40000, `생산 정체: ${n + 1} ${product}`);
  }
  assert.ok(goalDone(campaign));
  const before = campaign.money, result = claimMission(campaign);
  assert.equal(campaign.money, before + m.reward);
  assert.equal(result.index, n); assert.ok(validateState(campaign, 'campaign'));
  proof.push({ mission: n + 1, stars: result.stars, money: campaign.money });
}
assert.equal(campaign.finished, true); assert.equal(campaign.stars.length, 20); assert.equal(claimMission(campaign), null);
// 모든 생산 단계, 경계, 회수 환급, 해금 조건, 업그레이드를 확인한다.
const initial = newGame();
assert.equal(place(initial, 1, 1, 'miner').ok, false);
assert.equal(place(initial, 0, 6, 'miner').ok, false);
assert.equal(place(initial, 2, 2, 'assembler').ok, false);
assert.equal(place(initial, -1, 0, 'belt').ok, false);
assert.equal(place(initial, 8, 0, 'belt').ok, false);
assert.equal(place(initial, 2.2, 0, 'belt').ok, false);
const money = initial.money; place(initial, 2, 2, 'belt'); place(initial, 2, 2, 'erase'); assert.equal(initial.money, money);
const blocked = newGame('sandbox');
for (let i = 0; i < 1000; i++) step(blocked, .05);
assert.equal(blocked.totalShipped, 0); assert.ok(blocked.grid[tileIndex(0, 2)].item);
place(blocked, 2, 2, 'belt'); for (let i = 0; i < 300; i++) step(blocked, .05); assert.ok(blocked.totalShipped > 0);
const sandbox = newGame('sandbox');
assert.ok(upgrade(sandbox)); assert.ok(upgrade(sandbox)); assert.equal(upgrade(sandbox), false);
line(sandbox, 'robot', 2); line(sandbox, 'robot', 6); line(sandbox, 'robot', 9);
for (let i = 0; i < 10000; i++) step(sandbox, .05);
assert.ok(sandbox.delivered.robot > 500); assert.ok(validateState(sandbox, 'sandbox'));
const assetValue = sandbox.grid.filter(Boolean).reduce((a,t) => a + MACHINES[t.type].cost, 0), cashBefore = sandbox.money;
clearFactory(sandbox); assert.equal(sandbox.money, cashBefore + assetValue); assert.ok(sandbox.grid.every(t => t === null));
// 똑같은 이동 대상으로 몰리는 컨베이어: 제품 복제/소실 없이 한 개씩만 받는다.
const collision = newGame('sandbox'); clearFactory(collision);
place(collision, 2, 2, 'belt');place(collision, 1, 2, 'belt', 0);place(collision, 2, 1, 'belt', 1);
collision.grid[tileIndex(1,2)].item='ore';collision.grid[tileIndex(2,1)].item='plate';
step(collision,.05);assert.equal(collision.grid.filter(t=>t?.item).length,2);
// 1,000개의 무작위 배치에서 상태·범위·제품 개수·자산 회계 불변식을 검증한다.
let seed = 78231;
function rand(n) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; }
const types = Object.keys(MACHINES);
for(let test=0;test<1000;test++){
  const s=newGame('sandbox');
  for(let k=0;k<60;k++){const x=rand(8),y=rand(10),type=types[rand(types.length)];place(s,x,y,type,rand(4));}
  for(let k=0;k<80;k++)step(s,.05);
  assert.ok(validateState(s,'sandbox'),`무작위 배치 ${test}`);
  assert.ok(s.grid.filter(t=>t?.item).length<=80);
  assert.ok(s.money>=0);
  const serialized=JSON.parse(JSON.stringify(s));assert.ok(validateState(serialized,'sandbox'));
}
for(const mutate of [s=>s.money=-1,s=>s.grid.pop(),s=>s.upgrade=99,s=>s.grid[0]={type:'unknown'},s=>s.elapsed=Infinity,s=>s.mission=20]){
  const s=newGame();mutate(s);assert.equal(validateState(s,'campaign'),false);
}
console.log(JSON.stringify({ok:true,missions:proof,randomLayouts:1000,fullFactoryRobots:sandbox.delivered.robot,checks:['생산 4단계','20개 주문','출구 막힘·재개','제품 충돌','회수 환급','해금·확장','속도 연구','손상 상태 거부']},null,2));
