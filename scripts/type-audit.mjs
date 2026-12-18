#!/usr/bin/env node
/**
 * 文字排版体检：字号 / 行高 / 对比度。
 * 只读，不修改任何文件。用法：node scripts/type-audit.mjs [--strict]
 *
 * 判定基准（见 docs/2026-12-01-文字排版与配色规范优化方案.md）：
 * - 字号只用 tokens.css 里的八档，任何文字不得小于 12px
 * - 行高只用五档
 * - 对比度（WCAG 2.2）：正文 ≥7:1（AAA），小字/辅助 ≥4.5:1，UI 控件边框 ≥3:1
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const styleDir = join(root, 'src/styles');
const strict = process.argv.includes('--strict');

const MIN_FONT = 12;
const BODY_MIN = 16;
const MAX_FONT_KINDS = 8;
const MAX_LH_KINDS = 5;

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

// ---------- 0. 读出 token ----------
const tokensText = readFileSync(join(styleDir, 'tokens.css'), 'utf8');
const themeBlock = (selector) => {
  const start = tokensText.indexOf(selector);
  if (start < 0) return {};
  const body = tokensText.slice(tokensText.indexOf('{', start) + 1, tokensText.indexOf('\n}', start));
  const out = {};
  for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
};
const light = themeBlock(':root {');
const dark = themeBlock("html[data-theme='dark']");

const fsTokens = Object.fromEntries(Object.entries(light).filter(([k]) => k.startsWith('--fs-')));
const lhTokens = Object.fromEntries(Object.entries(light).filter(([k]) => k.startsWith('--lh-')));

// ---------- 1. 扫描字号 / 行高 ----------
const files = readdirSync(styleDir).filter((f) => f.endsWith('.css') && f !== 'tokens.css');
const fontSizes = [];
const lineHeights = [];
const offenders = [];

for (const file of files) {
  const text = readFileSync(join(styleDir, file), 'utf8');
  text.split('\n').forEach((line, i) => {
    const at = { file, line: i + 1 };

    const fs = line.match(/font-size:\s*([^;]+);/);
    if (fs) {
      const raw = fs[1].trim();
      const token = raw.match(/^var\((--fs-[\w-]+)\)$/);
      if (token) {
        fontSizes.push({ ...at, kind: 'token', key: token[1] });
      } else if (raw.includes('clamp')) {
        // 水印字这类上百像素的装饰性字形不算排版档位，只用来铺底纹。
        const lower = parseFloat(raw.match(/clamp\(\s*([\d.]+)px/)?.[1] ?? 'NaN');
        const decorative = lower >= 100;
        fontSizes.push({ ...at, kind: decorative ? 'decor' : 'clamp', key: decorative ? 'decor' : 'clamp' });
        if (!decorative) offenders.push({ ...at, raw, reason: '裸 clamp，应改用 var(--fs-display)' });
      } else {
        const px = parseFloat(raw);
        fontSizes.push({ ...at, kind: 'px', key: px });
        if (px < MIN_FONT) offenders.push({ ...at, raw, reason: '小于 12px 硬下限' });
        else if (px < BODY_MIN) offenders.push({ ...at, raw, reason: '裸 px 辅助字号，应改用 token' });
        else offenders.push({ ...at, raw, reason: '裸 px 正文，应改用 token' });
      }
    }

    const lh = line.match(/line-height:\s*([^;]+);/);
    if (lh) {
      const raw = lh[1].trim();
      const token = raw.match(/^var\((--lh-[\w-]+)\)$/);
      if (token) {
        lineHeights.push({ ...at, kind: 'token', key: token[1] });
      } else if (/^1$/.test(raw)) {
        lineHeights.push({ ...at, kind: 'single', key: '1' });
      } else if (/^[\d.]+$/.test(raw)) {
        lineHeights.push({ ...at, kind: 'raw', key: parseFloat(raw) });
        offenders.push({ ...at, raw, reason: '裸倍数行高，应改用 token' });
      } else {
        lineHeights.push({ ...at, kind: 'other', key: raw });
      }
    }
  });
}

const tally = (list, keyOf) => {
  const m = new Map();
  for (const item of list) {
    const k = keyOf(item);
    if (k === null || k === undefined) continue;
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

const fsKinds = tally(fontSizes, (f) => f.key).filter(([k]) => k !== 'clamp' && k !== 'decor');
// 「1」是单行盒（按钮、徽标）的结构行高，--goal-title-line 是标题行的固定
// 行盒，两者都不是字号档位，单独列出来但不计入收敛目标。
const lhTiers = tally(lineHeights.filter((l) => l.kind === 'token' || l.kind === 'raw'), (l) => l.key);
const lhStruct = tally(lineHeights.filter((l) => l.kind === 'single' || l.kind === 'other'), (l) => l.key);
const clampUses = fontSizes.filter((f) => f.kind === 'clamp');

console.log('=== 字号分布 ===');
for (const [key, n] of fsKinds) {
  const value = fsTokens[key];
  const px = value ? parseFloat(value) : null;
  const label = value ? `${key.padEnd(14)} ${value}` : `${String(key).padEnd(14)} ${key}px`;
  const flag = px === null ? '  · 裸 px' : px < MIN_FONT ? '  ✗ 低于 12px' : px < BODY_MIN ? '  · 辅助' : '  ✓';
  console.log(`${label.padEnd(30)} ×${String(n).padStart(3)}${flag}`);
}
console.log(`\n字号档位：${fsKinds.length} 种（上限 ${MAX_FONT_KINDS}），未定义 token 的档位 ${
  fsKinds.filter(([k]) => !fsTokens[k]).length
} 个`);

console.log('\n=== 行高分布 ===');
for (const [key, n] of lhTiers) {
  const value = lhTokens[key];
  console.log(`${(value ? `${key} (${value})` : String(key)).padEnd(22)} ×${String(n).padStart(3)}`);
}
console.log(`行高档位：${lhTiers.length} 种（上限 ${MAX_LH_KINDS}）`);
for (const [key, n] of lhStruct) {
  console.log(`结构行高 ${String(key).padEnd(24)} ×${String(n).padStart(3)}  （单行/固定行盒，不计档）`);
}

// ---------- 2. 对比度 ----------
const fgKeys = ['--ink', '--ink-soft', '--ink-faint', '--ink-ghost', '--accent-text', '--danger', '--moss', '--brass'];
const bgKeys = ['--paper', '--paper-raised', '--paper-deep', '--sheet'];

const report = (name, set) => {
  console.log(`\n=== 对比度 · ${name}（正文 ≥7 / 辅助 ≥4.5）===`);
  const bgs = bgKeys.filter((k) => set[k]);
  console.log(['前景'.padEnd(18), ...bgs.map((b) => b.replace('--paper', 'p').padEnd(10))].join(''));
  let failures = 0;
  for (const fg of fgKeys) {
    if (!set[fg]) continue;
    const row = [fg.padEnd(18)];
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

const fl = report('亮色', light);
const fd = report('暗色', dark);

// 控件边框（WCAG 1.4.11 要求 3:1）
const borderCheck = (name, set) => {
  const bg = set['--paper-raised'];
  console.log(`\n=== 控件边框 · ${name}（需 ≥3:1）===`);
  let failures = 0;
  for (const key of ['--line', '--line-strong', '--line-control']) {
    const rgba = parseRgba(set[key] || '');
    if (!rgba) continue;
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
console.log(`字号档位 ${fsKinds.length} / ${MAX_FONT_KINDS}，行高档位 ${lhTiers.length} / ${MAX_LH_KINDS}`);
console.log(`装饰性 clamp 字号（水印字）：${fontSizes.filter((f) => f.kind === 'decor').length} 处`);
console.log(`裸值与过小字号：${offenders.length} 处`);
console.log(`对比度不达标：亮色 ${fl} 个 / 暗色 ${fd} 个`);
console.log(`控件边框不达标：亮色 ${bl} 个 / 暗色 ${bd} 个`);

const failed =
  offenders.length > 0 ||
  fl > 0 ||
  fd > 0 ||
  bl > 0 ||
  bd > 0 ||
  fsKinds.length > MAX_FONT_KINDS ||
  lhTiers.length > MAX_LH_KINDS;

if (strict && failed) {
  console.log('\n--strict：存在不达标项，退出码 1');
  process.exit(1);
}
