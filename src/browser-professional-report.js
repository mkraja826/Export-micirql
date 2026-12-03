import {analyzeCurrentTab} from './browser-inspection-intelligence.js';
import {validatePublicInspectionUrl} from '../extension/local-job-executor.js';
export const REPORT_VERSION='micirql-current-tab-report-v1';
const labels=Object.freeze({
 'document-title':'Missing document title',
 'image-alt-attribute':'Image alternative text attributes',
 'horizontal-overflow':'Horizontal overflow at inspected viewport',
 'document-language':'Missing document language',
 'meta-description':'Meta description review',
 'main-heading':'Main heading structure',
 'heading-presence':'Heading presence',
 'viewport-meta':'Viewport metadata',
 'canonical-count':'Canonical element count',
 'meta-noindex':'Indexing intent review',
 'form-label-hints':'Form label hints',
 'main-landmark-count':'Main content landmark structure',
 'browser-secure-context':'Browser secure context',
 'duplicate-dom-ids':'Duplicate DOM identifiers',
 'image-load-candidates':'Potential image loading failures',
 'positive-tabindex':'Positive tabindex review',
 'same-document-fragments':'Unresolved same-document fragments'
});
export function buildCurrentTabReport({url,evidence,observedAt}){
 const target=validatePublicInspectionUrl(url).href;
 if(!Number.isSafeInteger(observedAt)||observedAt<0||observedAt>8640000000000000)throw Error('Invalid observation time');
 const analysis=analyzeCurrentTab(evidence),rating=analysis.rating;
 const findings=analysis.sections.flatMap(section=>section.checks.filter(c=>['issue','advisory'].includes(c.status)).map(c=>({
  id:c.id,category:section.id,title:labels[c.id]||c.id,
  classification:c.status,priority:c.status==='issue'?'review_first':'review_next',
  observation:c.observation,recommendation:c.recommendation
 }))).sort((a,b)=>(a.classification==='issue'?0:1)-(b.classification==='issue'?0:1)||a.id.localeCompare(b.id,'en'));
 const coverage=analysis.sections.map(s=>({category:s.id,state:s.state,observedChecks:s.checks.length,notVerified:[...s.notVerified]}));
 const notVerified=coverage.filter(s=>s.notVerified.length).map(s=>({category:s.category,checks:s.notVerified}));
 return {
  schema:REPORT_VERSION,website:target,recordedAt:new Date(observedAt).toISOString(),
  scope:{pages:1,viewportWidth:evidence.viewportWidth,type:'single-document-single-viewport',state:'partial'},
  executiveSummary:{
   assessment:analysis.counts.issue?'observed_issues':analysis.counts.advisory?'advisory_review':'no_issues_observed_in_sample',
   issueCount:analysis.counts.issue,advisoryCount:analysis.counts.advisory,observations:analysis.counts.observed,
   overallWebsiteScore:null,scoreReason:analysis.scoreReason,
   measuredCriteriaScore:rating.measuredCriteriaScore,evidenceCoveragePercent:rating.evidenceCoveragePercent,
   methodology:rating.methodology,calibration:rating.calibration,
   statement:'This is a limited, customer-approved inspection of one document, not a comprehensive website audit.'
  },
  findings,coverage,nextEvidence:notVerified,analysis,
  limitations:[...analysis.limitations,...rating.limitations,'Recorded time is the server acceptance time, not proof of the browser measurement time.','Review priority is a triage order, not a calibrated severity rating.']
 };
}
// Plain Markdown report uses JSON-encoded observations and escapes user-controlled
// target text. It includes no raw HTML, connection IDs, account IDs or credentials.
const escapeMarkdown=value=>String(value).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[\\`*_{}\[\]()<>#+!|~]/g,'\\$&');
export function renderCurrentTabMarkdown(report){
 const s=report.executiveSummary;
 const lines=['# MiCirql inspection report','', 'Website: '+escapeMarkdown(report.website),'Recorded: '+report.recordedAt,
  'Scope: one document, '+report.scope.viewportWidth+'px viewport. Partial evidence.','',
  '## Executive summary','',s.statement,
  '- Overall website score: not issued.',
  '- Measured criteria score: '+(s.measuredCriteriaScore===null?'Not available':s.measuredCriteriaScore+'/100')+' (not a website rating).',
  '- Weighted evidence coverage: '+s.evidenceCoveragePercent+'%.',
  '- Issues: '+s.issueCount+'; advisories: '+s.advisoryCount+'.','',
  '## Prioritized findings',''];
 if(!report.findings.length)lines.push('No issues or advisories were observed in the measured checks. This does not establish a clean website audit.','');
 for(const f of report.findings)lines.push('### '+escapeMarkdown(f.title),'',
  'Classification: '+f.classification+'; priority: '+f.priority+'.',
  'Observation: '+escapeMarkdown(typeof f.observation==='string'?f.observation:JSON.stringify(f.observation)),
  'Recommendation: '+escapeMarkdown(f.recommendation),'');
 lines.push('## Evidence coverage','');
 for(const c of report.coverage)lines.push('- '+escapeMarkdown(c.category)+': '+c.state+' ('+c.observedChecks+' checks recorded).');
 lines.push('','## Further evidence required','');
 for(const c of report.nextEvidence)lines.push('- '+escapeMarkdown(c.category)+': '+escapeMarkdown(c.checks.join('; ')));
 lines.push('','## Limitations','',...report.limitations.map(l=>'- '+escapeMarkdown(l)),'','Methodology: '+s.methodology+' ('+s.calibration+').','');
 return lines.join('\n');
}
