// Chromium applies form-action to HTTP redirects as well as the initial POST.
// Destinations come only from configured identity providers or the exact
// registered OAuth grant, never from arbitrary request parameters.
export function formNavigationHeaders(headers,destinations=[]){
 const origins=[...new Set(destinations.map(value=>{
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password||!/^[A-Za-z0-9.:[\]-]+$/.test(url.host))throw Error('Invalid form redirect destination');
  return url.origin;
 }))];
 const policy=headers['Content-Security-Policy'];
 if(typeof policy!=='string'||!policy.includes("form-action 'self';"))throw Error('Missing form restriction');
 return {...headers,'Referrer-Policy':'origin','Content-Security-Policy':policy.replace("form-action 'self';","form-action 'self'"+origins.map(origin=>' '+origin).join('')+';')};
}
