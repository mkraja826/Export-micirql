import {rateCurrentTab} from './browser-quality-rating.js';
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
 if(e.advanced){
  const a=e.advanced,section=id=>sections.find(s=>s.id===id);
  section('seo').checks.push(
   check('metadata-lengths','observed',{titleLength:a.titleLength,descriptionLength:a.descriptionLength},'Review relevance and presentation; character counts alone do not establish search quality.'),
   check('canonical-count',a.canonicalLinks===1?'observed':'advisory',{canonicalLinks:a.canonicalLinks},'Review canonical intent and destination; absence is not automatically an error.'),
   check('meta-noindex',a.metaNoindex?'advisory':'observed',{metaNoindex:a.metaNoindex},'Confirm whether observed meta robots directives match indexing intent; HTTP directives and crawler behavior are not tested.')
  );
  section('accessibility').checks.push(
   check('document-language',a.languagePresent?'observed':'issue',{languagePresent:a.languagePresent},'Declare an appropriate document language; language validity is not tested.'),
   check('form-label-hints',a.labelCandidates===0?'not_applicable':a.controlsWithoutLabelHint?'advisory':'observed',{controls:a.labelCandidates,withoutLabelHint:a.controlsWithoutLabelHint},'Inspect accessible names manually; label hints do not prove accessible names.')
  );
  section('qa').checks.push(check('form-inventory','observed',{forms:a.forms,buttons:a.buttons},'Test interactions and submissions separately; no interaction was performed.'));
  const ux=section('ui-ux');ux.state='partial';ux.checks.push(check('main-landmark-count',a.mainLandmarks===1?'observed':'advisory',{mainLandmarks:a.mainLandmarks},'Review main content structure; this does not establish usability or conversion quality.'));
  ux.notVerified=['Visual hierarchy','Task completion','Readability','Interaction quality','Conversion performance'];
  const security=section('security');security.state='partial';security.checks.push(check('browser-secure-context',a.secureContext?'observed':'advisory',{secureContext:a.secureContext},'Review HTTPS and browser trust configuration; secure context is not a security audit.'));
  security.notVerified=['TLS configuration','Response headers','Vulnerabilities','Authentication','Mixed content'];
  const perf=section('performance');
  const values={responseStartMs:a.responseStartMs,domContentLoadedMs:a.domContentLoadedMs,loadCompleteMs:a.loadCompleteMs};
  if(Object.values(values).some(v=>v!==null)){
   perf.state='partial';perf.checks.push(check('navigation-timings','observed',values,'Compare repeated controlled navigations; these timings describe only this loaded document.'));
  }
  perf.notVerified=['Core Web Vitals','Field performance','Resource waterfall','Repeatability','Server-only response latency'];
 }
 if(e.technical){
  const t=e.technical,section=id=>sections.find(s=>s.id===id);
  section('qa').checks.push(
   check('duplicate-dom-ids',t.duplicateIdElements?'issue':t.idScanComplete?'observed':'advisory',{duplicateIdElements:t.duplicateIdElements,idElements:t.idElements,complete:t.idScanComplete},'Use unique IDs within the inspected document; repeated IDs can affect labels, fragments and scripts.'),
   check('image-load-candidates',t.failedImageCandidates?'advisory':t.completedImages===0?'not_applicable':t.imageScanComplete?'observed':'advisory',{completedImages:t.completedImages,failedImageCandidates:t.failedImageCandidates,complete:t.imageScanComplete},'Review completed images with zero intrinsic width; verify actual failures separately.')
  );
  section('accessibility').checks.push(check('positive-tabindex',t.positiveTabindexElements?'advisory':t.tabindexScanComplete?'observed':'advisory',{positiveTabindexElements:t.positiveTabindexElements,complete:t.tabindexScanComplete},'Review keyboard order and avoid unnecessary positive tabindex values.'));
  const links=section('links');links.state='partial';
  links.checks.push(check('same-document-fragments',t.unresolvedFragmentLinks?'advisory':t.fragmentLinks===0?'not_applicable':t.linkScanComplete?'observed':'advisory',{fragmentLinks:t.fragmentLinks,unresolvedFragmentLinks:t.unresolvedFragmentLinks,complete:t.linkScanComplete},'Review unresolved fragment targets; client-side routing and dynamic anchors may be intentional.'));
  links.notVerified=['HTTP destination status','External links','Redirect chains','Other documents','Dynamic fragment targets'];
 }
 const counts={observed:0,issue:0,advisory:0,not_applicable:0};
 for(const section of sections)for(const item of section.checks)counts[item.status]++;
 return {version:e.technical?3:e.advanced?2:1,scope:'single-document-single-viewport',state:'partial',source:'customer-approved-browser-measurements',sections,counts,rating:rateCurrentTab(e),overallScore:null,scoreReason:'Insufficient evidence for an overall website quality score.',limitations:['Observations are point-in-time and device-reported, not independently authenticated page measurements.','Counts may be capped at 10000.',e.advanced?'No raw page content, screenshots, resource URLs or network waterfall were collected. Navigation timings are browser-reported snapshots.':'No website content, screenshots or network measurements were collected.']};
}
