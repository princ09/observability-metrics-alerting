# Observability: Metrics and Alerting

A Prometheus-style metrics toolkit written from scratch: Counter, Gauge, Histogram, text exposition format (`/metrics`), a small time-series store with `rate()` that handles counter resets, `histogram_quantile` with PromQL's interpolation, and alert rules with pending/firing/resolved states and a `for` duration.

**Live demo:** https://princ09.github.io/observability-metrics-alerting/ (simulated traffic; inject errors or slowness and watch alerts fire)

```bash
npm test
npm start   # GET /metrics, scrapeable by a real Prometheus
```

## Honest limits
This is a teaching implementation, not Prometheus or Grafana. No PromQL parser, no persistence, no label cardinality limits, no Alertmanager routing. The browser demo generates fake traffic.
