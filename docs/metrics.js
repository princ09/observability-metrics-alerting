// Prometheus-style metrics: Counter, Gauge, Histogram, text exposition format, time-series store with rate() / quantile, alert rules with "for" duration.
const esc = v => String(v).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
const lbl = (l) => { const k = Object.keys(l).sort(); return k.length ? '{' + k.map(x => `${x}="${esc(l[x])}"`).join(',') + '}' : ''; };
export class Registry {
  constructor() { this.m = new Map(); }
  _reg(m) { if (this.m.has(m.name)) throw new Error('duplicate metric ' + m.name); this.m.set(m.name, m); return m; }
  counter(name, help) { return this._reg(new Counter(name, help)); }
  gauge(name, help) { return this._reg(new Gauge(name, help)); }
  histogram(name, help, buckets) { return this._reg(new Histogram(name, help, buckets)); }
  expose() { return [...this.m.values()].map(m => m.expose()).join(''); }
  samples() { return [...this.m.values()].flatMap(m => m.samples()); }
}
class Base { constructor(name, help) { if (!/^[a-zA-Z_:][a-zA-Z0-9_:]*$/.test(name)) throw new Error('bad metric name'); this.name = name; this.help = help; this.v = new Map(); } key(l) { return JSON.stringify(Object.entries(l).sort()); } }
export class Counter extends Base { type = 'counter';
  inc(l = {}, n = 1) { if (n < 0) throw new Error('counter cannot decrease'); const k = this.key(l); const e = this.v.get(k) || { l, n: 0 }; e.n += n; this.v.set(k, e); }
  samples() { return [...this.v.values()].map(e => ({ name: this.name, labels: e.l, value: e.n })); }
  expose() { return `# HELP ${this.name} ${this.help}\n# TYPE ${this.name} ${this.type}\n` + this.samples().map(s => `${s.name}${lbl(s.labels)} ${s.value}\n`).join(''); } }
export class Gauge extends Counter { type = 'gauge'; set(l, n) { this.v.set(this.key(l), { l, n }); } inc(l = {}, n = 1) { const k = this.key(l); const e = this.v.get(k) || { l, n: 0 }; e.n += n; this.v.set(k, e); } }
export class Histogram extends Base { type = 'histogram'; constructor(name, help, buckets = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]) { super(name, help); this.b = [...buckets].sort((a, b) => a - b); }
  observe(l, x) { const k = this.key(l); let e = this.v.get(k); if (!e) this.v.set(k, e = { l, c: this.b.map(() => 0), sum: 0, n: 0 }); this.b.forEach((u, i) => { if (x <= u) e.c[i]++; }); e.sum += x; e.n++; }
  samples() { const out = []; for (const e of this.v.values()) { this.b.forEach((u, i) => out.push({ name: this.name + '_bucket', labels: { ...e.l, le: String(u) }, value: e.c[i] })); out.push({ name: this.name + '_bucket', labels: { ...e.l, le: '+Inf' }, value: e.n }, { name: this.name + '_sum', labels: e.l, value: e.sum }, { name: this.name + '_count', labels: e.l, value: e.n }); } return out; }
  expose() { return `# HELP ${this.name} ${this.help}\n# TYPE ${this.name} histogram\n` + this.samples().map(s => `${s.name}${lbl(s.labels)} ${s.value}\n`).join(''); } }

// Same linear interpolation as PromQL histogram_quantile. buckets: [{le:number, count:number}] cumulative, last le=Infinity.
export function histogramQuantile(q, buckets) {
  const total = buckets.at(-1).count; if (!total) return NaN; const rank = q * total; let prevC = 0, prevLe = 0;
  for (const b of buckets) { if (b.count >= rank) { if (b.le === Infinity) return prevLe; const span = b.count - prevC; return span === 0 ? b.le : prevLe + (b.le - prevLe) * (rank - prevC) / span; } prevC = b.count; prevLe = b.le; }
  return NaN;
}
// Time series store: scrape(registry, t) appends points; rate over a window handles counter resets.
export class TSDB { constructor(max = 1000) { this.s = new Map(); this.max = max; }
  scrape(reg, t) { for (const x of reg.samples()) { const k = x.name + lbl(x.labels); let a = this.s.get(k); if (!a) this.s.set(k, a = []); a.push([t, x.value]); if (a.length > this.max) a.shift(); } }
  series(k) { return this.s.get(k) || []; }
  rate(k, t, window) { const pts = this.series(k).filter(p => p[0] > t - window && p[0] <= t); if (pts.length < 2) return 0; let inc = 0; for (let i = 1; i < pts.length; i++) inc += pts[i][1] >= pts[i - 1][1] ? pts[i][1] - pts[i - 1][1] : pts[i][1]; return inc / (pts.at(-1)[0] - pts[0][0]); } }
// Alert states: inactive -> pending (condition true) -> firing (true for >= forSec) -> resolved.
export class AlertRule { constructor({ name, expr, forSec = 0 }) { this.name = name; this.expr = expr; this.forSec = forSec; this.since = null; this.state = 'inactive'; }
  eval(t) { const on = this.expr(t); if (!on) { const was = this.state === 'firing'; this.since = null; this.state = 'inactive'; return was ? 'resolved' : null; }
    if (this.since === null) this.since = t; const nxt = t - this.since >= this.forSec ? 'firing' : 'pending'; const changed = nxt !== this.state; this.state = nxt; return changed ? nxt : null; } }
