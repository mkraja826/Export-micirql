const form=document.querySelector('#capture'),status=document.querySelector('#status'),go=document.querySelector('#go'),discover=document.querySelector('#discover'),pageBox=document.querySelector('#pages');let foundPages=[];let discoveredFor='';
chrome.tabs.query({active:true,currentWindow:true},tabs=>{const url=tabs[0]?.url;if(url?.startsWith('http'))document.querySelector('#url').value=url});
function renderPages(urls){const exclude=document.querySelector('#excludeAccount').checked;const filtered=exclude?urls.filter(url=>!/(?:^|\/)(?:login|log-in|signin|sign-in|signup|sign-up|register|registration|forgot-password|reset-password|account|my-account|patient-login|staff-login)(?:\/|$)/i.test(new URL(url).pathname)):urls;foundPages=filtered;discoveredFor=document.querySelector('#url').value;pageBox.replaceChildren();for(const url of urls){const label=document.createElement('label');const input=document.createElement('input');input.type='checkbox';input.className='selected-page';input.value=url;input.checked=true;const text=document.createElement('span');text.textContent=' '+new URL(url).pathname;label.append(input,text);pageBox.append(label)}}
discover.addEventListener('click',async()=>{const url=document.querySelector('#url').value;if(!url){status.textContent='Enter a website URL first.';return}discover.disabled=true;status.textContent='Discovering homepage links locally…';try{const result=await chrome.runtime.sendMessage({type:'DISCOVER_SUBPAGE',url});if(!result?.ok)throw Error(result?.error||'Discovery failed');renderPages(result.pages||[]);status.textContent='Selected '+foundPages.length+' of '+(result.pages||[]).length+' discovered pages. Uncheck any pages you do not want.'}catch(error){status.textContent=error.message}finally{discover.disabled=false}});
form.addEventListener('submit',async event=>{event.preventDefault();const widths=[...document.querySelectorAll('[name=width]:checked')].map(el=>Number(el.value));if(!widths.length){status.textContent='Select at least one size.';return}const url=document.querySelector('#url').value;const pages=foundPages.length&&discoveredFor===url?[...document.querySelectorAll('.selected-page:checked')].map(el=>el.value):[url];if(!pages.length){status.textContent='Select at least one page.';return}go.disabled=true;status.textContent='Capturing '+pages.length*widths.length+' screenshots locally…';try{const response=await chrome.runtime.sendMessage({type:'CAPTURE',url,pages,widths,format:document.querySelector('#format').value,zip:true});if(!response?.ok)throw Error(response?.error||'Capture failed');status.textContent='ZIP saved: '+response.count+' screenshot(s).'+(response.errors?.length?' '+response.errors.length+' failed; review the failures below.':'')+(response.errors?.length?' '+response.errors.slice(0,3).map(item=>item.width+'px '+new URL(item.url).pathname+': '+item.error).join(' | '):'')+(response.warnings?.length?' '+response.warnings.length+' captures have potentially incomplete images.':'')}catch(error){status.textContent=error.message}finally{go.disabled=false}});

const progressBar=document.querySelector('#progress'),percent=document.querySelector('#percent');function renderProgress(data){if(!data)return;const p=Math.min(100,Math.max(0,Number(data.percent)||0));progressBar.value=p;percent.textContent=p+'%';if(data.state==='capturing')status.textContent='Captured '+data.done+' of '+data.total+' screenshots…';else if(data.state==='packaging')status.textContent='Creating ZIP…';else if(data.state==='downloading')status.textContent='Saving ZIP in Chrome…';else if(data.state==='complete')status.textContent=data.message||'100% — ZIP download completed.';else if(data.state==='error')status.textContent=data.message||'Capture failed.'}chrome.storage.local.get('captureProgress').then(result=>renderProgress(result.captureProgress));chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.captureProgress)renderProgress(changes.captureProgress.newValue)});

// A changed target URL invalidates the previously discovered page selection.
document.querySelector('#url').addEventListener('input',()=>{if(document.querySelector('#url').value!==discoveredFor){foundPages=[];pageBox.replaceChildren()}});

const approvalPanel=document.querySelector('#jobApproval'),approvalScope=document.querySelector('#approvalScope'),approvalStatus=document.querySelector('#approvalStatus');
let displayedApproval=null;
async function refreshApproval(){
 try{
  const response=await chrome.runtime.sendMessage({type:'COMMERCIAL_APPROVAL_INSPECT'});
  displayedApproval=response?.approval||null;
  approvalPanel.hidden=!displayedApproval;
  if(displayedApproval){const s=displayedApproval.scope;approvalScope.textContent=['Tool: '+s.tool,'URL: '+s.url,'Maximum pages: '+s.maxPages,'Widths: '+s.widths.join(', ')].join('\n');}
 }catch{displayedApproval=null;approvalPanel.hidden=true;}
}
async function decideApproval(allowed){
 const id=displayedApproval?.id;if(!id)return;
 displayedApproval=null;approvalPanel.hidden=true;
 try{const r=await chrome.runtime.sendMessage({type:'COMMERCIAL_APPROVAL_DECIDE',id,allowed});approvalStatus.textContent=r?.ok?'Decision recorded.':'Request expired or unavailable.';}catch{approvalStatus.textContent='Decision could not be delivered.';}
 await refreshApproval();
}
document.querySelector('#approveJob').addEventListener('click',()=>decideApproval(true));
document.querySelector('#denyJob').addEventListener('click',()=>decideApproval(false));
refreshApproval();setInterval(refreshApproval,2000);

const reviewTab=document.querySelector('#reviewOpenTab'),inspectTab=document.querySelector('#inspectOpenTab'),openTabScope=document.querySelector('#openTabScope'),openTabResult=document.querySelector('#openTabResult');
let openTabInspector,openTabApproval=null;
reviewTab.addEventListener('click',async()=>{
 reviewTab.disabled=true;inspectTab.hidden=true;openTabApproval=null;openTabResult.textContent='';openTabScope.textContent='';
 try{
  const {createOpenTabInspector}=await import('./local-job-executor.js');
  openTabInspector?.cancel();
  openTabInspector=createOpenTabInspector();
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  openTabApproval=await openTabInspector.prepare(tab?.id);
  openTabScope.textContent='Inspect '+openTabApproval.url+'? Only numeric structural evidence will be collected.';
  inspectTab.hidden=false;
 }catch(error){openTabScope.textContent=error.message;}finally{reviewTab.disabled=false;}
});
inspectTab.addEventListener('click',async()=>{
 const approval=openTabApproval;openTabApproval=null;inspectTab.hidden=true;reviewTab.disabled=true;
 if(!approval){reviewTab.disabled=false;return;}
 try{
  const report=await openTabInspector.inspect(approval);
  openTabResult.textContent=JSON.stringify(report.evidence,null,2);
  openTabScope.textContent='Partial local evidence collected. No data uploaded.';
 }catch(error){openTabScope.textContent=error.message;}finally{reviewTab.disabled=false;}
});
