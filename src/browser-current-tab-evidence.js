// Allow only bounded structural observations; no page content, URLs or secrets.
const counts=['headings','h1','images','imagesMissingAlt','links'];
const flags=['hasTitle','hasDescription','hasViewport','horizontalOverflow'];
export function validateCurrentTabEvidence(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||
   Object.keys(input).length!==counts.length+flags.length+1||
   Object.keys(input).some(k=>![...counts,...flags,'viewportWidth'].includes(k)))throw Error('Invalid evidence');
 const output={};
 for(const key of counts){
  if(!Number.isInteger(input[key])||input[key]<0||input[key]>10000)throw Error('Invalid count');
  output[key]=input[key];
 }
 for(const key of flags){
  if(typeof input[key]!=='boolean')throw Error('Invalid observation');
  output[key]=input[key];
 }
 if(!Number.isInteger(input.viewportWidth)||input.viewportWidth<1||input.viewportWidth>100000||output.h1>output.headings||output.imagesMissingAlt>output.images)throw Error('Invalid evidence bounds');
 return Object.freeze({...output,viewportWidth:input.viewportWidth});
}
