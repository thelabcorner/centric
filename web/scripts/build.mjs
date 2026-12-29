import { cp, mkdir, rm } from 'node:fs/promises';
import * as esbuild from 'esbuild';

const serve = process.argv.includes('--serve');
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await cp('public', 'dist', { recursive: true });
await cp('src/index.html', 'dist/index.html');
await cp('src/styles.css', 'dist/styles.css');
const options = { entryPoints: ['src/ui/main.ts'], bundle: true, format: 'esm', target: 'es2022', outfile: 'dist/app.js', minify: !serve };
if (serve) {
  const context = await esbuild.context(options);
  await context.watch();
  const { port } = await context.serve({ servedir: 'dist', port: 5175 });
  console.log(`http://localhost:${port}`);
} else await esbuild.build(options);
