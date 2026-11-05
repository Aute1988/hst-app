// 同源代理：把 RN(8081) 与原型(8899) 都挂到 8900，便于在同一个页面里用 CDP 量测两侧 DOM
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = 'd:/Users/Administrator/Desktop/hst';

const TARGETS = [
  { prefix: '/app', target: 'http://localhost:8081' },
  { prefix: '/proto', target: 'http://localhost:8899' },
];

const server = http.createServer(async (req, res) => {
  const t = TARGETS.find((x) => req.url.startsWith(x.prefix));
  if (!t) {
    // 静态：仓库目录
    try {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      const buf = fs.readFileSync(p);
      const ext = path.extname(p);
      const mime = {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.png': 'image/png',
        '.svg': 'image/svg+xml',
      }[ext] || 'application/octet-stream';
      res.writeHead(200, { 'content-type': mime });
      res.end(buf);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
    return;
  }
  const upstreamPath = req.url.slice(t.prefix.length) || '/';
  try {
    const upstream = await fetch(t.target + upstreamPath, {
      method: req.method,
      headers: { ...req.headers, host: new URL(t.target).host },
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : req,
      redirect: 'manual',
    });
    const headers = {};
    upstream.headers.forEach((v, k) => {
      if (!['content-encoding', 'content-length', 'transfer-encoding'].includes(k)) headers[k] = v;
    });
    res.writeHead(upstream.status, headers);
    const raw = Buffer.from(await upstream.arrayBuffer());
    const ct = headers['content-type'] || '';
    if (ct.includes('text/html')) {
      // 把根路径绝对引用改写到 /app 前缀下，否则 bundle / 静态资源会 404
      const html = raw
        .toString('utf8')
        .replace(/(src|href)="\/(?!\/)/g, `$1="${t.prefix}/`)
        .replace(/(src|href)='\/(?!\/)/g, `$1='${t.prefix}/`);
      res.end(html);
      return;
    }
    res.end(raw);
  } catch (e) {
    res.writeHead(502);
    res.end(String(e));
  }
});

server.listen(8900, () => console.log('proxy on http://localhost:8900  /app -> 8081  /proto -> 8899'));
