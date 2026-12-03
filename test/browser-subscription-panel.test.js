import test from 'node:test';
import assert from 'node:assert/strict';
import {renderSubscriptionPanel} from '../src/browser-subscription-panel.js';
const now=Date.UTC(2026,11,3),base={plan:'free',completed:2,limit:5,remaining:3,requested:4,requestLimit:20,resetsAt:Date.UTC(2027,0,1),unit:'accepted_current_tab_report',billingConnected:false,subscription:{plan:'free',status:'unbound',paidThrough:null,accessActive:false,billingConnected:false}};
test('customer overview displays truthful allowance and disabled billing',()=>{
 const p=renderSubscriptionPanel(base);
 for(const text of ['Current plan','Free','Accepted reports','2 / 5','Remaining reports','4 / 20','2027-01-01','40%','Billing is not connected','Checkout, plan purchases and payment changes are unavailable'])assert.ok(p.includes(text),text);
 assert.match(p,/<progress id="report-allowance" max="100" value="40">/);
 assert.doesNotMatch(p,/<form|<script|href=/);
});
test('exhausted, over-limit and scheduled cancellation states remain truthful',()=>{
 const exhausted=renderSubscriptionPanel({...base,completed:6,remaining:0});
 assert.match(exhausted,/value="100"/);assert.match(exhausted,/report allowance is exhausted/);
 assert.match(renderSubscriptionPanel({...base,requested:20}),/request allowance is exhausted/);
 const paid=renderSubscriptionPanel({...base,plan:'pro',limit:300,remaining:298,requestLimit:1200,subscription:{...base.subscription,plan:'pro',status:'cancel_at_period_end',paidThrough:now+86400000,accessActive:true}});
 assert.match(paid,/Professional/);assert.match(paid,/Cancellation scheduled/);assert.match(paid,/2026-12-04/);assert.match(paid,/Existing paid access continues/);
});
test('inconsistent, malformed or injected usage is not rendered as a valid plan',()=>{
 for(const patch of [{plan:'<script>alert(1)</script>'},{remaining:9},{resetsAt:NaN},{billingConnected:true},{completed:-1},{unit:'unknown'},{subscription:{...base.subscription,plan:'pro'}},{subscription:{...base.subscription,status:'<img src=x>'}}]){
  const p=renderSubscriptionPanel({...base,...patch});assert.match(p,/temporarily unavailable/);assert.doesNotMatch(p,/<script|<img|<progress/);
 }
});
