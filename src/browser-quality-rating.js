import {validateCurrentTabEvidence} from './browser-current-tab-evidence.js';
// Provisional product rubric. Weights are engineering choices, not empirically
// calibrated predictors of search rank, conversions or user satisfaction.
export const RATING_VERSION='micirql-quality-v1';
export const CATEGORY_WEIGHTS=Object.freeze({seo:15,ui:10,ux:15,performance:15,accessibility:10,responsive:10,technical:10,security:5,content:5,conversion:5});
const round=n=>Math.round(n*10)/10;
export function rateCurrentTab(input){
 const e=validateCurrentTabEvidence(input),a=e.advanced;
 // Only score narrowly defined, observable criteria. An inventory, timing
 // snapshot, ambiguous advisory or secure context alone is not a quality pass.
 const checks=[
  {id:'title-presence',category:'seo',weight:3,value:e.hasTitle?1:0},
  {id:'image-alt-attribute-coverage',category:'accessibility',weight:3,
   value:e.images===0||e.images>=10000?null:1-e.imagesMissingAlt/e.images,
   unavailable:e.images===0?'not_applicable':e.images>=10000?'count_capped':undefined},
  {id:'document-language-presence',category:'accessibility',weight:1,value:a?a.languagePresent?1:0:null,unavailable:a?undefined:'not_verified'},
  {id:'viewport-metadata-presence',category:'responsive',weight:1,value:e.hasViewport?1:0},
  // Horizontal scrolling can be intentional. Track it in findings, not score.
 ];
 if(e.technical)checks.push({id:'unique-dom-ids',category:'technical',weight:2,
  value:e.technical.idScanComplete?(e.technical.duplicateIdElements===0?1:0):null,
  unavailable:e.technical.idScanComplete?undefined:'not_verified'});
 const criteria=checks.map(({value,unavailable,...c})=>({...c,state:value===null?unavailable:'measured',achievement:value===null?null:round(value*100),earnedWeight:value===null?null:round(c.weight*value)}));
 const categories=Object.entries(CATEGORY_WEIGHTS).map(([id,weight])=>{
  const items=checks.filter(c=>c.category===id),measured=items.filter(c=>c.value!==null);
  const measuredWeight=measured.reduce((sum,c)=>sum+c.weight,0);
  const earned=measured.reduce((sum,c)=>sum+c.weight*c.value,0);
  const notApplicableWeight=items.filter(c=>c.unavailable==='not_applicable').reduce((sum,c)=>sum+c.weight,0);
  return {id,weight,measuredWeight,notApplicableWeight,unverifiedWeight:weight-measuredWeight-notApplicableWeight,
   coveragePercent:round(measuredWeight/weight*100),measuredCriteriaScore:measuredWeight?round(earned/measuredWeight*100):null,categoryScore:null,state:measuredWeight?'partial':'not_verified'};
 });
 const measuredWeight=checks.filter(c=>c.value!==null).reduce((sum,c)=>sum+c.weight,0);
 const earnedWeight=checks.filter(c=>c.value!==null).reduce((sum,c)=>sum+c.weight*c.value,0);
 const notApplicableWeight=categories.reduce((sum,c)=>sum+c.notApplicableWeight,0);
 return {methodology:e.technical?'micirql-quality-v2':RATING_VERSION,calibration:'provisional',scope:'single-document-single-viewport',
  evidenceCoveragePercent:measuredWeight,measuredCriteriaScore:measuredWeight?round(earnedWeight/measuredWeight*100):null,
  measuredWeight,notApplicableWeight,unverifiedWeight:100-measuredWeight-notApplicableWeight,
  overallScore:null,grade:null,confidence:'insufficient_for_website_rating',
  categories,criteria,limitations:[
   'Measured criteria score is not a website or category quality rating.',
   'Not applicable and unverified weights never count as passed checks.',
   'The current document collector cannot support an overall website rating.',
   'Evidence is device-reported; there is no statistical confidence estimate.'
  ]};
}
