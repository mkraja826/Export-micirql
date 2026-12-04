import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=resolve('.');
for(const redirect of [false,true]){
 let calls=0;
 const script=`import {createGithubLogin} from './src/browser-github-login.js'; export default {async fetch(){const login=createGithubLogin({clientId:'fixture-client',clientSecret:'fixture-secret-not-real'});try{const result=await login.exchange({code:'fixture-code',attempt:await login.begin()});return Response.json({ok:result.provider==='github'});}catch(e){return Response.json({ok:false,reason:e.reason});}}}`;
 const modules=[{type:'ESModule',path:resolve(root,'probe.js'),contents:script},...['browser-github-login.js','browser-environment.js','request-limits.js'].map(file=>({type:'ESModule',path:resolve(root,'src',file),contents:readFileSync(resolve(root,'src',file),'utf8')}))];
 const mf=new Miniflare(convertV4MiniflareOptions({modules,compatibilityDate:'2026-10-15',outboundService:async request=>{calls++;if(redirect)return new Response(null,{status:302,headers:{Location:'https://untrusted.example/'}});return Response.json(request.method==='POST'?{access_token:'fixture-token',token_type:'bearer',scope:'read:user'}:{id:123});}}));
 try{const r=await mf.dispatchFetch('http://localhost/');const result=await r.json();assert.equal(result.ok,!redirect);assert.equal(calls,redirect?1:2);console.log(JSON.stringify({redirect,passed:true,calls}));}finally{await mf.dispose();}
}
