/* 御剑逍遥 · 预压缩资源解压层
 * 发布版把 .bin / .u16 / .glb / .json 存成同名 .gz。普通静态托管（GitHub Pages、
 * python -m http.server 等）不会为它们设置 Content-Encoding，所以这里在页面最早阶段
 * 接管 fetch，用浏览器原生 DecompressionStream 还原，业务代码完全无需改路径。
 * PNG / WebP / JPG 本身已压缩，不经过这一层。 */
(() => {
  const isReq = typeof Request !== 'undefined' && window.Request;
  if (typeof DecompressionStream === 'undefined') {
    console.warn('[御剑逍遥] 浏览器缺少 DecompressionStream，请升级到新版 Chrome / Edge / Firefox / Safari');
    return;
  }
  const GZ = /\/assets\/[^?#]+\.(?:bin|u16|glb|json)$/i;
  const native = window.fetch.bind(window);
  window.fetch = (input, init) => {
    let url;
    if (typeof input === 'string') url = input;
    else if (isReq && input instanceof Request) url = input.url;
    else if (input && typeof input.url === 'string') url = input.url;
    else return native(input, init);
    if (!GZ.test(url)) return native(input, init);
    const req = (isReq && input instanceof Request)
      ? new Request(url + '.gz', {
          method: input.method, headers: input.headers, credentials: input.credentials,
          cache: input.cache, signal: input.signal, priority: input.priority,
          referrer: input.referrer,
        })
      : url + '.gz';
    return native(req, init).then((res) => {
      if (!res.ok || !res.body || /gzip/i.test(res.headers.get('content-encoding') || '')) return res;
      const headers = new Headers(res.headers);
      headers.delete('content-length');   // 压缩长度，不能当作解压后的长度
      headers.delete('content-encoding');
      return new Response(res.body.pipeThrough(new DecompressionStream('gzip')),
        { status: 200, statusText: 'OK', headers });
    });
  };
})();
