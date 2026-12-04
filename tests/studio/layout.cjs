'use strict';
const puppeteer = require('puppeteer-core'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true }); const report = [];
  try {
    for (const id of ['ludo', 'mahjong', 'block-puzzle']) {
      const page = await browser.newPage(); const errors = [], external = [];
      page.on('pageerror', e => errors.push(e.message)); page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:18192/')) external.push(r.url()); });
      for (const size of [{width:390,height:844}, {width:360,height:640}, {width:1280,height:800}]) {
        await page.setViewport({...size,isMobile:size.width<600,hasTouch:size.width<600});
        await page.goto(`http://127.0.0.1:18192/${id}/`,{waitUntil:'networkidle0'});
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight), id+' overflow '+size.width);
        const hiddenButtons = await page.evaluate(()=>[...document.querySelectorAll('button,a[href="/"]')].filter(e=>{
          const s=getComputedStyle(e),r=e.getBoundingClientRect(); if(!r.width||!r.height||s.visibility==='hidden'||e.disabled||r.top<0||r.bottom>innerHeight) return false;
          let node=e;while(node){if(getComputedStyle(node).display==='none'||getComputedStyle(node).opacity==='0')return false;node=node.parentElement;}
          // Exclude controls intentionally behind a visible modal.
          const at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
          if(at?.closest('.overlay,.modal,.sheet')&&!e.closest('.overlay,.modal,.sheet'))return false;
          return at!==e&&!e.contains(at);
        }).map(e=>e.id||e.textContent.trim()));
        report.push({id,...size,coveredButtons:hiddenButtons});
        if(size.width===390)await page.screenshot({path:path.join(shots,id+'-start.png')});
      }
      const session = await page.createCDPSession(); await session.send('Performance.enable');
      const before = await session.send('Performance.getMetrics'); await new Promise(r=>setTimeout(r,1200)); const after = await session.send('Performance.getMetrics');
      const metric=(m,key)=>m.metrics.find(x=>x.name===key)?.value||0;
      report.push({id,scriptMillisecondsPerSecond:(metric(after,'ScriptDuration')-metric(before,'ScriptDuration'))/1.2*1000,domNodes:metric(after,'Nodes'),external,errors});
      assert.equal(errors.length,0);assert.equal(external.length,0);
      await page.setViewport({width:360,height:216});await page.goto(`http://127.0.0.1:18192/${id}/cover.svg`);await page.screenshot({path:path.join(shots,id+'-cover.png')});
      await page.close();
    }
    const page=await browser.newPage();await page.setViewport({width:1100,height:900});
    // Screenshot the actual hub restricted to the three packaged IDs, without changing source data.
    await page.setRequestInterception(true);page.on('request',async req=>{
      if(req.url().endsWith('/api/games')){const games=await(await fetch(req.url())).json();return req.respond({contentType:'application/json',body:JSON.stringify(games.filter(g=>['ludo','mahjong','block-puzzle'].includes(g.id)))});}
      req.continue();
    });
    await page.goto('http://127.0.0.1:18192/',{waitUntil:'networkidle0'});await page.screenshot({path:path.join(__dirname,'../../manual/hub.png'),fullPage:true});
    fs.writeFileSync(path.join(__dirname,'layout-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
