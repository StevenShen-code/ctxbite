'use strict';
// Synthetic data only. Keep this small in the shipped HTML.
function demoSession() {
  const data = [];
  const emit = payload => data.push({type:'response_item', payload});
  const fill = (unit, n) => unit.repeat(Math.ceil(n / unit.length)).slice(0,n);
  function message(role, text, length) {
    emit({type:'message',role,content:[{type:'input_text',text:fill(text,length)}]});
  }
  message('developer','Use the existing style guide. Run targeted tests.\n',12*1024);
  message('user','Please find the slow import and explain the fix.\n',2*1024);
  const outputs = [
    ['ls -al',1,'src/  test/  README.md\n'],
    ['rg -n "import" src',28,'src/bench.ts:4:import { measure } from "./clock";\n'],
    ['cat src/bench.ts',12,'export function measure() { return performance.now(); }\n'],
    ['git diff',48,'@@ -4,2 +4,3 @@\n+import { observe } from "./perf";\n'],
    ['npm test',20,'PASS test/bench.spec.ts (34 ms)\n'],
    ['cat src/bench.ts',12,'export function measure() { return performance.now(); }\n'],
    ['git status',2,' M src/bench.ts\n'],
    ['git diff --stat',4,' src/bench.ts | 8 ++--\n'],
    ['npm run lint',3,'Checked src/bench.ts\n'],
    ['npm test -- bench',6,'PASS test/bench.spec.ts (22 ms)\n']
  ];
  outputs.forEach(([cmd,kib,unit],i) => {
    const call_id = 'demo'+i;
    emit({type:'function_call',call_id,name:'exec_command',arguments:JSON.stringify({cmd})});
    emit({type:'function_call_output',call_id,output:fill(unit,kib*1024)});
    if (i===4) message('assistant','The import is expensive. I will profile the change.\n',10*1024);
  });
  message('assistant','The targeted tests pass. The import runs only when requested.\n',8*1024);
  data.push({type:'event_msg',payload:{type:'token_count',info:{total_token_usage:{
    input_tokens:93500,cached_input_tokens:54400,output_tokens:6830
  }}}});
  return data.map(event => JSON.stringify(event)).join('\n');
}
if (typeof module !== 'undefined' && module.exports) module.exports = demoSession;
