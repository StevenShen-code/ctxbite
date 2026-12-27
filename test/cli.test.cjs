'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const demo=require('../src/demo.js');
const cli=path.resolve(__dirname,'../bin/ctxbite.cjs');
const run=(args,input='',env={})=>spawnSync(process.execPath,[cli,...args],{
  encoding:'utf8',input,env:{...process.env,...env}
});
test('demo mode reads only synthetic records and marks exports',()=>{
  const out=run(['--demo','--json'],'invalid');
  assert.equal(out.status,0,out.stderr);
  assert.equal(JSON.parse(out.stdout).demo,true);
  assert.equal(run(['--demo','-']).status,1);
});
test('reads stdin, emits valid JSON and enforces a strict budget',()=>{
  const over=run(['-','--cap','16','--json','--fail-over','47'],demo());
  assert.equal(over.status,2,over.stderr);
  const report=JSON.parse(over.stdout);
  assert.equal(report.simulation.clipped,48*1024);
  assert.equal(report.results[0].bytes,48*1024);
  assert.equal(run(['--fail-over','48','-'],demo()).status,0);
});
test('SVG and invalid argument handling',()=>{
  const svg=run(['--svg','-'],demo());
  assert.equal(svg.status,0,svg.stderr);
  assert.match(svg.stdout,/^<svg/);
  assert.doesNotMatch(svg.stdout,/bench\.ts/);
  assert.equal(run(['-','--cap','-1']).status,1);
  assert.equal(run(['-','--json','--svg']).status,1);
  assert.equal(run(['--help']).status,0);
});
test('incomplete logs fail closed for a passing threshold',()=>{
  const out=run(['-','--fail-over','100'],'bad json\n'+demo());
  assert.equal(out.status,1);
  assert.match(out.stderr,/incomplete/);
});
test('latest uses the chosen root and does not follow subagent files',t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'ctxbite-test-'));
  const root=path.join(folder,'projects','sample');
  const sub=path.join(root,'subagents');
  fs.mkdirSync(sub,{recursive:true});
  const old=path.join(root,'old.jsonl'), curr=path.join(root,'new.jsonl'), agent=path.join(sub,'one.jsonl');
  t.after(()=>{ for (const f of [agent,old,curr]) fs.unlinkSync(f);
    for (const dir of [sub,root,path.dirname(root),folder]) fs.rmdirSync(dir); });
  fs.writeFileSync(old,'old');
  fs.utimesSync(old,10,10);
  fs.writeFileSync(curr,JSON.stringify({type:'user',message:{content:'hello'}}));
  fs.writeFileSync(agent,'skip');
  const out=run(['--latest','claude','--json'],'',{CLAUDE_CONFIG_DIR:folder});
  assert.equal(out.status,0,out.stderr);
  assert.equal(JSON.parse(out.stdout).bytes,5);
});
test('private paths are not included in errors',()=>{
  const r=run(['SECRET_FILENAME_xyz_not_found.jsonl']);
  assert.equal(r.status,1);
  assert.doesNotMatch(r.stderr,/SECRET_FILENAME/);
});
