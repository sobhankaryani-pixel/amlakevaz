const frontendAssets = '__FRONTEND_ASSETS__';
const backend = 'https://backend.evazmelk.ir';

export default {
 async fetch(request, env) {
  const { pathname } = new URL(request.url);
  const isSitemap = pathname === '/sitemap.xml';
  const isProperty = /^\/properties\/[^/]+\/?$/.test(pathname);
  const isRegion = /^\/areas\/R-[A-Za-z0-9-]+\/?$/.test(pathname);
  if (!isSitemap && !isProperty && !isRegion) return env.ASSETS.fetch(request);
  if (!['GET', 'HEAD'].includes(request.method)) {
   return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  try {
   const path = pathname.replace(/\/$/, '');
   const response = await fetch(backend + '/api/public/seo' + path, {
    method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(10000),
   });
   const headers = new Headers(response.headers);
   headers.delete('Set-Cookie');
   headers.delete('X-Frame-Options');
   headers.set('X-Frame-Options', isProperty ? 'SAMEORIGIN' : 'DENY');
   headers.set('X-Content-Type-Options', 'nosniff');
   headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
   if (request.method === 'HEAD') {
    await response.body?.cancel();
    return new Response(null, { status: response.status, headers });
   }
   if (isProperty && headers.get('Content-Type')?.includes('text/html')) {
    headers.delete('Content-Length');
    headers.delete('ETag');
    return new HTMLRewriter()
     .on('head script[type="module"][src^="/assets/"]', { element(node) { node.remove(); } })
     .on('head link[rel="stylesheet"][href^="/assets/"]', { element(node) { node.remove(); } })
     .on('head link[rel="modulepreload"][href^="/assets/"]', { element(node) { node.remove(); } })
     .on('head', { element(node) { node.append(frontendAssets, { html: true }); } })
     .transform(new Response(response.body, { status: response.status, headers }));
   }
   return new Response(response.body, { status: response.status, headers });
  } catch {
   return new Response(request.method === 'HEAD' ? null : 'دریافت صفحه موقتاً ممکن نیست.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' },
   });
  }
 },
};
