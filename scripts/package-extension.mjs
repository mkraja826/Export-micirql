import {readFileSync} from 'node:fs';
import {writeExtensionArchive} from './extension-archive.mjs';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const archive=resolve(process.argv[2]||'dist/micirql-tools-extension.zip');
const files=['manifest.json','background.js','bridge.js','popup.html','popup.js','offscreen.html','zip.js','job-approval.js','inspection-adapters.js','local-job-executor.js','job-client.js','local-report-store.js'];
await writeExtensionArchive(archive,new Map(files.map(file=>[file,readFileSync(resolve('extension',file))])));
execFileSync(process.execPath,['scripts/verify-extension-package.mjs',archive],{stdio:'inherit'});
