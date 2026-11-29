import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function loadBuiltinThemes() {
  const result = await build({
    entryPoints: ['src/theme/presets.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    logLevel: 'silent',
  });
  const code = result.outputFiles[0].text;
  const module = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  return module.BUILTIN_THEMES;
}

export async function catalog() {
  return { generated_from: 'src/theme/presets.ts', themes: await loadBuiltinThemes() };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const data = await catalog();
  mkdirSync('src-tauri/assets', { recursive: true });
  writeFileSync('src-tauri/assets/theme-catalog.json', `${JSON.stringify(data, null, 2)}\n`);
  console.log(`wrote src-tauri/assets/theme-catalog.json (${data.themes.length} themes)`);
}