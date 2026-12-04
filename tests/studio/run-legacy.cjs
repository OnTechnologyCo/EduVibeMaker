// Run existing game tests against the current source/development server without editing the originals.
const fs = require('fs'), path = require('path'), Module = require('module');
const root = path.resolve(__dirname, '../..');
const selected = process.argv[2];
if (!/^(ludo|mahjong|block-puzzle)\/[a-z0-9.-]+\.js$/.test(selected || '')) throw new Error('Provide a game/test.js');
const file = path.join(root, 'tests', selected);
let text = fs.readFileSync(file, 'utf8');
text = text.replace(/C:\/Users\/USER\/\.goclaw\/workspace\/billionman\/games/g, root.replace(/\\/g, '/'));
text = text.replace(/require\('C:\/Users\/USER\/[^']*\/node_modules\/puppeteer-core'\)/g, "require('puppeteer-core')");
text = text.replace(/127\.0\.0\.1:18188/g, '127.0.0.1:18192');
const output = path.join(__dirname, 'legacy', selected.split('/')[0]); fs.mkdirSync(output, { recursive: true });
text = text.replace(/__dirname/g, JSON.stringify(output));
const mod = new Module(file, module); mod.filename = file; mod.paths = Module._nodeModulePaths(path.dirname(file)); mod._compile(text, file);
