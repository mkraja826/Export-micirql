import {buildCurrentTabReport} from './browser-professional-report.js';
export const MAX_SAMPLE_PAGES=10;
export function buildMultipageReport(sources){
 if(!Array.isArray(sources)||sources.length<2||sources.length>MAX_SAMPLE_PAGES)throw Error('Select two to ten completed pages');
 const reports=sources.map(buildCurrentTabReport),origin=new URL(reports[0].website).origin;
 if(reports.some(r=>new URL(r.website).origin!==origin)||new Set(reports.map(r=>r.website)).size!==reports.length)throw Error('Reports must cover distinct same-origin pages');
 const pages=reports.map(r=>({url:r.website,recordedAt:r.recordedAt,viewportWidth:r.scope.viewportWidth,
  issueCount:r.executiveSummary.issueCount,advisoryCount:r.executiveSummary.advisoryCount,
  measuredCriteriaScore:r.executiveSummary.measuredCriteriaScore,evidenceCoveragePercent:r.executiveSummary.evidenceCoveragePercent,methodology:r.executiveSummary.methodology}));
 const findings=new Map();
 for(const r of reports)for(const f of r.findings){
  const key=f.category+':'+f.id;
  if(!findings.has(key))findings.set(key,{id:f.id,category:f.category,title:f.title,classification:f.classification,recommendation:f.recommendation,occurrences:[]});
  const group=findings.get(key);
  if(f.classification==='issue')group.classification='issue';
  group.occurrences.push({url:r.website,classification:f.classification,observation:f.observation});
 }
 const groupedFindings=[...findings.values()].map(f=>({...f,affectedPages:f.occurrences.length})).sort((a,b)=>(a.classification==='issue'?0:1)-(b.classification==='issue'?0:1)||b.affectedPages-a.affectedPages||a.id.localeCompare(b.id,'en'));
 const ratings=reports.map(r=>r.analysis.rating);
 const comparable=pages.every(p=>p.viewportWidth===pages[0].viewportWidth&&p.methodology===pages[0].methodology);
 const common=ratings[0].criteria.filter(c=>c.state==='measured'&&ratings.every(r=>r.criteria.some(x=>x.id===c.id&&x.category===c.category&&x.weight===c.weight&&x.state==='measured')));
 const commonWeight=common.reduce((sum,c)=>sum+c.weight,0);
 // Never average page scores with different denominators. This is only a
 // descriptive equal-page average of the identical measured criteria.
 const commonScore=comparable&&commonWeight?Math.round(reports.reduce((sum,r)=>sum+common.reduce((total,c)=>total+c.weight*r.analysis.rating.criteria.find(x=>x.id===c.id).achievement,0)/commonWeight,0)/reports.length*10)/10:null;
 const categories=reports[0].coverage.map(c=>({category:c.category,pagesWithPartialEvidence:reports.filter(r=>r.coverage.some(x=>x.category===c.category&&x.state==='partial')).length,pagesInSample:reports.length,notVerified:[...new Set(reports.flatMap(r=>r.coverage.find(x=>x.category===c.category)?.notVerified||[]))]}));
 return {schema:'micirql-multipage-sample-v1',websiteOrigin:origin,scope:{pages:pages.length,type:'selected-documents',state:'partial',viewportWidths:[...new Set(pages.map(p=>p.viewportWidth))].sort((a,b)=>a-b),siteCoverage:'unknown'},
  pages,executiveSummary:{overallWebsiteScore:null,grade:null,issueOccurrences:pages.reduce((sum,p)=>sum+p.issueCount,0),advisoryOccurrences:pages.reduce((sum,p)=>sum+p.advisoryCount,0),distinctFindingTypes:groupedFindings.length,
   comparable,commonCriteriaWeight:commonWeight,commonCriteriaScore:commonScore,commonCriteriaIds:common.map(c=>c.id),commonScoreReason:comparable?'Equal-page descriptive score on common measured criteria only.':'Withheld: different viewport widths or rating methodologies.'},
  findings:groupedFindings,categories,limitations:['Only explicitly shared selected documents are included; no site crawl or completeness estimate was performed.','Common criteria weight is not the percentage of website pages inspected.','Page scores are device-reported and are not a website rating.','Mixed viewport or methodology samples cannot be combined into a common criteria score.','Priorities and weights are provisional; repeated observations are not independent incident counts.']};
}
