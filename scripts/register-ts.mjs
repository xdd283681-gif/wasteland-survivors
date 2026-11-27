/** Node 手测脚本用：将项目内 `.js` 导入解析到 `.ts`，并用 esbuild 转译 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

export async function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith('.js') && !specifier.includes('node_modules')) {
    try {
      const parent = context.parentURL ?? import.meta.url;
      const candidate = new URL(specifier, parent);
      const tsHref = candidate.href.replace(/\.js(\?.*)?$/, '.ts$1');
      if (existsSync(fileURLToPath(tsHref))) {
        return { url: tsHref, shortCircuit: true };
      }
    } catch {
      // fall through
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  const path = fileURLToPath(url);
  if (path.endsWith('.ts')) {
    const source = readFileSync(path, 'utf8');
    const { code } = transformSync(source, {
      loader: 'ts',
      format: 'esm',
      target: 'es2022',
      sourcefile: path,
    });
    return { format: 'module', shortCircuit: true, source: code };
  }
  return nextLoad(url, context);
}