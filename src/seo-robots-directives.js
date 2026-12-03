// Narrow directive detection for Google web search, not a full robots parser.
// Match complete directive tokens, never values such as max-image-preview:none.
// Complex combined header fields lose original header boundaries; report only
// unambiguous exclusions and explicitly abstain when scope is uncertain.
export function metaNoindex(content){
 return typeof content==='string'&&content.split(',').some(part=>/^(?:noindex|none)$/i.test(part.trim()));
}
export function headerNoindex(value){
 if(typeof value!=='string'||!value.trim())return false;
 let scope='general',uncertain=false;
 const simple=/^(?:all|index|follow|noindex|nofollow|none|noarchive|nosnippet|noimageindex|notranslate|indexifembedded|nositelinkssearchbox)$/i;
 const parameter=/^(?:max-snippet|max-image-preview|max-video-preview|unavailable_after)\s*:/i;
 for(const raw of value.split(',')){
  let part=raw.trim().toLowerCase();
  if(!part)continue;
  const scoped=/^([a-z][a-z0-9_-]*)\s*:\s*(.*)$/.exec(part);
  if(scoped&&!parameter.test(part)){
   scope=scoped[1]==='googlebot'?'googlebot':'other';part=scoped[2];
  }else if(scope==='other'&&simple.test(part))uncertain=true;
  if(/^(?:noindex|none)$/.test(part)){
   if(scope==='general'||scope==='googlebot')return true;
   if(!scoped)uncertain=true;
  }else if(!simple.test(part)&&!parameter.test(part))uncertain=true;
 }
 return uncertain?null:false;
}
