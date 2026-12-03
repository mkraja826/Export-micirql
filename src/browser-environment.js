export const PRODUCTION_ORIGIN='https://tools.micirql.com';
export const STAGING_ORIGIN='https://beta.micirql.com';
export function browserOrigin(env={}){
 if(env.BROWSER_ENVIRONMENT===undefined||env.BROWSER_ENVIRONMENT==='production')return PRODUCTION_ORIGIN;
 if(env.BROWSER_ENVIRONMENT==='staging')return STAGING_ORIGIN;
 throw Error('Invalid browser environment');
}
export const browserResource=env=>browserOrigin(env)+'/mcp/browser';
export function validBrowserResource(resource){return [PRODUCTION_ORIGIN,STAGING_ORIGIN].some(origin=>resource===origin+'/mcp/browser');}
export function validProviderCallback(provider,url){
 const suffix=provider==='google'?'/api/browser/login/callback':provider==='github'?'/api/browser/login/github/callback':null;
 return !!suffix&&[PRODUCTION_ORIGIN,STAGING_ORIGIN].some(origin=>url===origin+suffix);
}
