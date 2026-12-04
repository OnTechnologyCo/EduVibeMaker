// 예제: callback은 동기식이며 외부 요청/타이머를 실행하지 않는다.
export function openRewards(gameId) {
 return new Promise((resolve,reject)=>{
  const r=indexedDB.open('arcade:'+gameId+':rewards',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('state');};
  r.onerror=()=>reject(r.error);r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result);};
 });
}
export function transactReward(db,requestId,mutate) {
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readwrite'),store=tx.objectStore('state');let result;
  tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error||new Error('SAVE_ABORTED'));
  const r=store.get('main');
  r.onsuccess=()=>{
   try {
    const state=r.result||{version:1,coins:0,tickets:3,inventory:{},history:{},pity:{epic:0,legendary:0},firstClears:{},requests:{}};
    if(Object.hasOwn(state.requests,requestId)){result=state.requests[requestId];return;}
    result=mutate(state);if(result?.then)throw Error('MUTATE_MUST_BE_SYNCHRONOUS');
    state.requests[requestId]=result;store.put(state,'main');
   } catch { tx.abort(); }
  };
 });
}
