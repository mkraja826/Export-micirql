import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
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
 mkdirSync(dirname(archive),{recursive:true});rmSync(archive,{force:true});
 execFileSync('zip',['-q',archive,...files],{cwd:folder});
 execFileSync('unzip',['-t',archive],{stdio:'inherit'});
 const names=execFileSync('unzip',['-Z','-1',archive],{encoding:'utf8'}).trim().split('\n');
 if(names.length!==files.length||new Set(names).size!==files.length||files.some(f=>!names.includes(f)))throw Error('Staging archive inventory mismatch');
 for(const name of files)if(!execFileSync('unzip',['-p',archive,name]).equals(readFileSync(resolve(folder,name))))throw Error('Staging archive content mismatch');
 console.log('Staging-only package verified; use a separate unpacked directory and dedicated test profile.');
}finally{rmSync(folder,{recursive:true,force:true});}
