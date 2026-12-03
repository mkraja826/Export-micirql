import {validateCurrentTabEvidence} from './browser-current-tab-evidence.js';
export function analyzeCurrentTab(input){
 const e=validateCurrentTabEvidence(input);
 const check=(id,status,observation,recommendation)=>({id,status,observation,recommendation});
 const sections=[
  {id:'seo',state:'partial',checks:[
   check('document-title',e.hasTitle?'observed':'issue',e.hasTitle?'Non-empty document title observed.':'Document title is missing or empty.','Provide a descriptive, page-specific title.'),
   check('meta-description',e.hasDescription?'observed':'advisory',e.hasDescription?'A non-empty description is present.':'No non-empty description was observed.','Review description relevance and uniqueness.'),
   check('main-heading',e.h1===1?'observed':'advisory',{h1Count:e.h1},'Review whether the heading structure identifies the main page topic.')
  ],notVerified:['Indexability','Canonical URL','Content relevance','Structured data','Search rankings','Metadata uniqueness']},
  {id:'accessibility',state:'partial',checks:[
   check('image-alt-attribute',e.images===0?'not_applicable':e.imagesMissingAlt?'issue':'observed',{images:e.images,missingAltAttribute:e.imagesMissingAlt},'Review alternative text for informative images; decorative images may use empty alt text.'),
   check('heading-presence',e.headings?'observed':'advisory',{headings:e.headings},'Review semantic heading hierarchy and accessible navigation.')
  ],notVerified:['Accessible names','Keyboard operation','Contrast','Focus order','Alternative text quality','WCAG conformance']},
  {id:'responsive',state:'partial',checks:[
   check('viewport-meta',e.hasViewport?'observed':'advisory',e.hasViewport?'Viewport metadata present.':'Viewport metadata not observed.','Check the viewport configuration on mobile devices.'),
   check('horizontal-overflow',e.horizontalOverflow?'issue':'observed',{viewportWidth:e.viewportWidth,horizontalOverflow:e.horizontalOverflow},'Review content wider than the viewport; confirm whether scrolling is intentional.')
  ],notVerified:['Other viewport sizes','Touch targets','Orientation changes','Visual clipping']},
  {id:'qa',state:'partial',checks:[
   check('link-inventory','observed',{links:e.links},'Verify destinations and interactions separately.')
  ],notVerified:['Broken links','Forms','JavaScript errors','Network failures','Functional flows']},
  ...['ui-ux','performance','security','links','screenshots'].map(id=>({id,state:'not_verified',checks:[],notVerified:['No sufficient evidence for this assessment.']}))
 ];
 const counts={observed:0,issue:0,advisory:0,not_applicable:0};
 for(const section of sections)for(const item of section.checks)counts[item.status]++;
 return {version:1,scope:'single-document-single-viewport',state:'partial',source:'customer-approved-browser-measurements',sections,counts,overallScore:null,scoreReason:'Insufficient evidence for an overall website quality score.',limitations:['Observations are point-in-time and device-reported, not independently authenticated page measurements.','Counts may be capped at 10000.','No website content, screenshots or network measurements were collected.']};
}
