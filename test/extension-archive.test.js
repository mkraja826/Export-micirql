import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {writeExtensionArchive,verifyExtensionArchive} from '../scripts/extension-archive.mjs';

test('release ZIP verifies exact bytes and rejects corruption, missing and substituted files',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'micirql-archive-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const entries=new Map([['manifest.json',Buffer.from('{"version":"1.0.0"}')],['popup.js',Buffer.from('a'.repeat(10000))]]);
 const path=join(dir,'extension.zip');
 await writeExtensionArchive(path,entries);
 const bytes=readFileSync(path);
 assert.equal(verifyExtensionArchive(bytes,entries),true);
 assert.throws(()=>verifyExtensionArchive(bytes,new Map([['manifest.json',entries.get('manifest.json')]])));
 assert.throws(()=>verifyExtensionArchive(bytes,new Map([...entries,['popup.js',Buffer.from('substituted')]])));
 assert.throws(()=>verifyExtensionArchive(bytes.subarray(0,-1),entries));
 const altered=Buffer.from(bytes);altered[40]^=0xff;
 assert.throws(()=>verifyExtensionArchive(altered,entries));
 const wrongCrc=Buffer.from(bytes),central=wrongCrc.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));
 wrongCrc[central+16]^=1;
 assert.throws(()=>verifyExtensionArchive(wrongCrc,entries));
 const duplicate=Buffer.from(bytes),second=duplicate.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]),central+4);
 duplicate.writeUInt32LE(duplicate.readUInt32LE(central+42),second+42);
 assert.throws(()=>verifyExtensionArchive(duplicate,entries));
});
