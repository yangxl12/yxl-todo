#!/usr/bin/env node
/**
 * 文字排版体检：字号 / 行高 / 字重 / 对比度。
 * 只读，不修改任何文件。用法：node scripts/type-audit.mjs [--strict]
 *
 * 检查项目样式及主题变量，浏览器实际布局由 test-browser.py 检查。
 * - 字号只用 tokens.css 里的八档，任何文字不得小于 12px
 * - 行高五档，字重四档
 * - 对比度（WCAG 2.2）：正文 ≥7:1（AAA），小字/辅助 ≥4.5:1，UI 控件边框 ≥3:1
 */
import { readFileSync, readdirSync } from 'node:fs';
import postcss from 'postcss';
import { basename, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const styleDir = join(root, 'src/styles');
const strict = process.argv.includes('--strict');

const hex2rgb = (hex) => {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
};
const luminance = (hex) => {
  const ch = hex2rgb(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const parseRgba = (raw) => {
  const m = raw.match(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+)(%)?)?\s*\)/);
  return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4] / (m[5] ? 100 : 1)] : null;
};
// 把半透明边框压到背景上，得到它真实的观感色。
const over = ([r, g, b, a], bgHex) => {
  const bg = hex2rgb(bgHex);
  return '#' + [r, g, b].map((v, i) => Math.round(v * a + bg[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
};

// 直接读取 CSS 声明，避免漏掉同行的第二条规则、跨行写法或嵌套选择器。
const styles = readdirSync(styleDir).filter(file => file.endsWith('.css')).map(file =>
  postcss.parse(readFileSync(join(styleDir, file), 'utf8'), { from: join(styleDir, file) })
);
const tokens = styles.find(sheet => sheet.source.input.file === join(styleDir, 'tokens.css'));
function themeBlock(selector) {
  const rule = tokens.nodes.find(node => node.selector === selector);
  if (!rule) throw new Error(`找不到主题 ${selector}`);
  return Object.fromEntries(rule.nodes.filter(node => node.type === 'decl').map(({ prop, value }) => [prop, value]));
}
const light = themeBlock(':root');
const dark = { ...light, ...themeBlock("html[data-theme='dark']") };

const issues = [];
const scales = {
  'font-size': { label: '字号', prefix: '--fs-', limit: 8 },
  'line-height': { label: '行高', prefix: '--lh-', limit: 5 },
  'font-weight': { label: '字重', prefix: '--fw-', limit: 4 },
};
const counts = new Map();
for (const sheet of styles) {
  sheet.walkDecls(/^(font|font-size|font-weight|line-height)$/, decl => {
    const { prop, value } = decl;
    if (value === 'inherit') return;
    const token = value.match(/^var\((--[\w-]+)\)$/)?.[1];
    if (!token || !scales[prop] || !token.startsWith(scales[prop].prefix) || !Object.hasOwn(light, token)) {
      issues.push(`${basename(decl.source.input.file)}:${decl.source.start.line}  ${prop}: ${value}`);
      return;
    }
    counts.set(token, (counts.get(token) ?? 0) + 1);
  });
}

// 按浏览器默认的 16px 根字号换算，流式标题检查 clamp 的下限。
function minimumSize(value) {
  const match = value.match(/^(?:clamp\(\s*)?([\d.]+)(px|rem)(?:\s*,|$)/);
  if (!match) return NaN;
  return Number(match[1]) * (match[2] === 'rem' ? 16 : 1);
}

for (const { label, prefix, limit } of Object.values(scales)) {
  const entries = Object.entries(light).filter(([key]) => key.startsWith(prefix));
  console.log(`=== ${label} ${entries.length} / ${limit} ===`);
  if (entries.length > limit) issues.push(`${label}档位超过 ${limit} 档`);
  for (const [key, value] of entries) {
    console.log(`${key.padEnd(16)} ${value.padEnd(34)} ×${counts.get(key) ?? 0}`);
    if (prefix === '--fs-') {
      const min = key === '--fs-body' ? 16 : 12;
      if (!(minimumSize(value) >= min)) issues.push(`${key} 的字号下限应为 ${min}px 或以上`);
    } else if (!(Number(value) > 0)) {
      issues.push(`${key} 需要无单位的正数`);
    }
  }
}

// ---------- 2. 对比度 ----------
const fgKeys = ['--ink', '--ink-soft', '--ink-faint', '--ink-ghost', '--accent-text', '--danger', '--moss', '--brass', '--ember-text'];
const bgKeys = ['--paper', '--paper-raised', '--paper-deep', '--sheet', '--card-solid', '--card-deep', '--method-bg', '--quote-bg'];

const report = (name, set) => {
  console.log(`\n=== 对比度 · ${name}（正文 ≥7 / 辅助 ≥4.5）===`);
  for (const key of [...fgKeys, ...bgKeys]) {
    if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(set[key])) {
      throw new Error(`${name}主题的 ${key} 缺失或不是十六进制色值`);
    }
  }
  console.log(['前景'.padEnd(14), ...bgKeys.map(key => key.slice(2).padStart(13))].join(''));
  let failures = 0;
  for (const fg of fgKeys) {
    const row = [fg.padEnd(16)];
    for (const bg of bgKeys) {
      const c = contrast(set[fg], set[bg]);
      const ok = c >= (fg === '--ink' || fg === '--ink-soft' ? 7 : 4.5);
      if (!ok) failures++;
      row.push(`${c.toFixed(2)}${ok ? '✓' : '✗'}`.padStart(13));
    }
    console.log(row.join(''));
  }
  console.log(`低于目标对比度的组合：${failures} 个`);
  return failures;
};

const fl = report('亮色', light);
const fd = report('暗色', dark);

// 控件边框（WCAG 1.4.11 要求 3:1）
const borderCheck = (name, set) => {
  const bg = set['--paper-raised'];
  console.log(`\n=== 控件边框 · ${name}（需 ≥3:1）===`);
  let failures = 0;
  for (const key of ['--line', '--line-strong', '--line-control']) {
    const rgba = parseRgba(set[key] || '');
    if (!rgba) throw new Error(`${name}主题的 ${key} 缺失或不是 RGB 色值`);
    const c = contrast(over(rgba, bg), bg);
    const need = key === '--line-control' ? 3 : 0;
    const ok = c >= need;
    if (!ok) failures++;
    console.log(`${key.padEnd(16)} ${c.toFixed(2)}:1${need ? (ok ? ' ✓' : ' ✗ 控件边框不足') : '  （装饰线，豁免）'}`);
  }
  return failures;
};
const bl = borderCheck('亮色', light);
const bd = borderCheck('暗色', dark);

// ---------- 3. 结论 ----------
console.log('\n=== 结论 ===');
for (const issue of issues) console.log(`  ✗ ${issue}`);
console.log(`排版规则问题：${issues.length} 处`);
console.log(`对比度不达标：亮色 ${fl} 个 / 暗色 ${fd} 个`);
console.log(`控件边框不达标：亮色 ${bl} 个 / 暗色 ${bd} 个`);

const failed = issues.length + fl + fd + bl + bd > 0;

if (strict && failed) {
  console.log('\n--strict：存在不达标项，退出码 1');
  process.exit(1);
}
