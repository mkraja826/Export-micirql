// Allow only bounded structural observations; no page content, URLs or secrets.
const counts=['headings','h1','images','imagesMissingAlt','links'];
const advancedCounts=['titleLength','descriptionLength','canonicalLinks','forms','buttons','labelCandidates','controlsWithoutLabelHint','mainLandmarks'];
const advancedFlags=['languagePresent','metaNoindex','secureContext'];
const timings=['responseStartMs','domContentLoadedMs','loadCompleteMs'];
function validateAdvanced(input){
 const keys=['version',...advancedCounts,...advancedFlags,...timings];
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||Object.keys(input).some(k=>!keys.includes(k))||input.version!==2)throw Error('Invalid advanced evidence');
 const result={version:2};
 for(const k of advancedCounts){if(!Number.isInteger(input[k])||input[k]<0||input[k]>10000)throw Error('Invalid advanced count');result[k]=input[k];}
 for(const k of advancedFlags){if(typeof input[k]!=='boolean')throw Error('Invalid advanced flag');result[k]=input[k];}
 for(const k of timings){if(input[k]!==null&&(!Number.isInteger(input[k])||input[k]<0||input[k]>3600000))throw Error('Invalid navigation timing');result[k]=input[k];}
 if(result.controlsWithoutLabelHint>result.labelCandidates)throw Error('Invalid label counts');
 return Object.freeze(result);
}
const technicalCounts=['idElements','duplicateIdElements','fragmentLinks','unresolvedFragmentLinks','completedImages','failedImageCandidates','positiveTabindexElements'];
const technicalFlags=['idScanComplete','linkScanComplete','imageScanComplete','tabindexScanComplete'];
function validateTechnical(input){
 const keys=['version',...technicalCounts,...technicalFlags];
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||Object.keys(input).some(k=>!keys.includes(k))||input.version!==1)throw Error('Invalid technical evidence');
 const result={version:1};
 for(const k of technicalCounts){if(!Number.isInteger(input[k])||input[k]<0||input[k]>10000)throw Error('Invalid technical count');result[k]=input[k];}
 for(const k of technicalFlags){if(typeof input[k]!=='boolean')throw Error('Invalid technical flag');result[k]=input[k];}
 if(result.duplicateIdElements>result.idElements||result.unresolvedFragmentLinks>result.fragmentLinks||result.failedImageCandidates>result.completedImages)throw Error('Invalid technical bounds');
 return Object.freeze(result);
}
const flags=['hasTitle','hasDescription','hasViewport','horizontalOverflow'];
export function validateCurrentTabEvidence(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||
   Object.keys(input).length!==counts.length+flags.length+1+(Object.hasOwn(input,'advanced')?1:0)+(Object.hasOwn(input,'technical')?1:0)||
   Object.keys(input).some(k=>![...counts,...flags,'viewportWidth','advanced','technical'].includes(k)))throw Error('Invalid evidence');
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
 if(Object.hasOwn(input,'advanced'))output.advanced=validateAdvanced(input.advanced);
 if(Object.hasOwn(input,'technical')){
  output.technical=validateTechnical(input.technical);
  if(output.technical.completedImages>output.images||output.technical.fragmentLinks>output.links)throw Error('Invalid cross-field counts');
 }
 return Object.freeze({...output,viewportWidth:input.viewportWidth});
}
