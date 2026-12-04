import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {writeExtensionArchive} from './extension-archive.mjs';
const root=resolve('extension'),archive=resolve(process.argv[2]||'dist/micirql-staging-extension.zip');
const files=['manifest.json','background.js','bridge.js','popup.html','popup.js','offscreen.html','zip.js','job-approval.js','inspection-adapters.js','local-job-executor.js','job-client.js','local-report-store.js'];
const folder=mkdtempSync(resolve(tmpdir(),'micirql-stage-'));
const replace=(text,from,to)=>{if(!text.includes(from))throw Error('Missing staging substitution: '+from);return text.replaceAll(from,to);};
try{
 for(const name of files){
  let source=readFileSync(resolve(root,name),'utf8');
  if(name==='manifest.json'){
   const m=JSON.parse(source);m.name='MiCirql Tools — Private Beta';m.action.default_title='MiCirql Private Beta';delete m.content_scripts;
   m.description='Private beta browser inspection. Connect only to the isolated MiCirql beta account service.';
   source=JSON.stringify(m,null,2)+'\n';
  }
  if(name==='popup.js'){
   source=replace(source,'https://tools.micirql.com','https://beta.micirql.com');
   source=replace(source,'micirqlDeviceSession','micirqlStagingDeviceSession');
  }
  if(name==='popup.html'){
   source=replace(source,'https://tools.micirql.com/api/browser/login','https://beta.micirql.com/api/browser/login');
   source=replace(source,'<h1>MiCirql Export</h1>','<h1>MiCirql Private Beta</h1>');
  }
  if(name==='job-client.js')source=replace(source,"['export.micirql.com','tools.micirql.com']","['beta.micirql.com']");
  writeFileSync(resolve(folder,name),source);
 }
 await writeExtensionArchive(archive,new Map(files.map(name=>[name,readFileSync(resolve(folder,name))])));
 console.log('Staging-only package verified; use a separate unpacked directory and dedicated test profile.');
}finally{rmSync(folder,{recursive:true,force:true});}
