import test from 'node:test';
import assert from 'node:assert/strict';
import {routeBrowserAccount} from '../src/browser-account-router.js';
import {BrowserAccountStorage} from '../src/browser-account-storage.js';
import {createBrowserAuth} from '../src/browser-auth.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({
 get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),
 list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))
 });data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const secret='a1'.repeat(32);
function fixture(){
 const objects=new Map(),env={BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_SESSION_SECRET:secret};
 env.BROWSER_ACCOUNTS={idFromName:n=>n,get(n){if(!objects.has(n))objects.set(n,new BrowserAccountStorage({storage:memory()},env));return objects.get(n);}};
 const send=(path,body,headers={})=>routeBrowserAccount(new Request('https://tools.micirql.com/api/browser/'+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)}),env);
 return {env,objects,send};
}
test('feature flag and auth reject requests before touching account storage',async()=>{
 const f=fixture();f.env.BROWSER_ACCOUNTS_ENABLED='false';
 assert.equal((await f.send('pair/issue',{})).status,404);
 f.env.BROWSER_ACCOUNTS_ENABLED='true';
 assert.equal((await f.send('pair/issue',{})).status,401);
 assert.equal(f.objects.size,0);
});
test('real signed session, pairing and device isolation through mocked namespace',async()=>{
 const f=fixture(),auth=createBrowserAuth({sessionSecret:secret});
 const session=await auth.issueSession('a'),headers={Authorization:'Bearer '+session.token};
 const issue=await f.send('pair/issue',{owner:'b'},headers);assert.equal(issue.status,200);
 const {code}=await issue.json();assert.equal(f.objects.has('b'),false);
 const wrong=await f.send('pair/redeem',{code,deviceId:'d'},{'X-Micirql-Account':'b'});assert.notEqual(wrong.status,200);
 const redeemed=await f.send('pair/redeem',{code,deviceId:'d'},{'X-Micirql-Account':'a'});assert.equal(redeemed.status,200);
 const {token}=await redeemed.json();
 const deviceHeaders={Authorization:'Bearer '+token,'X-Micirql-Account':'a','X-Micirql-Device':'d'};
 assert.equal((await f.send('device/status',{},deviceHeaders)).status,200);
 assert.equal((await f.send('device/status',{}, {...deviceHeaders,'X-Micirql-Account':'b'})).status,403);
 assert.equal((await f.send('pair/issue',{},deviceHeaders)).status,403);
 assert.equal((await f.send('pair/revoke',{deviceId:'d'},headers)).status,200);
 assert.equal((await f.send('device/status',{},deviceHeaders)).status,403);
});
test('oversized request rejected before namespace access',async()=>{
 const f=fixture(),auth=createBrowserAuth({sessionSecret:secret}),s=await auth.issueSession('a');
 assert.equal((await f.send('pair/issue',{padding:'x'.repeat(17000)},{Authorization:'Bearer '+s.token})).status,413);
 assert.equal(f.objects.size,0);
});
