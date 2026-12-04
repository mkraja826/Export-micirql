// Task-specific entry points share one consent-bound current-tab collector.
// Focus is a reporting hint, not a new collection scope or separate engine.
const definitions=[
 ['audit_website_seo','seo','Review SEO of a public web page: title, description, heading structure and available indexing hints.','Does not crawl the site, test search rankings, or establish indexability.'],
 ['analyze_website_performance','performance','Review available navigation timing measurements of an already-loaded public web page.','Does not measure Core Web Vitals, field performance, or repeated load speed.'],
 ['audit_website_accessibility','accessibility','Review structural accessibility hints such as image alt attributes, heading presence and available label hints.','Does not establish WCAG conformance, contrast or keyboard usability.'],
 ['inspect_responsive_design','responsive','Review viewport metadata and horizontal overflow at the currently observed width.','Does not emulate devices or resize the browser; use separately approved widths and get_multiviewport_report for comparisons.'],
 ['audit_website_security','security','Review available browser secure-context evidence for a public web page.','Not a vulnerability scan, TLS test, header audit or security certification.'],
 ['audit_website_health','health','Request a combined partial website health review of one public document using the available structural measurements.','Not a site crawl or comprehensive website score.'],
 ['inspect_website_ux','ui-ux','Review available structural UI/UX hints, including main content landmarks.','Does not inspect screenshots, visual design, usability or conversion outcomes.'],
 ['run_website_qa','qa','Review structural QA observations such as duplicate DOM IDs, image failure candidates and form inventory where available.','Does not execute interactions, submit forms or verify functional flows.'],
 ['inspect_link_fragments','links','Review available same-document fragment target observations.','Does not request link destinations or verify HTTP broken links.']
];
export const INTENT_TOOLS=Object.freeze(definitions.map(([name,focus,description,limitation])=>Object.freeze({name,focus,description,limitation})));
export function intentFor(name){return INTENT_TOOLS.find(t=>t.name===name);}
export function intentDeclarations(){
 return INTENT_TOOLS.map(t=>({
  name:t.name,
  description:t.description+' Queues a request only; the user must open the exact public page in the paired Chrome extension, approve inspection and explicitly share measurements with this AI connection. No automatic navigation or immediate report. Retrieve the completed report with get_current_tab_report. '+t.limitation,
  inputSchema:{type:'object',properties:{id:{type:'string',pattern:'^[A-Za-z0-9_-]{1,128}$',description:'Unique request identifier; reuse only to retry the same inspection.'},url:{type:'string',maxLength:2048,description:'Exact public page URL already open or to be opened by the user.'}},required:['id','url'],additionalProperties:false}
 }));
}
export function intentReceipt(intent,job){
 return {...job,requestedFocus:intent.focus,collectionScope:'single-document-single-viewport',requiresUserApproval:true,requiresExplicitSharing:true,automaticNavigation:false,inspectionExecuted:false,reportIncluded:false,reportTool:'get_current_tab_report',limitation:intent.limitation};
}
