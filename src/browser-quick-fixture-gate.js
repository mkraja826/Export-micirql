import {betaOwners} from './browser-beta-admission.js';
import {UsageLimitError} from './browser-usage.js';
export const QUICK_FIXTURE_TOOL='test_quick_seo_fixture';
export const QUICK_BUDGET_OBJECT='infrastructure:quick-audit-budget';
const required=['BROWSER_ACCOUNTS_ENABLED','BROWSER_MCP_ENABLED','BROWSER_MCP_OAUTH_ENABLED','BROWSER_USAGE_ENABLED','BROWSER_SESSION_SECURITY_ENABLED','BROWSER_INFRASTRUCTURE_GUARD_ENABLED','BROWSER_PRIVATE_BETA_ENABLED'];
export function quickFixtureEnabled(env){
 const owners=betaOwners(env);
 return env.BROWSER_ENVIRONMENT==='staging'&&env.BROWSER_QUICK_FIXTURE_ENABLED==='true'&&required.every(k=>env[k]==='true')&&owners instanceof Set&&owners.size>=1&&owners.size<=5&&!!env.BROWSER_ACCOUNTS;
}
export function quickFixtureAllowed(env,identity){
 return quickFixtureEnabled(env)&&identity?.kind==='mcp'&&betaOwners(env).has(identity.owner)&&['browser:read','browser:inspect','browser:report'].every(s=>identity.scopes?.includes(s));
}
export async function reserveSharedQuickBudget(env){
 if(!quickFixtureEnabled(env))throw Error('Fixture disabled');
 const namespace=env.BROWSER_ACCOUNTS,stub=namespace.get(namespace.idFromName(QUICK_BUDGET_OBJECT));
 const response=await stub.fetch(new Request('https://account.internal/quick-fixture/reserve',{method:'POST'}));
 if(response.status===429)throw new UsageLimitError('QUICK_GLOBAL_BUDGET_EXCEEDED');
 if(!response.ok)throw Error('Shared budget unavailable');
}
