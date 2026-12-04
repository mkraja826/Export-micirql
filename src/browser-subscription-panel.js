// Read-only customer presentation. Never implies billing activation or sends
// provider identifiers, credentials, checkout links or payment instructions.
const labels=Object.freeze({free:'Free',basic:'Basic',pro:'Professional',agency:'Agency'});
const statuses=Object.freeze({unbound:'No subscription',pending:'Pending verification',active:'Active',cancel_at_period_end:'Cancellation scheduled',past_due:'Past due',cancelled:'Cancelled',refunded:'Refunded',disputed:'Under dispute'});
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const date=n=>whole(n)&&n<=253402214400000?new Date(n).toISOString().slice(0,10):null;
const metric=(label,value)=>'<div class="usage-metric"><span>'+label+'</span><strong>'+value+'</strong></div>';
function validUsage(u){
 return u&&Object.hasOwn(labels,u.plan)&&[u.completed,u.limit,u.remaining,u.requested,u.requestLimit].every(whole)&&u.limit>0&&u.requestLimit>0&&u.remaining===Math.max(0,u.limit-u.completed)&&date(u.resetsAt)!==null&&u.unit==='accepted_current_tab_report'&&u.billingConnected===false&&u.subscription&&Object.hasOwn(labels,u.subscription.plan)&&Object.hasOwn(statuses,u.subscription.status)&&typeof u.subscription.accessActive==='boolean'&&u.subscription.billingConnected===false&&(u.subscription.paidThrough===null||date(u.subscription.paidThrough)!==null);
}
export const subscriptionUnavailable=()=>'<section class="usage-panel" aria-label="Subscription and usage"><h2>Subscription and usage</h2><p role="status">Usage information is temporarily unavailable. Refresh this page to try again. No payment or account changes were made.</p><p>Billing is not connected.</p></section>';
export function renderSubscriptionPanel(u){
 if(!validUsage(u)||u.plan!==u.subscription.plan||u.subscription.accessActive!==(u.plan!=='free'))return subscriptionUnavailable();
 const sub=u.subscription,reset=date(u.resetsAt),paidThrough=date(sub.paidThrough);
 const percent=Math.min(100,Math.round(100*u.completed/u.limit));
 const atLimit=u.remaining===0,requestLimitReached=u.requested>=u.requestLimit;
 const message=atLimit?'Your report allowance is exhausted for this period.':requestLimitReached?'Your request allowance is exhausted for this period.':'Your report allowance is available.';
 return '<section class="usage-panel" aria-label="Subscription and usage"><h2>Subscription and usage</h2>'+
 '<p class="usage-kicker">Current plan</p><h3>'+labels[u.plan]+'</h3>'+
 '<p>Subscription status: '+statuses[sub.status]+'</p>'+
 '<div class="usage-grid">'+metric('Accepted reports',u.completed+' / '+u.limit)+metric('Remaining reports',u.remaining)+metric('Inspection requests',u.requested+' / '+u.requestLimit)+metric('Usage resets (UTC)',reset)+'</div>'+
 '<label for="report-allowance">Report allowance used: '+percent+'%</label><progress id="report-allowance" max="100" value="'+percent+'">'+percent+'%</progress>'+
 '<p role="status">'+message+'</p>'+
 (sub.accessActive&&paidThrough?'<p>Recorded paid-through date (UTC): '+paidThrough+'</p>':'')+
 (sub.status==='cancel_at_period_end'&&sub.accessActive?'<p>Existing paid access continues until the recorded paid-through date.</p>':'')+
 '<p class="usage-note">An accepted report and an inspection request are different usage units. Limits reset by UTC calendar month; plan changes do not reset usage.</p>'+
 '<h3>Billing</h3><p>Billing is not connected. Checkout, plan purchases and payment changes are unavailable in this release.</p></section>';
}
