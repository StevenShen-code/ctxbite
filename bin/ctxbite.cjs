#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const {opendir,stat} = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const core = require('../src/core.js');
const render = require('../src/report.js');
const help = `Usage: ctxbite (FILE.jsonl | - | --demo | --latest codex | --latest claude) [options]
  --demo               Analyze a synthetic session without reading a file
  -                    Read a single UTF-8 JSONL stream from stdin
  --latest NAME        Newest .jsonl by mtime in the default session folder
  --cap KIB            Simulated cap per tool result, 1 to 8192 (default 8)
  --json               Summary and ranked results, without raw text
  --svg                Shareable SVG card, without raw text
  --fail-over KIB      Exit 2 if any recorded result exceeds this many KiB
  -h, --help           Print help
No network calls. One session per run. Use -- before a filename starting with "-".`;
async function newest(agent) {
  const root = agent==='codex' ?
    path.join(process.env.CODEX_HOME || path.join(os.homedir(),'.codex'),'sessions') :
    path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(),'.claude'),'projects');
  let best;
  async function scan(folder) {
    for await (const entry of await opendir(folder)) {
      if (entry.isSymbolicLink()) continue;
      const file = path.join(folder,entry.name);
      if (entry.isDirectory() && entry.name!=='subagents') await scan(file);
      else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        const {mtimeMs} = await stat(file);
        if (!best || mtimeMs>best.mtimeMs) best={file,mtimeMs};
      }
    }
  }
  await scan(root);
  if (!best) throw new Error('No .jsonl found. Pass a file explicitly.');
  return best.file;
}
function parse(args) {
  const opts = {cap:8};
  const usage = () => { throw new Error('Invalid arguments.\n'+help); };
  for (let i=0;i<args.length;i++) {
    const arg=args[i];
    if (arg==='-h' || arg==='--help') return {help:true};
    if (arg==='--json' || arg==='--svg') {
      if (opts.format) usage();
      opts.format=arg;
    } else if (arg==='--demo') {
      if (opts.file || opts.agent) usage();
      opts.agent='demo';
    } else if (arg==='--latest') {
      if (opts.file || opts.agent) usage();
      opts.agent=args[++i];
      if (!['codex','claude'].includes(opts.agent)) usage();
    } else if (arg==='--cap' || arg==='--fail-over') {
      const n=Number(args[++i]);
      if (!Number.isSafeInteger(n) || n<1 || n>8192) usage();
      opts[arg==='--cap' ? 'cap':'threshold']=n;
    } else {
      if (opts.file || opts.agent) usage();
      if (arg==='--') {
        opts.file=args[++i];
        if (i!==args.length-1) usage();
      } else if (arg!=='-' && arg.startsWith('-')) usage();
      else opts.file=arg;
    }
  }
  if (!opts.file && !opts.agent) usage();
  return opts;
}
async function main() {
  const opt=parse(process.argv.slice(2));
  if (opt.help) return console.log(help);
  const demo=opt.agent==='demo';
  const file=demo ? null : (opt.agent ? await newest(opt.agent) : opt.file);
  const stream=demo ? [require('../src/demo.js')()] : file==='-' ? process.stdin : fs.createReadStream(file);
  const r=await core.analyze(stream);
  const out=opt.format==='--json' ? JSON.stringify({demo,...core.safeReport(r,opt.cap)},null,2) :
    opt.format==='--svg' ? render.card(r,opt.cap,demo) : render.summary(r,opt.cap,demo);
  process.stdout.write(out.trimEnd()+'\n');
  if (opt.threshold && r.results.some(row=>row.bytes>opt.threshold*1024)) process.exitCode=2;
  else if (opt.threshold && (r.flags.oversized || r.flags.malformed)) {
    console.error('ctxbite: incomplete log. Cannot verify the threshold.');
    process.exitCode=1;
  }
}
main().catch(err=>{
  const reasons={ENOENT:'File or session directory not found.',EACCES:'Cannot read the selected file.',
    EISDIR:'Choose a .jsonl file, not a directory.',EPERM:'Permission denied.'};
  console.error('ctxbite: '+(err.code ? (reasons[err.code] || 'File read failed.') : err.message));
  process.exitCode=1;
});
