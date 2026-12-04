// Private beta uses stable provider-derived account IDs, never email or raw
// provider identifiers. A malformed or empty enabled allowlist denies access.
export function betaOwners(env){
 if(env.BROWSER_PRIVATE_BETA_ENABLED!=='true')return null;
 try{
  const owners=JSON.parse(env.BROWSER_PRIVATE_BETA_OWNERS||'[]');
  if(!Array.isArray(owners)||owners.length>100||new Set(owners).size!==owners.length||owners.some(v=>typeof v!=='string'||!/^(google|github)_[A-Za-z0-9_-]{43}$/.test(v)))return new Set();
  return new Set(owners);
 }catch{return new Set();}
}
export function betaAllows(env,owner){
 const owners=betaOwners(env);
 return owners===null||owners.has(owner);
}
export function requireBetaOwner(env,owner){
 if(!betaAllows(env,owner))throw Error('Private beta access unavailable');
}
