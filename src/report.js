'use strict';
const BiteReport = (() => {
  const core = typeof require === 'function' ? require('./core.js') : Ctxbite;
  const {fmt,percent,ranked,simulate} = core;
  const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;');
  const comma = n => n.toLocaleString('en-US');
  function summary(r,cap=8,example=false) {
    const sim = simulate(r,cap);
    const lines = [
      'ctxbite / '+r.format+(example ? ' / synthetic example' : ''),
      'Tracked text: '+fmt(r.bytes)+' across '+comma(r.lines)+' log lines',
      'Tool results: '+fmt(r.counts.results)+' ('+percent(r.counts.results,r.bytes)+') · '+comma(r.results.length)+' results',
      ...ranked(r).slice(0,5).map(row=>'  L'+row.line+'  '+row.tool+'  '+fmt(row.bytes)+(row.repeatOf ? '  = L'+row.repeatOf : '')),
      r.canHash ? 'Repeated results: '+fmt(sim.repeated)+' in '+comma(sim.repeats)+' repeats' : 'Repeat detection unavailable',
      'Cap of '+cap+' KiB: '+fmt(sim.clipped)+' less text across '+comma(sim.affected)+' results (simulation)',
      'Measured in UTF-8 bytes. This is historical text volume, not live context or billing.'
    ];
    if (r.tokens) lines.push('Reported tokens: '+comma(r.tokens.input)+' in ('+comma(r.tokens.cached)+' cached), '+comma(r.tokens.output)+' out');
    if (r.flags.malformed || r.flags.oversized) lines.push('Skipped '+(r.flags.malformed+r.flags.oversized)+' malformed or oversized lines.');
    return lines.join('\n');
  }
  // A shareable card. No filenames, command arguments, raw text or token metadata.
  function card(r,cap=8,example=false) {
    const sim = simulate(r,cap), top = ranked(r).slice(0,3);
    const ink='#171c1c', orange='#ff693d';
    const txt = (x,y,size,text,color=ink,weight=600,attrs='') =>
      `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" ${attrs}>${escape(text)}</text>`;
    const right='text-anchor="end"';
    const rect = (x,y,w,h,color,rx=0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${color}"/>`;
    const pct = percent(r.counts.results,r.bytes);
    const flag = r.flags.oversized || r.flags.malformed;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="Arial, sans-serif" role="img">
<title>Who ate my context? ${escape(pct)} of tracked text came from tool results.</title>
${rect(0,0,1200,630,'#f6f4ec')}
<path fill="${orange}" d="M65 45h42v10H97v12H86v10h12v11H65z"/>
${txt(120,81,40,'ctxbite',ink,800,'letter-spacing="-1.8"')}
${txt(1134,76,19,(example?'SYNTHETIC DEMO   /   ':'')+r.format.toUpperCase()+(flag?'   /   PARTIAL':''),ink,700,right)}
${rect(66,119,1068,2,ink)}
${txt(64,195,56,'Who ate my context?',ink,700,'letter-spacing="-2"')}
${txt(57,359,133,pct,ink,800,'letter-spacing="-7"')}
${txt(67,406,27,'of tracked text came from tools',ink,500)}
${txt(67,450,21,fmt(r.counts.results)+' of '+fmt(r.bytes)+'   /   '+comma(r.results.length)+' results','#525f5d',500)}
${txt(606,246,17,'LARGEST RESULTS','#535e5c',700,'letter-spacing="2"')}`;
    top.forEach((row,i) => {
      const y=290+i*70;
      svg += txt(606,y,23,row.tool)+txt(1132,y,21,fmt(row.bytes),ink,600,right)+
        rect(606,y+13,526,11,'#dfdfd5',5)+rect(606,y+13,526*row.bytes/top[0].bytes,11,i===0?orange:ink,5);
    });
    if (!top.length) svg += txt(606,314,23,'No text results in this session.');
    svg += rect(0,503,1200,127,ink)+txt(67,558,30,cap+' KiB per result','#fcfaf3',700)
      +txt(1134,558,30,fmt(sim.clipped)+' less text',orange,700,right)
      +txt(67,597,19,'Simulated cap on historical UTF-8 text. Token costs and live context may differ.','#ced7d1',400);
    return svg+'</svg>\n';
  }
  return {card,summary};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = BiteReport;
