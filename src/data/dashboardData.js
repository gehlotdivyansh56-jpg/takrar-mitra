// Sample city data and analytics for the City Dashboard.
// The data is generated from a fixed seed, so it looks the same on every run.
// Nothing here calls a server: the dashboard works offline.

export const ISSUES = ['pothole', 'garbage', 'streetlight', 'water_leak', 'other'];
export const WARD_COUNT = 12;
export const SLA_DAYS = 7;
export const HISTORY_DAYS = 180;

export const DEPT_FOR_ISSUE = {
  pothole: 'Municipal Road Maintenance Cell',
  garbage: 'Solid Waste Management Dept',
  streetlight: 'Street Lighting & Electrical Dept',
  water_leak: 'Water Supply & Drainage Dept',
  other: 'Ward Grievance Cell'
};
export const DEPT_ORDER = Object.values(DEPT_FOR_ISSUE);

const LANG_WEIGHTS = [['hi', 30], ['mr', 22], ['en', 18], ['ta', 12], ['te', 9], ['bn', 9]];
const ISSUE_WEIGHTS = [['pothole', 28], ['garbage', 30], ['streetlight', 17], ['water_leak', 17], ['other', 8]];
// Average days each department needs to close a complaint
const DEPT_MEAN_DAYS = {
  'Municipal Road Maintenance Cell': 9,
  'Solid Waste Management Dept': 3,
  'Street Lighting & Electrical Dept': 5,
  'Water Supply & Drainage Dept': 6,
  'Ward Grievance Cell': 8
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rand, table) {
  const total = table.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [k, w] of table) {
    r -= w;
    if (r <= 0) return k;
  }
  return table[table.length - 1][0];
}

/**
 * One record: { id, ward, issue, dept, lang, daysAgo, status: 'open'|'escalated'|'resolved', resolvedIn }
 * daysAgo = days since it was filed. resolvedIn = days it took to close (resolved only).
 */
export function buildSampleRecords(count = 420, seed = 20261130) {
  const rand = mulberry32(seed);
  // Some wards have worse infrastructure than others, so the heat tiles have a story.
  const wardWeight = Array.from({ length: WARD_COUNT }, (_, i) => [i + 1, [9, 6, 12, 5, 8, 14, 4, 7, 11, 5, 10, 6][i]]);
  const records = [];
  for (let i = 0; i < count; i++) {
    const ward = pick(rand, wardWeight);
    let issue = pick(rand, ISSUE_WEIGHTS);
    // Ward 6 has a garbage problem, ward 3 and 9 have bad roads
    if (ward === 6 && rand() < 0.35) issue = 'garbage';
    if ((ward === 3 || ward === 9) && rand() < 0.3) issue = 'pothole';
    const dept = DEPT_FOR_ISSUE[issue];
    const daysAgo = Math.min(HISTORY_DAYS - 1, Math.floor(-Math.log(1 - rand() * 0.93) * 120));
    const mean = DEPT_MEAN_DAYS[dept];
    const need = Math.max(1, Math.round(mean * (0.35 + rand() * 1.5)));
    const closeChance = daysAgo >= need ? (ward === 6 || ward === 3 ? 0.62 : 0.84) : 0;
    let status = 'open';
    let resolvedIn = null;
    if (rand() < closeChance) {
      status = 'resolved';
      resolvedIn = Math.min(need, daysAgo);
    } else if (daysAgo > SLA_DAYS && rand() < 0.4) {
      status = 'escalated';
    }
    records.push({
      id: `CMP-${String(100000 + i * 37)}`,
      ward,
      issue,
      dept,
      lang: pick(rand, LANG_WEIGHTS),
      daysAgo,
      status,
      resolvedIn
    });
  }
  return records;
}

export const SAMPLE_RECORDS = buildSampleRecords();

const isOpen = (r) => r.status !== 'resolved';
const avg = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0);
const round1 = (n) => Math.round(n * 10) / 10;

function within(records, from, to) {
  return records.filter((r) => r.daysAgo >= from && r.daysAgo < to);
}

function applyFilters(records, { ward, issue }) {
  return records.filter((r) => (!ward || r.ward === ward) && (!issue || r.issue === issue));
}

function kpisFor(rows) {
  const total = rows.length;
  const open = rows.filter(isOpen);
  const resolved = rows.filter((r) => r.status === 'resolved');
  const late = rows.filter((r) => (isOpen(r) ? r.daysAgo > SLA_DAYS : r.resolvedIn > SLA_DAYS));
  return {
    total,
    open: open.length,
    escalated: rows.filter((r) => r.status === 'escalated').length,
    resolved: resolved.length,
    resolvedPct: total ? Math.round((resolved.length / total) * 100) : 0,
    avgDays: round1(avg(resolved.map((r) => r.resolvedIn))),
    onTimePct: total ? Math.round(((total - late.length) / total) * 100) : 0,
    pastDeadline: open.filter((r) => r.daysAgo > SLA_DAYS).length
  };
}

function trendFor(rows, period) {
  const size = period <= 7 ? 1 : Math.ceil(period / 10);
  const buckets = Math.ceil(period / size);
  const out = [];
  for (let b = buckets - 1; b >= 0; b--) {
    const from = b * size;
    const to = Math.min(period, from + size);
    const filed = rows.filter((r) => r.daysAgo >= from && r.daysAgo < to).length;
    const resolved = rows.filter(
      (r) => r.status === 'resolved' && r.daysAgo - r.resolvedIn >= from && r.daysAgo - r.resolvedIn < to
    ).length;
    out.push({ from, to, daysAgo: from, filed, resolved });
  }
  return out;
}

/**
 * All numbers the dashboard shows, for one set of filters.
 * filters: { period: 7|30|90, ward: number|null, issue: string|null }
 */
export function computeDashboard(records, filters) {
  const period = filters.period || 30;
  const scoped = applyFilters(records, filters);
  const current = within(scoped, 0, period);
  const previous = within(scoped, period, period * 2);

  const kpi = kpisFor(current);
  const prevKpi = kpisFor(previous);
  const changePct = prevKpi.total ? Math.round(((kpi.total - prevKpi.total) / prevKpi.total) * 100) : null;

  // Ward tiles ignore the ward filter so the whole city stays visible
  const cityScope = applyFilters(within(records, 0, period), { ward: null, issue: filters.issue });
  const wards = Array.from({ length: WARD_COUNT }, (_, i) => {
    const rows = cityScope.filter((r) => r.ward === i + 1);
    return { ward: i + 1, total: rows.length, open: rows.filter(isOpen).length, late: rows.filter((r) => isOpen(r) && r.daysAgo > SLA_DAYS).length };
  });

  const byIssue = ISSUES.map((k) => ({ key: k, count: current.filter((r) => r.issue === k).length }));

  const open = current.filter(isOpen);
  const aging = [
    { key: 'a1', label: '0–3', count: open.filter((r) => r.daysAgo <= 3).length, late: false },
    { key: 'a2', label: '4–7', count: open.filter((r) => r.daysAgo > 3 && r.daysAgo <= 7).length, late: false },
    { key: 'a3', label: '8–14', count: open.filter((r) => r.daysAgo > 7 && r.daysAgo <= 14).length, late: true },
    { key: 'a4', label: '15+', count: open.filter((r) => r.daysAgo > 14).length, late: true }
  ];

  const departments = DEPT_ORDER.map((dept) => {
    const rows = current.filter((r) => r.dept === dept);
    const done = rows.filter((r) => r.status === 'resolved');
    const late = rows.filter((r) => (isOpen(r) ? r.daysAgo > SLA_DAYS : r.resolvedIn > SLA_DAYS));
    return {
      dept,
      total: rows.length,
      open: rows.filter(isOpen).length,
      pastDeadline: rows.filter((r) => isOpen(r) && r.daysAgo > SLA_DAYS).length,
      avgDays: round1(avg(done.map((r) => r.resolvedIn))),
      hasAvg: done.length > 0,
      onTimePct: rows.length ? Math.round(((rows.length - late.length) / rows.length) * 100) : 0
    };
  });

  const langs = LANG_WEIGHTS.map(([k]) => ({ key: k, count: current.filter((r) => r.lang === k).length }))
    .sort((a, b) => b.count - a.count);

  const watch = open.slice().sort((a, b) => b.daysAgo - a.daysAgo).slice(0, 8);

  // Facts the dashboard can state without any AI: the computed insights
  const insights = [];
  const hotWard = wards.slice().sort((a, b) => b.open - a.open)[0];
  if (!filters.ward && hotWard && hotWard.open > 0) insights.push({ id: 'insHot', n: hotWard.ward, c: hotWard.open });
  if (kpi.pastDeadline > 0) {
    const worst = departments.slice().sort((a, b) => b.pastDeadline - a.pastDeadline)[0];
    insights.push({ id: 'insSla', c: kpi.pastDeadline, dept: worst.dept });
  }
  const timed = departments.filter((d) => d.hasAvg);
  if (timed.length > 1) {
    const sorted = timed.slice().sort((a, b) => a.avgDays - b.avgDays);
    insights.push({ id: 'insFast', dept: sorted[0].dept, x: sorted[0].avgDays });
    insights.push({ id: 'insSlow', dept: sorted[sorted.length - 1].dept, x: sorted[sorted.length - 1].avgDays });
  }
  if (changePct !== null) {
    if (changePct >= 3) insights.push({ id: 'insUp', p: changePct });
    else if (changePct <= -3) insights.push({ id: 'insDown', p: Math.abs(changePct) });
    else insights.push({ id: 'insFlat' });
  }

  return {
    period,
    kpi,
    changePct,
    wards,
    maxWardOpen: Math.max(1, ...wards.map((w) => w.open)),
    byIssue,
    aging,
    departments,
    langs,
    watch,
    trend: trendFor(scoped, period),
    insights,
    empty: current.length === 0
  };
}

/** Rows ready for the CSV download. Header and values are language neutral on purpose. */
export function toCsv(records) {
  const head = ['id', 'ward', 'issue', 'department', 'language', 'days_since_filed', 'status', 'days_to_resolve'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = records.map((r) =>
    [r.id, r.ward, r.issue, r.dept, r.lang, r.daysAgo, r.status, r.resolvedIn ?? ''].map(esc).join(',')
  );
  return [head.join(','), ...lines].join('\n');
}

export function filteredRecords(records, filters) {
  return within(applyFilters(records, filters), 0, filters.period || 30);
}
