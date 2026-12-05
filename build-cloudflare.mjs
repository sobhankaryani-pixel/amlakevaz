import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES } from './frontend/src/shared/seoMetadata.js';

const root = fileURLToPath(new URL('.', import.meta.url));
execFileSync(process.execPath, ['build-liara.mjs'], { cwd: root, stdio: 'inherit' });

const output = join(root, 'cloudflare-web-dist');
rmSync(output, { recursive: true, force: true });
cpSync(join(root, 'liara-web-dist'), output, { recursive: true });
for (const name of ['liara.json', 'liara_nginx.conf']) rmSync(join(output, name));
for (const path of Object.keys(PAGES).filter(path => path !== '/')) {
 const name = path.slice(1);
 renameSync(join(output, name, 'index.html'), join(output, name + '.html'));
 rmdirSync(join(output, name));
}

const shell = readFileSync(join(output, 'seo-shell.html'), 'utf8');
const assets = shell.match(/<script\b[^>]*type="module"[^>]*src="\/assets\/[^"]+"[^>]*><\/script>|<link\b[^>]*rel="(?:stylesheet|modulepreload)"[^>]*href="\/assets\/[^"]+"[^>]*>/g) ?? [];
if (!assets.some(tag => tag.startsWith('<script'))) throw Error('Missing frontend entry in SEO shell');
const worker = readFileSync(join(root, 'cloudflare-worker.mjs'), 'utf8');
writeFileSync(join(output, '_worker.js'), worker.replace("'__FRONTEND_ASSETS__'", () => JSON.stringify(assets.join(''))));
writeFileSync(join(output, '_routes.json'), JSON.stringify({
 version: 1, include: ['/sitemap.xml', '/properties/*', '/areas/*'], exclude: ['/areas/'],
}));
const security = '  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n';
writeFileSync(join(output, '_headers'), '/*\n' + security +
 '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n' +
 '/management/*\n  X-Robots-Tag: noindex, nofollow\n  X-Frame-Options: DENY\n' +
 '/seo-shell.html\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n' +
 '/seo-shell\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n' +
 '/mobile-preview\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n' +
 '/account\n  X-Robots-Tag: noindex, follow\n' +
 '/register\n  X-Robots-Tag: noindex, follow\n' +
 '/agency\n  X-Robots-Tag: noindex, nofollow\n');

const oversized = readdirSync(output, { recursive: true })
 .filter(name => statSync(join(output, name)).size > 25 * 1024 * 1024);
if (oversized.length) throw Error('Files exceed Pages size limit: ' + oversized.join(', '));
console.log('Cloudflare Pages output:', output);
