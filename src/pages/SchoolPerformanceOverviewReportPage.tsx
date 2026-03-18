import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { reportsAPI } from '../services/api';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Brush,
  AreaChart,
  Area,
  BarChart,
  Bar,
  ReferenceLine
} from 'recharts';
import { Download, AlertCircle } from 'lucide-react';
import AdvancedSchoolOverviewAnalytics from '../components/reports/AdvancedSchoolOverviewAnalytics';

type Filters = {
  academicYear: string;
  term: string;
  gradeId: string;
  subjectId: string;
  startDate: string;
  endDate: string;
};

const fmtMonth = (isoMonth: string) => {
  try {
    const d = new Date(isoMonth);
    return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  } catch {
    return isoMonth;
  }
};

const downloadCSV = (filename: string, rows: Array<Record<string, any>>) => {
  if (!rows.length) return;
  const headers = Array.from(
    rows.reduce((acc, r) => {
      Object.keys(r).forEach((k) => acc.add(k));
      return acc;
    }, new Set<string>())
  );
  const escape = (v: any) => {
    const s = v === null || v === undefined ? '' : String(v);
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.join(',')]
    .concat(rows.map((r) => headers.map((h) => escape(r[h])).join(',')))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const HeatCell: React.FC<{ value: number | null }> = ({ value }) => {
  const v = value ?? null;
  const pct = v == null ? null : Math.max(0, Math.min(100, v));
  // Red → Yellow → Green
  const color =
    pct == null
      ? '#f3f4f6'
      : pct < 50
      ? `rgba(239, 68, 68, ${0.25 + pct / 200})`
      : pct < 75
      ? `rgba(245, 158, 11, ${0.25 + (pct - 50) / 200})`
      : `rgba(16, 185, 129, ${0.25 + (pct - 75) / 200})`;
  return (
    <div
      className="h-9 w-full rounded-md border border-gray-200"
      style={{ background: color }}
      title={pct == null ? 'No data' : `${pct.toFixed(1)}% mastery`}
    />
  );
};

const Skeleton: React.FC<{ h?: string }> = ({ h = 'h-40' }) => (
  <div className={`w-full ${h} rounded-xl bg-gray-100 animate-pulse`} />
);

const SchoolPerformanceOverviewReportPage: React.FC = () => {
  const [filters, setFilters] = useState<Filters>({
    academicYear: new Date().getFullYear().toString(),
    term: 'all',
    gradeId: 'all',
    subjectId: 'all',
    startDate: '',
    endDate: ''
  });

  const [filterOptions, setFilterOptions] = useState<{
    years: Array<{ year: number }>;
    grades: Array<{ id: number; name: string }>;
    subjects: Array<{ id: number; name: string }>;
    terms: Array<{ id: string; name: string }>;
  } | null>(null);
  const [filterOptionsLoading, setFilterOptionsLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [performanceTrend, setPerformanceTrend] = useState<any[]>([]);
  const [growthTrend, setGrowthTrend] = useState<any[]>([]);
  const [participation, setParticipation] = useState<any[]>([]);
  const [scoreDist, setScoreDist] = useState<any[]>([]);
  const [heatmap, setHeatmap] = useState<{ points: any[]; grades: any[]; competencies: any[] } | null>(null);
  const [passCompletion, setPassCompletion] = useState<any[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [assignedCompletedTrend, setAssignedCompletedTrend] = useState<any[]>([]);

  const [trendMetric, setTrendMetric] = useState<'score' | 'rit' | 'participation'>('score');

  const apiFilters = useMemo(() => {
    const f: any = {
      academicYear: filters.academicYear || 'all',
      term: filters.term || 'all',
      gradeId: filters.gradeId || 'all',
      subjectId: filters.subjectId || 'all'
    };
    if (filters.startDate) f.startDate = filters.startDate;
    if (filters.endDate) f.endDate = filters.endDate;
    return f;
  }, [filters]);

  useEffect(() => {
    let alive = true;
    const loadOptions = async () => {
      try {
        setFilterOptionsLoading(true);
        const data = await reportsAPI.getFilterOptions();
        if (!alive) return;
        setFilterOptions(data);
        // If years returned, default to most recent year instead of local year
        const topYear = data?.years?.[0]?.year;
        if (topYear && filters.academicYear !== String(topYear)) {
          setFilters((p) => ({ ...p, academicYear: String(topYear) }));
        }
      } catch (e) {
        // keep page functional even if options fail
      } finally {
        if (!alive) return;
        setFilterOptionsLoading(false);
      }
    };
    loadOptions();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const [
          o,
          pTrend,
          gTrend,
          part,
          dist,
          heat,
          passComp,
          acTrend
        ] = await Promise.all([
          reportsAPI.getSchoolOverview(apiFilters),
          reportsAPI.getPerformanceTrend(apiFilters),
          reportsAPI.getGrowthTrend({ academicYear: apiFilters.academicYear, gradeId: apiFilters.gradeId, subjectId: apiFilters.subjectId }),
          reportsAPI.getParticipation({ academicYear: apiFilters.academicYear, term: apiFilters.term, subjectId: apiFilters.subjectId }),
          reportsAPI.getScoreDistribution(apiFilters),
          reportsAPI.getCompetencyHeatmap({ subjectId: apiFilters.subjectId }),
          reportsAPI.getPassCompletionTrend(apiFilters),
          reportsAPI.getAssignedCompletedTrend(apiFilters)
        ]);

        if (!alive) return;
        setOverview(o);
        setPerformanceTrend((pTrend?.points || []).map((r: any) => ({
          month: r.month,
          label: fmtMonth(r.month),
          assessments_taken: r.assessments_taken == null ? null : Number(r.assessments_taken),
          avg_score: r.avg_score == null ? null : Number(r.avg_score),
          avg_rit: r.avg_rit == null ? null : Number(r.avg_rit),
          participation_rate: r.participation_rate == null ? null : Number(r.participation_rate)
        })));
        setGrowthTrend((gTrend?.points || []).map((r: any) => ({
          term: r.term,
          avg_rit: r.avg_rit == null ? null : Number(r.avg_rit),
          growth: r.growth == null ? null : Number(r.growth)
        })));
        setParticipation((part?.rows || []).map((r: any) => ({
          gradeId: r.gradeId,
          assigned: Number(r.assigned || 0),
          completed: Number(r.completed || 0),
          pending: Number(r.pending || 0),
          completion_rate: r.completion_rate == null ? null : Number(r.completion_rate)
        })));
        setScoreDist((dist?.rows || []).map((r: any) => ({ ...r, count: Number(r.count || 0) })));
        setHeatmap(heat || null);
        setPassCompletion((passComp?.points || []).map((r: any) => ({
          month: r.month,
          label: fmtMonth(r.month),
          pass_rate: r.pass_rate == null ? null : Number(r.pass_rate),
          completion_rate: r.completion_rate == null ? null : Number(r.completion_rate)
        })));
        setAssignedCompletedTrend((acTrend?.points || []).map((r: any) => ({
          month: r.month,
          label: fmtMonth(r.month),
          assigned: Number(r.assigned || 0),
          completed: Number(r.completed || 0)
        })));
      } catch (e: any) {
        if (!alive) return;
        console.error(e);
        setError(e?.response?.data?.error || 'Failed to load report data.');
      } finally {
        if (!alive) return;
        setLoading(false);
      }
    };
    load();
    return () => {
      alive = false;
    };
  }, [apiFilters]);

  const analyticsRows = useMemo(() => {
    const cur = overview?.current || {};
    const prev = overview?.previous || {};
    const mk = (name: string, curVal: number | null, prevVal: number | null) => {
      const c = curVal == null ? null : Number(curVal);
      const p = prevVal == null ? null : Number(prevVal);
      const change = c != null && p != null && p !== 0 ? ((c - p) / p) * 100 : null;
      const trend = change == null ? '—' : change >= 0 ? '↑' : '↓';
      return { metric: name, current: c, previous: p, changePct: change, trend };
    };
    return [
      mk('Avg Score', cur.avg_score, prev.avg_score),
      mk('Avg RIT', cur.avg_rit, prev.avg_rit),
      mk('Participation Rate', cur.participation_rate, prev.participation_rate),
      mk('Pass Rate', cur.pass_rate, prev.pass_rate),
      mk('Completion Rate', cur.completion_rate, prev.completion_rate)
    ];
  }, [overview]);

  const heatGrid = useMemo(() => {
    if (!heatmap) return null;
    const grades = (heatmap.grades || []).map((g: any) => g.gradeId);
    const comps = (heatmap.competencies || []).map((c: any) => c.id);
    const key = (g: any, c: any) => `${g}::${c}`;
    const by = new Map<string, number>();
    (heatmap.points || []).forEach((p: any) => {
      by.set(key(p.grade_id, p.competency_id), Number(p.mastery_pct || 0));
    });
    return { grades, comps, by };
  }, [heatmap]);

  return (
    <div className="bg-white rounded-[14px] p-5 border border-gray-200" style={{ boxShadow: 'var(--shadow-sm)' }}>
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-5">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">School Performance Overview Report</h2>
          <p className="text-sm text-gray-600 mt-1">
            Analytics-focused view using real assessment + submission + competency data.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadCSV('school_overview_metrics.csv', analyticsRows)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-lg border border-gray-300 bg-white hover:bg-gray-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>
      </div>
      {/* Advanced Filter Panel (no KPI cards) */}
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">Academic Year</label>
            <select
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white disabled:bg-gray-100"
              disabled={filterOptionsLoading || !filterOptions}
              value={filters.academicYear}
              onChange={(e) => setFilters((p) => ({ ...p, academicYear: e.target.value }))}
            >
              <option value="all">All Years</option>
              {(filterOptions?.years?.length ? filterOptions.years : [{ year: Number(filters.academicYear) }]).map((y) => (
                <option key={y.year} value={String(y.year)}>
                  {y.year}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">Term</label>
            <select
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white"
              value={filters.term}
              onChange={(e) => setFilters((p) => ({ ...p, term: e.target.value }))}
            >
              {(filterOptions?.terms?.length
                ? filterOptions.terms
                : [
                    { id: 'all', name: 'All' },
                    { id: 'BOY', name: 'BOY' },
                    { id: 'MOY', name: 'MOY' },
                    { id: 'EOY', name: 'EOY' }
                  ]
              ).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">Grade</label>
            <select
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white disabled:bg-gray-100"
              disabled={filterOptionsLoading || !filterOptions}
              value={filters.gradeId}
              onChange={(e) => setFilters((p) => ({ ...p, gradeId: e.target.value }))}
            >
              <option value="all">All Grades</option>
              {(filterOptions?.grades || []).map((g) => (
                <option key={g.id} value={String(g.id)}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">Subject</label>
            <select
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white disabled:bg-gray-100"
              disabled={filterOptionsLoading || !filterOptions}
              value={filters.subjectId}
              onChange={(e) => setFilters((p) => ({ ...p, subjectId: e.target.value }))}
            >
              <option value="all">All Subjects</option>
              {(filterOptions?.subjects || []).map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">Start Date</label>
            <input
              type="date"
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white"
              value={filters.startDate}
              onChange={(e) => setFilters((p) => ({ ...p, startDate: e.target.value }))}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1">End Date</label>
            <input
              type="date"
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white"
              value={filters.endDate}
              onChange={(e) => setFilters((p) => ({ ...p, endDate: e.target.value }))}
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      )}

      {/* Advanced analytics section (charts-only; skips duplicates) */}
      <AdvancedSchoolOverviewAnalytics
        performanceTrend={performanceTrend}
        passCompletion={passCompletion}
        scoreDist={scoreDist}
        assignedCompletedTrend={assignedCompletedTrend}
        participationSummary={
          overview?.meta
            ? {
                assigned: Number(overview.meta.assigned || 0),
                completed: Number(overview.meta.completed || 0),
                totalStudents: Number(overview.meta.total_students || 0),
                completionRate: Number(overview?.current?.completion_rate || 0)
              }
            : null
        }
      />

      {/* 12-col layout sections */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 1) Performance Trend Analysis */}
        <div className="lg:col-span-12 rounded-xl border border-gray-200 p-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">Performance Trend Analysis</h3>
              <p className="text-xs text-gray-600">Monthly averages + participation (zoom via brush).</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                className={`px-3 py-1.5 text-xs rounded-lg border ${trendMetric === 'score' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-gray-300 text-gray-700'}`}
                onClick={() => setTrendMetric('score')}
                type="button"
              >
                Score
              </button>
              <button
                className={`px-3 py-1.5 text-xs rounded-lg border ${trendMetric === 'rit' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-gray-300 text-gray-700'}`}
                onClick={() => setTrendMetric('rit')}
                type="button"
              >
                RIT
              </button>
              <button
                className={`px-3 py-1.5 text-xs rounded-lg border ${trendMetric === 'participation' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-gray-300 text-gray-700'}`}
                onClick={() => setTrendMetric('participation')}
                type="button"
              >
                Participation
              </button>
            </div>
          </div>

          {loading ? (
            <Skeleton h="h-72" />
          ) : performanceTrend.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-gray-500">No data for selected filters.</div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={performanceTrend} margin={{ top: 10, right: 24, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  {trendMetric === 'score' && (
                    <Line yAxisId="left" type="monotone" dataKey="avg_score" name="Avg Score (%)" stroke="#2563eb" strokeWidth={2} dot={false} />
                  )}
                  {trendMetric === 'rit' && (
                    <Line yAxisId="left" type="monotone" dataKey="avg_rit" name="Avg RIT" stroke="#10b981" strokeWidth={2} dot={false} />
                  )}
                  {trendMetric === 'participation' && (
                    <Line yAxisId="left" type="monotone" dataKey="participation_rate" name="Participation (%)" stroke="#f97316" strokeWidth={2} dot={false} />
                  )}
                  <Brush dataKey="label" height={24} stroke="#94a3b8" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2) Growth Trend Analysis */}
        <div className="lg:col-span-6 rounded-xl border border-gray-200 p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-gray-900">Growth Trend Analysis</h3>
            <p className="text-xs text-gray-600">BOY → MOY → EOY (avg RIT) with growth delta.</p>
          </div>
          {loading ? (
            <Skeleton h="h-64" />
          ) : growthTrend.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No BOY/MOY/EOY data.</div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={growthTrend} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gpos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#10b981" stopOpacity={0.05} />
                    </linearGradient>
                    <linearGradient id="gneg" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#ef4444" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#ef4444" stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="term" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <ReferenceLine y={0} stroke="#e5e7eb" />
                  <Area type="monotone" dataKey="avg_rit" name="Avg RIT" stroke="#0ea5e9" fill="url(#gpos)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 6) Pass Rate & Completion Trend */}
        <div className="lg:col-span-6 rounded-xl border border-gray-200 p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-gray-900">Pass Rate & Completion Trend</h3>
            <p className="text-xs text-gray-600">Dual metrics over time (month).</p>
          </div>
          {loading ? (
            <Skeleton h="h-64" />
          ) : passCompletion.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={passCompletion} margin={{ top: 10, right: 24, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="pass_rate" name="Pass Rate (%)" stroke="#10b981" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="completion_rate" name="Completion Rate (%)" stroke="#6366f1" strokeWidth={2} dot={false} />
                  <Brush dataKey="label" height={24} stroke="#94a3b8" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 3) Participation Analysis – stacked bars */}
        <div className="lg:col-span-7 rounded-xl border border-gray-200 p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-gray-900">Participation Analysis</h3>
            <p className="text-xs text-gray-600">Assigned vs Completed vs Pending (drill-down by grade).</p>
          </div>
          {loading ? (
            <Skeleton h="h-72" />
          ) : participation.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={participation} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="gradeId" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="completed" stackId="a" fill="#10b981" name="Completed" />
                  <Bar dataKey="pending" stackId="a" fill="#f97316" name="Pending" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 4) Score Distribution – Histogram */}
        <div className="lg:col-span-5 rounded-xl border border-gray-200 p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-gray-900">Score Distribution (Histogram)</h3>
            <p className="text-xs text-gray-600">Buckets 0–100 (highlight weak zones).</p>
          </div>
          {loading ? (
            <Skeleton h="h-72" />
          ) : scoreDist.length === 0 ? (
            <div className="h-72 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={scoreDist} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} />
                  <ReferenceLine x="60–70" stroke="#f59e0b" strokeDasharray="4 4" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 5) Competency Mastery Heatmap */}
        <div className="lg:col-span-12 rounded-xl border border-gray-200 p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-gray-900">Competency Mastery Heatmap</h3>
            <p className="text-xs text-gray-600">Grade × Competency mastery (%). Hover cells for details.</p>
          </div>
          {loading ? (
            <Skeleton h="h-64" />
          ) : !heatGrid || heatGrid.comps.length === 0 || heatGrid.grades.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-gray-500">No data.</div>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[980px]">
                <div className="grid" style={{ gridTemplateColumns: `180px repeat(${heatGrid.comps.length}, minmax(42px, 1fr))`, gap: 8 }}>
                  <div className="text-xs font-semibold text-gray-700">Grade \\ Competency</div>
                  {heatGrid.comps.map((cId) => (
                    <div key={cId} className="text-[10px] text-gray-500 text-center truncate" title={`Competency ${cId}`}>
                      C{cId}
                    </div>
                  ))}
                  {heatGrid.grades.map((gId) => (
                    <React.Fragment key={gId}>
                      <div className="text-xs font-semibold text-gray-700 flex items-center">
                        Grade {gId}
                      </div>
                      {heatGrid.comps.map((cId) => {
                        const v = heatGrid.by.get(`${gId}::${cId}`) ?? null;
                        return <HeatCell key={`${gId}-${cId}`} value={v} />;
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 7) Detailed Analytical Table (core) */}
        <div className="lg:col-span-12 rounded-xl border border-gray-200 p-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">Analytical Metrics Table</h3>
              <p className="text-xs text-gray-600">Sortable, exportable, anomaly-highlighted.</p>
            </div>
            <button
              type="button"
              onClick={() => downloadCSV('school_analytics_table.csv', analyticsRows)}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs rounded-lg border border-gray-300 bg-white hover:bg-gray-50"
            >
              <Download className="h-4 w-4" />
              Export
            </button>
          </div>
          {loading ? (
            <Skeleton h="h-48" />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-gray-200">
              <table className="w-full min-w-[900px] table-fixed text-sm">
                <thead className="bg-gray-50">
                  <tr className="border-b border-gray-200">
                    <th className="px-4 py-3 text-left font-semibold text-gray-700 w-[34%]">Metric Name</th>
                    <th className="px-4 py-3 text-right font-semibold text-gray-700 w-[16%]">Current</th>
                    <th className="px-4 py-3 text-right font-semibold text-gray-700 w-[16%]">Previous</th>
                    <th className="px-4 py-3 text-right font-semibold text-gray-700 w-[18%]">% Change</th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-700 w-[16%]">Trend</th>
                  </tr>
                </thead>
                <tbody>
                  {analyticsRows.map((r) => {
                    const bad = r.changePct != null && Math.abs(r.changePct) >= 25;
                    return (
                      <tr key={r.metric} className={`border-b border-gray-100 ${bad ? 'bg-amber-50/40' : 'bg-white'}`}>
                        <td className="px-4 py-3 text-gray-900 font-medium">{r.metric}</td>
                        <td className="px-4 py-3 text-right text-gray-900">{r.current == null ? '—' : Number(r.current).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right text-gray-700">{r.previous == null ? '—' : Number(r.previous).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right text-gray-700">
                          {r.changePct == null ? '—' : `${r.changePct >= 0 ? '+' : ''}${r.changePct.toFixed(1)}%`}
                        </td>
                        <td className="px-4 py-3 text-center font-semibold">
                          <span className={r.changePct == null ? 'text-gray-400' : r.changePct >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                            {r.trend}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SchoolPerformanceOverviewReportPage;

