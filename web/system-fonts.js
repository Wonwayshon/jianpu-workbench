'use strict';
window.SystemFonts = (() => {
const commonFonts = [
 ['PingFang SC','苹方'], ['Songti SC','宋体（macOS）'], ['Kaiti SC','楷体（macOS）'], ['Heiti SC','黑体（macOS）'],
 ['Hiragino Sans GB','冬青黑体'], ['STSong','华文宋体'], ['STKaiti','华文楷体'],
 ['Microsoft YaHei','微软雅黑'], ['SimSun','宋体'], ['NSimSun','新宋体'], ['SimHei','黑体'], ['KaiTi','楷体'], ['DengXian','等线'],
 ['Noto Sans CJK SC','思源黑体'], ['Noto Serif CJK SC','思源宋体'], ['Roboto','Roboto'],
 ['Arial','Arial'], ['Georgia','Georgia'], ['Times New Roman','Times New Roman'],
 ['Helvetica Neue','Helvetica Neue'], ['Verdana','Verdana']
];

const customFont = '::custom', readFonts = '::local';
const cssFamily = family => '"' + family.replace(/["\\]/g, '\\$&') + '"';
let installed;
function commonInstalled() {
 if (installed) return installed;
 const ctx = document.createElement('canvas').getContext('2d');
 const width = font => {
  ctx.font = '32px ' + font;
  return ctx.measureText('WimM 123 中文乐谱吉奏').width;
 };
 const fallback = width('monospace');
 installed = commonFonts.filter(([family]) => Math.abs(width(cssFamily(family) + ', monospace') - fallback) > .01);
 return installed;
}

function populate(select) {
 const group = document.createElement('optgroup'), known = new Set([...select.options].map(o => o.value));
 group.label = '本机字体'; group.hidden = true; select.append(group);
 function addFontOption(family, label = family) {
  if (!family || known.has(family) || family === customFont || family === readFonts) return;
  group.append(new Option(label, family)); known.add(family); group.hidden = false;
 }
 for (const [family, label] of commonInstalled()) addFontOption(family, label);
 select.add(new Option('输入字体名称…', customFont));
 if (typeof window.queryLocalFonts === 'function') select.add(new Option('读取本机字体…', readFonts));
 async function loadFonts() {
  const fonts = await window.queryLocalFonts();
  const names = [...new Set(fonts.map(font => font.family))].sort((a,b) => a.localeCompare(b, 'zh-CN'));
  for (const name of names) addFontOption(name);
  return names.length;
 }
 return {customFont, readFonts, addFontOption, loadFonts};
}
return {populate, cssFamily};
})();
// Modified by AI on 2026-12-09 14:18:47
