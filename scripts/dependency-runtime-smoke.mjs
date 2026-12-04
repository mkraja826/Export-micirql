import assert from 'node:assert/strict';
import {ZipArchive} from 'archiver';
import {mkdtemp,rm} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {execFileSync} from 'node:child_process';
const dir=await mkdtemp(join(tmpdir(),'micirql-zip-check-'));
try{
 const target=join(dir,'sample.zip'),archive=new ZipArchive({zlib:{level:6}});
 const writing=pipeline(archive,createWriteStream(target));
 archive.append(Buffer.from('fixture screenshot bytes'),{name:'export-micirql-375px.png'});
 await Promise.all([archive.finalize(),writing]);
 execFileSync('unzip',['-t',target],{stdio:'inherit'});
 assert.equal(execFileSync('unzip',['-p',target,'export-micirql-375px.png'],{encoding:'utf8'}),'fixture screenshot bytes');
 const raw=execFileSync('npm',['ls','ws','glob','minimatch','--all','--json'],{encoding:'utf8'});
 const tree=JSON.parse(raw),atLeast=(v,min)=>{
  const a=v.split('.').map(Number),b=min.split('.').map(Number);
  return a[0]>b[0]||a[0]===b[0]&&(a[1]>b[1]||a[1]===b[1]&&a[2]>=b[2]);
 };
 function check(dependencies){
  for(const [name,p] of Object.entries(dependencies||{})){
   if(name==='ws'&&p.version?.startsWith('8.'))assert.ok(atLeast(p.version,'8.23.0'),'Vulnerable ws '+p.version);
   if(name==='glob'&&p.version&&Number(p.version.split('.')[0])>=9)assert.ok(atLeast(p.version,'14.0.2')||p.version==='13.0.7','Vulnerable glob '+p.version);
   if(name==='minimatch'&&p.version&&Number(p.version.split('.')[0])>=7)assert.ok(atLeast(p.version,'11.0.8'),'Vulnerable minimatch '+p.version);
   check(p.dependencies);
  }
 }
 check(tree.dependencies);console.log('ZIP runtime and audited dependency version smoke passed.');
}finally{await rm(dir,{recursive:true,force:true});}
