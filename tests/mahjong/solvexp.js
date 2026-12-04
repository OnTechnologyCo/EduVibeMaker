const src=require('fs').readFileSync('extracted.js','utf8');
const base=src.slice(src.indexOf('// ==MODEL START=='),src.indexOf('// ==MODEL END=='));
for (const [first, cap, noise, sharedSeen] of [[0.35,'Math.max(800, budget * 0.08)',1.5,1],[0.1,'400',3,1],[0.1,'250',4,1],[0.1,'400',3,0],[0.05,'150',6,0],[0.1,'600',2,0]]) {
  let m = base.replace('budget * 0.35', 'budget * '+first).replace('Math.max(800, budget * 0.08)', cap).replace('const noise = attempt === 0 ? 0 : 1.5', 'const noise = attempt === 0 ? 0 : '+noise);
  if (!sharedSeen) m = m.replace('const rem = rem0.slice(), path = []', 'if (attempt) seen.clear(); const rem = rem0.slice(), path = []');
  const M=new Function(m+';return {generateDeal,solve,reshuffle,rng}')();
  let f=0,t=Date.now(),worst=0;
  for(let lv=1;lv<=200;lv++){const d=M.generateDeal(lv);const s=Date.now();if(!M.solve(d.L,new Array(d.L.n).fill(false),d.faces,12000))f++;
    const rem=new Array(d.L.n).fill(false); for(const [a,b] of d.order.slice(0,d.order.length/3|0)) rem[a]=rem[b]=true; const r=M.reshuffle(d.L,rem,d.faces,M.rng(lv)); if(!M.solve(d.L,rem,r.faces,12000))f++;
    worst=Math.max(worst,Date.now()-s)}
  console.log(first,cap,noise,sharedSeen,'fails',f,'total',Date.now()-t,'worst',worst);
}
