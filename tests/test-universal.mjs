// 通用性回归：不依赖任何真实样本，程序化生成多类型 PDF，走工具的完整转换链路，
// 再从产出的 OOXML 里校验页面、文字、表格、图片、字体与绘图对象规范。
// 用法：node test-universal.mjs   （输出目录 pwtest/universal，报告 report.json）
import fs from 'fs';
import path from 'node:path';
import { createRequire } from 'node:module';

// 依赖解析：优先当前项目已安装的 playwright；也可指向共享的 node_modules。
const req = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = req('playwright')); }
catch {
  const root = process.env.PLAYWRIGHT_ROOT;
  if (!root) throw new Error('未找到 playwright：请在项目内 npm install playwright，或设置 PLAYWRIGHT_ROOT 指向含 playwright 的 node_modules');
  ({ chromium } = req(path.join(root, 'playwright')));
}

// 可复用：默认从脚本上一级目录定位工具，可用环境变量覆盖，不写死本机绝对路径。
const ROOT = process.env.PDF2WORD_ROOT || path.resolve(process.cwd(), '..');
const OUT = process.env.VERIFY_OUT || path.join(ROOT, 'tests', 'universal-out');
const TOOL = 'file:///' + path.join(ROOT, 'tables', 'index.html').replace(/\\/g, '/');
fs.mkdirSync(OUT, { recursive: true });

const baseStyle = `<style>
  @page { margin: 0 }
  body { font-family: "SimSun", "Songti SC", serif; margin: 0; padding: 28px; color: #111; }
  h1 { font-family: "SimHei", sans-serif; font-size: 20pt; text-align: center; }
  h2 { font-size: 14pt; }
  p { font-size: 10.5pt; line-height: 1.7; margin: 8px 0; }
  table { border-collapse: collapse; width: 100%; font-size: 10pt; }
  td, th { border: 1px solid #333; padding: 6px; }
  .small { font-size: 8pt; color: #555; }
  .bold { font-weight: 700; }
  .break { page-break-after: always; }
</style>`;

const cases = [
  {
    name: 'text-a4-portrait', label: '文本型 / A4 纵向 / 标题+段落+表格+加粗',
    width: '210mm', height: '297mm', expect: { table: 1, bold: 1, text: 1 },
    html: `${baseStyle}<h1>通用转换测试报告</h1><h2>第一章 概述</h2>
      <p>这是一段用于验证文字还原的正文，包含中文、English 与数字 12345，以及标点，；：（）。</p>
      <p class="bold">这一段使用了加粗样式，字号与段落间距需要与源文件一致。</p>
      <table><tr><th>项目</th><th>数量</th><th>备注</th></tr>
      <tr><td>表格行一</td><td>12</td><td>普通单元格</td></tr>
      <tr><td>表格行二</td><td>34</td><td class="small">小字号单元格</td></tr></table>
      <p class="small">页脚说明文字：本页用于校验段落结构与字体样式。</p>`
  },
  {
    name: 'text-letter-landscape', label: '文本型 / Letter 横向 / 不同纸张与方向',
    width: '279mm', height: '216mm', expect: { text: 1 },
    html: `${baseStyle}<h1>横向页面校验</h1><p>此页尺寸为 Letter 横向，用于确认页面大小与方向从 PDF 自动推断，而不是固定写死 A4。</p>
      <p>第二段落：包含更多文本以便检验段落拆分、行距与页边距。ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789。</p>`
  },
  {
    name: 'table-merged', label: '复杂表格 / 合并单元格 / 跨页表头',
    width: '210mm', height: '297mm', expect: { table: 1, text: 1 },
    html: `${baseStyle}<h1>合并单元格表格</h1>
      <table><tr><th colspan="2">合并表头</th><th>第三列</th></tr>
      <tr><td rowspan="2">跨行单元格</td><td>A1</td><td>B1</td></tr>
      <tr><td>A2</td><td>B2</td></tr>
      <tr><td colspan="3">跨三列的合计行</td></tr></table>
      <p>表后正文：用于确认表格与段落不会被并成一段。</p>`
  },
  {
    name: 'multi-page', label: '多页文本 / 分页与页眉页脚',
    width: '210mm', height: '297mm', expect: { text: 1, pages: 3 },
    html: `${baseStyle}<div class="break"><h1>第一页</h1><p>第一页正文内容，用于校验分页不丢失、不重复。</p></div>
      <div class="break"><h1>第二页</h1><p>第二页正文内容，段落层级应独立保留。</p></div>
      <div><h1>第三页</h1><p>第三页正文内容，末页不应出现空白续页。</p></div>`
  },
  {
    name: 'mixed-page-sizes', label: '同一文档内横竖混合 / 命名页',
    width: '210mm', height: '297mm', expect: { text: 1 },
    html: `<style>
      @page vertical { size: A4 portrait; margin: 0 }
      @page horizontal { size: A4 landscape; margin: 0 }
      .v { page: vertical; } .h { page: horizontal; }
      body { font-family: "SimSun", serif; margin: 0 }
      .v, .h { padding: 28px; font-size: 11pt; page-break-after: always; }
    </style>
      <div class="v"><h1>纵向页面</h1><p>第一页为 A4 纵向，文本型内容。</p></div>
      <div class="h"><h1>横向页面</h1><p>第二页为 A4 横向，尺寸与方向应随页面变化。</p></div>`
  },
  {
    name: 'exam-like', label: '试卷型 / 题号+选项+配图',
    width: '210mm', height: '297mm', expect: { image: 1, text: 1 },
    html: `${baseStyle}<h1>数学练习</h1>
      <p>1. 下列图形中，面积最大的是（　　）</p>
      <p>A. 正方形　B. 长方形　C. 圆形　D. 三角形</p>
      <p>2. 如图，已知 AB = 3，BC = 4，求 AC 的长度。</p>
      <svg width="220" height="90" viewBox="0 0 220 90"><rect x="10" y="10" width="200" height="70" fill="none" stroke="#000"/><line x1="30" y1="70" x2="180" y2="25" stroke="#000"/></svg>
      <p>3. 解答题：请写出完整计算过程与结论。</p>`
  },
];

let b;
try { b = await chromium.launch({ headless: true, channel: 'msedge' }); }
catch { b = await chromium.launch({ headless: true }); }
const gen = await b.newPage();
const tool = await b.newPage({ viewport: { width: 1440, height: 1000 } });
tool.on('pageerror', e => console.log('PAGE ERROR:', e.message));
await tool.goto(TOOL);
await tool.waitForFunction(() => typeof pdfjsLib !== 'undefined' && window.docx && docx.Packer, { timeout: 60000 });

const report = [];
for (const c of cases) {
  await gen.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body>${c.html}</body></html>`, { waitUntil: 'load' });
  const buf = await gen.pdf({ width: c.width, height: c.height, printBackground: true, preferCSSPageSize: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
  const pdfPath = `${OUT}/${c.name}.pdf`;
  fs.writeFileSync(pdfPath, buf);
  const b64 = Buffer.from(buf).toString('base64');
  let result;
  try {
    result = await tool.evaluate(async ({ b64, name }) => {
      const bin = atob(b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      pdfDoc = await pdfjsLib.getDocument({ data: bytes, cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/', cMapPacked: true, standardFontDataUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/standard_fonts/' }).promise;
      pageCount = pdfDoc.numPages; fileName = name + '.pdf';
      const viewports = [], srcText = [];
      for (let i = 1; i <= pdfDoc.numPages; i++) {
        const pg = await pdfDoc.getPage(i);
        const v = pg.getViewport({ scale: 1 }); viewports.push([v.width, v.height]);
        const tc = await pg.getTextContent(); srcText.push(tc.items.map(x => x.str || '').join(''));
      }
      document.getElementById('log').textContent = '';
      const pages = [];
      for (let i = 0; i < pdfDoc.numPages; i++) {
        const pd = await analyzePage(i, 'auto', false, false);
        if (pd.route === 'vision') await materializeVisionImages(pd);
        pages.push(pd);
      }
      docData = { version: 2, name, mode: 'auto', pages, createdAt: new Date().toISOString() };
      document.getElementById('docMode').value = 'auto';
      document.getElementById('keepPages').checked = false;
      const blob = await buildWord(false);
      const xml = await readDocxPart(blob, 'word/document.xml');
      const docB64 = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.readAsDataURL(blob); });
      return { xml, docB64, srcText: srcText.join(' '), viewports, log: document.getElementById('log').textContent, routes: pages.map(p => p.route) };
    }, { b64, name: c.name });
  } catch (e) {
    report.push({ case: c.name, label: c.label, pass: false, errors: ['转换异常: ' + e.message] });
    console.log('FAIL', c.name, e.message);
    continue;
  }
  fs.writeFileSync(`${OUT}/${c.name}.docx`, Buffer.from(result.docB64, 'base64'));
  const xml = result.xml || '';
  const errs = [];
  const stat = {};
  stat.anchors = (xml.match(/<wp:anchor/g) || []).length;
  stat.inline = (xml.match(/<wp:inline/g) || []).length;
  stat.tables = (xml.match(/<w:tbl>/g) || []).length;
  stat.paragraphs = (xml.match(/<w:p[ >]/g) || []).length;
  stat.sections = (xml.match(/<w:sectPr/g) || []).length;
  stat.docPrIds = [...xml.matchAll(/<wp:docPr id="(\d+)"/g)].map(m => Number(m[1]));
  stat.cnvPrIds = [...xml.matchAll(/<pic:cNvPr id="(\d+)"/g)].map(m => Number(m[1]));
  stat.zOrder = [...xml.matchAll(/relativeHeight="(\d+)"/g)].map(m => Number(m[1]));
  stat.pgSz = [...xml.matchAll(/<w:pgSz[^>]*w:w="(\d+)"[^>]*w:h="(\d+)"/g)].map(m => [Number(m[1]), Number(m[2])]);
  stat.textLen = [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)].map(m => m[1]).join('').replace(/\s/g, '').length;
  stat.srcTextLen = (result.srcText || '').replace(/\s/g, '').length;

  // 通用 OOXML 规范：任何输入都必须满足
  if (new Set(stat.docPrIds).size !== stat.docPrIds.length) errs.push('wp:docPr id 重复');
  if (new Set(stat.zOrder).size !== stat.zOrder.length) errs.push('relativeHeight 叠放层号重复');
  if (stat.cnvPrIds.some(v => !v)) errs.push('pic:cNvPr id 为 0');
  if (/<a:srcRect\s+[lrtb]=/.test(xml)) errs.push('图片存在裁剪');
  if (!stat.paragraphs) errs.push('没有段落');
  if (!stat.sections) errs.push('缺少页面设置');
  if (stat.pgSz.length === 0) errs.push('缺少纸张尺寸');
  // 页面尺寸/方向须与源 PDF 一致（1pt = 20twips，允许 2pt 舍入误差）
  for (const [i, vp] of result.viewports.entries()) {
    const expectW = Math.round(vp[0] * 20), expectH = Math.round(vp[1] * 20);
    const matched = stat.pgSz.some(([w, h]) => (Math.abs(w - expectW) < 40 && Math.abs(h - expectH) < 40) || (Math.abs(w - expectH) < 40 && Math.abs(h - expectW) < 40));
    if (!matched) errs.push(`第 ${i + 1} 页尺寸 ${vp[0].toFixed(0)}×${vp[1].toFixed(0)}pt 未匹配输出纸张`);
  }
  // 文字覆盖率（图片型页面文字层为空时跳过）
  if (stat.srcTextLen > 20) {
    const cover = stat.textLen / stat.srcTextLen;
    stat.textCoverage = Number(cover.toFixed(3));
    if (cover < 0.85) errs.push(`文字覆盖率过低 ${stat.textCoverage}`);
  }
  if (c.expect.table && stat.tables < c.expect.table) errs.push('表格数量不足');
  if (c.expect.image && stat.anchors + stat.inline < 1) errs.push('图片对象缺失');
  if (c.expect.bold && !/<w:b[ /]/.test(xml)) errs.push('加粗样式丢失');
  if (c.expect.pages && stat.sections < 1) errs.push('多页分节缺失');

  const pass = errs.length === 0;
  report.push({ case: c.name, label: c.label, pass, errors: errs, stat, routes: result.routes, pdfBytes: buf.length, logTail: (result.log || '').split('\n').filter(Boolean).slice(-3) });
  console.log(pass ? 'PASS' : 'FAIL', c.name, JSON.stringify(stat).slice(0, 300));
  if (errs.length) console.log('   ', errs.join(' | '));
}

// 额外：图片型 / 扫描型（整页位图 + 稀疏文字层）
{
  const name = 'image-scanned-like';
  const shot = await gen.screenshot({ type: 'jpeg', quality: 82 });
  const dataUrl = 'data:image/jpeg;base64,' + Buffer.from(shot).toString('base64');
  await gen.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>@page{margin:0}body{margin:0}img{width:210mm;height:297mm;display:block}.ocr{position:absolute;left:-9999px;font-size:1pt;color:#fff}</style></head><body><img src="${dataUrl}"><div class="ocr">扫描页文字层 证书编号 12345</div></body></html>`, { waitUntil: 'load' });
  const buf = await gen.pdf({ width: '210mm', height: '297mm', printBackground: true, preferCSSPageSize: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
  fs.writeFileSync(`${OUT}/${name}.pdf`, buf);
  const b64 = Buffer.from(buf).toString('base64');
  try {
    const r = await tool.evaluate(async ({ b64, name }) => {
      const bin = atob(b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      pdfDoc = await pdfjsLib.getDocument({ data: bytes }).promise;
      pageCount = pdfDoc.numPages; fileName = name + '.pdf';
      const pg = await pdfDoc.getPage(1), v = pg.getViewport({ scale: 1 });
      const pages = [];
      for (let i = 0; i < pdfDoc.numPages; i++) { const pd = await analyzePage(i, 'auto', false, false); if (pd.route === 'vision') await materializeVisionImages(pd); pages.push(pd); }
      docData = { version: 2, name, mode: 'auto', pages, createdAt: new Date().toISOString() };
      document.getElementById('keepPages').checked = false;
      const blob = await buildWord(false);
      const xml = await readDocxPart(blob, 'word/document.xml');
      const docB64 = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result.split(',')[1]); fr.readAsDataURL(blob); });
      return { xml, docB64, viewport: [v.width, v.height], routes: pages.map(p => p.route) };
    }, { b64, name });
    fs.writeFileSync(`${OUT}/${name}.docx`, Buffer.from(r.docB64, 'base64'));
    const xml = r.xml || '';
    const errs = [];
    const ids = [...xml.matchAll(/<wp:docPr id="(\d+)"/g)].map(m => +m[1]);
    const zs = [...xml.matchAll(/relativeHeight="(\d+)"/g)].map(m => +m[1]);
    if (new Set(ids).size !== ids.length) errs.push('docPr id 重复');
    if (new Set(zs).size !== zs.length) errs.push('层号重复');
    if (!/<w:pgSz/.test(xml)) errs.push('缺少页面设置');
    if (!/<wp:anchor|<wp:inline/.test(xml)) errs.push('整页图像对象缺失');
    report.push({ case: name, label: '图片型 / 整页位图 + 稀疏文字层', pass: !errs.length, errors: errs, stat: { anchors: (xml.match(/<wp:anchor/g) || []).length, ids, zs }, routes: r.routes, pdfBytes: buf.length });
    console.log(errs.length ? 'FAIL' : 'PASS', name, 'anchors', (xml.match(/<wp:anchor/g) || []).length, errs.join(' | '));
  } catch (e) {
    report.push({ case: name, label: '图片型 / 整页位图 + 稀疏文字层', pass: false, errors: ['转换异常: ' + e.message] });
    console.log('FAIL', name, e.message);
  }
}

fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
const failed = report.filter(r => !r.pass);
console.log(`\n=== ${report.length - failed.length}/${report.length} 通过 ===`);
if (failed.length) { for (const f of failed) console.log('FAILED:', f.case, f.errors.join(' | ')); process.exitCode = 1; }
await b.close();
