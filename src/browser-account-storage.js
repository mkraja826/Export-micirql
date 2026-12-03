import {BrowserJobLeases} from './browser-job-leases.js';
import {BrowserJobStore} from './browser-job-store.js';
import {BrowserPairing} from './browser-pairing.js';
// Internal service adapter; do not expose directly to public HTTP.
// Gateway must derive owner from verified identity, not request body.
export class BrowserAccountStorage {
 constructor(state,env){this.state=state;this.env=env;}
 async fetch(){return new Response('Internal storage only',{status:404});}
 async account(owner){
  if(typeof owner!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(owner))throw Error('Invalid owner');
  await this.state.storage.transaction(async tx=>{
   const bound=await tx.get('account-owner');
   if(bound!==undefined&&bound!==owner)throw Error('Account mismatch');
   if(bound===undefined)await tx.put('account-owner',owner);
  });
  return {jobs:new BrowserJobStore(this.state.storage),pairing:new BrowserPairing(this.state.storage,owner),leases:new BrowserJobLeases(this.state.storage,owner)};
 }
}
