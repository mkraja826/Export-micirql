// Local release artifacts only: bounded ZIP32, flat filenames, STORE/DEFLATE.
// Never extracts archive paths onto the filesystem.
import {ZipArchive} from 'archiver';
import {createWriteStream,readFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {inflateRawSync,crc32} from 'node:zlib';

export async function writeExtensionArchive(target,entries){
 mkdirSync(dirname(target),{recursive:true});
 const archive=new ZipArchive({zlib:{level:6}});
 const writing=pipeline(archive,createWriteStream(target));
 for(const [name,bytes] of entries)archive.append(bytes,{name,date:new Date('2020-01-01T00:00:00Z'),mode:0o644});
 await Promise.all([archive.finalize(),writing]);
 verifyExtensionArchive(readFileSync(target),entries);
}

export function verifyExtensionArchive(bytes,expected){
 const fail=()=>{throw Error('Extension ZIP integrity or source mismatch');};
 if(!Buffer.isBuffer(bytes)||bytes.length<22||bytes.length>16*1024*1024)fail();
 const end=bytes.length-22;
 if(bytes.readUInt32LE(end)!==0x06054b50||bytes.readUInt16LE(end+20)!==0||bytes.readUInt32LE(end+4)!==0)fail();
 const count=bytes.readUInt16LE(end+10),size=bytes.readUInt32LE(end+12),start=bytes.readUInt32LE(end+16);
 if(count!==expected.size||bytes.readUInt16LE(end+8)!==count||start+size!==end)fail();
 let cursor=start;
 const seen=new Set();
 for(let i=0;i<count;i++){
  if(cursor+46>end||bytes.readUInt32LE(cursor)!==0x02014b50)fail();
  const flags=bytes.readUInt16LE(cursor+8),method=bytes.readUInt16LE(cursor+10),crc=bytes.readUInt32LE(cursor+16);
  const packed=bytes.readUInt32LE(cursor+20),length=bytes.readUInt32LE(cursor+24),n=bytes.readUInt16LE(cursor+28);
  const extra=bytes.readUInt16LE(cursor+30),comment=bytes.readUInt16LE(cursor+32),local=bytes.readUInt32LE(cursor+42);
  const next=cursor+46+n+extra+comment;
  if(next>end||flags&~0x808||![0,8].includes(method)||length>4*1024*1024||bytes.readUInt16LE(cursor+34)!==0)fail();
  const name=bytes.subarray(cursor+46,cursor+46+n).toString('utf8');
  if(!/^[a-zA-Z0-9.-]+$/.test(name)||seen.has(name)||!expected.has(name))fail();
  seen.add(name);
  if(local+30>start||bytes.readUInt32LE(local)!==0x04034b50||bytes.readUInt16LE(local+6)!==flags||bytes.readUInt16LE(local+8)!==method)fail();
  const localName=bytes.readUInt16LE(local+26),localExtra=bytes.readUInt16LE(local+28),data=local+30+localName+localExtra;
  if(localName!==n||data+packed>start||!bytes.subarray(local+30,local+30+localName).equals(Buffer.from(name)))fail();
  const encoded=bytes.subarray(data,data+packed);
  const decoded=method===0?encoded:inflateRawSync(encoded,{maxOutputLength:4*1024*1024});
  if(decoded.length!==length||crc32(decoded)!==crc||!decoded.equals(expected.get(name)))fail();
  cursor=next;
 }
 if(cursor!==end)fail();
 return true;
}
