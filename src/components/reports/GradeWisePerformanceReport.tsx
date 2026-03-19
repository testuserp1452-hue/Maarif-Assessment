import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  BarChart,
  Bar,
  Line,
  ComposedChart,
  ReferenceLine
} from 'recharts';

type SummaryRow = {
  gradeId: number;
  gradeName: string;
  students: number;
  assigned: number;
  completedAssigned: number;
  assessmentsTaken: number;
  avgScore: number | null;
  avgRIT: number | null;
  passRate: number | null;
  participationRate: number | null;
  completionRate: number | null;
  growth: number | null;
  scoreMin: number | null;
  scoreQ1: number | null;
  scoreMedian: number | null;
  scoreQ3: number | null;
  scoreMax: number | null;
  composite: number | null;
};

type TrendPoint = { month: string; label: string } & Record<string, number>;
type SlopeRow = { gradeId: number; BOY: number | null; MOY: number | null; EOY: number | null };

type Props = {
  summary: SummaryRow[];
  scoreTrend: TrendPoint[];
  growthTrend: TrendPoint[];
  participationTrend: TrendPoint[];
  slope: SlopeRow[];
  assignedBySubject?: {
    grades: Array<{ id: number; name: string }>;
    subjects: Array<{ id: number; name: string }>;
    rows: Array<{ gradeId: number; subjectId: number; assigned: number }>;
  } | null;
};

const COLORS = {
  blue: '#2563eb',
  green: '#10b981',
  red: '#ef4444',
  amber: '#f59e0b',
  indigo: '#6366f1',
  slate: '#64748b'
};

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

function scoreColor(avgScore: number) {
  if (avgScore >= 80) return COLORS.green;
  if (avgScore >= 65) return COLORS.amber;
  return COLORS.red;
}

function intensityBg(value: number, lo: number, hi: number) {
  const t = (clamp(value, lo, hi) - lo) / Math.max(1e-9, hi - lo);
  if (t < 0.5) {
    const a = 0.18 + t * 0.35;
    return `rgba(239, 68, 68, ${a})`;
  }
  const a = 0.18 + (t - 0.5) * 0.35;
  return `rgba(16, 185, 129, ${a})`;
}

const Card: React.FC<{ title: string; subtitle?: string; right?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  subtitle,
  right,
  children
}) => (
  <div className="rounded-xl border border-gray-200 p-4 bg-white">
    <div className="mb-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-gray-900">{title}</div>
          {subtitle ? <div className="text-xs text-gray-600 mt-0.5">{subtitle}</div> : null}
        </div>
        {right ? <div className="flex items-center gap-2">{right}</div> : null}
      </div>
    </div>
    {children}
  </div>
);

const Pill: React.FC<{ children: React.ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' }> = ({ children, tone = 'neutral' }) => {
  const cls =
    tone === 'good'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : tone === 'warn'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : tone === 'bad'
      ? 'bg-red-50 text-red-800 border-red-200'
      : 'bg-slate-50 text-slate-800 border-slate-200';
  return <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs border ${cls}`}>{children}</span>;
};

const GradeWisePerformanceReport: React.FC<Props> = ({ summary, scoreTrend, growthTrend, participationTrend, slope, assignedBySubject }) => {
  const rows = useMemo(() => (summary || []).filter((r) => r && r.gradeId != null), [summary]);

  const weakest = useMemo(() => {
    if (!rows.length) return null;
    const byComposite = rows.some((r) => r.composite != null);
    if (byComposite) {
      return rows.reduce((w, r) => ((r.composite ?? Infinity) < (w.composite ?? Infinity) ? r : w), rows[0]);
    }
    return rows.reduce((w, r) => ((r.avgScore ?? Infinity) < (w.avgScore ?? Infinity) ? r : w), rows[0]);
  }, [rows]);

  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<keyof SummaryRow>('composite');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? rows.filter((r) => (r.gradeName || '').toLowerCase().includes(q)) : rows.slice();
  }, [rows, search]);

  const sorted = useMemo(() => {
    const out = filtered.slice();
    out.sort((a: any, b: any) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const an = av == null ? -Infinity : Number(av);
      const bn = bv == null ? -Infinity : Number(bv);
      const d = an < bn ? -1 : an > bn ? 1 : 0;
      return sortDir === 'asc' ? d : -d;
    });
    return out;
  }, [filtered, sortKey, sortDir]);

  const [trendMetric, setTrendMetric] = useState<'score' | 'participation' | 'growth'>('score');

  const insights = useMemo(() => {
    if (!rows.length) return [];
    const minGrowth = rows.reduce((m, r) => ((r.growth ?? Infinity) < (m.growth ?? Infinity) ? r : m), rows[0]);
    const maxPart = rows.reduce((m, r) => ((r.participationRate ?? -Infinity) > (m.participationRate ?? -Infinity) ? r : m), rows[0]);
    const mostBalanced = rows
      .slice()
      .sort((a, b) => {
        const aa = Math.abs((a.avgScore ?? 0) - 70) + Math.abs((a.growth ?? 0) - 2) + Math.abs((a.passRate ?? 0) - 80);
        const bb = Math.abs((b.avgScore ?? 0) - 70) + Math.abs((b.growth ?? 0) - 2) + Math.abs((b.passRate ?? 0) - 80);
        return aa - bb;
      })[0];
    const weak = weakest;
    return [
      weak ? `${weak.gradeName} is the weakest grade overall (lowest composite performance across Score + Growth + Pass Rate).` : '',
      `${minGrowth.gradeName} shows the lowest growth while Avg Score is ${minGrowth.avgScore == null ? '—' : `${minGrowth.avgScore.toFixed(1)}%`}.`,
      `${maxPart.gradeName} has the highest participation (${maxPart.participationRate == null ? '—' : `${maxPart.participationRate.toFixed(1)}%`}).`,
      `${mostBalanced.gradeName} appears the most balanced grade across score, growth, and pass rate.`
    ].filter(Boolean);
  }, [rows, weakest]);

  const toggleSort = (k: keyof SummaryRow) => {
    if (sortKey === k) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(k);
      setSortDir('desc');
    }
  };

  if (!rows.length) {
    return <div className="h-56 flex items-center justify-center text-sm text-gray-500">No grade-wise data for selected filters.</div>;
  }

  return (
    <div className="mt-4">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">Grade-wise Performance Report</h3>
          <p className="text-xs text-gray-600 mt-1">All metrics below are visualized using real database data.</p>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone="bad">Weakest: {weakest?.gradeName || '—'}</Pill>
          <div className="w-56">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white"
              placeholder="Filter grade name..."
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7">
          <Card
            title="Student distribution by grade"
            subtitle="Bars show total students; line shows average score."
            right={
              <div className="text-xs text-gray-600">
                <span className="inline-flex items-center gap-1 mr-3">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: '#94a3b8' }} /> Students
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: '#60a5fa' }} /> Avg Score
                </span>
              </div>
            }
          >
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={rows.map((r) => ({ gradeName: r.gradeName, students: r.students, avgScore: r.avgScore }))}
                  margin={{ top: 10, right: 16, left: 0, bottom: 6 }}
                >
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 4" vertical={false} />
                  <XAxis dataKey="gradeName" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={{ stroke: '#e2e8f0' }} />
                  <YAxis
                    yAxisId="left"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={{ stroke: '#e2e8f0' }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={{ stroke: '#e2e8f0' }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(226, 232, 240, 0.5)' }}
                    contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0' }}
                    labelStyle={{ color: '#0f172a', fontWeight: 600 }}
                    itemStyle={{ color: '#0f172a' }}
                  />
                  <Bar yAxisId="left" dataKey="students" name="Students" fill="#94a3b8" fillOpacity={0.85} radius={[10, 10, 0, 0]} />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="avgScore"
                    name="Avg Score (%)"
                    stroke="#60a5fa"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#60a5fa', stroke: '#ffffff', strokeWidth: 1.5 }}
                    activeDot={{ r: 5 }}
                  />
                  <ReferenceLine yAxisId="right" y={60} stroke="#fca5a5" strokeWidth={1.5} strokeDasharray="6 6" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        <div className="xl:col-span-5">
          <AssignedBySubjectCard rows={rows} assignedBySubject={assignedBySubject} />
        </div>

        <div className="xl:col-span-12">
          <Card
            title="Grade trends (easy to understand)"
            subtitle="Shows how performance changes over months. Use the toggle to change the metric."
            right={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTrendMetric('score')}
                  className={`px-3 py-1.5 text-xs rounded-lg border ${
                    trendMetric === 'score' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  Score
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMetric('participation')}
                  className={`px-3 py-1.5 text-xs rounded-lg border ${
                    trendMetric === 'participation'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  Participation
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMetric('growth')}
                  className={`px-3 py-1.5 text-xs rounded-lg border ${
                    trendMetric === 'growth' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  Growth
                </button>
              </div>
            }
          >
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={(trendMetric === 'score' ? scoreTrend : trendMetric === 'participation' ? participationTrend : growthTrend) || []}
                  margin={{ top: 10, right: 16, left: 0, bottom: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={trendMetric === 'growth' ? [-15, 15] : [0, 100]} />
                  <Tooltip />
                  <Legend />
                  {rows.slice(0, 8).map((r, idx) => {
                    const key = `g${r.gradeId}`;
                    const color = idx % 3 === 0 ? COLORS.blue : idx % 3 === 1 ? COLORS.indigo : COLORS.green;
                    const isWeak = weakest?.gradeId != null && r.gradeId === weakest.gradeId;
                    return (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        name={r.gradeName}
                        stroke={isWeak ? COLORS.red : color}
                        strokeWidth={isWeak ? 3 : 1.6}
                        dot={false}
                        connectNulls={false}
                        isAnimationActive
                      />
                    );
                  })}
                  {trendMetric !== 'growth' ? <ReferenceLine y={60} stroke={COLORS.red} strokeDasharray="4 4" /> : <ReferenceLine y={0} stroke="#e5e7eb" />}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 text-[11px] text-gray-500">
              Showing up to 8 grades for clarity. Use Subject/Term/Year filters above to narrow the trends.
            </div>
          </Card>
        </div>

        <div className="xl:col-span-12">
          <Card
            title="Grade-wise assigned vs completed assessments"
            subtitle="Grouped bars show assigned vs completed counts per grade (real data)."
          >
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={rows.map((r) => ({
                    gradeName: r.gradeName,
                    assigned: Number(r.assigned || 0),
                    completed: Number(r.completedAssigned || 0),
                    completionRate:
                      Number(r.assigned || 0) > 0 ? Number(((Number(r.completedAssigned || 0) / Number(r.assigned || 0)) * 100).toFixed(1)) : null
                  }))}
                  margin={{ top: 10, right: 16, left: 0, bottom: 6 }}
                >
                  <CartesianGrid strokeDasharray="4 4" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="gradeName" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip
                    content={({ active, payload, label }: any) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0]?.payload || {};
                      return (
                        <div className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs shadow-sm">
                          <div className="font-semibold text-gray-900">{label}</div>
                          <div className="text-gray-700">Assigned: {Number(p.assigned || 0)}</div>
                          <div className="text-gray-700">Completed: {Number(p.completed || 0)}</div>
                          <div className="text-gray-700">Completion rate: {p.completionRate == null ? '—' : `${Number(p.completionRate).toFixed(1)}%`}</div>
                        </div>
                      );
                    }}
                  />
                  <Legend />
                  <Bar dataKey="assigned" name="Assigned" fill="#93c5fd" radius={[10, 10, 0, 0]} />
                  <Bar dataKey="completed" name="Completed" fill="#34d399" radius={[10, 10, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        <div className="xl:col-span-12">
          <Card title="Interactive grade table (simple)" subtitle="Click column headers to sort. Use search to filter.">
            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="w-full min-w-[1100px] table-fixed text-sm">
                <thead className="bg-gray-50 sticky top-0">
                  <tr className="border-b border-gray-200">
                    {[
                      ['gradeName', 'Grade'],
                      ['students', 'Students'],
                      ['assessmentsTaken', 'Assessments Taken'],
                      ['avgScore', 'Avg Score (%)'],
                      ['growth', 'Growth'],
                      ['passRate', 'Pass %'],
                      ['participationRate', 'Participation %'],
                      ['completionRate', 'Completion %']
                    ].map(([k, label]) => (
                      <th
                        key={k}
                        className="px-4 py-3 text-left font-semibold text-gray-700 cursor-pointer select-none"
                        onClick={() => toggleSort(k as keyof SummaryRow)}
                        title="Click to sort"
                      >
                        {label} {sortKey === (k as any) ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                      </th>
                    ))}
                    <th className="px-4 py-3 text-left font-semibold text-gray-700">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => {
                    const avgScore = r.avgScore ?? null;
                    const pass = r.passRate ?? null;
                    const bad = weakest?.gradeId === r.gradeId;
                    const status =
                      bad || (avgScore != null && avgScore < 60) || (pass != null && pass < 60)
                        ? { label: 'Needs support', tone: 'bad' as const }
                        : avgScore != null && avgScore >= 80
                        ? { label: 'Strong', tone: 'good' as const }
                        : { label: 'On track', tone: 'warn' as const };

                    return (
                      <tr key={r.gradeId} className={`border-b border-gray-100 ${bad ? 'bg-red-50/25' : 'bg-white'}`}>
                        <td className="px-4 py-3 font-semibold text-gray-900">{r.gradeName}</td>
                        <td className="px-4 py-3 text-gray-900">{r.students}</td>
                        <td className="px-4 py-3 text-gray-900">{r.assessmentsTaken}</td>
                        <td className="px-4 py-3">
                          <span className="font-semibold" style={{ color: avgScore == null ? COLORS.slate : scoreColor(avgScore) }}>
                            {avgScore == null ? '—' : `${avgScore.toFixed(1)}%`}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-900">{r.growth == null ? '—' : r.growth.toFixed(2)}</td>
                        <td className="px-4 py-3 text-gray-900">{r.passRate == null ? '—' : `${r.passRate.toFixed(1)}%`}</td>
                        <td className="px-4 py-3 text-gray-900">{r.participationRate == null ? '—' : `${r.participationRate.toFixed(1)}%`}</td>
                        <td className="px-4 py-3 text-gray-900">{r.completionRate == null ? '—' : `${r.completionRate.toFixed(1)}%`}</td>
                        <td className="px-4 py-3">
                          <Pill tone={status.tone}>{status.label}</Pill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div className="xl:col-span-12">
          <Card title="Insights (simple)" subtitle="Auto-generated from the selected filters.">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {insights.map((t, idx) => (
                <div
                  key={idx}
                  className={`rounded-lg border px-3 py-2 text-sm ${
                    weakest?.gradeName && t.includes(weakest.gradeName) ? 'border-red-200 bg-red-50/40' : 'border-gray-200 bg-gray-50'
                  }`}
                >
                  {t}
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default GradeWisePerformanceReport;

// Blue (English), Green (Maths), Orange (Science), then fallback palette.
const SUBJECT_COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#0ea5e9', '#f97316', '#10b981', '#6366f1', '#64748b'];

const AssignedBySubjectCard: React.FC<{
  rows: SummaryRow[];
  assignedBySubject?: {
    grades: Array<{ id: number; name: string }>;
    subjects: Array<{ id: number; name: string }>;
    rows: Array<{ gradeId: number; subjectId: number; assigned: number }>;
  } | null;
}> = ({ rows, assignedBySubject }) => {
  const tickEvenGradesOnly = (value: any) => {
    const s = String(value ?? '');
    const m = s.match(/grade\s*(\d+)/i);
    if (!m) return s;
    const n = Number(m[1]);
    if (!Number.isFinite(n)) return s;
    return n % 2 === 0 ? s : '';
  };

  const chart = useMemo(() => {
    const grades = (assignedBySubject?.grades?.length ? assignedBySubject.grades : rows.map((r) => ({ id: r.gradeId, name: r.gradeName }))).filter(
      (g) => g && g.id != null
    );
    const subjects = assignedBySubject?.subjects || [];
    const raw = assignedBySubject?.rows || [];
    const by = new Map(raw.map((r) => [`${r.gradeId}::${r.subjectId}`, Number(r.assigned || 0)]));

    const data = grades.map((g) => {
      const o: any = { gradeName: g.name };
      subjects.forEach((s) => {
        o[`s${s.id}`] = by.get(`${g.id}::${s.id}`) || 0;
      });
      o.total = subjects.reduce((acc, s) => acc + (o[`s${s.id}`] || 0), 0);
      return o;
    });
    return { data, subjects };
  }, [assignedBySubject, rows]);

  return (
    <Card title="Assigned assessments by grade (subject-wise)" subtitle="Stacked bars show assigned assessments split by subject.">
      {!chart.subjects.length ? (
        <div className="h-80 flex items-center justify-center text-sm text-gray-500">No subject-wise assigned data.</div>
      ) : (
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart.data} margin={{ top: 10, right: 16, left: 0, bottom: 6 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="gradeName" tick={{ fontSize: 11 }} tickFormatter={tickEvenGradesOnly} interval={0} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip
                content={({ active, payload, label }: any) => {
                  if (!active || !payload?.length) return null;
                  const p0 = payload[0]?.payload || {};
                  return (
                    <div className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs shadow-sm">
                      <div className="font-semibold text-gray-900">{label}</div>
                      <div className="text-gray-700 mb-1">Total assessments: {Number(p0.total || 0)}</div>
                      <div className="space-y-0.5">
                        {payload
                          .filter((p: any) => p?.dataKey && p?.value != null)
                          .map((p: any) => (
                            <div key={p.dataKey} className="flex items-center justify-between gap-6">
                              <span style={{ color: p.color }} className="font-semibold">
                                {p.name}:
                              </span>
                              <span className="text-gray-900 font-semibold">{Number(p.value || 0)}</span>
                            </div>
                          ))}
                      </div>
                    </div>
                  );
                }}
              />
              <Legend />
              {chart.subjects.map((s, idx) => (
                <Bar key={s.id} dataKey={`s${s.id}`} name={s.name} stackId="a" fill={SUBJECT_COLORS[idx % SUBJECT_COLORS.length]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
};

