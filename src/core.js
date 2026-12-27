/* The parser is shared by the CLI and the standalone page. */
'use strict';
const Ctxbite = (() => {
  const LIMIT = 8 * 1024 * 1024;
  const encoder = new TextEncoder();
  const size = text => encoder.encode(text).byteLength;
  const number = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
  const string = value => typeof value === 'string' ? value : '';
  const json = value => typeof value === 'string' ? value : (JSON.stringify(value) ?? '');
  const categories = ['results', 'calls', 'user', 'assistant', 'instructions'];
  const labels = {
    results: 'Tool results', calls: 'Tool inputs', user: 'User text',
    assistant: 'Replies', instructions: 'Instructions'
  };
  // Only fixed names are public. Never reuse a user string as a report label.
  const known = new Map([
    ['exec_command','Shell'], ['shell_command','Shell'], ['shell','Shell'],
    ['bash','Shell'], ['powershell','Shell'], ['read','Read'], ['grep','Grep'],
    ['glob','Glob'], ['write','Write'], ['edit','Edit'], ['multiedit','Edit'],
    ['apply_patch','Patch'], ['write_stdin','Stdin'], ['webfetch','Web fetch'],
    ['websearch','Web search'], ['task','Agent'], ['agent','Agent'],
    ['notebookedit','Notebook'], ['todowrite','Todo'], ['ls','List'],
    ['toolsearch','Tool search'], ['tool_search','Tool search']
  ]);
  const verbs = ['rg','grep','find','cat','ls','tree','sed','head','tail','wc','du',
    'pytest','tsc','eslint','cargo','go','python','node','make','git','npm','pnpm',
    'yarn','bun','docker','curl','get-content','get-childitem','select-string'];
  const subverbs = ['diff','status','log','show','grep','ls-files','test','run','build','check','lint'];
  function namedTool(name, input) {
    const key = string(name).toLowerCase().replace(/^functions\./,'');
    const tool = known.get(key) || (key.startsWith('mcp') ? 'MCP' : 'Other tool');
    if (tool !== 'Shell') return tool;
    const command = input?.cmd ?? input?.command;
    const words = (Array.isArray(command) ? command.join(' ') : string(command))
      .trim().toLowerCase().split(/\s+/, 2);
    const verb = verbs.find(v => v === words[0]);
    if (!verb) return 'Shell';
    const sub = ['git','npm','yarn','pnpm','bun','cargo','go'].includes(verb)
      ? subverbs.find(v => v === words[1]) : '';
    return sub ? verb+' '+sub : verb;
  }
  function toolInput(value) {
    if (typeof value !== 'string') return value;
    try { return JSON.parse(value); } catch { return null; }
  }
  function blocks(value) {
    if (typeof value === 'string') return value;
    if (!Array.isArray(value)) return '';
    return value.map(part => {
      if (typeof part === 'string') return part;
      return ['text','input_text','output_text'].includes(part?.type) ? string(part.text) : '';
    }).join('');
  }
  function cleanPreview(value) {
    return value.slice(0, 480).replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'·');
  }
  async function hash(bytes) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2,'0')).join('');
  }

  // Split bytes before decoding. A very large line cannot grow the buffer forever.
  async function* lines(chunks) {
    const decoder = new TextDecoder('utf-8', {fatal:true});
    let buf = new Uint8Array(16384), used = 0, tooBig = false;
    function finish() {
      const bytes = buf.subarray(0, used);
      const skip = tooBig;
      used = 0;
      tooBig = false;
      if (skip) return {oversized: true};
      try { return {text:decoder.decode(bytes)}; } catch { return {malformed:true}; }
    }
    for await (const item of chunks) {
      const chunk = typeof item === 'string' ? encoder.encode(item) : item;
      for (let i = 0; i < chunk.length;) {
        const end = chunk.indexOf(10, i);
        const part = chunk.subarray(i, end < 0 ? chunk.length : end);
        const next = used + part.length;
        if (next > LIMIT) tooBig = true;
        if (!tooBig) {
          if (next > buf.length) {
            const larger = new Uint8Array(Math.min(LIMIT, Math.max(next, buf.length * 2)));
            larger.set(buf.subarray(0, used));
            buf = larger;
          }
          buf.set(part, used);
          used = next;
        }
        if (end === -1) break;
        yield finish();
        i = end + 1;
      }
    }
    if (used || tooBig) yield finish();
  }

  async function analyze(chunks, {inspect=false}={}) {
    const counts = Object.fromEntries(categories.map(k => [k,0]));
    const results = [], calls = new Map(), seen = new Map(), usage = new Map();
    const flags = {malformed:0, oversized:0, unmatched:0, ignored:0};
    let line = 0, codex = false, claude = false, utf8 = 0, compactions = 0;
    let canHash = Boolean(globalThis.crypto?.subtle);
    let latest = null, previewBudget = 2_000_000;
    const lightweight = value => {
      if (!inspect || previewBudget <= 0) return '';
      const text = cleanPreview(value);
      previewBudget -= text.length;
      return text;
    };
    function add(category, bytes) {
      counts[category] += bytes;
      utf8 += bytes;
    }
    function call(id, name, args) {
      const text = json(args);
      add('calls',size(text));
      if (typeof id === 'string' && id) {
        calls.set(id,{name:namedTool(name, toolInput(args)), input:lightweight(text), at:line});
      }
    }
    async function result(id, text, failed=false) {
      if (!text) return;
      const bytes = encoder.encode(text);
      add('results',bytes.length);
      const ref = calls.get(id);
      if (!ref) flags.unmatched++;
      let repeatOf = null;
      if (canHash) {
        try {
          const key = await hash(bytes);
          repeatOf = seen.get(key) ?? null;
          if (!repeatOf) seen.set(key,line);
        } catch {
          canHash = false;
          for (const prior of results) prior.repeatOf = null;
        }
      }
      const row = {line, tool:ref?.name || 'Unmatched', bytes:bytes.length, repeatOf, failed:Boolean(failed)};
      if (inspect) {
        row.local = {input:ref?.input || '', output:lightweight(text), callLine:ref?.at ?? null};
      }
      results.push(row);
    }
    for await (const record of lines(chunks)) {
      line++;
      if (record.oversized) { flags.oversized++; continue; }
      if (record.malformed) { flags.malformed++; continue; }
      if (!record.text.trim()) continue;
      let event;
      try { event = JSON.parse(record.text); }
      catch { flags.malformed++; continue; }
      if (!event || typeof event !== 'object' || Array.isArray(event)) { flags.malformed++; continue; }
      const p = event.payload;
      if (event.type === 'response_item' && p) {
        codex = true;
        if (p.type === 'function_call' || p.type === 'custom_tool_call') {
          call(p.call_id,p.name,p.arguments ?? p.input);
        } else if (['function_call_output','custom_tool_call_output'].includes(p.type)) {
          const output = p.output;
          const text = typeof output?.content !== 'undefined' ? blocks(output.content) : blocks(output);
          await result(p.call_id, text, p.success === false || output?.success === false);
        } else if (p.type === 'message' && ['user','assistant','developer','system'].includes(p.role)) {
          const role = ['developer','system'].includes(p.role) ? 'instructions' : p.role;
          add(role, size(blocks(p.content)));
        } else flags.ignored++;
      } else if (event.type === 'event_msg' && p?.type === 'token_count') {
        codex = true;
        const u = p.info?.total_token_usage;
        if (u && Number.isSafeInteger(u.input_tokens)) {
          latest = {input:number(u.input_tokens), cached:number(u.cached_input_tokens), output:number(u.output_tokens)};
        }
      } else if (event.type === 'compacted') {
        codex = true;
        compactions++;
      } else if (event.type === 'system' && event.subtype === 'compact_boundary') {
        claude = true;
        compactions++;
      } else if (['assistant','user'].includes(event.type) && event.message) {
        claude = true;
        const m = event.message;
        const content = Array.isArray(m.content) ? m.content : [{type:'text',text:m.content}];
        for (const part of content) {
          if (part?.type === 'text') add(event.type,size(string(part.text)));
          if (part?.type === 'tool_use') call(part.id,part.name,part.input);
          if (part?.type === 'tool_result') await result(part.tool_use_id,blocks(part.content),part.is_error);
        }
        const u = m.usage;
        if (event.type === 'assistant' && u && Number.isSafeInteger(u.input_tokens)) {
          const cacheRead = number(u.cache_read_input_tokens);
          usage.set(string(m.id) || line, {
            input:number(u.input_tokens)+number(u.cache_creation_input_tokens)+cacheRead,
            cached:cacheRead, output:number(u.output_tokens)
          });
        }
      } else flags.ignored++;
    }
    if (!utf8) {
      throw new Error('No supported text found. Open a UTF-8 Codex or Claude Code session (.jsonl).'+
        (flags.oversized ? ' Lines over 8 MiB were skipped.' : ''));
    }
    if (claude && codex) throw new Error('Mixed formats. Analyze one session file at a time.');
    let tokens = latest;
    if (usage.size) {
      tokens = {input:0,cached:0,output:0};
      for (const u of usage.values()) for (const key of Object.keys(tokens)) tokens[key] += u[key];
    }
    return {format:codex ? 'Codex' : 'Claude Code', lines:line, counts, bytes:utf8,
      results, tokens, compactions, flags, canHash};
  }

  function simulate(report, capKiB=8) {
    const cap = capKiB * 1024;
    let clipped = 0, affected = 0, repeated = 0, repeats = 0;
    for (const r of report.results) {
      if (r.bytes > cap) { clipped += r.bytes-cap; affected++; }
      if (r.repeatOf !== null) { repeated += r.bytes; repeats++; }
    }
    return {capKiB,clipped,affected,repeated:report.canHash ? repeated : null,
      repeats:report.canHash ? repeats : null};
  }
  const ranked = report => [...report.results].sort((a,b) => b.bytes-a.bytes || a.line-b.line);
  function safeReport(report, capKiB=8) {
    const {format,lines,counts,bytes,tokens,compactions,flags,canHash} = report;
    return {format,lines,counts,bytes,tokens,compactions,flags,canHash,simulation:simulate(report,capKiB),
      results:ranked(report).map(({line,tool,bytes,repeatOf,failed}) => ({line,tool,bytes,repeatOf,failed}))};
  }
  function fmt(bytes) {
    if (bytes < 1024) return bytes+' B';
    const u = bytes >= 1048576 ? 1048576 : 1024;
    return Number((bytes/u).toFixed(1))+(u === 1024 ? ' KiB' : ' MiB');
  }
  const percent = (n,d) => d === 0 ? '0%' : n > 0 && n/d < .005 ? '<1%' :
    (n < d && n/d >= .995 ? '>99%' : Math.round(n/d*100)+'%');
  return {analyze, safeReport, simulate, ranked, fmt, percent, categories, labels, LIMIT};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Ctxbite;
