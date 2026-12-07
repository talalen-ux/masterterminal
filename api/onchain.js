// Server-side fetch of free, keyless Bitcoin holder-cohort data, so the browser is not subject
// to the providers' CORS rules. Read-only, fixed metric allow-list, cached at the edge.
//   GET /api/onchain          -> { source, asOf, series: { key: [[date, value], ...] }, notes, errors }
//   GET /api/onchain?probe=1  -> upstream status report (for verifying the providers)
// Nothing is synthesized: a metric a provider does not return is simply absent.

const CORECHARTS = 'https://corecharts.com/api/v1';
const BGEOMETRICS = 'https://bitcoin-data.com/v1';
const KEYS = ['supply_share_ge_1y_pct', 'supply_share_ge_2y_pct', 'supply_share_ge_3y_pct', 'supply_share_ge_5y_pct', 'supply_share_ge_10y_pct',
  'lth_supply_btc_soft', 'sth_supply_btc_soft', 'supply_in_profit_btc', 'supply_in_loss_btc', 'sopr_usd_all', 'sopr_usd_sth', 'sopr_usd_lth',
  'addr_top10_wealth_share', 'addr_top100_wealth_share', 'addr_top1k_wealth_share', 'revived_ge_1y_sats', 'revived_ge_2y_sats', 'revived_ge_5y_sats', 'liveliness'];
const KEEP_DAYS = 1500;
const UA = { 'user-agent': 'master-terminal-research/1.0', accept: 'application/json' };

async function getJson(url, init = {}) {
  const response = await fetch(url, { ...init, headers: { ...UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(12000) });
  const text = await response.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { ok: response.ok && body !== null, status: response.status, body, sample: text.slice(0, 240), acao: response.headers.get('access-control-allow-origin') };
}

/** [[date, value], ...] -> cleaned, ascending, last KEEP_DAYS rows. */
function normalize(rows) {
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(row) || row.length < 2 || row[1] === null) continue;
    const date = String(row[0]).slice(0, 10), value = Number(row[1]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(value)) out.push([date, value]);
  }
  out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return out.slice(-KEEP_DAYS);
}

async function corecharts(keys) {
  const series = {}, errors = [];
  for (let i = 0; i < keys.length; i += 24) {
    const r = await getJson(`${CORECHARTS}/metrics/series-daily/batch`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ metric_keys: keys.slice(i, i + 24), resolution: '1d', include_kpi: false }),
    });
    if (!r.ok) { errors.push(`CoreCharts HTTP ${r.status}`); continue; }
    for (const [key, rows] of Object.entries(r.body.series || {})) { const s = normalize(rows); if (s.length) series[key] = s; }
    // `errors` is an object keyed by metric (empty when all succeed); tolerate an array too.
    const errs = r.body.errors;
    for (const [k, v] of Array.isArray(errs) ? errs.entries() : Object.entries(errs || {})) errors.push(`CoreCharts ${k}: ${String(typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 120)}`);
  }
  return { series, errors };
}

/** BGeometrics rows are objects with a date field "d" and one value field whose name varies by metric. */
function bgeoSeries(body) {
  const rows = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [];
  const out = [];
  for (const o of rows) {
    if (!o || typeof o !== 'object') continue;
    const date = o.d ?? o.date ?? o.day;
    const key = Object.keys(o).find((k) => !/^(d|date|day|unixTs|unix_ts|timestamp|time|delayed|message)$/.test(k) && Number.isFinite(Number(o[k])));
    if (date && key) out.push([String(date).slice(0, 10), Number(o[key])]);
  }
  return normalize(out);
}

async function bgeometricsFallback() {
  const series = {}, errors = [];
  const start = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString().slice(0, 10), end = new Date().toISOString().slice(0, 10);
  for (const [key, path] of [['lth_supply_btc_soft', 'long-term-hodler-supply-btc'], ['sth_supply_btc_soft', 'short-term-hodler-supply-btc']]) {
    const r = await getJson(`${BGEOMETRICS}/${path}?startday=${start}&endday=${end}`);
    const s = r.ok ? bgeoSeries(r.body) : [];
    if (s.length > 30) series[key] = s; else errors.push(`BGeometrics ${path}: HTTP ${r.status}`);
  }
  return { series, errors };
}

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('x-robots-tag', 'noindex');
  try {
    if (url.searchParams.get('probe')) {
      const report = {};
      const meta = await getJson(`${CORECHARTS}/metrics/meta`).catch((e) => ({ error: String(e.message || e) }));
      const keys = Object.keys(meta.body?.metrics || {});
      report.corechartsMeta = { status: meta.status, acao: meta.acao, metrics: keys.length, error: meta.error, sample: keys.length ? undefined : meta.sample,
        relatedKeys: keys.filter((k) => /revived|spent|addr_|liveliness|dormancy|cdd/.test(k)).slice(0, 80) };
      const batch = await corecharts(KEYS).catch((e) => ({ errors: [String(e.message || e)], series: {} }));
      report.corechartsBatch = { errors: batch.errors, returned: Object.keys(batch.series).length, missing: KEYS.filter((k) => !batch.series[k]), last: Object.fromEntries(Object.entries(batch.series).map(([k, v]) => [k, v.at(-1)])) };
      for (const path of ['long-term-hodler-supply-btc', 'short-term-hodler-supply-btc']) {
        const r = await getJson(`${BGEOMETRICS}/${path}/last`).catch((e) => ({ status: 0, sample: String(e.message || e) }));
        report[`bgeometrics:${path}`] = { status: r.status, acao: r.acao, sample: r.sample };
      }
      res.setHeader('cache-control', 'no-store');
      res.statusCode = 200;
      return res.end(JSON.stringify(report, null, 1));
    }
    let { series, errors } = await corecharts(KEYS);
    let source = 'CoreCharts (corecharts.com), daily';
    if (!Object.keys(series).length) {
      const fb = await bgeometricsFallback();
      series = fb.series; errors = [...errors, ...fb.errors];
      source = 'BGeometrics (bitcoin-data.com), daily · long/short-term holder supply only';
    }
    if (!Object.keys(series).length) {
      res.setHeader('cache-control', 'public, s-maxage=300');
      res.statusCode = 502;
      return res.end(JSON.stringify({ status: 'unavailable', reason: 'No holder-cohort provider responded', errors }));
    }
    const asOf = Object.values(series).map((s) => s.at(-1)[0]).sort().at(-1);
    res.setHeader('cache-control', 'public, s-maxage=21600, stale-while-revalidate=86400');
    res.statusCode = 200;
    return res.end(JSON.stringify({
      status: 'ok', source, asOf, series, errors,
      notes: ['Age bands track when coins last moved on-chain, not who owns them.', 'Long/short-term holder split uses the provider\'s ~155-day definition (soft transition).', 'Top-address shares count addresses, not owners: one exchange or custodian can be many addresses, and one address can hold many customers\' coins.', 'Providers may revise history.'],
    }));
  } catch (err) {
    res.setHeader('cache-control', 'no-store');
    res.statusCode = 500;
    return res.end(JSON.stringify({ status: 'unavailable', reason: String(err && err.message || err) }));
  }
};
module.exports.normalize = normalize;
module.exports.bgeoSeries = bgeoSeries;
