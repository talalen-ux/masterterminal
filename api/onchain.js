// Server-side fetch of free, keyless Bitcoin holder-cohort data, so the browser is not subject
// to the providers' CORS rules. Read-only, fixed metric allow-list, cached at the edge.
//   GET /api/onchain          -> { source, asOf, series: { key: [[date, value], ...] }, notes, errors }
//   GET /api/onchain?probe=1  -> upstream status report (for verifying the providers)
// Nothing is synthesized: a metric a provider does not return is simply absent.

const CORECHARTS = 'https://corecharts.com/api/v1';
const BGEOMETRICS = 'https://bitcoin-data.com/v1';
const HODL_KEYS = ['hodl_lt_1d_share', 'hodl_1d_1w_share', 'hodl_1w_1m_share', 'hodl_1m_3m_share', 'hodl_3m_6m_share', 'hodl_6m_1y_share',
  'hodl_1y_2y_share', 'hodl_2y_3y_share', 'hodl_3y_5y_share', 'hodl_5y_7y_share', 'hodl_7y_10y_share', 'hodl_ge_10y_share'];
const COHORT_KEYS = ['lth_supply_btc_soft', 'sth_supply_btc_soft', 'supply_share_ge_1y_pct', 'supply_share_ge_5y_pct', 'supply_in_profit_btc', 'supply_in_loss_btc',
  'sopr_usd_all', 'sopr_usd_sth', 'sopr_usd_lth', 'btc_price_usd'];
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
    for (const e of r.body.errors || []) errors.push(`CoreCharts: ${typeof e === 'string' ? e : JSON.stringify(e).slice(0, 120)}`);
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
        hodlKeys: keys.filter((k) => /hodl/.test(k)), cohortKeys: keys.filter((k) => /lth|sth|supply_share|supply_in|sopr/.test(k)).slice(0, 60) };
      const raw = async (keys) => {
        const r = await getJson(`${CORECHARTS}/metrics/series-daily/batch`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ metric_keys: keys, resolution: '1d', include_kpi: false }) }).catch((e) => ({ status: 0, sample: String(e.message || e) }));
        const body = r.body || {};
        const shape = (v) => (Array.isArray(v) ? { array: v.length, first: String(JSON.stringify(v[0])).slice(0, 300), last: String(JSON.stringify(v.at(-1))).slice(0, 300) } : v && typeof v === 'object' ? { objectKeys: Object.keys(v).slice(0, 20), sample: String(JSON.stringify(v)).slice(0, 400) } : v);
        return { status: r.status, topKeys: Object.keys(body), series: Object.fromEntries(Object.entries(body.series || {}).map(([k, v]) => [k, shape(v)])), errors: String(JSON.stringify(body.errors ?? null)).slice(0, 300), meta: String(JSON.stringify(body.meta ?? null)).slice(0, 300), sample: r.body ? undefined : r.sample };
      };
      report.rawSimple = await raw(['supply_share_ge_1y_pct', 'lth_supply_btc_soft']);
      report.rawHodl = await raw(['hodl_waves']);
      report.rawTop = await raw(['addr_top100_wealth_share', 'hodl_waves_econ_abs']);
      report.metaEntries = Object.fromEntries(['hodl_waves', 'supply_share_ge_2y_pct', 'addr_top100_wealth_share', 'addr_top1_wealth_share', 'lth_supply_btc_soft'].map((k) => [k, meta.body?.metrics?.[k]]));
      for (const path of ['long-term-hodler-supply-btc', 'short-term-hodler-supply-btc', 'lth-supply', 'sth-supply']) {
        const r = await getJson(`${BGEOMETRICS}/${path}/last`).catch((e) => ({ status: 0, sample: String(e.message || e) }));
        report[`bgeometrics:${path}`] = { status: r.status, acao: r.acao, sample: r.sample };
      }
      res.setHeader('cache-control', 'no-store');
      res.statusCode = 200;
      return res.end(JSON.stringify(report, null, 1));
    }
    let { series, errors } = await corecharts([...HODL_KEYS, ...COHORT_KEYS]);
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
      notes: ['Age bands track when coins last moved on-chain, not who owns them.', 'Long/short-term holder split uses the provider\'s ~155-day definition (soft transition).', 'Providers may revise history.'],
    }));
  } catch (err) {
    res.setHeader('cache-control', 'no-store');
    res.statusCode = 500;
    return res.end(JSON.stringify({ status: 'unavailable', reason: String(err && err.message || err) }));
  }
};
module.exports.normalize = normalize;
module.exports.bgeoSeries = bgeoSeries;
