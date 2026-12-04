// Bundles the Custom UI. Asset names carry a content hash because Forge serves resources
// with `cache-control: immutable, max-age=20d`: a stable `app.js` keeps the browser on the
// first build it ever saw, including across deploys, which makes every UI fix look broken.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';

const STATIC = 'src/static';
const hash = (buf) => createHash('sha1').update(buf).digest('hex').slice(0, 10);

const result = await build({
  entryPoints: [join('src/ui', 'app.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  write: false,
  target: ['es2020'],
});

const js = result.outputFiles[0].contents;
const css = await readFile(join(STATIC, 'styles.css'));
const jsName = `app.${hash(js)}.js`;
const cssName = `styles.${hash(css)}.css`;

await writeFile(join(STATIC, jsName), js);
await writeFile(join(STATIC, cssName), css);

for (const file of await readdir(STATIC)) {
  const hashed = file !== 'styles.css' && (/^app(\.[0-9a-f]{10})?\.js$/.test(file) || /^styles\.[0-9a-f]{10}\.css$/.test(file));
  if (hashed && file !== jsName && file !== cssName) await unlink(join(STATIC, file));
}

const htmlPath = join(STATIC, 'index.html');
const html = await readFile(htmlPath, 'utf8');
const patched = html
  .replace(/src="app[^"]*\.js"/, `src="${jsName}"`)
  .replace(/href="styles[^"]*\.css"/, `href="${cssName}"`);

if (patched === html && !html.includes(jsName)) {
  throw new Error('index.html still references an unexpected asset name');
}
await writeFile(htmlPath, patched);

console.log(`${jsName}  ${(js.length / 1024).toFixed(1)}kb`);
console.log(`${cssName}  ${(css.length / 1024).toFixed(1)}kb`);
