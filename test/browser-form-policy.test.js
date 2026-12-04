import test from 'node:test';
import assert from 'node:assert/strict';
import {formNavigationHeaders} from '../src/browser-form-policy.js';
import {routeBrowserLogin} from '../src/browser-login-router.js';
const headers={'Content-Security-Policy':"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'};
test('form policy admits only explicit HTTPS origins and preserves other restrictions',()=>{
 const result=formNavigationHeaders(headers,['https://client.example/callback?code=private','https://client.example/other']);
 assert.equal(result['Content-Security-Policy'],"default-src 'none'; form-action 'self' https://client.example; base-uri 'none'; frame-ancestors 'none'");
 assert.equal(result['Referrer-Policy'],'origin');assert.equal(headers['Referrer-Policy'],'no-referrer');
 assert.ok(!result['Content-Security-Policy'].includes('private'));
 for(const value of ['http://client.example','https://user:password@client.example','https://*.example.com',"https://client.example';script-src"])assert.throws(()=>formNavigationHeaders(headers,[value]));
 assert.throws(()=>formNavigationHeaders({'Content-Security-Policy':"default-src 'none'"},[]));
});
test('login page allows configured providers only; account errors retain self-only forms',async()=>{
 const env={BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_ACCOUNTS:{},BROWSER_SESSION_SECRET:'a1'.repeat(32),GITHUB_CLIENT_ID:'fixture-client',GITHUB_CLIENT_SECRET:'fixture-secret-not-real'};
 const page=await routeBrowserLogin(new Request('https://tools.micirql.com/api/browser/login'),env);
 assert.equal(page.status,200);
 assert.ok(page.headers.get('Content-Security-Policy').includes("form-action 'self' https://github.com;"));
 assert.ok(!page.headers.get('Content-Security-Policy').includes('accounts.google.com'));
 const unavailable=await routeBrowserLogin(new Request('https://tools.micirql.com/api/browser/login'),{...env,BROWSER_ACCOUNTS_ENABLED:'false'});
 assert.ok(unavailable.headers.get('Content-Security-Policy').includes("form-action 'self';"));
});
