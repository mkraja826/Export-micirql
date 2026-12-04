import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,lstatSync,writeFileSync} from 'node:fs';
import {join,resolve,relative,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {evaluateSource} from './private-beta-readiness.mjs';
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
function fileRecord(path,name){
 const stat=lstatSync(path);
 if(!stat.isFile()||stat.size<1||stat.size>32*1024*1024)throw Error('Invalid release file');
 const bytes=readFileSync(path);
 return {path:name,bytes:bytes.length,sha256:sha256(bytes)};
}
function collect(root,dir=root){
 const entries=[];
 for(const item of readdirSync(dir).sort()){
  const path=join(dir,item),stat=lstatSync(path);
  if(stat.isDirectory())entries.push(...collect(root,path));
  else entries.push(fileRecord(path,'worker/'+relative(root,path).split(sep).join('/')));
  if(entries.length>128)throw Error('Too many release files');
 }
 return entries;
}
export function buildReleaseManifest({checkoutSha,productionConfig,stagingConfig,workerDirectory,extensionArchive,lockfile}){
 if(typeof checkoutSha!=='string'||!/^[a-f0-9]{40}$/.test(checkoutSha))throw Error('Exact checkout SHA required');
 const production=JSON.parse(readFileSync(productionConfig,'utf8')),staging=JSON.parse(readFileSync(stagingConfig,'utf8'));
 if(!evaluateSource(production,staging).passed)throw Error('Disabled source baseline required');
 if(!lstatSync(workerDirectory).isDirectory())throw Error('Invalid worker directory');
 const worker=collect(workerDirectory);
 if(!worker.some(f=>f.path.endsWith('.js')||f.path.endsWith('.mjs')))throw Error('Missing Worker JavaScript');
 const files=[fileRecord(stagingConfig,'wrangler.staging.jsonc'),fileRecord(lockfile,'package-lock.json'),fileRecord(extensionArchive,'micirql-staging-extension.zip'),...worker];
 return {schema:'micirql-staging-release-manifest-v1',checkoutSha,target:{worker:'export-micirql-staging',origin:'https://beta.micirql.com'},sourceBaselineVerified:true,commercialEnabled:false,billingEnabled:false,files,
  candidateCIComplete:false,deploymentApproved:false,deployed:false,limitations:['Checksums identify local build outputs; this manifest is not a signature or an approval.','CI checkout may be a pull-request merge commit rather than the branch head. Verify the exact approved checkout separately.','Wrangler dry-run output is not evidence of a deployed version or namespace isolation.']};
}
function main(){
 if(process.argv.length!==2)throw Error('No arguments supported');
 const checkoutSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 if(execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim())throw Error('Tracked checkout changed');
 const manifest=buildReleaseManifest({checkoutSha,productionConfig:'wrangler.jsonc',stagingConfig:'wrangler.staging.jsonc',workerDirectory:'dist-staging-worker',extensionArchive:'dist/micirql-staging-extension.zip',lockfile:'package-lock.json'});
 writeFileSync(resolve('dist/staging-release-manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 console.log('Disabled staging release manifest generated; deployment is not authorized.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{main();}catch{console.error('Staging manifest generation failed; check clean checkout and dry-run outputs.');process.exitCode=1;}}
