import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  Treemap,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  Tooltip,
  Legend,
  CartesianGrid,
  BarChart,
  Bar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  AreaChart,
  Area,
  ComposedChart,
  ErrorBar,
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
  growthTrend: TrendPoint[];
  participationTrend: TrendPoint[];
  slope: SlopeRow[];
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

const Card: React.FC<{ title: string; subtitle?: string; children: React.ReactNode }> = ({ title, subtitle, children }) => (
  <div className="rounded-xl border border-gray-200 p-4 bg-white">
    <div className="mb-3">
      <div className="text-sm font-semibold text-gray-900">{title}</div>
      {subtitle ? <div className="text-xs text-gray-600 mt-0.5">{subtitle}</div> : null}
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

const GradeWisePerformanceReport: React.FC<Props> = ({ summary, growthTrend, participationTrend, slope }) => {
  const rows = useMemo(() => (summary || []).filter((r) => r && r.gradeId != null), [summary]);

  const gradeKeys = useMemo(() => rows.map((r) => `g${r.gradeId}`), [rows]);
  const gradeNameByKey = useMemo(() => new Map(gradeKeys.map((k) => [k, rows.find((r) => `g${r.gradeId}` === k)?.gradeName || k])), [gradeKeys, rows]);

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

  const ranking = useMemo(() => rows.slice().sort((a, b) => (b.composite ?? -Infinity) - (a.composite ?? -Infinity)), [rows]);

  const heatMetrics = useMemo(
    () => [
      { key: 'avgScore' as const, label: 'Avg Score', lo: 0, hi: 100 },
      { key: 'avgRIT' as const, label: 'Avg RIT', lo: 150, hi: 250 },
      { key: 'growth' as const, label: 'Growth', lo: -10, hi: 15 },
      { key: 'passRate' as const, label: 'Pass %', lo: 0, hi: 100 },
      { key: 'participationRate' as const, label: 'Participation %', lo: 0, hi: 100 },
      { key: 'completionRate' as const, label: 'Completion %', lo: 0, hi: 100 }
    ],
    []
  );

  const radarData = useMemo(() => {
    const out: any[] = [
      { metric: 'Score' },
      { metric: 'Growth' },
      { metric: 'Participation' },
      { metric: 'Pass Rate' }
    ];
    rows.forEach((r) => {
      const k = `g${r.gradeId}`;
      out[0][k] = r.avgScore ?? 0;
      out[1][k] = r.growth == null ? 0 : clamp(((r.growth + 5) / 15) * 100, 0, 100);
      out[2][k] = r.participationRate ?? 0;
      out[3][k] = r.passRate ?? 0;
    });
    return out;
  }, [rows]);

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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card title="Grade Distribution (Treemap)" subtitle="Size = Students, Color = Avg Score. Weakest is outlined.">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <Treemap
                data={rows.map((r) => ({ name: r.gradeName, size: r.students || 0, avgScore: r.avgScore ?? 0 }))}
                dataKey="size"
                stroke="#fff"
                fill={COLORS.blue}
                isAnimationActive
                content={(props: any) => {
                  const { x, y, width, height, name, avgScore } = props;
                  const isWeak = weakest?.gradeName && name === weakest.gradeName;
                  return (
                    <g>
                      <rect x={x} y={y} width={width} height={height} style={{ fill: scoreColor(Number(avgScore)), stroke: '#fff', strokeWidth: 2 }} />
                      {isWeak ? (
                        <rect x={x + 3} y={y + 3} width={Math.max(0, width - 6)} height={Math.max(0, height - 6)} style={{ fill: 'transparent', stroke: COLORS.red, strokeWidth: 3 }} />
                      ) : null}
                      {width > 78 && height > 38 ? (
                        <>
                          <text x={x + 8} y={y + 18} fill="#0f172a" fontSize={12} fontWeight={700}>
                            {name}
                          </text>
                          <text x={x + 8} y={y + 34} fill="#0f172a" fontSize={11}>
                            {Number(avgScore).toFixed(1)}%
                          </text>
                        </>
                      ) : null}
                    </g>
                  );
                }}
              >
                <Tooltip formatter={(v: any, n: any, p: any) => [`${Number(p?.payload?.avgScore ?? 0).toFixed(1)}%`, p?.payload?.name ?? n]} />
              </Treemap>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Scale vs Growth (Bubble)" subtitle="X=Avg Score, Y=Growth, Bubble=Students (real data).">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 18, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" dataKey="avgScore" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <YAxis type="number" dataKey="growth" domain={[-15, 15]} tick={{ fontSize: 11 }} />
                <ZAxis type="number" dataKey="students" range={[120, 1800]} />
                <Tooltip
                  content={({ active, payload }: any) => {
                    if (!active || !payload?.length) return null;
                    const r: SummaryRow = payload[0].payload;
                    return (
                      <div className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs shadow-sm">
                        <div className="font-semibold text-gray-900">{r.gradeName}</div>
                        <div className="text-gray-700">Students: {r.students}</div>
                        <div className="text-gray-700">Assessments Taken: {r.assessmentsTaken}</div>
                        <div className="text-gray-700">Avg Score: {r.avgScore == null ? '—' : `${r.avgScore.toFixed(1)}%`}</div>
                        <div className="text-gray-700">Avg RIT: {r.avgRIT == null ? '—' : r.avgRIT.toFixed(1)}</div>
                        <div className="text-gray-700">Growth: {r.growth == null ? '—' : r.growth.toFixed(2)}</div>
                        <div className="text-gray-700">Pass: {r.passRate == null ? '—' : `${r.passRate.toFixed(1)}%`}</div>
                        <div className="text-gray-700">Participation: {r.participationRate == null ? '—' : `${r.participationRate.toFixed(1)}%`}</div>
                      </div>
                    );
                  }}
                />
                <Legend />
                <Scatter
                  data={rows.map((r) => ({ ...r, avgScore: r.avgScore ?? 0, growth: r.growth ?? 0 }))}
                  fill={COLORS.blue}
                  shape={(p: any) => {
                    const isWeak = weakest?.gradeId != null && p.payload?.gradeId === weakest.gradeId;
                    return (
                      <circle
                        cx={p.cx}
                        cy={p.cy}
                        r={p.size}
                        fill={isWeak ? COLORS.red : COLORS.blue}
                        fillOpacity={isWeak ? 0.55 : 0.35}
                        stroke={isWeak ? COLORS.red : COLORS.blue}
                        strokeWidth={isWeak ? 2.5 : 1.2}
                      />
                    );
                  }}
                />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Performance Comparison (Grouped Bars)" subtitle="Avg Score vs Avg RIT per grade.">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows.map((r) => ({ ...r, avgScore: r.avgScore ?? 0, avgRIT: r.avgRIT ?? 0 }))} margin={{ top: 10, right: 18, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="gradeName" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[150, 250]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar yAxisId="left" dataKey="avgScore" name="Avg Score (%)" fill={COLORS.blue} radius={[6, 6, 0, 0]} />
                <Bar yAxisId="right" dataKey="avgRIT" name="Avg RIT" fill={COLORS.green} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Multi-Metric Comparison (Radar)" subtitle="Score / Growth / Participation / Pass Rate (normalized).">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid />
                <PolarAngleAxis dataKey="metric" tick={{ fontSize: 11 }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Legend />
                {rows.map((r, idx) => {
                  const k = `g${r.gradeId}`;
                  const isWeak = weakest?.gradeId != null && r.gradeId === weakest.gradeId;
                  const stroke = isWeak ? COLORS.red : idx % 2 === 0 ? COLORS.indigo : COLORS.blue;
                  return <Radar key={k} name={r.gradeName} dataKey={k} stroke={stroke} fill={stroke} fillOpacity={isWeak ? 0.12 : 0.05} isAnimationActive />;
                })}
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Grades × Metrics Heatmap" subtitle="Color intensity shows performance level.">
          <div className="overflow-x-auto">
            <div className="min-w-[860px]">
              <div className="grid" style={{ gridTemplateColumns: `180px repeat(${heatMetrics.length}, minmax(120px, 1fr))`, gap: 8 }}>
                <div className="text-xs font-semibold text-gray-700">Grade</div>
                {heatMetrics.map((m) => (
                  <div key={m.label} className="text-xs font-semibold text-gray-700">
                    {m.label}
                  </div>
                ))}
                {rows.map((r) => (
                  <React.Fragment key={r.gradeId}>
                    <div className={`text-xs font-semibold ${weakest?.gradeId === r.gradeId ? 'text-red-700' : 'text-gray-700'}`}>{r.gradeName}</div>
                    {heatMetrics.map((m) => {
                      const raw = (r as any)[m.key] as number | null;
                      const v = raw == null ? 0 : Number(raw);
                      const bg = intensityBg(v, m.lo, m.hi);
                      return (
                        <div
                          key={`${r.gradeId}-${m.key}`}
                          className="h-9 rounded-md border border-gray-200 flex items-center justify-center text-xs font-semibold text-gray-800"
                          style={{ background: bg }}
                          title={`${r.gradeName} ${m.label}: ${raw == null ? '—' : Number(raw).toFixed(2)}`}
                        >
                          {raw == null ? '—' : Number(raw).toFixed(1)}
                        </div>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card title="Pass Rate per Grade (Mini Donuts)" subtitle="Pass threshold = 60%.">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {rows.map((r) => (
              <div key={r.gradeId} className={`rounded-lg border p-3 ${weakest?.gradeId === r.gradeId ? 'border-red-200 bg-red-50/30' : 'border-gray-200 bg-white'}`}>
                <div className="text-xs font-semibold text-gray-800 mb-2">{r.gradeName}</div>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Tooltip formatter={(v: any) => [`${Number(v).toFixed(1)}%`, '']} />
                      <Pie
                        data={[
                          { name: 'Pass', value: r.passRate ?? 0 },
                          { name: 'Fail', value: Math.max(0, 100 - (r.passRate ?? 0)) }
                        ]}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={38}
                        outerRadius={58}
                        paddingAngle={1}
                        isAnimationActive
                      >
                        <Cell fill={COLORS.green} />
                        <Cell fill={COLORS.red} />
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Participation per Grade (Mini Donuts)" subtitle="Participation rate per grade (real).">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {rows.map((r) => (
              <div key={r.gradeId} className={`rounded-lg border p-3 ${weakest?.gradeId === r.gradeId ? 'border-red-200 bg-red-50/30' : 'border-gray-200 bg-white'}`}>
                <div className="text-xs font-semibold text-gray-800 mb-2">{r.gradeName}</div>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Tooltip formatter={(v: any) => [`${Number(v).toFixed(1)}%`, '']} />
                      <Pie
                        data={[
                          { name: 'Participated', value: r.participationRate ?? 0 },
                          { name: 'Not', value: Math.max(0, 100 - (r.participationRate ?? 0)) }
                        ]}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={38}
                        outerRadius={58}
                        paddingAngle={1}
                        isAnimationActive
                      >
                        <Cell fill={COLORS.blue} />
                        <Cell fill={COLORS.slate} />
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Pass/Fail Counts (Stacked Bars)" subtitle="Derived from pass rate × students (real).">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rows.map((r) => {
                  const pass = Math.round((r.students * (r.passRate ?? 0)) / 100);
                  return { gradeName: r.gradeName, passed: pass, failed: Math.max(0, r.students - pass) };
                })}
                margin={{ top: 10, right: 18, bottom: 8, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="gradeName" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="passed" stackId="a" fill={COLORS.green} name="Passed" />
                <Bar dataKey="failed" stackId="a" fill={COLORS.red} name="Failed" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Growth Trend per Grade (Monthly)" subtitle="Growth deltas computed from average RIT month-to-month.">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={growthTrend} margin={{ top: 10, right: 18, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis domain={[-15, 15]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                {gradeKeys.map((k, idx) => {
                  const isWeak = weakest?.gradeId != null && k === `g${weakest.gradeId}`;
                  const stroke = isWeak ? COLORS.red : idx % 2 === 0 ? COLORS.indigo : COLORS.blue;
                  return <Line key={k} type="monotone" dataKey={k} name={gradeNameByKey.get(k) || k} stroke={stroke} strokeWidth={isWeak ? 3 : 1.7} dot={false} isAnimationActive />;
                })}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Participation Trend per Grade (Area)" subtitle="Monthly participation rate per grade.">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={participationTrend} margin={{ top: 10, right: 18, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                {gradeKeys.map((k, idx) => {
                  const isWeak = weakest?.gradeId != null && k === `g${weakest.gradeId}`;
                  const stroke = isWeak ? COLORS.red : idx % 2 === 0 ? COLORS.blue : COLORS.green;
                  return <Area key={k} type="monotone" dataKey={k} name={gradeNameByKey.get(k) || k} stroke={stroke} fill={stroke} fillOpacity={isWeak ? 0.08 : 0.04} strokeWidth={isWeak ? 2.6 : 1.4} isAnimationActive />;
                })}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="BOY → MOY → EOY Progression (Slope)" subtitle="Average RIT by term per grade (real).">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={rows.map((r) => {
                  const s = slope.find((x) => Number(x.gradeId) === Number(r.gradeId));
                  return { gradeName: r.gradeName, BOY: s?.BOY ?? null, MOY: s?.MOY ?? null, EOY: s?.EOY ?? null };
                })}
                margin={{ top: 10, right: 18, bottom: 8, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="gradeName" tick={{ fontSize: 11 }} />
                <YAxis domain={[150, 250]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="BOY" name="BOY" stroke={COLORS.slate} strokeWidth={2} dot />
                <Line type="monotone" dataKey="MOY" name="MOY" stroke={COLORS.blue} strokeWidth={2} dot />
                <Line type="monotone" dataKey="EOY" name="EOY" stroke={COLORS.green} strokeWidth={2} dot />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Score Distribution (Box Plot per Grade)" subtitle="Quartiles computed from per-student average scores.">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={rows.map((r) => ({
                  gradeName: r.gradeName,
                  median: r.scoreMedian ?? null,
                  iqr: [r.scoreQ1 ?? null, r.scoreQ3 ?? null],
                  whisker: [r.scoreMin ?? null, r.scoreMax ?? null]
                }))}
                margin={{ top: 10, right: 18, bottom: 8, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="gradeName" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="median" name="Median" fill={COLORS.indigo} barSize={18} />
                <ErrorBar dataKey="iqr" name="IQR" width={12} stroke={COLORS.amber} />
                <ErrorBar dataKey="whisker" name="Min/Max" width={12} stroke={COLORS.slate} />
                <ReferenceLine y={60} stroke={COLORS.red} strokeDasharray="4 4" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Ranking (Best → Worst)" subtitle="Composite = (Score + Growth + Pass Rate)/3 (growth normalized).">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ranking.map((r) => ({ gradeName: r.gradeName, composite: r.composite ?? 0, gradeId: r.gradeId }))} margin={{ top: 10, right: 18, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="gradeName" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="composite" name="Composite Score" radius={[6, 6, 0, 0]}>
                  {ranking.map((r) => (
                    <Cell key={r.gradeId} fill={weakest?.gradeId === r.gradeId ? COLORS.red : COLORS.green} fillOpacity={weakest?.gradeId === r.gradeId ? 0.8 : 0.55} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Advanced Insights (AI-style)" subtitle="Auto-generated, decision-focused insights.">
          <div className="space-y-2">
            {insights.map((t, idx) => (
              <div key={idx} className={`rounded-lg border px-3 py-2 text-sm ${weakest?.gradeName && t.includes(weakest.gradeName) ? 'border-red-200 bg-red-50/40' : 'border-gray-200 bg-gray-50'}`}>
                {t}
              </div>
            ))}
          </div>
        </Card>

        <Card title="Interactive Grade Analytics Table" subtitle="Sorting, filtering, conditional formatting.">
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="w-full min-w-[1100px] table-fixed text-sm">
              <thead className="bg-gray-50">
                <tr className="border-b border-gray-200">
                  {[
                    ['gradeName', 'Grade'],
                    ['students', 'Students'],
                    ['assessmentsTaken', 'Assessments Taken'],
                    ['avgScore', 'Avg Score (%)'],
                    ['avgRIT', 'Avg RIT'],
                    ['growth', 'Growth'],
                    ['passRate', 'Pass %'],
                    ['participationRate', 'Participation %'],
                    ['completionRate', 'Completion %'],
                    ['composite', 'Composite']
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
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => {
                  const comp = r.composite ?? 0;
                  const tone = weakest?.gradeId === r.gradeId ? 'bad' : comp >= 78 ? 'good' : comp >= 68 ? 'warn' : 'bad';
                  const trend = (r.growth ?? 0) >= 0 ? '↑' : '↓';
                  const avgScore = r.avgScore ?? null;
                  return (
                    <tr key={r.gradeId} className={`border-b border-gray-100 ${weakest?.gradeId === r.gradeId ? 'bg-red-50/30' : 'bg-white'}`}>
                      <td className="px-4 py-3 font-semibold text-gray-900">{r.gradeName}</td>
                      <td className="px-4 py-3 text-gray-900">{r.students}</td>
                      <td className="px-4 py-3 text-gray-900">{r.assessmentsTaken}</td>
                      <td className="px-4 py-3">
                        <span className="font-semibold" style={{ color: avgScore == null ? COLORS.slate : scoreColor(avgScore) }}>
                          {avgScore == null ? '—' : `${avgScore.toFixed(1)}%`}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-900">{r.avgRIT == null ? '—' : r.avgRIT.toFixed(1)}</td>
                      <td className="px-4 py-3">
                        <span className={(r.growth ?? 0) >= 0 ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                          {trend} {r.growth == null ? '—' : r.growth.toFixed(2)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-900">{r.passRate == null ? '—' : `${r.passRate.toFixed(1)}%`}</td>
                      <td className="px-4 py-3 text-gray-900">{r.participationRate == null ? '—' : `${r.participationRate.toFixed(1)}%`}</td>
                      <td className="px-4 py-3 text-gray-900">{r.completionRate == null ? '—' : `${r.completionRate.toFixed(1)}%`}</td>
                      <td className="px-4 py-3">
                        <Pill tone={tone as any}>{r.composite == null ? '—' : r.composite.toFixed(1)}</Pill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
};

export default GradeWisePerformanceReport;

