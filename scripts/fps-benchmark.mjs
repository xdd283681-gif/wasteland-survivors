/**
 * 读取 dist 构建产物体积，输出实机 FPS 手测建议（不需 Playwright）。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const repoRoot = join(fileURLToPath(import.meta.url), '..', '..');
const distDir = join(repoRoot, 'dist');

function walkFiles(dir, acc = []) {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, name.name);
    if (name.isDirectory()) walkFiles(full, acc);
    else acc.push(full);
  }
  return acc;
}

function fmtKb(bytes) {
  return (bytes / 1024).toFixed(1) + ' KiB';
}

function tryDist() {
  try {
    statSync(distDir);
    return true;
  } catch {
    return false;
  }
}

if (!tryDist()) {
  console.log('未找到 dist/。请先运行: npm run build\n');
  console.log('浏览器 FPS 手测: npm run preview → 开局后访问 ?fps=1');
  console.log('详见 scripts/bench-headless-note.md');
  process.exitCode = 1;
  process.exit();
}

const files = walkFiles(distDir);
const rows = files.map((path) => {
  const buf = readFileSync(path);
  const gzip = gzipSync(buf);
  return {
    rel: relative(distDir, path).replace(/\\/g, '/'),
    raw: buf.length,
    gzip: gzip.length,
  };
});

rows.sort((a, b) => b.raw - a.raw);
const totalRaw = rows.reduce((s, r) => s + r.raw, 0);
const totalGzip = rows.reduce((s, r) => s + r.gzip, 0);
const jsChunks = rows.filter((r) => r.rel.endsWith('.js'));

console.log('=== dist 体积摘要 ===');
console.log(`文件数: ${rows.length}`);
console.log(`合计: ${fmtKb(totalRaw)} 原始 / ${fmtKb(totalGzip)} gzip\n`);

console.log('最大条目 (前 12):');
for (const r of rows.slice(0, 12)) {
  console.log(`  ${fmtKb(r.raw).padStart(10)} (${fmtKb(r.gzip)} gz)  ${r.rel}`);
}

const three = jsChunks.find((r) => r.rel.includes('three'));
const app = jsChunks.find((r) => r.rel.startsWith('assets/index'));
console.log('\n=== 建议阈值 (参考) ===');
if (three) console.log(`three chunk: ${fmtKb(three.raw)} — 3D 主成本，实机 FPS 关注画质档位`);
if (app) console.log(`app chunk:   ${fmtKb(app.raw)} — 含 Simulation + UI`);
console.log('首次可交互: 目标 LCP < 3s（4G / 中端机需自行手测）');

console.log('\n=== 浏览器 FPS 手测 ===');
console.log('1. npm run build && npm run preview');
console.log('2. 开局对战，URL 加 ?fps=1 显示左上角 FPS / 实体计数');
console.log('3. 记录 60s 平均 FPS、画质档位、设备型号 → docs/TEST_REPORT.md');
console.log('更细步骤: scripts/bench-headless-note.md\n');

console.log('=== 逻辑墙上时钟 (无 Three) ===');
console.log('npm run bench:sim');