import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {buildReleaseManifest} from '../scripts/staging-release-manifest.mjs';
function dirForJunction(){return fileURLToPath(new URL('../docs/',import.meta.url));}
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'micirql-release-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const options={checkoutSha:'a'.repeat(40),productionConfig:join(dir,'prod.json'),stagingConfig:join(dir,'stage.json'),workerDirectory:join(dir,'worker'),extensionArchive:join(dir,'extension.zip'),lockfile:join(dir,'lock.json')};
 for(const [path,name] of [[options.productionConfig,'wrangler.jsonc'],[options.stagingConfig,'wrangler.staging.jsonc'],[options.lockfile,'package-lock.json']])writeFileSync(path,readFileSync(new URL('../'+name,import.meta.url)));
 mkdirSync(options.workerDirectory);writeFileSync(join(options.workerDirectory,'worker.js'),'export default {};');writeFileSync(options.extensionArchive,'fixture archive');
 return options;
}
test('manifest binds exact checkout and local artifact checksums without authorizing deployment',t=>{
 const options=fixture(t),result=buildReleaseManifest(options);
 assert.equal(result.checkoutSha,options.checkoutSha);
 assert.equal(result.target.worker,'export-micirql-staging');
 assert.equal(result.deploymentApproved,false);assert.equal(result.deployed,false);assert.equal(result.candidateCIComplete,false);
 assert.equal(result.files.length,4);
 const artifact=result.files.find(f=>f.path==='micirql-staging-extension.zip');
 assert.equal(artifact.sha256,createHash('sha256').update('fixture archive').digest('hex'));
 assert.equal(artifact.bytes,15);
 writeFileSync(options.extensionArchive,'changed archive');
 assert.notEqual(buildReleaseManifest(options).files.find(f=>f.path===artifact.path).sha256,artifact.sha256);
});
test('manifest fails on activated configuration, missing worker output or symlink',t=>{
 const options=fixture(t);
 const staging=JSON.parse(readFileSync(options.stagingConfig,'utf8'));staging.vars.BROWSER_ACCOUNTS_ENABLED='true';
 writeFileSync(options.stagingConfig,JSON.stringify(staging));
 assert.throws(()=>buildReleaseManifest(options),/Disabled source baseline/);
 writeFileSync(options.stagingConfig,readFileSync(new URL('../wrangler.staging.jsonc',import.meta.url)));
 const worker=join(options.workerDirectory,'worker.js');rmSync(worker);
 assert.throws(()=>buildReleaseManifest(options),/Missing Worker JavaScript/);
 // Directory junctions exercise lstat's symlink rejection without Windows symlink privileges.
 symlinkSync(process.platform==='win32'?dirForJunction():options.lockfile,worker,process.platform==='win32'?'junction':'file');assert.throws(()=>buildReleaseManifest(options),/Invalid release file/);
 assert.throws(()=>buildReleaseManifest({...options,checkoutSha:'main'}),/Exact checkout/);
});
