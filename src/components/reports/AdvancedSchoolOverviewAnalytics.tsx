import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
  RadialBarChart,
  RadialBar,
  AreaChart,
  Area,
  CartesianGrid,
  BarChart,
  Bar,
  LineChart,
  Line,
  ComposedChart,
  ErrorBar
} from 'recharts';

type TrendPoint = {
  month: string;
  label: string;
  assessments_taken?: number;
  avg_score: number | null;
  avg_rit: number | null;
  participation_rate: number | null;
};

type PassCompletionPoint = {
  month: string;
  label: string;
  pass_rate: number | null;
  completion_rate: number | null;
};

type ScoreBucket = { bucket: string; count: number };

type Props = {
  performanceTrend: TrendPoint[];
  passCompletion: PassCompletionPoint[];
  scoreDist: ScoreBucket[];
  assignedCompletedTrend?: Array<{ month: string; label: string; assigned: number; completed: number }> | null;
  // participation per-grade bars exist on the page; we only need completion/participation totals here
  participationSummary?: {
    assigned: number;
    completed: number;
    totalStudents?: number;
    completionRate?: number;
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

function scoreDistToStats(scoreDist: ScoreBucket[]) {
  const expand: number[] = [];
  for (const b of scoreDist) {
    const m = b.bucket.match(/(\d+)\D+(\d+)/);
    const lo = m ? Number(m[1]) : 0;
    const hi = m ? Number(m[2]) : lo + 10;
    const mid = (lo + hi) / 2;
    const n = Math.max(0, Math.floor(Number(b.count || 0)));
    // cap expansion to keep perf stable while preserving shape
    const capped = Math.min(n, 400);
    for (let i = 0; i < capped; i++) expand.push(mid);
  }
  if (!expand.length) return null;
  expand.sort((a, b) => a - b);

  const q = (p: number) => {
    const idx = Math.floor((expand.length - 1) * p);
    return expand[idx];
  };
  const min = expand[0];
  const q1 = q(0.25);
  const med = q(0.5);
  const q3 = q(0.75);
  const max = expand[expand.length - 1];
  return { min, q1, med, q3, max };
}

const Card: React.FC<{ title: string; subtitle?: string; children: React.ReactNode }> = ({ title, subtitle, children }) => (
  <div className="rounded-xl border border-gray-200 p-4 bg-white">
    <div className="mb-3">
      <div className="text-sm font-semibold text-gray-900">{title}</div>
      {subtitle ? <div className="text-xs text-gray-600 mt-0.5">{subtitle}</div> : null}
    </div>
    <div className="h-64">{children}</div>
  </div>
);

const AdvancedSchoolOverviewAnalytics: React.FC<Props> = ({ performanceTrend, passCompletion, scoreDist, assignedCompletedTrend, participationSummary }) => {
  const timeline = useMemo(
    () =>
      (performanceTrend || []).map((p) => ({
        month: p.month,
        label: p.label,
        assessments_taken: Number(p.assessments_taken || 0),
        avgScore: p.avg_score == null ? null : Number(p.avg_score),
        avgRIT: p.avg_rit == null ? null : Number(p.avg_rit),
        participation: p.participation_rate == null ? null : Number(p.participation_rate)
      })),
    [performanceTrend]
  );

  const bubbleData = useMemo(() => {
    const students = Number(participationSummary?.totalStudents || 0);
    const assigned = Number(participationSummary?.assigned || 0);
    const completed = Number(participationSummary?.completed || 0);
    if (!students && !assigned && !completed) return [];
    return [
      { key: 'Students', x: 1, y: 1, z: students, value: students },
      { key: 'Assigned', x: 2, y: 1, z: assigned, value: assigned },
      { key: 'Completed', x: 3, y: 1, z: completed, value: completed }
    ];
  }, [participationSummary]);

  const donutData = useMemo(() => {
    const assigned = Number(participationSummary?.assigned || 0);
    const completed = Number(participationSummary?.completed || 0);
    if (!assigned && !completed) return [];
    return [
      { name: 'Completed', value: completed },
      { name: 'Not Completed', value: Math.max(0, assigned - completed) }
    ];
  }, [participationSummary]);

  const completionGauge = useMemo(() => {
    const pct = Number(participationSummary?.completionRate || 0);
    if (!pct) return [];
    return [{ name: 'Completion', value: Number(pct.toFixed(1)) }];
  }, [participationSummary]);

  const passFail = useMemo(() => {
    // Pass threshold 60% using histogram buckets (preferred real)
    if (scoreDist?.length) {
      let pass = 0;
      let fail = 0;
      for (const b of scoreDist) {
        const m = b.bucket.match(/(\d+)\D+(\d+)/);
        const lo = m ? Number(m[1]) : 0;
        const n = Number(b.count || 0);
        if (lo >= 60) pass += n;
        else fail += n;
      }
      const t = pass + fail;
      if (t > 0) return [{ name: 'Pass (≥60%)', value: pass }, { name: 'Fail (<60%)', value: fail }];
    }
    return [];
  }, [scoreDist]);

  const box = useMemo(() => scoreDistToStats(scoreDist), [scoreDist]);

  const movingAvg = useMemo(() => {
    const w = 3;
    const pts = timeline.map((p) => (p.avgScore == null ? null : Number(p.avgScore)));
    const ma = pts.map((_, i) => {
      const s = Math.max(0, i - (w - 1));
      const sub = pts.slice(s, i + 1);
      const nn = sub.filter((x) => x != null) as number[];
      return nn.length ? nn.reduce((a, b) => a + b, 0) / nn.length : null;
    });
    return timeline.map((p, i) => ({ ...p, ma: ma[i] == null ? null : Number((ma[i] as number).toFixed(2)) }));
  }, [timeline]);

  return (
    <div className="mt-6">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-gray-900">Advanced Analytics (Charts Only)</h3>
        <p className="text-xs text-gray-600">
          Visual-only executive insights powered by the selected filters.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* SECTION 1: System scale */}
        <Card title="System Scale (Packed Bubble)" subtitle="Bubble size represents volume (students vs assessments).">
          {bubbleData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 18, bottom: 0, left: 0 }}>
                <XAxis type="number" dataKey="x" domain={[0, 4]} hide />
                <YAxis type="number" dataKey="y" domain={[0, 2]} hide />
                <ZAxis type="number" dataKey="z" range={[160, 2400]} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  formatter={(v: any, n: any, p: any) => [p?.payload?.value ?? v, p?.payload?.key ?? n]}
                />
                <Scatter data={bubbleData} fill={COLORS.blue} />
              </ScatterChart>
            </ResponsiveContainer>
          )}
        </Card>

        {/* SECTION 2: Participation & completion */}
        <Card title="Participation Rate (Donut)" subtitle="Completed vs not completed (interactive).">
          {donutData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip />
                <Legend />
                <Pie data={donutData} dataKey="value" nameKey="name" innerRadius={70} outerRadius={100} paddingAngle={2} isAnimationActive>
                  <Cell fill={COLORS.green} />
                  <Cell fill={COLORS.amber} />
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="Completion Rate (Radial Gauge)" subtitle="Submitted / Started (or proxy when unavailable).">
          {completionGauge.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <RadialBarChart
                innerRadius="70%"
                outerRadius="100%"
                data={completionGauge}
                startAngle={180}
                endAngle={0}
                cx="50%"
                cy="60%"
              >
                <Tooltip formatter={(v: any) => [`${Number(v).toFixed(1)}%`, 'Completion']} />
                <RadialBar dataKey="value" cornerRadius={10} fill={COLORS.indigo} background />
              </RadialBarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="Assigned vs Completed (Stacked Area)" subtitle="Monthly assigned (by assignment start) vs completed (by assessment taken).">
          {!assignedCompletedTrend?.length ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={assignedCompletedTrend} margin={{ top: 10, right: 18, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="asA" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={COLORS.slate} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={COLORS.slate} stopOpacity={0.05} />
                  </linearGradient>
                  <linearGradient id="asC" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={COLORS.green} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={COLORS.green} stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Area type="monotone" dataKey="assigned" name="Assigned" stackId="1" stroke={COLORS.slate} fill="url(#asA)" />
                <Area type="monotone" dataKey="completed" name="Completed" stackId="1" stroke={COLORS.green} fill="url(#asC)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </Card>

        {/* SECTION 3: Performance distribution */}
        <Card title="Score Distribution (Histogram)" subtitle="Distribution of average scores across students.">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={scoreDist?.length ? scoreDist : []} margin={{ top: 10, right: 18, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="count" name="Students" fill={COLORS.blue} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Score Spread (Box Plot)" subtitle="Median & quartiles inferred from histogram (when available).">
          <ResponsiveContainer width="100%" height="100%">
            {box ? (
              <ComposedChart
                data={[
                  {
                    name: 'Score',
                    mid: box.med,
                    // ErrorBar expects values as [low, high]
                    iqr: [box.q1, box.q3],
                    whisker: [box.min, box.max]
                  }
                ]}
                margin={{ top: 10, right: 18, bottom: 0, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="mid" name="Median" fill={COLORS.indigo} barSize={18} />
                <ErrorBar dataKey="iqr" name="IQR" width={12} stroke={COLORS.amber} />
                <ErrorBar dataKey="whisker" name="Min/Max" width={12} stroke={COLORS.slate} />
              </ComposedChart>
            ) : (
              <LineChart data={timeline} margin={{ top: 10, right: 18, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="avgScore" name="Avg Score (proxy)" stroke={COLORS.indigo} dot={false} />
              </LineChart>
            )}
          </ResponsiveContainer>
        </Card>

        <Card title="Pass vs Fail (Pie)" subtitle="Pass threshold = 60% (interactive).">
          {passFail.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip />
                <Legend />
                <Pie data={passFail} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2} isAnimationActive>
                  <Cell fill={COLORS.green} />
                  <Cell fill={COLORS.red} />
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>

        {/* SECTION 4/5: RIT, growth, trends */}
        <Card title="Avg RIT Trend (Monthly)" subtitle="Multi-line trend (RIT).">
          {timeline.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeline} margin={{ top: 10, right: 18, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} domain={[150, 250]} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="avgRIT" name="Avg RIT" stroke={COLORS.green} strokeWidth={2} dot={false} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="School Performance Trend (Monthly)" subtitle="Line: Avg Score, Smooth line: Moving average.">
          {movingAvg.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={movingAvg} margin={{ top: 10, right: 18, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="avgScore" name="Avg Score" stroke={COLORS.blue} strokeWidth={2} dot={false} connectNulls={false} />
                <Line type="monotone" dataKey="ma" name="Moving Avg" stroke={COLORS.amber} strokeWidth={2} dot={false} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card title="Participation Trend (Dual Axis)" subtitle="Bars: total assessments, Line: participation %.">
          {timeline.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={timeline.map((t) => ({ label: t.label, assessments: t.assessments_taken || 0, participation: t.participation ?? null }))}
                margin={{ top: 10, right: 18, bottom: 0, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar yAxisId="left" dataKey="assessments" name="Assessments Taken" fill={COLORS.slate} radius={[6, 6, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="participation" name="Participation (%)" stroke={COLORS.blue} strokeWidth={2} dot={false} connectNulls={false} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>
    </div>
  );
};

export default AdvancedSchoolOverviewAnalytics;

