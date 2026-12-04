import {runInNewContext as runScript} from 'node:vm';
import {createApprovalBroker} from '../../extension/job-approval.js';
import {createInspectionAdapters} from '../../extension/inspection-adapters.js';
import {createLocalExecutor} from '../../extension/local-job-executor.js';
import {createJobClient} from '../../extension/job-client.js';
import {openReportStore} from '../../extension/local-report-store.js';

const imports={
 "import {createApprovalBroker} from './job-approval.js';":createApprovalBroker,
 "import {createInspectionAdapters} from './inspection-adapters.js';":createInspectionAdapters,
 "import {createLocalExecutor} from './local-job-executor.js';":createLocalExecutor,
 "import {createJobClient} from './job-client.js';":createJobClient,
 "import {openReportStore} from './local-report-store.js';":openReportStore
};
// Preserve the legacy VM's synchronous access to internal functions. Bind real
// imported implementations; unknown imports remain syntax errors, not skipped.
export function runInNewContext(source,context,options){
 if(source.startsWith('import ')){
  source=source.replace(/^import \{(\w+)\} from '\.\/[^']+';$/gm,(line,name)=>{
   if(!Object.hasOwn(imports,line))throw Error('Unexpected service worker import: '+line);
   context[name]=imports[line];
   return '';
  });
 }
 return runScript(source,context,options);
}
