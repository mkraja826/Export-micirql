// Syntactic public-target policy only. A DNS lookup does not prove where Chrome
// will connect. Remote execution must stay disabled until egress is enforced.
export function validatePublicInspectionUrl(raw){
 if(typeof raw!=='string'||raw.length>2048||/[\\\u0000-\u0020\u007f]/.test(raw))throw Error('Invalid scope');
 const url=new URL(raw),host=url.hostname.toLowerCase().replace(/\.$/,'');
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port||url.search||url.hash||
    !host.includes('.')||/^(?:\d+\.){3}\d+$/.test(host)||host.includes(':')||
    /(?:^|\.)(localhost|local|internal|test|invalid|onion|lan|home|corp|arpa)$/.test(host))throw Error('Invalid scope');
 let path;
 try{path=decodeURIComponent(url.pathname);}catch{throw Error('Invalid path encoding');}
 if(/%|[\\?#;\u0000-\u0020\u007f]/.test(path)||/%(?:2f|5c|2e)/i.test(url.pathname)||
    /(?:^|\/)(?:api|admin|login|log-in|signin|sign-in|signup|sign-up|register|account|my-account|auth|oauth|checkout|purchase|payment|logout|log-out|signout|sign-out|delete|remove|destroy|edit|reset-password|unsubscribe|cancel|download|export)(?:[\/._-]|$)/i.test(path)||
    /\.(?:pdf|zip|exe|msi|dmg|apk|js|css|json|mp4|mp3)$/i.test(path))throw Error('Inspection restricted to public read-only page paths');
 return url;
}
// Only call from trusted extension UI after a user approves the exact job scope.
export function createLocalExecutor({client,store,owner,adapters,approve}){
 if(typeof approve!=='function'||!(adapters instanceof Map))throw Error('Invalid executor configuration');
 let active=false;
 return async function execute(id){
  if(active)throw Error('Browser busy');
  active=true;
  try{
   return await client.execute(id,async(request,{signal,progress})=>{
    const adapter=adapters.get(request.tool);
    if(typeof adapter!=='function'||request.execution!=='browser-local')throw Error('Unsupported inspection');
    if(request.version!==1||typeof request.url!=='string'||request.url.length>2048||
       Object.keys(request).some(k=>!['version','execution','tool','url','maxPages','widths'].includes(k))||
       !Number.isInteger(request.maxPages)||request.maxPages<1||request.maxPages>60||
       !Array.isArray(request.widths)||request.widths.length<1||request.widths.length>3||
       new Set(request.widths).size!==request.widths.length||request.widths.some(w=>![375,768,1440].includes(w)))throw Error('Invalid scope');
    const url=validatePublicInspectionUrl(request.url);
    const scope=Object.freeze({version:1,execution:'browser-local',tool:request.tool,url:url.href,maxPages:request.maxPages,widths:Object.freeze([...request.widths])});
    if(!await approve(scope,signal)||signal.aborted)throw Error('Inspection not approved');
    // Adapter must independently enforce DNS, redirect, origin and navigation safety.
    const report=await adapter(scope,{signal,progress});
    if(signal.aborted)throw Error('Execution cancelled');
    return store.save(owner,{version:1,tool:scope.tool,url:scope.url,evidence:report});
   });
  }finally{active=false;}
 };
}

// Manual, read-only path: never creates a tab, navigates, fetches or executes page code.
// Capture identity before consent; recheck before and after isolated-world inspection.
export function createOpenTabInspector({chromeApi=globalThis.chrome}={}){
 async function snapshot(tabId){
  if(!Number.isInteger(tabId)||tabId<0)throw Error('Invalid tab');
  const tab=await chromeApi.tabs.get(tabId);
  if(!tab.active||tab.incognito||tab.status!=='complete'||tab.pendingUrl)throw Error('Choose a fully loaded non-private active tab');
  const url=validatePublicInspectionUrl(tab.url).href;
  const frame=await chromeApi.webNavigation.getFrame({tabId,frameId:0});
  if(!frame||frame.errorOccurred||frame.documentLifecycle!=='active'||!frame.documentId||frame.url!==url)throw Error('Document not verified');
  return Object.freeze({tabId,url,documentId:frame.documentId});
 }
 function same(a,b){return a.tabId===b.tabId&&a.url===b.url&&a.documentId===b.documentId;}
 let pending=null;
 return {
  async prepare(tabId){pending=null;pending=await snapshot(tabId);return pending;},
  cancel(){pending=null;},
  async inspect(approved){
   const expected=pending;pending=null;
   if(!expected||approved!==expected||!same(expected,await snapshot(expected.tabId)))throw Error('Approval missing or document changed');
   const results=await chromeApi.scripting.executeScript({
    target:{tabId:expected.tabId,documentIds:[expected.documentId]},world:'ISOLATED',
    args:[expected.url],func:expectedUrl=>{
     if(location.href!==expectedUrl||document.readyState!=='complete')return null;
     // Numeric, bounded structural observations only. No text, HTML, form values,
     // credentials, resource URLs or screenshots leave the page context.
     const count=selector=>Math.min(document.querySelectorAll(selector).length,10000);
     // Count label hints, not computed accessible names. Never return labels,
     // field values, canonical URLs, robots contents or resource URLs.
     const controls=Array.from(document.querySelectorAll('input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"]),select,textarea')).slice(0,10000);
     const noLabel=controls.filter(el=>!el.labels?.length&&!el.getAttribute('aria-label')?.trim()&&!el.getAttribute('aria-labelledby')?.trim()).length;
     const nav=performance.getEntriesByType('navigation')[0];
     const timing=key=>{
      const n=nav?.[key];
      return typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=3600000?Math.round(n):null;
     };
     const advanced={version:2,titleLength:Math.min(document.title.trim().length,10000),
      descriptionLength:Math.min((document.querySelector('meta[name="description"]')?.content||'').trim().length,10000),
      canonicalLinks:count('link[rel~="canonical"]'),forms:count('form'),buttons:count('button,input[type="button"],input[type="submit"],input[type="reset"]'),
      labelCandidates:controls.length,controlsWithoutLabelHint:noLabel,mainLandmarks:count('main,[role="main"]'),
      languagePresent:!!document.documentElement.getAttribute('lang')?.trim(),
      metaNoindex:Array.from(document.querySelectorAll('meta[name="robots" i],meta[name="googlebot" i]')).slice(0,10000).some(el=>/(?:^|[\s,])(?:noindex|none)(?:$|[\s,])/i.test(el.content||'')),
      secureContext:window.isSecureContext===true,responseStartMs:timing('responseStart'),
      domContentLoadedMs:timing('domContentLoadedEventEnd'),loadCompleteMs:timing('loadEventEnd')};
     const sample=selector=>{
      const nodes=document.querySelectorAll(selector);
      return {nodes:Array.from(nodes).slice(0,10000),complete:nodes.length<=10000};
     };
     const ids=sample('[id]'),seenIds=new Set();let duplicates=0;
     for(const el of ids.nodes){
      const id=el.getAttribute('id');
      if(!id)continue;
      if(seenIds.has(id))duplicates++;else seenIds.add(id);
     }
     const anchors=sample('a[href]');let fragmentLinks=0,unresolvedFragmentLinks=0;
     for(const el of anchors.nodes){
      try{
       const raw=el.getAttribute('href');
       if(!raw||!raw.includes('#'))continue;
       const target=new URL(raw,document.baseURI||expectedUrl),current=new URL(expectedUrl);
       if(target.origin!==current.origin||target.pathname!==current.pathname||target.search!==current.search||!target.hash||target.hash.includes(':~:'))continue;
       const fragment=decodeURIComponent(target.hash.slice(1));
       if(!fragment||fragment.toLowerCase()==='top')continue;
       fragmentLinks++;
       if(!document.getElementById(fragment)&&!Array.from(document.getElementsByName(fragment)).some(node=>node.tagName==='A'))unresolvedFragmentLinks++;
      }catch{/* invalid or unsupported fragment; no navigation */}
     }
     const imageSample=sample('img');let completedImages=0,failedImageCandidates=0;
     for(const el of imageSample.nodes){
      if(!el.complete||!el.currentSrc)continue;
      completedImages++;if(el.naturalWidth===0)failedImageCandidates++;
     }
     const tabindex=sample('[tabindex]');
     const technical={version:1,idElements:ids.nodes.length,duplicateIdElements:duplicates,idScanComplete:ids.complete,
      fragmentLinks,unresolvedFragmentLinks,linkScanComplete:anchors.complete,completedImages,failedImageCandidates,imageScanComplete:imageSample.complete,
      positiveTabindexElements:tabindex.nodes.filter(el=>el.tabIndex>0).length,tabindexScanComplete:tabindex.complete};
     return {technical,advanced,headings:count('h1,h2,h3,h4,h5,h6'),h1:count('h1'),images:count('img'),
      imagesMissingAlt:count('img:not([alt])'),links:count('a[href]'),
      hasTitle:!!document.title.trim(),hasDescription:!!document.querySelector('meta[name="description"]')?.content.trim(),
      hasViewport:!!document.querySelector('meta[name="viewport"]'),
      viewportWidth:Math.min(window.innerWidth,100000),horizontalOverflow:document.documentElement.scrollWidth>window.innerWidth};
    }
   });
   if(results.length!==1||results[0].frameId!==0||results[0].documentId!==expected.documentId||!results[0].result||
      !same(expected,await snapshot(expected.tabId)))throw Error('Document changed or evidence unavailable');
   return {version:1,execution:'existing-tab-read-only',url:expected.url,state:'partial',evidence:results[0].result};
  }
 };
}
