'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {analyze,simulate,safeReport,ranked,percent,fmt,LIMIT}=require('../src/core.js');
const {summary,card}=require('../src/report.js');
const demo=require('../src/demo.js');
const jsonl=records=>records.map(e=>JSON.stringify(e)).join('\n');
const item=payload=>({type:'response_item',payload});
const call=(id,name,args)=>item({type:'function_call',call_id:id,name,arguments:args});
const output=(id,text)=>item({type:'function_call_output',call_id:id,output:text});
const assistant=(id,usage,content=[])=>({type:'assistant',message:{id,usage,content}});
const snap=(input_tokens,cached_input_tokens,output_tokens)=>({type:'event_msg',
  payload:{type:'token_count',info:{total_token_usage:{input_tokens,cached_input_tokens,output_tokens}}}});
const user=content=>({type:'user',message:{content}});

test('demo is reproducible and clipping does not add duplicate savings twice',async()=>{
  const r=await analyze([demo()]);
  assert.equal(r.counts.results,136*1024);
  assert.equal(percent(r.counts.results,r.bytes),'81%');
  assert.equal(ranked(r)[0].tool,'git diff');
  assert.deepEqual(simulate(r,8),{capKiB:8,clipped:81920,affected:5,repeated:12288,repeats:1});
  assert.equal(simulate(r,64).clipped,0);
  assert.equal(simulate(r,64).repeats,1);
  assert.equal(r.results[5].repeatOf,8);
});
test('handles split UTF-8, a byte-order mark, empty lines, CRLF and no final newline',async()=>{
  const log='\uFEFF\r\n'+jsonl([output('x','中🙂'),output('y','a')]).replace('\n','\r\n');
  const chunks=Array.from(Buffer.from(log),byte=>Uint8Array.of(byte));
  const r=await analyze(chunks);
  assert.equal(r.lines,3);
  assert.equal(r.results[0].line,2);
  assert.equal(r.bytes,8);
  assert.equal(r.flags.unmatched,2);
  assert.equal(r.tokens,null);
});
test('uses the latest Codex cumulative usage and ignores event mirrors and reasoning',async()=>{
  const r=await analyze([jsonl([
    item({type:'message',role:'developer',content:[{type:'input_text',text:'dev'}]}),
    item({type:'message',role:'user',content:[{type:'input_text',text:'Hello'}]}),
    {type:'event_msg',payload:{type:'user_message',message:'Hello'}},
    item({type:'reasoning',summary:'excluded'}),
    item({type:'message',role:'assistant',content:[{type:'output_text',text:'hey'}]}),
    snap(100,20,7),{type:'compacted'},snap(190,70,9),
    {type:'event_msg',payload:{type:'token_count',info:null}}
  ])]);
  assert.deepEqual(r.counts,{user:5,instructions:3,assistant:3,results:0,calls:0});
  assert.deepEqual(r.tokens,{input:190,cached:70,output:9});
  assert.equal(r.compactions,1);
  assert.equal(r.results.length,0);
  assert.equal(simulate(r).clipped,0);
});
test('Codex matches parallel call IDs, custom patches and text content arrays',async()=>{
  const r=await analyze([jsonl([
    call('a','functions.exec_command','{"cmd":"rg --files"}'),
    item({type:'custom_tool_call',name:'apply_patch',input:'x',call_id:'b'}),
    item({type:'custom_tool_call_output',call_id:'b',output:'done'}),
    output('a',[{type:'output_text',text:'abc'},{type:'input_image',image_url:'ignored'}]),
    output('c',{content:[{type:'text',text:'abc'}],success:false})
  ])]);
  assert.deepEqual(r.results.map(x=>x.tool),['Patch','rg','Unmatched']);
  assert.equal(r.results[2].failed,true);
  assert.equal(r.results[2].repeatOf,4);
  assert.equal(r.counts.results,10);
  assert.equal(r.flags.unmatched,1);
});
test('Claude usage deduplicates repeated message IDs and includes cache creation and reads',async()=>{
  const r=await analyze([jsonl([
    user('hi'),
    assistant('1',{input_tokens:8,output_tokens:1},[{type:'text',text:'go'}]),
    assistant('1',{input_tokens:8,output_tokens:3,cache_read_input_tokens:10,cache_creation_input_tokens:4},[
      {type:'tool_use',name:'Read',id:'x',input:{path:'file'}}]),
    user([{type:'tool_result',tool_use_id:'x',content:[{type:'text',text:'汉字'},{type:'image'}],is_error:true}]),
    assistant('2',{input_tokens:12,output_tokens:4},[{type:'thinking',thinking:'hidden'}]),
    {type:'system',subtype:'compact_boundary'}
  ])]);
  assert.equal(r.format,'Claude Code');
  assert.deepEqual(r.tokens,{input:34,cached:10,output:7});
  assert.deepEqual(r.counts,{user:2,assistant:2,results:6,instructions:0,calls:15});
  assert.equal(r.compactions,1);
  assert.equal(r.results[0].tool,'Read');
  assert.equal(r.results[0].failed,true);
});
test('invalid UTF-8, damaged JSON and oversized lines do not hide later entries',async()=>{
  const r=await analyze(['{\n',Buffer.from([0xff,10]),'x'.repeat(LIMIT), 'x\n',jsonl([output('x','ok')])]);
  assert.equal(r.flags.malformed,2);
  assert.equal(r.flags.oversized,1);
  assert.equal(r.results[0].line,4);
  assert.equal(r.bytes,2);
});
test('exports and default parser omit private strings, including custom MCP tool names',async()=>{
  const secret='PRIVATE_SENTINEL</text><script>alert(1)</script>';
  const log=jsonl([
    call('x','mcp__'+secret,JSON.stringify({private:secret})),output('x',secret),
    call('y','exec_command',JSON.stringify({cmd:'git diff '+secret})), output('y','ok')
  ]);
  const local=await analyze([log],{inspect:true});
  assert.equal(local.results[0].local.output,secret);
  assert.equal(local.results[0].tool,'MCP');
  assert.equal(local.results[1].tool,'git diff');
  for (const text of [JSON.stringify(await analyze([log])),JSON.stringify(safeReport(local)),card(local),summary(local)]) {
    assert.doesNotMatch(text,/PRIVATE_SENTINEL|script>|"local"|alert\(1\)/);
  }
});
test('unsupported and mixed logs produce explicit errors',async()=>{
  await assert.rejects(analyze(['\n{}\n']),/No supported/);
  await assert.rejects(analyze([jsonl([output('a','x'),user('y')])]),/Mixed formats/);
});
test('a single tiny result is still visible in the percentage and escaped in SVG',async()=>{
  const r=await analyze([jsonl([user('x'.repeat(1900)),user([{type:'tool_result',content:'x'}])])]);
  assert.equal(percent(1,1901),'<1%');
  assert.match(card(r),/&lt;1%/);
  assert.equal(percent(1900,1901),'>99%');
  assert.equal(fmt(1024*1024),'1 MiB');
});
