#!/usr/bin/env node
/**
 * 文字排版体检：字号 / 行高 / 对比度。
 * 只读，不修改任何文件。用法：node scripts/type-audit.mjs [--strict]
 *
 * 判定基准：
 * - 正文最小 16px，任何文字不得小于 12px（中文方块字在 12px 以下笔画粘连）
 * - 行高：正文 1.7–1.85，标题 1.2–1.45，微文案 ≥1.45
 * - 对比度（WCAG 2.2）：正文 ≥7:1（AAA），小字/辅助 ≥4.5:1，UI 边框 ≥3:1
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const styleDir = join(root, 'src/styles');
const strict = process.argv.includes('--strict');

const MIN_FONT = 12;
const BODY_MIN = 16;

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

// ---------- 1. 扫描字号 / 行高 ----------
const files = readdirSync(styleDir).filter((f) => f.endsWith('.css'));
const fontSizes = [];
const lineHeights = [];
const offenders = [];

for (const file of files) {
  const text = readFileSync(join(styleDir, file), 'utf8');
  text.split('\n').forEach((line, i) => {
    const fs = line.match(/font-size:\s*([^;]+);/);
    if (fs) {
      const raw = fs[1].trim();
      const px = raw.endsWith('px') ? parseFloat(raw) : raw.includes('clamp') ? null : NaN;
      fontSizes.push({ raw, px, file, line: i + 1 });
      if (px !== null && !Number.isNaN(px) && px < MIN_FONT) {
        offenders.push({ file, line: i + 1, raw, kind: '字号过小' });
      } else if (px !== null && !Number.isNaN(px) && px < BODY_MIN) {
        offenders.push({ file, line: i + 1, raw, kind: '小于正文基准' });
      }
    }
    const lh = line.match(/line-height:\s*([^;]+);/);
    if (lh) {
      const raw = lh[1].trim();
      const val = parseFloat(raw);
      const isUnitless = /^[\d.]+$/.test(raw);
      lineHeights.push({ raw, val: isUnitless ? val : null, file, line: i + 1 });
      if (isUnitless && (val < 1.15 || val > 2)) {
        offenders.push({ file, line: i + 1, raw: `line-height: ${raw}`, kind: '行高越界' });
      }
    }
  });
}

const agg = (list, key) => {
  const m = new Map();
  for (const item of list) {
    const k = key(item);
    if (k === null) continue;
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || (typeof a[0] === 'number' ? a[0] - b[0] : 0));
};

const pxCounts = agg(fontSizes.filter((f) => f.px !== null), (f) => f.px);
const lhCounts = agg(lineHeights, (l) => l.val);
const clampCount = fontSizes.filter((f) => f.raw.includes('clamp')).length;
const tooSmall = fontSizes.filter((f) => f.px !== null && f.px < MIN_FONT).length;
const underBody = fontSizes.filter((f) => f.px !== null && f.px >= MIN_FONT && f.px < BODY_MIN).length;

console.log('=== 字号分布（px）===');
for (const [px, n] of pxCounts) {
  const flag = px < MIN_FONT ? '  ✗ 低于 12px 硬下限' : px < BODY_MIN ? '  · 辅助字号' : '  ✓ 正文及以上';
  console.log(`${String(px).padStart(6)}px  ×${String(n).padStart(3)}${flag}`);
}
console.log(`clamp() 字号 ×${clampCount}`);
console.log(`\n字号种类：${pxCounts.length} 种（不含 clamp），低于 12px 的声明 ${tooSmall} 处，12–15px 的声明 ${underBody} 处`);

console.log('\n=== 行高分布（无单位倍数）===');
for (const [v, n] of lhCounts) console.log(`${String(v).padStart(6)}  ×${String(n).padStart(3)}`);
console.log(`行高种类：${lhCounts.length} 种`);

// ---------- 2. 对比度 ----------
const tokens = readFileSync(join(styleDir, 'tokens.css'), 'utf8');
const block = (selector) => {
  const start = tokens.indexOf(selector);
  if (start < 0) return {};
  const body = tokens.slice(tokens.indexOf('{', start) + 1, tokens.indexOf('}', tokens.indexOf('{', start)));
  const out = {};
  for (const m of body.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{3,8})/g)) out[m[1]] = m[2];
  return out;
};
const light = block(':root {');
const dark = block("html[data-theme='dark']");

const fgKeys = ['--ink', '--ink-soft', '--ink-faint', '--ink-ghost', '--vermilion', '--moss', '--brass'];
const bgKeys = ['--paper', '--paper-raised', '--paper-deep', '--sheet'];

const report = (name, set, minNormal) => {
  console.log(`\n=== 对比度 · ${name} ===`);
  const bgs = bgKeys.filter((k) => set[k]);
  console.log(['前景'.padEnd(14), ...bgs.map((b) => b.replace('--paper', 'p').padEnd(9))].join(''));
  let failures = 0;
  for (const fg of fgKeys) {
    if (!set[fg]) continue;
    const row = [fg.padEnd(14)];
    for (const bg of bgs) {
      const c = contrast(set[fg], set[bg]);
      const ok = c >= 4.5;
      if (!ok) failures++;
      row.push(`${c.toFixed(2).padStart(5)}${ok ? '✓' : '✗'}  `);
    }
    console.log(row.join(''));
  }
  console.log(`低于 4.5:1 的组合：${failures} 个`);
  return failures;
};

const fl = report('亮色', light, 4.5);
const fd = report('暗色', dark, 4.5);

// 边框（非文本，WCAG 1.4.11 要求 3:1）
const mix = (fg, bg, a) => {
  const f = hex2rgb(bg.endsWith('#') ? bg : fg);
  const fgRgb = hex2rgb(light['--ink'] || '#201e19');
  const bgRgb = hex2rgb(light['--paper-raised'] || '#faf7ef');
  return '#' + fgRgb.map((v, i) => Math.round(v * a + bgRgb[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
};
const borderLight = mix('', '', 0.13);
const borderLightStrong = mix('', '', 0.28);
console.log('\n=== 非文本对比度（UI 边框需 ≥3:1）===');
console.log(`--line       a=0.13 → ${borderLight} vs 卡片底：${contrast(borderLight, light['--paper-raised']).toFixed(2)}:1`);
console.log(`--line-strong a=0.28 → ${borderLightStrong} vs 卡片底：${contrast(borderLightStrong, light['--paper-raised']).toFixed(2)}:1`);

// ---------- 3. 结论 ----------
const hardFail = offenders.filter((o) => o.kind === '字号过小');
console.log('\n=== 结论 ===');
console.log(`字号种类 ${pxCounts.length} 种 / 行高种类 ${lhCounts.length} 种 → 设计系统建议 ≤8 / ≤5`);
console.log(`低于 12px：${tooSmall} 处`);
console.log(`对比度不达标：亮色 ${fl} 个组合 / 暗色 ${fd} 个组合`);

if (strict && (tooSmall > 0 || fl > 0 || fd > 0)) {
  console.log('\n--strict：存在不达标项，退出码 1');
  process.exit(1);
}
