export function openReportStore({indexedDB=globalThis.indexedDB,maxReports=50,maxBytes=2000000}={}){
 if(!Number.isInteger(maxReports)||maxReports<1||maxReports>1000||!Number.isInteger(maxBytes)||maxBytes<1||maxBytes>10000000)throw Error('Invalid limits');
 const dbPromise=new Promise((resolve,reject)=>{
  const req=indexedDB.open('micirql-local-reports',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('reports',{keyPath:'id'});
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
 const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 async function transact(mode,fn){
  const db=await dbPromise,tx=db.transaction('reports',mode);
  const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Transaction aborted'));});
  try{const result=await fn(tx.objectStore('reports'));await done;return result;}
  catch(e){try{tx.abort();}catch{}await done.catch(()=>{});throw e;}
 }
 return {
  async save(owner,report){
   if(typeof owner!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(owner))throw Error('Invalid owner');
   const json=JSON.stringify(report);
   if(typeof json!=='string'||new TextEncoder().encode(json).length>maxBytes)throw Error('Report too large');
   const id=crypto.randomUUID(),createdAt=Date.now();
   await transact('readwrite',async store=>{
    const rows=await request(store.getAll());
    rows.sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
    for(const row of rows.slice(0,Math.max(0,rows.length-maxReports+1)))await request(store.delete(row.id));
    await request(store.put({id,owner,createdAt,json}));
   });return id;
  },
  async get(owner,id){const row=await transact('readonly',s=>request(s.get(id)));return row?.owner===owner?JSON.parse(row.json):null;},
  async remove(owner,id){return transact('readwrite',async s=>{const row=await request(s.get(id));if(row?.owner===owner)await request(s.delete(id));});}
 };
}
