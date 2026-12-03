import {buildCurrentTabReport} from './browser-professional-report.js';
import {validateCurrentTabEvidence} from './browser-current-tab-evidence.js';
export const TARGET_WIDTHS=Object.freeze([375,768,1440]);
export function buildMultiviewportReport(sources){
 if(!Array.isArray(sources)||sources.length<2||sources.length>10)throw Error('Select two to ten viewport reports');
 const samples=sources.map(source=>({report:buildCurrentTabReport(source),evidence:validateCurrentTabEvidence(source.evidence)}))
  .sort((a,b)=>a.evidence.viewportWidth-b.evidence.viewportWidth);
 const url=samples[0].report.website;
 if(samples.some(s=>s.report.website!==url)||new Set(samples.map(s=>s.evidence.viewportWidth)).size!==samples.length)throw Error('Select distinct viewport widths of the same page');
 const widths=samples.map(s=>s.evidence.viewportWidth);
 const views=samples.map(({report:r,evidence:e})=>({
  width:e.viewportWidth,recordedAt:r.recordedAt,
  horizontalOverflow:e.horizontalOverflow,viewportMetadataPresent:e.hasViewport,
  issueCount:r.executiveSummary.issueCount,advisoryCount:r.executiveSummary.advisoryCount,
  evidenceCoveragePercent:r.executiveSummary.evidenceCoveragePercent,
  responsiveFindings:r.findings.filter(f=>f.category==='responsive')
 }));
 const overflowWidths=views.filter(v=>v.horizontalOverflow).map(v=>v.width);
 const findings=new Map();
 for(const {report:r,evidence:e} of samples)for(const f of r.findings){
  if(f.category!=='responsive')continue;
  if(!findings.has(f.id))findings.set(f.id,{id:f.id,title:f.title,classification:f.classification,recommendation:f.recommendation,occurrences:[]});
  const group=findings.get(f.id);
  if(f.classification==='issue')group.classification='issue';
  group.occurrences.push({width:e.viewportWidth,observation:f.observation});
 }
 return {schema:'micirql-multiviewport-v1',website:url,
  scope:{pages:1,viewportWidths:widths,deviceEmulationVerified:false,state:'partial'},
  targetWidthCoverage:TARGET_WIDTHS.map(width=>({width,state:widths.includes(width)?'observed':'not_verified'})),
  executiveSummary:{overallResponsiveScore:null,overallWebsiteScore:null,
   overflowWidths,observedWidths:widths.length,
   overflowPattern:overflowWidths.length===0?'not_observed_in_sample':overflowWidths.length===widths.length?'observed_at_all_sampled_widths':'varies_across_sampled_widths',
   missingViewportMetadataWidths:views.filter(v=>!v.viewportMetadataPresent).map(v=>v.width)},
  views,findings:[...findings.values()],limitations:[
   'Widths are actual CSS viewport observations, not verified mobile or tablet devices.',
   'No automatic resizing, navigation or interaction was performed.',
   'Measurements may reflect different page states and collection times; differences do not prove viewport width caused them.',
   'No overflow observation does not establish absence of clipping, overlap or usability problems.',
   'No complete responsive rating is issued. Touch behavior, orientation, zoom, visual hierarchy and other widths remain unverified.'
  ]};
}
