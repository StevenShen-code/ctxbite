'use strict';
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/core.js');
const demo = require('../src/demo.js');
const report = require('../src/report.js');
const file = name => path.resolve(__dirname,'..',name);
const read = name => fs.readFileSync(file('src/'+name),'utf8').replace(/\r\n/g,'\n');
function save(name,text) {
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(file(name),'utf8').replace(/\r\n/g,'\n') !== text) {
      throw new Error(name+' is out of date. Run npm run build.');
    }
  } else {
    fs.mkdirSync(path.dirname(file(name)),{recursive:true});
    fs.writeFileSync(file(name),text);
  }
}
(async () => {
  const r=await core.analyze([demo()]);
  save('assets/demo.svg',report.card(r,8,true));
  const js=['core.js','report.js','demo.js','app.js'].map(read).join('\n');
  if (/<\/script/i.test(js)) throw new Error('Unexpected script end tag.');
  const page=read('page.html').replace('/*STYLE*/',()=>read('style.css')).replace('/*APP*/',()=>js);
  save('index.html',page);
  console.log((process.argv.includes('--check')?'Verified':'Built')+' standalone page and synthetic card.');
})();
