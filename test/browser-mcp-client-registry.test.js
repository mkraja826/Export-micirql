import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserMcpClientRegistry,registrationPolicy} from '../src/browser-mcp-client-registry.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const callback='https://client.example/callback',other='https://other.example/callback';
test('registration accepts only approved exact callback URLs and public PKCE clients',async()=>{
 const registry=new BrowserMcpClientRegistry(memory(),new Set([callback]));
 for(const input of [{redirect_uris:['https://client.example/other']},{redirect_uris:[callback],token_endpoint_auth_method:'client_secret_basic'},{redirect_uris:[callback],grant_types:['client_credentials']},{redirect_uris:[callback],scope:'admin'},{redirect_uris:[callback],application_type:'native'}])await assert.rejects(registry.register(input,1000));
 const result=await registry.register({redirect_uris:[callback],client_name:'Unverified claim'},1000);
 assert.match(result.client_id,/^dcr_[a-f0-9]{32}$/);assert.equal(result.client_secret,undefined);assert.equal(result.client_name,undefined);
 assert.deepEqual(await registry.list(),[[result.client_id,[callback]]]);
});
test('concurrent duplicate callback sets reuse one bounded registration',async()=>{
 const storage=memory(),registry=new BrowserMcpClientRegistry(storage,new Set([callback,other]));
 const [a,b]=await Promise.all([registry.register({redirect_uris:[callback,other]},1000),registry.register({redirect_uris:[other,callback]},1001)]);
 assert.equal(a.client_id,b.client_id);assert.equal((await registry.list()).length,1);
 const restricted=new BrowserMcpClientRegistry(storage,new Set([callback]));
 assert.deepEqual(await restricted.list(),[]);
});
test('registration policy rejects invalid schemes, fragments and duplicate URLs',()=>{
 for(const value of [['http://client.example/callback'],[callback+'#fragment'],[callback,callback]])assert.throws(()=>registrationPolicy({BROWSER_MCP_REGISTRATION_REDIRECTS:JSON.stringify(value)}));
 assert.deepEqual([...registrationPolicy({})],[]);
});
