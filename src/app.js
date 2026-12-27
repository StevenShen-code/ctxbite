'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const {fmt,percent,ranked,simulate} = Ctxbite;
  const comma = n => n.toLocaleString('en-US');
  const zhNames = {results:'工具输出',calls:'工具输入',user:'用户文字',assistant:'助手回复',instructions:'系统指令'};
  const colors = {results:'#ff693d',calls:'#306458',user:'#ac8fd2',assistant:'#202827',instructions:'#d5ba6c'};
  let zh=new URLSearchParams(location.search).get('lang')==='zh';
  let report, demo=true, limit=25, generation=0, reading=false;
  const tr = (en,cn) => zh ? cn : en;
  const cap = () => 2**Number($('cap').value);
  const node = (tag,text='',cls='') => {
    const n=document.createElement(tag);
    n.textContent=text;
    n.className=cls;
    return n;
  };
  const set = (id,text) => { $(id).textContent=text; };
  function translate() {
    document.documentElement.lang=zh?'zh-CN':'en';
    document.querySelectorAll('[data-zh]').forEach(el=>{
      if (!el.dataset.en) el.dataset.en=el.textContent;
      el.textContent=tr(el.dataset.en,el.dataset.zh);
    });
    set('language',tr('中文','English'));
    $('filter').setAttribute('aria-label',tr('Filter results','筛选工具输出'));
    $('sort').setAttribute('aria-label',tr('Sort results','排序'));
    $('cap').setAttribute('aria-label',tr('Simulated limit in KiB','每条模拟上限，单位 KiB'));
  }
  function updateRows() {
    const max = report.results.reduce((m,r)=>Math.max(m,r.bytes),0);
    const filter=$('filter').value;
    const rows=($('sort').value==='size'?ranked(report):report.results)
      .filter(row=>filter==='repeat'?row.repeatOf!==null:filter==='large'?row.bytes>cap()*1024:true);
    $('rows').replaceChildren();
    if (!rows.length) $('rows').append(node('p',tr('No matching text results.','没有符合条件的文字输出。')));
    for (const row of rows.slice(0,limit)) {
      const details=node('details','','record'), head=node('summary','','row');
      const label=node('span',row.tool);
      if (row.repeatOf) label.append(node('span','= L'+row.repeatOf,'tag'));
      if (row.failed) label.append(node('span',tr('error','出错'),'tag'));
      const track=node('span','','track'+(row.bytes>cap()*1024?' over':''));
      const fill=node('i');
      fill.style.width=(100*row.bytes/max)+'%';
      track.append(fill);
      head.append(node('span','L'+row.line),label,track,node('span',fmt(row.bytes)));
      details.append(head);
      details.addEventListener('toggle',()=>{
        if (!details.open) { details.querySelector('.preview')?.remove(); return; }
        if (details.querySelector('.preview')) return;
        const info=node('div','','preview');
        if (row.local.input) info.append(node('b',tr('Tool input','工具输入')+' · L'+row.local.callLine),node('pre',row.local.input));
        info.append(node('b',tr('Output excerpt','输出片段')+' · '+row.bytes+' B'),
          node('pre',row.local.output || tr('Preview limit reached. Check the indicated line in the log.','已达到预览上限，可在日志对应行查看。')));
        details.append(info);
      });
      $('rows').append(details);
    }
    $('more').hidden=limit>=rows.length;
  }
  function updateCap() {
    const kib=cap(), sim=simulate(report,kib);
    set('capLabel',fmt(kib*1024));
    $('cap').setAttribute('aria-valuetext',fmt(kib*1024));
    set('reduction','−'+fmt(sim.clipped));
    set('affected',tr('across '+comma(sim.affected)+' results','共影响 '+comma(sim.affected)+' 条输出'));
    set('repeatStat',report.canHash ?
      tr(comma(report.results.length)+' total · '+sim.repeats+' exact repeats · '+fmt(sim.repeated)+' repeated',
        '共 '+comma(report.results.length)+' 条 · 完全重复 '+sim.repeats+' 条，合计 '+fmt(sim.repeated)) :
      tr('Repeat detection unavailable in this environment.','此环境无法检测重复内容。'));
    updateRows();
  }
  function hint() {
    const biggest=ranked(report)[0], area=$('tip');
    area.replaceChildren();
    area.hidden=!biggest;
    if (!biggest) return;
    const suggestions={
      'git diff':tr('Start with git diff --stat, then request the diff for one changed path.',
        '先用 git diff --stat 查看变动范围，再选具体文件查看差异。'),
      'git log':tr('Try git log -10 --oneline, then inspect just the commit you need.',
        '先用 git log -10 --oneline，再查看需要的提交。'),
      'rg':tr('Use rg -l to list matching paths, then narrow the search to one directory.',
        '先用 rg -l 列出命中文件，再把搜索范围缩到一个目录。'),
      'Read':tr('Ask for just the relevant line range. Check for earlier reads of the same file.',
        '指定需要的起止行，同时检查是否已经读过这份文件。'),
      'cat':tr('Read a range with sed -n \'1,80p\' or request a specific function.',
        '可用 sed -n \'1,80p\' 只看前 80 行，或直接定位到需要的函数。')
    };
    const msg=suggestions[biggest.tool] || tr('Inspect this result first. Request the relevant lines or a summary before retrieving the full output.',
      '先展开这条结果，判断下次能否先看相关行或摘要，再按需取完整输出。');
    area.append(node('b',tr('Start here','优先检查')+' · L'+biggest.line+' · '+biggest.tool),document.createTextNode(msg));
  }
  function render() {
    if (!report) return;
    const {format,bytes,lines,counts,tokens,flags,compactions} = report;
    set('mode',demo?tr('Synthetic demo','合成示例'):tr('Local file','本地文件'));
    $('mode').classList.toggle('live',!demo);
    set('source',format+' · '+comma(lines)+tr(' lines',' 行')+' · '+fmt(bytes));
    set('share',percent(counts.results,bytes));
    set('metricLabel',tr('of tracked text came from tool results ('+fmt(counts.results)+').',
      '的已统计文本来自工具输出，合计 '+fmt(counts.results)+'。'));
    $('legend').replaceChildren();
    $('stack').replaceChildren();
    const sorted=Ctxbite.categories.slice().sort((a,b)=>counts[b]-counts[a]);
    for (const key of sorted) {
      const n=counts[key];
      if (!n) continue;
      const bar=node('span');
      bar.style.flex=String(n/bytes);
      bar.style.backgroundColor=colors[key];
      $('stack').append(bar);
      const item=node('div','','item'), dot=node('i');
      dot.style.backgroundColor=colors[key];
      item.append(dot,document.createTextNode(tr(Ctxbite.labels[key],zhNames[key])),node('span',fmt(n)));
      $('legend').append(item);
    }
    const notes=[];
    if (flags.malformed) notes.push(tr('Malformed lines','无效行')+' × '+flags.malformed);
    if (flags.oversized) notes.push(tr('Skipped lines over 8 MiB','超过 8 MiB 已跳过')+' × '+flags.oversized);
    if (flags.unmatched) notes.push(tr('Results without matching calls','找不到对应调用的输出')+' × '+flags.unmatched);
    set('notes',notes.join(' · '));
    const usage=tokens ? tr('Input '+comma(tokens.input)+' ('+comma(tokens.cached)+' cached) · output '+comma(tokens.output),
      '输入 '+comma(tokens.input)+'（含缓存 '+comma(tokens.cached)+'）· 输出 '+comma(tokens.output)) :
      tr('No token usage in this log','日志未提供 token 用量');
    set('tokens',usage+' · '+tr('Compaction markers ','压缩标记 ')+compactions);
    $('filter').querySelector('[value=repeat]').disabled=!report.canHash;
    hint();
    updateCap();
    $('dashboard').hidden=false;
  }
  async function* readFile(file,id) {
    const chunkSize=256*1024;
    for (let start=0;start<file.size;start+=chunkSize) {
      if (generation!==id) return;
      const buffer=await file.slice(start,start+chunkSize).arrayBuffer();
      yield new Uint8Array(buffer);
      if (generation===id && file.size>4*chunkSize) {
        set('message',tr('Reading locally… ','本地读取中… ')+percent(Math.min(start+chunkSize,file.size),file.size));
      }
    }
  }
  async function load(file) {
    const id=++generation;
    reading=true;
    set('message',tr('Reading locally…','正在本地读取…'));
    $('open').disabled=true;
    try {
      const next = await Ctxbite.analyze(file ? readFile(file,id) : [demoSession()], {inspect:true});
      if (id!==generation) return;
      report=next;
      demo=!file;
      limit=25;
      $('filter').value='all';
      $('sort').value='size';
      $('cap').value='3';
      render();
      set('message','');
    } catch (err) {
      if (id!==generation) return;
      const reason=err.message.startsWith('Mixed formats') ?
        tr('Select only one session format.','请使用单一格式的会话。'):
        tr('Cannot read this file. Choose a UTF-8 Codex or Claude Code .jsonl with text lines under 8 MiB.',
          '无法读取，请使用含文字的 UTF-8 Codex 或 Claude Code .jsonl 文件。超过 8 MiB 的行会跳过。');
      set('message',reason+(report?tr(' Previous report retained.',' 仍显示之前的分析。'):''));
    } finally {
      if (id===generation) {reading=false;$('open').disabled=false;}
    }
  }
  function select(files) {
    if (files?.length===1) return load(files[0]);
    if (files?.length>1) set('message',tr('Choose one session at a time.','一次只可打开一个会话。'));
  }
  function download(content,mime,ext) {
    const url=URL.createObjectURL(new Blob([content],{type:mime+';charset=utf-8'}));
    const a=node('a');
    a.href=url;
    a.download='ctxbite'+(demo?'-demo':'')+'.'+ext;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  $('open').onclick=()=>$('file').click();
  $('file').onchange=e=>{ select(e.target.files); e.target.value=''; };
  $('language').onclick=()=>{zh=!zh;translate();render();};
  $('reset').onclick=()=>load(null);
  $('more').onclick=()=>{limit+=25;updateRows();};
  for (const key of ['filter','sort']) $(key).onchange=()=>{limit=25;updateRows();};
  $('cap').oninput=updateCap;
  $('svg').onclick=()=>download(BiteReport.card(report,cap(),demo),'image/svg+xml','svg');
  $('json').onclick=()=>download(JSON.stringify({demo,...Ctxbite.safeReport(report,cap())},null,2),'application/json','json');
  $('copy').onclick=async()=>{
    const content=BiteReport.summary(report,cap(),demo);
    try {
      await navigator.clipboard.writeText(content);
      set('copy',tr('Copied','已复制'));
      setTimeout(()=>set('copy',tr('Copy summary','复制摘要')),1800);
    } catch {
      download(content,'text/plain','txt');
      if (!reading) set('message',tr('Clipboard unavailable. Saved a text summary instead.','无法访问剪贴板，已下载文字摘要。'));
    }
  };
  for (const event of ['dragenter','dragover']) document.addEventListener(event,e=>{
    if (Array.from(e.dataTransfer?.types||[]).includes('Files')) {
      e.preventDefault();
      $('drop').hidden=false;
    }
  });
  document.addEventListener('dragleave',e=>{ if (!e.relatedTarget) $('drop').hidden=true; });
  document.addEventListener('drop',e=>{
    e.preventDefault();
    $('drop').hidden=true;
    select(e.dataTransfer?.files);
  });
  translate();
  load(null);
})();
