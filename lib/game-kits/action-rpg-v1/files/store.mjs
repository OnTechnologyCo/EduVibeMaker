// Separate template database; no access to cloud-mender or operating user data.
const DB='arcade-action-rpg-starter-v1';let database;
export function openStore(){if(database)return Promise.resolve(database);return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Close other template tabs to upgrade storage'));r.onsuccess=()=>{database=r.result;database.onversionchange=()=>{database.close();database=null;};resolve(database);};});}
const initial=()=>({version:1,coins:0,receipts:{},settings:{lang:'ko',sound:true,effects:true,graphics:'auto'},checkpoint:null});
export async function transact(fn){const db=await openStore();return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite'),s=tx.objectStore('state'),r=s.get('main');let value;r.onsuccess=()=>{try{const state=r.result||initial();if(state.version!==1)throw Error('Unsupported template save version; data retained');value=fn(state);s.put(state,'main');}catch(e){tx.abort();reject(e);}};tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error||Error('Storage failed'));tx.onabort=()=>reject(tx.error||Error('Storage transaction aborted'));});}
export const load=()=>transact(s=>structuredClone(s));
export const checkpoint=run=>transact(s=>{if(!s.receipts[run.id])s.checkpoint=structuredClone(run);});
export const settings=patch=>transact(s=>Object.assign(s.settings,patch));
export const reward=run=>transact(s=>{if(s.receipts[run.id])return s.receipts[run.id];const r={run_id:run.id,mission:run.mission,coins:40+run.mission*10,bonus:crypto.getRandomValues(new Uint32Array(1))[0]%3,at:Date.now()};s.coins+=r.coins;s.receipts[run.id]=r;s.checkpoint=null;return r;});
