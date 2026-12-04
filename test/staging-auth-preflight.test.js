import test from 'node:test';
import assert from 'node:assert/strict';
import {assessStagingAuth} from '../scripts/staging-auth-preflight.mjs';
const env=()=>({BROWSER_ENVIRONMENT:'staging',BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_MCP_ENABLED:'true',BROWSER_MCP_OAUTH_ENABLED:'true',BROWSER_CURRENT_TAB_ENABLED:'true',BROWSER_USAGE_ENABLED:'true',BROWSER_INFRASTRUCTURE_GUARD_ENABLED:'true',BROWSER_SESSION_SECURITY_ENABLED:'true',BROWSER_PRIVATE_BETA_ENABLED:'true',BROWSER_PRIVATE_BETA_OWNERS:JSON.stringify(['google_'+'a'.repeat(43)]),BROWSER_SESSION_SECRET:'0123456789abcdef'.repeat(4),GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'fixture-google-secret',BROWSER_MCP_DCR_ENABLED:'true',BROWSER_MCP_REGISTRATION_REDIRECTS:JSON.stringify(['https://chatgpt.com/connector_platform_oauth_redirect'])});
test('staging auth preflight validates local provider PKCE setup without disclosing secret or account identifiers',async()=>{
 const input=env(),report=await assessStagingAuth(input);
 assert.equal(report.passed,true,JSON.stringify(report));assert.deepEqual(report.configuredProviders,['google']);
 assert.equal(report.callbacks.google,'https://beta.micirql.com/api/browser/login/callback');
 for(const key of ['liveProviderVerified','secretSeparationVerified','cohortIdentityVerified','activationApproved'])assert.equal(report[key],false);
 for(const value of [input.BROWSER_SESSION_SECRET,input.GOOGLE_CLIENT_ID,input.GOOGLE_CLIENT_SECRET,'google_'+'a'.repeat(43)])assert.ok(!JSON.stringify(report).includes(value));
});
test('preflight fails closed for wrong environment, disabled controls, malformed cohort, missing provider and unapproved callbacks',async()=>{
 for(const change of [
  e=>e.BROWSER_ENVIRONMENT='production',
  e=>e.BROWSER_PRIVATE_BETA_ENABLED='false',
  e=>e.BROWSER_SESSION_SECURITY_ENABLED='false',
  e=>e.BROWSER_SESSION_SECRET='a'.repeat(64),
  e=>e.BROWSER_PRIVATE_BETA_OWNERS='[]',
  e=>e.BROWSER_PRIVATE_BETA_OWNERS='["email@example.com"]',
  e=>e.BROWSER_PRIVATE_BETA_OWNERS=JSON.stringify(['github_'+'b'.repeat(43)]),
  e=>delete e.GOOGLE_CLIENT_SECRET,
  e=>e.GITHUB_CLIENT_ID='partial-provider',
  e=>e.BROWSER_MCP_REGISTRATION_REDIRECTS='["https://attacker.example/callback"]',
  e=>e.BROWSER_MCP_REGISTRATION_REDIRECTS='[]',
  e=>e.BROWSER_MCP_DCR_ENABLED='false',
  e=>e.BROWSER_MCP_CLIENTS='{"test":["https://attacker.example/callback"]}'
 ]){
  const input=env();change(input);assert.equal((await assessStagingAuth(input)).passed,false);
 }
});
test('both providers and a restricted static MCP client can pass locally',async()=>{
 const input=env();input.GITHUB_CLIENT_ID='fixture-client';input.GITHUB_CLIENT_SECRET='fixture-github-secret';
 input.BROWSER_PRIVATE_BETA_OWNERS=JSON.stringify(['google_'+'a'.repeat(43),'github_'+'b'.repeat(43)]);
 input.BROWSER_MCP_DCR_ENABLED='false';delete input.BROWSER_MCP_REGISTRATION_REDIRECTS;
 input.BROWSER_MCP_CLIENTS=JSON.stringify({client:['https://claude.ai/api/mcp/auth_callback']});
 const report=await assessStagingAuth(input);
 assert.equal(report.passed,true);assert.deepEqual(report.configuredProviders,['google','github']);
});
