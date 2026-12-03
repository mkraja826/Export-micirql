import {REPORT_VERSION} from './browser-professional-report.js';
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const obs=v=>typeof v==='string'?v:JSON.stringify(v);
function assertReport(r){if(r?.schema!==REPORT_VERSION||!r.executiveSummary||!Array.isArray(r.findings))throw Error('Invalid report');}
function csvCell(v){
 let s=String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'');
 if(/^[\s]*[=+\-@]|^[\t\r\n]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
export function renderCurrentTabCsv(r){
 assertReport(r);
 const s=r.executiveSummary,header=['Website','Recorded UTC','Scope','Weighted evidence coverage (%)','Measured criteria score (not a website rating)','Overall website score','Category','Finding','Classification','Review priority','Observation','Recommendation'];
 const prefix=[r.website,r.recordedAt,'One document; '+r.scope.viewportWidth+'px; partial',s.evidenceCoveragePercent,s.measuredCriteriaScore??'Not available','Not issued'];
 const rows=r.findings.map(f=>[...prefix,f.category,f.title,f.classification,f.priority,obs(f.observation),f.recommendation]);
 if(!rows.length)rows.push([...prefix,'','No issues or advisories observed in sample','','','','Further evidence required before a website rating.']);
 return [header,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
export function renderCurrentTabHtml(r){
 assertReport(r);const s=r.executiveSummary;
 const findings=r.findings.map(f=>'<article><p class="tag">'+esc(f.classification)+' / '+esc(f.priority)+'</p><h3>'+esc(f.title)+'</h3><p>'+esc(obs(f.observation))+'</p><p><strong>Recommendation:</strong> '+esc(f.recommendation)+'</p></article>').join('');
 const coverage=r.coverage.map(c=>'<tr><th scope="row">'+esc(c.category)+'</th><td>'+esc(c.state)+'</td><td>'+esc(c.observedChecks)+'</td></tr>').join('');
 const missing=r.nextEvidence.map(c=>'<li><strong>'+esc(c.category)+':</strong> '+esc(c.checks.join('; '))+'</li>').join('');
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><meta name="referrer" content="no-referrer"><title>MiCirql inspection report</title><style>'+
 ' *{box-sizing:border-box}body{margin:0;background:#edf1f6;color:#172334;font:15px/1.55 system-ui,Arial,sans-serif}main{max-width:860px;margin:24px auto;background:#fff;padding:32px}header{border-bottom:3px solid #36577b;padding-bottom:16px}h1{font-size:28px;margin:4px 0}h2{font-size:20px;margin:28px 0 12px}h3{font-size:17px;margin:4px 0}p{margin:8px 0;overflow-wrap:anywhere}.brand{font-weight:800;letter-spacing:.1em;color:#36577b}.muted,.tag{color:#43566a}.metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:16px 0}.metric{padding:14px;border:1px solid #becbd9;border-radius:6px}.metric strong{display:block;font-size:24px}article{border-top:1px solid #becbd9;padding:12px 0}table{border-collapse:collapse;width:100%;text-align:left}th,td{border-bottom:1px solid #becbd9;padding:8px;vertical-align:top;overflow-wrap:anywhere}li{margin:6px 0}footer{border-top:1px solid #becbd9;padding-top:14px;margin-top:24px}'+
 '@media(max-width:560px){main{margin:0;padding:18px}.metrics{grid-template-columns:1fr}}@page{size:A4;margin:16mm}@media print{body{background:white;font-size:11pt}main{margin:0;padding:0;max-width:none}header,article,.metric,tr{break-inside:avoid}h2,h3{break-after:avoid}thead{display:table-header-group}.screen-only{display:none}}'+
 '</style></head><body><main><header><div class="brand">MICIRQL INTELLIGENCE</div><h1>Website inspection report</h1><p>'+esc(r.website)+'</p><p class="muted">Recorded UTC: '+esc(r.recordedAt)+' | One document | '+esc(r.scope.viewportWidth)+'px</p></header><p class="screen-only">To save a PDF, use your browser\'s Print command and choose Save as PDF.</p><h2>Executive summary</h2><p>'+esc(s.statement)+'</p><div class="metrics"><div class="metric">Measured criteria (not a website rating)<strong>'+esc(s.measuredCriteriaScore??'N/A')+'/100</strong></div><div class="metric">Weighted evidence coverage<strong>'+esc(s.evidenceCoveragePercent)+'%</strong></div><div class="metric">Observed issues<strong>'+esc(s.issueCount)+'</strong></div><div class="metric">Advisories<strong>'+esc(s.advisoryCount)+'</strong></div></div><p><strong>Overall website score: not issued.</strong> '+esc(s.scoreReason)+'</p><h2>Prioritized findings</h2>'+(findings||'<p>No issues or advisories observed in this sample. This is not a clean website audit.</p>')+'<h2>Evidence coverage</h2><table><thead><tr><th>Category</th><th>State</th><th>Checks</th></tr></thead><tbody>'+coverage+'</tbody></table><h2>Further evidence required</h2><ul>'+missing+'</ul><h2>Limitations</h2><ul>'+r.limitations.map(l=>'<li>'+esc(l)+'</li>').join('')+'</ul><footer>Methodology: '+esc(s.methodology)+' ('+esc(s.calibration)+').</footer></main></body></html>';
}
