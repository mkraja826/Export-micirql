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

const pairForm=document.querySelector('#pairDevice'),pairStatus=document.querySelector('#pairStatus'),pairSubmit=document.querySelector('#pairSubmit'),pairCheck=document.querySelector('#pairCheck'),pairForget=document.querySelector('#pairForget');
const credentialKey='micirqlDeviceSession',accountOrigin='https://tools.micirql.com';
let pairingBusy=false;
async function pairingAction(fn){
 if(pairingBusy||tabJobBusy)return;pairingBusy=true;pairSubmit.disabled=pairCheck.disabled=pairForget.disabled=true;
 try{await fn();}catch{pairStatus.textContent='Connection unavailable. Check account status or generate a new pairing code.';}
 finally{pairingBusy=false;pairSubmit.disabled=pairCheck.disabled=pairForget.disabled=false;}
}
async function pairRequest(path,body,headers){
 const response=await fetch(accountOrigin+'/api/browser/'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('Pairing request rejected');return response.json();
}
pairForm.addEventListener('submit',event=>{
 event.preventDefault();pairingAction(async()=>{
  const owner=document.querySelector('#pairOwner').value.trim(),code=document.querySelector('#pairCode').value.trim();
  document.querySelector('#pairCode').value='';
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(owner)||!/^[a-f0-9]{64}$/.test(code))throw Error('Invalid pairing input');
  await chrome.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
  const existing=(await chrome.storage.session.get(credentialKey))[credentialKey];
  if(existing)throw Error('Forget or revoke existing connection first');
  const deviceId=crypto.randomUUID(),result=await pairRequest('pair/redeem',{code,deviceId},{'X-Micirql-Account':owner});
  if(result.deviceId!==deviceId||!/^[a-f0-9]{64}$/.test(result.token)||!Number.isSafeInteger(result.expiresAt)||result.expiresAt<=Date.now()||result.expiresAt>Date.now()+86400000)throw Error('Invalid credential');
  await chrome.storage.session.set({[credentialKey]:{owner,deviceId,token:result.token,expiresAt:result.expiresAt}});
  pairStatus.textContent='Paired for this browser session. Remote execution is not enabled.';
 });
});
pairCheck.addEventListener('click',()=>pairingAction(async()=>{
 const credential=(await chrome.storage.session.get(credentialKey))[credentialKey];
 if(!credential||credential.expiresAt<=Date.now()){await chrome.storage.session.remove(credentialKey);pairStatus.textContent='Not paired or credential expired.';return;}
 const {createJobClient}=await import('./job-client.js');
 const result=await createJobClient({origin:accountOrigin,...credential}).status();
 pairStatus.textContent=result.connected===true?'Device verified by MiCirql.':'Device could not be verified.';
}));
pairForget.addEventListener('click',()=>pairingAction(async()=>{
 await chrome.storage.session.remove(credentialKey);
 pairStatus.textContent='Local credential cleared. Revoke the device in your account dashboard to invalidate server access.';
}));

const jobSelect=document.querySelector('#currentTabJobSelect'),jobReview=document.querySelector('#reviewCurrentTabJob'),jobRun=document.querySelector('#runCurrentTabJob'),jobShare=document.querySelector('#shareCurrentTabJob'),jobLoad=document.querySelector('#loadCurrentTabJobs'),jobStatus=document.querySelector('#currentTabJobStatus'),jobEvidence=document.querySelector('#currentTabJobEvidence');
let pendingTabJobs=[],pendingTabCredential,tabJobInspector,tabJobApproval,tabJobReport,tabJobCredential,selectedTabJob,tabJobBusy=false;
function clearTabJob(){
 tabJobInspector?.cancel();tabJobApproval=null;tabJobReport=null;selectedTabJob=null;tabJobCredential=null;
 jobRun.hidden=jobShare.hidden=true;jobEvidence.textContent='';
}
async function tabJobAction(fn){
 if(tabJobBusy||pairingBusy)return;tabJobBusy=true;jobLoad.disabled=jobSelect.disabled=jobReview.disabled=jobRun.disabled=jobShare.disabled=true;
 try{await fn();}catch(error){clearTabJob();jobStatus.textContent=error.message||'Inspection request unavailable';}
 finally{tabJobBusy=false;jobLoad.disabled=jobSelect.disabled=jobRun.disabled=jobShare.disabled=false;jobReview.disabled=!pendingTabJobs.length;}
}
async function getTabJobCredential(){
 const c=(await chrome.storage.session.get(credentialKey))[credentialKey];
 if(!c||c.expiresAt<=Date.now())throw Error('Pair your browser first.');
 return c;
}
const sameCredential=(a,b)=>!!a&&!!b&&a.owner===b.owner&&a.deviceId===b.deviceId&&a.token===b.token&&a.expiresAt===b.expiresAt;
function resetPendingRequests(){clearTabJob();pendingTabJobs=[];pendingTabCredential=null;jobSelect.replaceChildren();jobReview.disabled=true;}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='session'&&changes[credentialKey]){resetPendingRequests();jobStatus.textContent='Browser pairing changed. Check pending requests again.';}});
const deviceHeaders=c=>({Authorization:'Bearer '+c.token,'X-Micirql-Account':c.owner,'X-Micirql-Device':c.deviceId});
jobLoad.addEventListener('click',()=>tabJobAction(async()=>{
 resetPendingRequests();
 const c=await getTabJobCredential(),result=await pairRequest('current-tab/pending',{},deviceHeaders(c));
 if(!Array.isArray(result.jobs)||result.jobs.length>100)throw Error('Invalid request list');
 if(result.jobs.some(j=>typeof j.clientId!=='string'||!/^[a-f0-9]{32}$/.test(j.connectionId)))throw Error('Unverified requesting connection');
 if(!sameCredential(c,await getTabJobCredential()))throw Error('Browser pairing changed.');
 pendingTabCredential=c;pendingTabJobs=result.jobs;
 for(let i=0;i<pendingTabJobs.length;i++){
  const j=pendingTabJobs[i],option=document.createElement('option');option.value=String(i);option.textContent=j.url+' — '+j.clientId+' / '+j.connectionId;jobSelect.append(option);
 }
 jobStatus.textContent=pendingTabJobs.length?'Select a request and open its matching public page yourself.':'No pending requests.';
}));
jobSelect.addEventListener('change',clearTabJob);
jobReview.addEventListener('click',()=>tabJobAction(async()=>{
 clearTabJob();const job=pendingTabJobs[Number(jobSelect.value)];
 if(!job||job.expiresAt<=Date.now())throw Error('Request expired.');
 const c=await getTabJobCredential();
 if(!sameCredential(c,pendingTabCredential))throw Error('Reload requests for this browser pairing.');
 const {createOpenTabInspector}=await import('./local-job-executor.js');
 tabJobInspector=createOpenTabInspector();const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 const scope=await tabJobInspector.prepare(tab?.id);
 if(!sameCredential(c,await getTabJobCredential()))throw Error('Browser pairing changed.');
 if(scope.url!==job.url)throw Error('Current tab does not match requested URL.');
 selectedTabJob=job;tabJobCredential=c;tabJobApproval=scope;
 jobStatus.textContent='Review: '+scope.url+' — recipient '+job.clientId+' ('+job.connectionId+'). Collect structural counts only. No sharing yet.';jobRun.hidden=false;
}));
jobRun.addEventListener('click',()=>tabJobAction(async()=>{
 if(!tabJobApproval||!selectedTabJob||selectedTabJob.expiresAt<=Date.now())throw Error('Review the request again.');
 const c=await getTabJobCredential();if(!sameCredential(c,tabJobCredential))throw Error('Browser pairing changed.');
 jobRun.hidden=true;
 const report=await tabJobInspector.inspect(tabJobApproval);tabJobApproval=null;
 if(!sameCredential(c,await getTabJobCredential())||!sameCredential(c,tabJobCredential))throw Error('Browser pairing changed.');
 tabJobReport=report;
 jobEvidence.textContent=JSON.stringify(tabJobReport.evidence,null,2);
 jobStatus.textContent='Share only with '+selectedTabJob.clientId+' ('+selectedTabJob.connectionId+'). Review the exact measurements above; no data uploaded yet.';jobShare.hidden=false;
}));
jobShare.addEventListener('click',()=>tabJobAction(async()=>{
 if(!tabJobReport||!selectedTabJob||!tabJobCredential||selectedTabJob.expiresAt<=Date.now())throw Error('Request unavailable.');
 const c=await getTabJobCredential();
 if(!sameCredential(c,tabJobCredential))throw Error('Browser pairing changed.');
 const result=await pairRequest('current-tab/complete',{id:selectedTabJob.id,revision:selectedTabJob.revision,connectionId:selectedTabJob.connectionId,url:tabJobReport.url,evidence:tabJobReport.evidence,shareApproved:true},deviceHeaders(c));
 if(result.id!==selectedTabJob.id||result.state!=='completed')throw Error('Sharing not confirmed.');
 resetPendingRequests();jobStatus.textContent='Measurements shared. The requesting AI connection can retrieve the partial report.';
}));
