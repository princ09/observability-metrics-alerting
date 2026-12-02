import http from 'node:http';
import { Registry } from '../docs/metrics.js';
export const reg = new Registry(); const reqs = reg.counter('http_requests_total', 'Total requests'); const lat = reg.histogram('http_request_duration_seconds', 'Latency');
export const server = http.createServer((req, res) => { const t0 = process.hrtime.bigint(); const u = new URL(req.url, 'http://x');
  if (u.pathname === '/metrics') { res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4' }); return res.end(reg.expose()); }
  setTimeout(() => { res.writeHead(200); res.end('ok'); reqs.inc({ path: u.pathname, code: '200' }); lat.observe({ path: u.pathname }, Number(process.hrtime.bigint() - t0) / 1e9); }, Math.random() * 50); });
if (process.argv[1].endsWith('server.js')) server.listen(process.env.PORT || 3000);
