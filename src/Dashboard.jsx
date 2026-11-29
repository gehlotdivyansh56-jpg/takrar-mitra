import React, { useMemo, useState } from 'react';
import {
  Download, TrendingUp, TrendingDown, Minus, AlertTriangle, Inbox, Timer,
  CheckCircle2, ShieldAlert, ArrowUpCircle, BarChart3, Table2, Lightbulb, UserRound
} from 'lucide-react';
import { DASH_STRINGS, fill } from './data/dashboardStrings.js';
import {
  SAMPLE_RECORDS, ISSUES, WARD_COUNT, SLA_DAYS, computeDashboard, filteredRecords, toCsv
} from './data/dashboardData.js';

// Chart colours were checked with the dataviz palette validator (dark surface).
// Series 1 and 3 of the validated categorical set; status colours stay reserved for status.
const C = {
  filed: '#338ced',
  resolved: '#00a888',
  bar: '#338ced',
  lang: '#9887ef',
  late: '#f87171',
  grid: 'rgba(148,163,184,0.14)',
  axis: '#94a3b8'
};

const ISSUE_STR = {
  pothole: 'issPothole', garbage: 'issGarbage', streetlight: 'issLight', water_leak: 'issWater', other: 'issOther'
};
const LANG_STR = { mr: 'lnMr', hi: 'lnHi', ta: 'lnTa', te: 'lnTe', bn: 'lnBn', en: 'lnEn' };
const DEPT_STR = {
  'Municipal Road Maintenance Cell': 'deptRoad',
  'Solid Waste Management Dept': 'deptWaste',
  'Street Lighting & Electrical Dept': 'deptLight',
  'Water Supply & Drainage Dept': 'deptWater',
  'Ward Grievance Cell': 'deptWard'
};

// Heat ramp for ward tiles: one hue, light text stays readable on every step
function heat(t) {
  const from = [30, 41, 59];   // slate-800
  const to = [91, 75, 219];    // deep violet-blue
  const m = from.map((v, i) => Math.round(v + (to[i] - v) * t));
  return `rgb(${m[0]},${m[1]},${m[2]})`;
}

const nf = (n, code) => new Intl.NumberFormat(code).format(n);

function Panel({ title, right, children, className = '' }) {
  return (
    <section className={`rounded-2xl border border-slate-800 bg-slate-900/80 p-4 md:p-5 ${className}`}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-extrabold text-slate-100">{title}</h3>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

function Toggle({ value, onChange, options }) {
  return (
    <div className="inline-flex rounded-lg border border-slate-700 p-0.5 bg-slate-950/60">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition ${
            value === o.id ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function StatusBadge({ kind, label }) {
  const map = {
    open: ['text-amber-300 bg-amber-500/10 border-amber-500/30', <Timer key="i" className="w-3 h-3" />],
    escalated: ['text-red-300 bg-red-500/10 border-red-500/30', <ArrowUpCircle key="i" className="w-3 h-3" />],
    resolved: ['text-emerald-300 bg-emerald-500/10 border-emerald-500/30', <CheckCircle2 key="i" className="w-3 h-3" />]
  };
  const [cls, icon] = map[kind] || map.open;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${cls}`}>
      {icon}
      {label}
    </span>
  );
}

function Kpi({ icon, label, value, unit, note, tone = 'text-slate-100' }) {
  return (
    <div className="p-4 md:p-5 min-w-0">
      <div className="flex items-center gap-2 text-slate-400 text-[11px] font-bold">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className={`mt-2 text-3xl font-black tabular-nums leading-none ${tone}`}>
        {value}
        {unit && <span className="text-sm font-bold text-slate-400 ml-1">{unit}</span>}
      </div>
      {note && <div className="mt-2 text-[11px] text-slate-400 leading-snug">{note}</div>}
    </div>
  );
}

function TrendChart({ data, t, code, view }) {
  const [hover, setHover] = useState(null);
  const W = 640, H = 230, L = 36, R = 26, T = 14, B = 28;
  const max = Math.max(4, ...data.flatMap((d) => [d.filed, d.resolved]));
  const niceMax = Math.ceil(max / 4) * 4;
  const x = (i) => L + (data.length === 1 ? 0 : (i * (W - L - R)) / (data.length - 1));
  const y = (v) => T + (1 - v / niceMax) * (H - T - B);
  const path = (key) => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(' ');
  const labelFor = (d) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - d.from);
    return dt.toLocaleDateString(code, { day: 'numeric', month: 'short' });
  };

  if (view === 'table') {
    return (
      <div className="overflow-x-auto max-h-64">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-slate-400 text-left">
              <th className="py-1.5 pr-3 font-bold">{t.dashPeriod}</th>
              <th className="py-1.5 pr-3 font-bold text-right">{t.dashFiled}</th>
              <th className="py-1.5 font-bold text-right">{t.dashResolved}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) => (
              <tr key={i} className="border-t border-slate-800 text-slate-200 tabular-nums">
                <td className="py-1.5 pr-3">{labelFor(d)}</td>
                <td className="py-1.5 pr-3 text-right">{nf(d.filed, code)}</td>
                <td className="py-1.5 text-right">{nf(d.resolved, code)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(niceMax * f));
  const hd = hover !== null ? data[hover] : null;
  const step = Math.ceil(data.length / 6);

  return (
    <div>
      <div className="flex items-center gap-4 mb-2 text-[11px] font-bold text-slate-300">
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 rounded" style={{ background: C.filed, height: 3 }} />{t.dashFiled}</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 rounded" style={{ background: C.resolved, height: 3 }} />{t.dashResolved}</span>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={t.dashTrend}>
          {ticks.map((tk) => (
            <g key={tk}>
              <line x1={L} x2={W - R} y1={y(tk)} y2={y(tk)} stroke={C.grid} />
              <text x={L - 6} y={y(tk) + 3.5} textAnchor="end" fontSize="10" fill={C.axis}>{tk}</text>
            </g>
          ))}
          {data.map((d, i) => (i % step === 0 || i === data.length - 1) && (
            <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill={C.axis}>{labelFor(d)}</text>
          ))}
          <path d={path('filed')} fill="none" stroke={C.filed} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          <path d={path('resolved')} fill="none" stroke={C.resolved} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {hd && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke={C.axis} strokeDasharray="3 3" />
              <circle cx={x(hover)} cy={y(hd.filed)} r="4" fill={C.filed} stroke="#0f172a" strokeWidth="2" />
              <circle cx={x(hover)} cy={y(hd.resolved)} r="4" fill={C.resolved} stroke="#0f172a" strokeWidth="2" />
            </g>
          )}
          {data.map((d, i) => (
            <rect
              key={i}
              x={x(i) - (W - L - R) / (data.length * 2)}
              width={(W - L - R) / data.length}
              y={T}
              height={H - T - B}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
              onMouseMove={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onTouchStart={() => setHover(i)}
            />
          ))}
        </svg>
        {hd && (
          <div
            className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-950/95 px-2.5 py-1.5 text-[11px] text-slate-100 shadow-lg whitespace-nowrap"
            style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%` }}
          >
            <div className="font-bold">{labelFor(hd)}</div>
            <div className="text-slate-300">{fill(t.tipFiledResolved, { f: hd.filed, r: hd.resolved })}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function BarList({ rows, color, code, max }) {
  const top = Math.max(1, max ?? Math.max(...rows.map((r) => r.count)));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,7.5rem)_1fr_2.5rem] items-center gap-3 text-xs">
          <span className="text-slate-300 font-semibold truncate">{r.label}</span>
          <span className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
            <span className="block h-full rounded-full" style={{ width: `${(r.count / top) * 100}%`, background: color }} />
          </span>
          <span className="text-right text-slate-100 font-bold tabular-nums">{nf(r.count, code)}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard({ strings, lang, langCode, userComplaints = [], onOpenTracking, onFileNew }) {
  const t = DASH_STRINGS[lang] || DASH_STRINGS.en;
  const code = langCode || 'en-IN';
  const [period, setPeriod] = useState(30);
  const [ward, setWard] = useState(null);
  const [issue, setIssue] = useState(null);
  const [trendView, setTrendView] = useState('chart');

  const filters = useMemo(() => ({ period, ward, issue }), [period, ward, issue]);
  const d = useMemo(() => computeDashboard(SAMPLE_RECORDS, filters), [filters]);

  const issueLabel = (k) => t[ISSUE_STR[k]];
  const deptLabel = (k) => strings[DEPT_STR[k]] || k;
  const wardLabel = (n) => fill(t.wardName, { n });

  const insightText = (i) => {
    const vars = { n: i.n, c: i.c, p: i.p, x: i.x, d: i.dept ? deptLabel(i.dept) : '' };
    return fill(t[i.id], vars);
  };

  const exportCsv = () => {
    try {
      const blob = new Blob([toCsv(filteredRecords(SAMPLE_RECORDS, filters))], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `takrar-mitra-city-${period}d.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { /* download blocked */ }
  };

  const k = d.kpi;
  const change = d.changePct;
  const ChangeIcon = change === null || Math.abs(change) < 3 ? Minus : change > 0 ? TrendingUp : TrendingDown;

  const mine = {
    filed: userComplaints.filter((c) => c.status === 'Filed').length,
    escalated: userComplaints.filter((c) => c.status === 'Escalated').length,
    resolved: userComplaints.filter((c) => c.status === 'Resolved').length
  };
  const statusKind = (s) => (s === 'Resolved' ? 'resolved' : s === 'Escalated' ? 'escalated' : 'open');
  const statusText = (s) => (s === 'Resolved' ? strings.statusResolved : s === 'Escalated' ? strings.statusEscalated : strings.statusFiled);

  const selectCls =
    'bg-slate-950/70 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-400';

  return (
    <div className="space-y-4 pb-10" data-testid="city-dashboard">
      {/* Title + filters */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl md:text-2xl font-black text-white tracking-tight">{t.dashTitle}</h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
              {t.dashSample}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl leading-relaxed">{t.dashSub}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-700 p-0.5 bg-slate-950/60" role="group" aria-label={t.dashPeriod}>
            {[7, 30, 90].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                aria-pressed={period === p}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition ${
                  period === p ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {fill(t.dashDays, { n: nf(p, code) })}
              </button>
            ))}
          </div>
          <select
            aria-label={t.dashWard}
            value={ward ?? ''}
            onChange={(e) => setWard(e.target.value ? Number(e.target.value) : null)}
            className={selectCls}
          >
            <option value="">{t.dashWard}: {t.dashAll}</option>
            {Array.from({ length: WARD_COUNT }, (_, i) => (
              <option key={i} value={i + 1}>{wardLabel(i + 1)}</option>
            ))}
          </select>
          <select
            aria-label={t.dashIssue}
            value={issue ?? ''}
            onChange={(e) => setIssue(e.target.value || null)}
            className={selectCls}
          >
            <option value="">{t.dashIssue}: {t.dashAll}</option>
            {ISSUES.map((i) => <option key={i} value={i}>{issueLabel(i)}</option>)}
          </select>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold"
          >
            <Download className="w-3.5 h-3.5" />
            {t.dashExport}
          </button>
        </div>
      </div>

      {/* KPI strip: one panel, divided, so the numbers read as one summary */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-slate-800 divide-x divide-y xl:divide-y-0">
        <Kpi icon={<Inbox className="w-3.5 h-3.5" />} label={t.kpiTotal} value={nf(k.total, code)}
          note={change === null ? null : (
            <span className="inline-flex items-center gap-1">
              <ChangeIcon className="w-3 h-3" />
              {change > 0 ? '+' : ''}{nf(change, code)}% {t.vsPrev}
            </span>
          )} />
        <Kpi icon={<Timer className="w-3.5 h-3.5 text-amber-400" />} label={t.kpiOpen} value={nf(k.open, code)} tone="text-amber-300"
          note={`${nf(k.pastDeadline, code)} / ${nf(SLA_DAYS, code)} ${t.dashDaysUnit}+`} />
        <Kpi icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />} label={t.kpiRate} value={nf(k.resolvedPct, code)} unit="%" tone="text-emerald-300"
          note={nf(k.resolved, code)} />
        <Kpi icon={<Timer className="w-3.5 h-3.5" />} label={t.kpiAvg} value={nf(k.avgDays, code)} unit={t.dashDaysUnit} />
        <Kpi icon={<ShieldAlert className="w-3.5 h-3.5" />} label={t.kpiSla} value={nf(k.onTimePct, code)} unit="%"
          tone={k.onTimePct >= 80 ? 'text-emerald-300' : k.onTimePct >= 60 ? 'text-amber-300' : 'text-red-300'} />
        <Kpi icon={<ArrowUpCircle className="w-3.5 h-3.5 text-red-400" />} label={t.kpiEsc} value={nf(k.escalated, code)} tone="text-red-300" />
      </section>

      {d.empty ? (
        <Panel><p className="text-sm text-slate-300">{t.insNone}</p></Panel>
      ) : (
        <>
          {/* Hero row: ward heat map beside the trend */}
          <div className="grid lg:grid-cols-5 gap-4">
            <Panel title={t.dashWardMap} className="lg:col-span-2">
              <div className="grid grid-cols-4 gap-2" role="group" aria-label={t.dashWardMap}>
                {d.wards.map((w) => {
                  const selected = ward === w.ward;
                  return (
                    <button
                      key={w.ward}
                      type="button"
                      onClick={() => setWard(selected ? null : w.ward)}
                      aria-pressed={selected}
                      title={`${wardLabel(w.ward)}: ${w.open}`}
                      className={`rounded-xl p-2 text-left transition focus:outline-none focus:ring-2 focus:ring-indigo-300 ${
                        selected ? 'ring-2 ring-white' : 'hover:brightness-125'
                      }`}
                      style={{ background: heat(w.open / d.maxWardOpen) }}
                    >
                      <div className="text-[10px] font-semibold text-slate-200 truncate">{wardLabel(w.ward)}</div>
                      <div className="text-xl font-black text-white tabular-nums leading-tight">{nf(w.open, code)}</div>
                      <div className="h-3 mt-0.5">
                        {w.late > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-red-200">
                            <AlertTriangle className="w-2.5 h-2.5" />{nf(w.late, code)}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 mt-3 leading-snug">{t.dashWardHint}</p>
            </Panel>

            <Panel
              title={t.dashTrend}
              className="lg:col-span-3"
              right={
                <Toggle
                  value={trendView}
                  onChange={setTrendView}
                  options={[
                    { id: 'chart', label: t.viewChart, icon: <BarChart3 className="w-3 h-3" /> },
                    { id: 'table', label: t.viewTable, icon: <Table2 className="w-3 h-3" /> }
                  ]}
                />
              }
            >
              <TrendChart data={d.trend} t={t} code={code} view={trendView} />
            </Panel>
          </div>

          {/* Insights + aging + issues */}
          <div className="grid lg:grid-cols-3 gap-4">
            <Panel title={t.dashInsights}>
              <ul className="space-y-3">
                {d.insights.map((i) => (
                  <li key={i.id} className="flex gap-2.5 text-xs text-slate-200 leading-relaxed">
                    <Lightbulb className="w-4 h-4 text-indigo-300 shrink-0 mt-0.5" />
                    <span>{insightText(i)}</span>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title={t.dashAging}>
              <div className="flex items-end gap-3 h-36">
                {d.aging.map((a) => {
                  const top = Math.max(1, ...d.aging.map((x) => x.count));
                  return (
                    <div key={a.key} className="flex-1 flex flex-col items-center justify-end h-full">
                      <span className="text-xs font-bold text-slate-100 tabular-nums mb-1">{nf(a.count, code)}</span>
                      <span
                        className="w-full rounded-t-md"
                        style={{ height: `${Math.max(4, (a.count / top) * 100)}%`, background: a.late ? C.late : C.bar }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-3 mt-1.5 border-t border-slate-800 pt-1.5">
                {d.aging.map((a) => (
                  <span key={a.key} className="flex-1 text-center text-[11px] text-slate-400 font-semibold">{a.label}</span>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 mt-2 text-center">{t.dashDaysUnit}</p>
            </Panel>

            <Panel title={t.dashByIssue}>
              <BarList
                code={code}
                color={C.bar}
                rows={d.byIssue.map((r) => ({ ...r, label: issueLabel(r.key) })).sort((a, b) => b.count - a.count)}
              />
            </Panel>
          </div>

          {/* Department table + languages */}
          <div className="grid lg:grid-cols-3 gap-4">
            <Panel title={t.dashDept} className="lg:col-span-2">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-400 text-left">
                      <th className="py-1.5 pr-3 font-bold">{t.colDept}</th>
                      <th className="py-1.5 px-2 font-bold text-right">{t.colOpen}</th>
                      <th className="py-1.5 px-2 font-bold text-right">{t.colAvg}</th>
                      <th className="py-1.5 pl-3 font-bold">{t.colSla}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.departments.map((x) => (
                      <tr key={x.dept} className="border-t border-slate-800 text-slate-200">
                        <td className="py-2 pr-3 font-semibold">{deptLabel(x.dept)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{nf(x.open, code)}</td>
                        <td className="py-2 px-2 text-right tabular-nums">{x.hasAvg ? nf(x.avgDays, code) : '–'}</td>
                        <td className="py-2 pl-3 min-w-[120px]">
                          <div className="flex items-center gap-2">
                            <span className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                              <span
                                className="block h-full rounded-full"
                                style={{ width: `${x.onTimePct}%`, background: x.onTimePct >= 80 ? '#34d399' : x.onTimePct >= 60 ? '#fbbf24' : C.late }}
                              />
                            </span>
                            <span className="w-9 text-right font-bold tabular-nums">{nf(x.onTimePct, code)}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel title={t.dashLang}>
              <BarList
                code={code}
                color={C.lang}
                rows={d.langs.map((r) => ({ ...r, label: t[LANG_STR[r.key]] }))}
              />
            </Panel>
          </div>

          {/* Watchlist */}
          <Panel title={t.dashWatch}>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 text-left">
                    <th className="py-1.5 pr-3 font-bold">{t.colRef}</th>
                    <th className="py-1.5 pr-3 font-bold">{t.colWard}</th>
                    <th className="py-1.5 pr-3 font-bold">{t.colIssue}</th>
                    <th className="py-1.5 pr-3 font-bold">{t.colDept}</th>
                    <th className="py-1.5 pr-3 font-bold text-right">{t.colAge}</th>
                    <th className="py-1.5 font-bold" />
                  </tr>
                </thead>
                <tbody>
                  {d.watch.map((r) => (
                    <tr key={r.id} className="border-t border-slate-800 text-slate-200">
                      <td className="py-2 pr-3 font-mono text-[11px] text-slate-300">{r.id}</td>
                      <td className="py-2 pr-3">{wardLabel(r.ward)}</td>
                      <td className="py-2 pr-3">{issueLabel(r.issue)}</td>
                      <td className="py-2 pr-3 hidden md:table-cell">{deptLabel(r.dept)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums font-bold">{nf(r.daysAgo, code)} {t.dashDaysUnit}</td>
                      <td className="py-2"><StatusBadge kind={r.status === 'escalated' ? 'escalated' : 'open'} label={r.status === 'escalated' ? strings.statusEscalated : t.statusOpen} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      {/* The citizen's own reports tie the dashboard back to the app */}
      <Panel
        title={t.dashYours}
        right={<UserRound className="w-4 h-4 text-slate-500" />}
      >
        {userComplaints.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-300">{t.dashYoursEmpty}</p>
            {onFileNew && (
              <button type="button" onClick={onFileNew} className="px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold">
                {strings.tabVoice}
              </button>
            )}
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap gap-2 mb-3">
              <StatusBadge kind="open" label={`${strings.statusFiled}: ${nf(mine.filed, code)}`} />
              <StatusBadge kind="escalated" label={`${strings.statusEscalated}: ${nf(mine.escalated, code)}`} />
              <StatusBadge kind="resolved" label={`${strings.statusResolved}: ${nf(mine.resolved, code)}`} />
            </div>
            <ul className="divide-y divide-slate-800">
              {userComplaints.slice(0, 5).map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={onOpenTracking}
                    className="w-full flex items-center justify-between gap-3 py-2 text-left hover:bg-slate-800/40 rounded-lg px-2"
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-slate-100 truncate">{c.issue}</span>
                      <span className="block text-[11px] font-mono text-slate-400">{c.id}</span>
                    </span>
                    <StatusBadge kind={statusKind(c.status)} label={statusText(c.status)} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>
    </div>
  );
}
