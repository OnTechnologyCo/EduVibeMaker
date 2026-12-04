const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const errs = [];
  const open = async (url, vp = { width: 390, height: 844, isMobile: true, hasTouch: true }) => {
    const p = await b.newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    await p.setViewport(vp); await p.goto(url, { waitUntil: 'networkidle0' }); return p;
  };
  const info = p => p.evaluate(() => ({ chips: [...document.querySelectorAll('.chip')].map(c => c.textContent + (c.getAttribute('aria-pressed') === 'true' ? '*' : '')), sections: [...document.querySelectorAll('.section h2')].map(h => h.textContent), cards: document.querySelectorAll('.card').length, hash: decodeURIComponent(location.hash) }));
  let p = await open('http://example.dyndns.org:18188/#' + encodeURIComponent('퍼즐'));
  console.log('hash 퍼즐:', JSON.stringify(await info(p)));
  await p.screenshot({ path: 'cats_filter.png' });
  p = await open('http://example.dyndns.org:18188/#nope');
  console.log('hash nope:', JSON.stringify(await info(p)));
  p = await open('http://example.dyndns.org:18188/');
  await p.evaluate(() => [...document.querySelectorAll('.more')][1].click()); await sleep(400);
  console.log('more btn (캐주얼):', JSON.stringify(await info(p)));
  const chips = await p.$$('.chip'); await chips[0].tap(); await sleep(300);
  console.log('back to 전체:', JSON.stringify(await info(p)));
  p = await open('http://example.dyndns.org:18188/');
  await p.evaluate(() => window.scrollTo(0, 900)); await sleep(300);
  await p.screenshot({ path: 'cats_scrolled.png' });
  p = await open('http://example.dyndns.org:18188/', { width: 1280, height: 900 });
  await p.screenshot({ path: 'cats_desktop.png', fullPage: true });
  console.log('errors:', errs.length ? errs : 'none');
  await b.close();
})();
