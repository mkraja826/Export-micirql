import test from 'node:test';
import assert from 'node:assert/strict';
import {createGoogleLogin} from '../src/browser-google-login.js';
import {createGithubLogin,GithubLoginError} from '../src/browser-github-login.js';
import {BrowserLoginState} from '../src/browser-login-state.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k)});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const secret='test-only-secret-1234567890';
const googleConfig={clientId:'example.apps.googleusercontent.com',clientSecret:secret,redirectUri:'https://tools.micirql.com/api/browser/login/callback'};
const githubConfig={clientId:'example-client',clientSecret:secret};

test('GitHub failures expose only fixed diagnostic categories',async()=>{
 for(const [reply,reason] of [
  [()=>{throw Error('private-upstream-secret');},'token_request'],
  [()=>new Response('private-upstream-secret',{status:403}),'token_http'],
  [()=>new Response('private-upstream-secret'),'token_json'],
  [()=>Response.json({error:'private-upstream-secret'}),'token_rejected'],
  [()=>Response.json(null),'token_invalid']
 ]){
  const login=createGithubLogin({...githubConfig,fetcher:async()=>reply()});
  await assert.rejects(login.exchange({code:'private-code',attempt:await login.begin()}),error=>{
   assert.ok(error instanceof GithubLoginError);assert.equal(error.reason,reason);
   assert.doesNotMatch(error.stack,/private-upstream-secret|private-code/);return true;
  });
 }
 const login=createGithubLogin({...githubConfig,fetcher:async(url,options)=>options.method==='POST'?Response.json({access_token:'private-token',token_type:'bearer',scope:'read:user'}):new Response('private-profile',{status:403})});
 await assert.rejects(login.exchange({code:'private-code',attempt:await login.begin()}),error=>error.reason==='profile_http');
});
test('both providers use PKCE and minimal identity scopes',async()=>{
 for(const [factory,config,provider,scope] of [[createGoogleLogin,googleConfig,'google','openid'],[createGithubLogin,githubConfig,'github','read:user']]){
  const login=factory(config),attempt=await login.begin(),url=new URL(attempt.authorizationUrl);
  assert.equal(attempt.provider,provider);assert.equal(url.searchParams.get('scope'),scope);
  assert.equal(url.searchParams.get('state'),attempt.state);
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.equal(url.searchParams.get('code_challenge'),Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(attempt.verifier))).toString('base64url'));
  assert.notEqual(attempt.verifier,attempt.state);
 }
});
test('Google and GitHub exchange verified provider IDs, not email or username',async()=>{
 const owners=[];
 for(const [factory,config,provider] of [[createGoogleLogin,googleConfig,'google'],[createGithubLogin,githubConfig,'github']]){
  const calls=[];
  const login=factory({...config,fetcher:async(url,options)=>{
   calls.push({url,options});
   if(options.method==='POST')return Response.json({access_token:'test-token',token_type:'bearer',scope:'read:user'});
   return Response.json(provider==='google'?{sub:'123',email:'a@example.com'}:{id:123,login:'a',email:'a@example.com'});
  }});
  const attempt=await login.begin(),result=await login.exchange({code:'code',attempt});
  assert.equal(result.provider,provider);assert.ok(result.owner.startsWith(provider+'_'));
  assert.equal(calls.length,2);assert.equal(calls[0].options.body.get('code_verifier'),attempt.verifier);
  assert.equal(calls[1].options.headers.authorization,'Bearer test-token');
  assert.equal(calls[0].options.redirect,'manual');assert.equal(calls[1].options.redirect,'manual');owners.push(result.owner);
  await assert.rejects(login.exchange({code:'code',attempt:{...attempt,provider:'other'}}));
 }
 assert.notEqual(owners[0],owners[1]);
});

test('identity providers reject token redirects without following or requesting profiles',async()=>{
 for(const [factory,config] of [[createGoogleLogin,googleConfig],[createGithubLogin,githubConfig]]){
  let calls=0;
  const login=factory({...config,fetcher:async(url,options)=>{
   calls++;assert.equal(options.redirect,'manual');
   return new Response(null,{status:302,headers:{Location:'https://untrusted.example/steal'}});
  }});
  await assert.rejects(login.exchange({code:'test-code',attempt:await login.begin()}));assert.equal(calls,1);
 }
});
test('GitHub rejects excessive granted scopes before requesting identity',async()=>{
 let calls=0;const login=createGithubLogin({...githubConfig,fetcher:async()=>{calls++;return Response.json({access_token:'token',token_type:'bearer',scope:'repo,read:user'});}});
 await assert.rejects(login.exchange({code:'code',attempt:await login.begin()}));assert.equal(calls,1);
});
test('login state is browser and provider bound, single use and expiring',async()=>{
 const storage=new BrowserLoginState(memory()),login=createGoogleLogin({...googleConfig,now:()=>1000});
 const attempt=await login.begin(),binding='b'.repeat(43);
 await storage.save(attempt,binding,1000);
 assert.equal(await storage.consume(attempt.state,'c'.repeat(43),'google',1001),null);
 assert.equal(await storage.consume(attempt.state,binding,'github',1001),null);
 const results=await Promise.all([storage.consume(attempt.state,binding,'google',1001),storage.consume(attempt.state,binding,'google',1001)]);
 assert.equal(results.filter(Boolean).length,1);assert.equal(results.find(Boolean).provider,'google');
 const next=await login.begin();await storage.save(next,binding,1000);
 assert.equal(await storage.consume(next.state,binding,'google',next.expiresAt),null);
});
