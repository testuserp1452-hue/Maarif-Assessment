import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ComposedChart,
  ReferenceLine,
  FunnelChart,
  Funnel,
  LabelList
} from 'recharts';
import { reportsAPI } from '../services/api';

const Card: React.FC<{ title: string; subtitle?: string; right?: React.ReactNode; children: React.ReactNode }> = ({ title, subtitle, right, children }) => (
  <div className="rounded-xl border border-gray-200 p-4 bg-white" style={{ boxShadow: 'var(--shadow-sm)' }}>
    <div className="mb-3 flex items-start justify-between gap-3">
      <div>
        <div className="text-sm font-semibold text-gray-900">{title}</div>
        {subtitle ? <div className="text-xs text-gray-600 mt-0.5">{subtitle}</div> : null}
      </div>
      {right ? <div className="flex items-center gap-2">{right}</div> : null}
    </div>
    {children}
  </div>
);

const COLORS = {
  high: '#16a34a',
  med: '#2563eb',
  low: '#dc2626',
  slate: '#94a3b8',
  amber: '#f59e0b',
  grid: '#e2e8f0'
};

/** Rounded “candle” bar palette (grouped chart style): blue → green → orange → purple → red */
const CANDLE_BAR_PALETTE = ['#2563eb', '#16a34a', '#ea580c', '#9333ea', '#dc2626'] as const;

function fmtMonth(m: string) {
  if (!m) return '';
  // m = YYYY-MM-01
  const d = new Date(m);
  if (Number.isNaN(d.getTime())) return m;
  return d.toLocaleString(undefined, { month: 'short', year: '2-digit' });
}

function bandColor(tag: string) {
  if (tag === 'High') return COLORS.high;
  if (tag === 'Medium') return COLORS.med;
  return COLORS.low;
}

function downloadCSV(filename: string, rows: Record<string, any>[]) {
  const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const esc = (v: any) => {
    const s = v == null ? '' : String(v);
    const q = s.includes(',') || s.includes('"') || s.includes('\n');
    const out = s.replace(/"/g, '""');
    return q ? `"${out}"` : out;
  };
  const body = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  const blob = new Blob([body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

type FilterOptions = {
  academicYears?: Array<string | number>;
  terms?: string[];
  grades?: Array<{ id: number; name: string }>;
  subjects?: Array<{ id: number; name: string }>;
};

function normalizePrimitiveOption(input: any): { key: string; value: string; label: string } {
  if (input == null) return { key: '', value: '', label: '' };
  if (typeof input === 'string' || typeof input === 'number') {
    const s = String(input);
    return { key: s, value: s, label: s };
  }
  if (typeof input === 'object') {
    const id = input.id ?? input.value ?? input.code ?? input.key ?? input.name ?? input.label;
    const name = input.name ?? input.label ?? input.value ?? input.id ?? input.code ?? input.key;
    const key = String(id ?? name ?? '');
    return { key, value: key, label: String(name ?? key) };
  }
  const s = String(input);
  return { key: s, value: s, label: s };
}

function normalizeEntityOption(input: any): { key: string; value: string; label: string } {
  if (input == null) return { key: '', value: '', label: '' };
  if (typeof input === 'object') {
    const id = input.id ?? input.value ?? input.gradeId ?? input.subjectId ?? input.code ?? input.key ?? input.name ?? input.label;
    const name = input.name ?? input.label ?? input.code ?? input.title ?? id;
    const key = String(id ?? name ?? '');
    return { key, value: key, label: String(name ?? key) };
  }
  const s = String(input);
  return { key: s, value: s, label: s };
}

export default function SchoolStudentPerformanceReportPage() {
  const [opts, setOpts] = useState<FilterOptions | null>(null);
  const [academicYear, setAcademicYear] = useState<string>('all');
  const [term, setTerm] = useState<string>('all');
  const [gradeId, setGradeId] = useState<string>('all');
  const [subjectId, setSubjectId] = useState<string>('all');
  const [teacherId, setTeacherId] = useState<string>('all'); // placeholder until we wire real teacher options
  const [compare, setCompare] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  const [q, setQ] = useState('');
  const [tagFilter, setTagFilter] = useState<'all' | 'High' | 'Medium' | 'Low'>('all');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [modalStudent, setModalStudent] = useState<any>(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [heatmapPage, setHeatmapPage] = useState(1);
  const [studentTablePage, setStudentTablePage] = useState(1);

  useEffect(() => {
    let alive = true;
    const loadOpts = async () => {
      try {
        const o = await reportsAPI.getFilterOptions();
        if (!alive) return;
        setOpts(o || null);
      } catch {
        if (!alive) return;
        setOpts(null);
      }
    };
    loadOpts();
    return () => {
      alive = false;
    };
  }, []);

  const filters = useMemo(
    () => ({
      academicYear,
      term,
      gradeId,
      subjectId,
      teacherId,
      // compare toggle is included in UI; backend can use it later (kept for future without breaking)
      compare: compare ? '1' : '0'
    }),
    [academicYear, term, gradeId, subjectId, teacherId, compare]
  );

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        setLoading(true);
        setError(null);
        const resp = await reportsAPI.getStudentPerformanceReport(filters as any);
        if (!alive) return;
        setData(resp);
      } catch (e: any) {
        if (!alive) return;
        setError(e?.response?.data?.error || 'Failed to load student performance report.');
      } finally {
        if (!alive) return;
        setLoading(false);
      }
    };
    load();
    return () => {
      alive = false;
    };
  }, [filters]);

  const rows = (data?.rows || []) as any[];

  const filteredRows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (tagFilter !== 'all' && r.performanceTag !== tagFilter) return false;
      if (!s) return true;
      return String(r.name || '').toLowerCase().includes(s) || String(r.gradeName || '').toLowerCase().includes(s);
    });
  }, [rows, q, tagFilter]);

  const studentTablePageSize = 10;
  const studentTableTotalPages = Math.max(1, Math.ceil(filteredRows.length / studentTablePageSize));
  const studentTableStart = (studentTablePage - 1) * studentTablePageSize;
  const paginatedStudentRows = filteredRows.slice(studentTableStart, studentTableStart + studentTablePageSize);

  const scatter = useMemo(() => {
    return filteredRows
      .filter((r) => r.rit != null && r.avgScore != null)
      .map((r) => ({
        studentId: r.studentId,
        name: r.name,
        tag: r.performanceTag,
        rit: r.rit,
        avgScore: r.avgScore,
        growth: r.growth == null ? 0 : r.growth
      }));
  }, [filteredRows]);

  const segmentationPie = data?.segmentationPie || [];
  const histogram = data?.histogram || [];

  const histogramChartData = useMemo(() => {
    const rows = (histogram || []) as Array<{ bucket: string; count: number }>;
    const total = rows.reduce((acc, row) => acc + (Number(row.count) || 0), 0);
    return rows.map((row) => ({
      ...row,
      pct: total > 0 ? Math.round((Number(row.count) / total) * 1000) / 10 : 0
    }));
  }, [histogram]);
  const box = data?.box || {};
  const donut = data?.participationDonut || [];
  const funnel = data?.funnel || { assigned: 0, started: 0, completed: 0 };
  const timeScatter = (data?.timeSpentScatter || []).slice(0, 2000);
  const topTrend = (data?.topTrend || []).map((p: any) => ({ ...p, label: fmtMonth(p.month) }));
  const topStudents = data?.topStudents || [];
  const heatmap = data?.heatmap || { students: [], competencies: [], cells: [] };
  const heatmapStudents = heatmap.students || [];
  const heatmapPageSize = 10;
  const heatmapTotalPages = Math.max(1, Math.ceil(heatmapStudents.length / heatmapPageSize));
  const heatmapStart = (heatmapPage - 1) * heatmapPageSize;
  const heatmapPaginatedStudents = heatmapStudents.slice(heatmapStart, heatmapStart + heatmapPageSize);

  const heatCells = useMemo(() => {
    const m = new Map<string, any>();
    (heatmap.cells || []).forEach((c: any) => m.set(`${c.studentId}::${c.competencyId}`, c.masteryPct));
    return m;
  }, [heatmap]);

  useEffect(() => {
    setHeatmapPage(1);
  }, [academicYear, term, gradeId, subjectId, teacherId, compare]);

  useEffect(() => {
    if (heatmapPage > heatmapTotalPages) {
      setHeatmapPage(heatmapTotalPages);
    }
  }, [heatmapPage, heatmapTotalPages]);

  useEffect(() => {
    setStudentTablePage(1);
    setExpanded(null);
  }, [q, tagFilter, academicYear, term, gradeId, subjectId, teacherId, compare]);

  useEffect(() => {
    if (studentTablePage > studentTableTotalPages) {
      setStudentTablePage(studentTableTotalPages);
    }
  }, [studentTablePage, studentTableTotalPages]);

  const openStudent = async (studentId: number) => {
    try {
      setModalLoading(true);
      setModalStudent(null);
      const resp = await reportsAPI.getStudentPerformanceReport({ ...(filters as any), studentId });
      setModalStudent(resp?.drilldown || null);
    } finally {
      setModalLoading(false);
    }
  };

  const scoreBoxData = useMemo(() => {
    if (box?.min == null) return [];
    // Render-friendly single category
    return [
      {
        name: 'Scores',
        min: box.min,
        q1: box.q1,
        median: box.median,
        q3: box.q3,
        max: box.max
      }
    ];
  }, [box]);

  const insights = useMemo(() => {
    const n = rows.length || 0;
    const risk = rows.filter((r) => r.performanceTag === 'Low').length;
    const high = rows.filter((r) => r.performanceTag === 'High').length;
    const top20 = rows
      .filter((r) => r.avgScore != null)
      .slice()
      .sort((a, b) => Number(b.avgScore) - Number(a.avgScore))
      .slice(0, Math.max(1, Math.round(n * 0.2)));
    const top20HighScoreShare =
      rows.some((r) => r.avgScore != null) && top20.length
        ? Math.round(
            (top20.reduce((acc, r) => acc + Number(r.avgScore || 0), 0) /
              Math.max(1, rows.filter((r) => r.avgScore != null).reduce((acc, r) => acc + Number(r.avgScore || 0), 0))) *
              100
          )
        : null;
    return [
      { label: 'At-risk students', value: n ? `${Math.round((risk / n) * 100)}%` : '—', tone: 'bad' },
      { label: 'High performers', value: n ? `${Math.round((high / n) * 100)}%` : '—', tone: 'good' },
      { label: 'Top 20% score share', value: top20HighScoreShare == null ? '—' : `${top20HighScoreShare}%`, tone: 'neutral' }
    ];
  }, [rows]);

  return (
    <div className="bg-white rounded-[14px] p-5 border border-gray-200" style={{ boxShadow: 'var(--shadow-sm)' }}>
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
        <div>
          <div className="text-base font-semibold text-gray-900">Student Performance Report</div>
          <div className="text-xs text-gray-600 mt-1">Advanced analytics view for individual student performance (charts only).</div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => downloadCSV('student-performance.csv', rows)}
            className="px-3 py-2 text-xs rounded-lg border border-gray-300 bg-white hover:bg-gray-50"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 text-xs rounded-lg border border-gray-300 bg-white hover:bg-gray-50"
          >
            Export PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-4 grid grid-cols-1 md:grid-cols-6 gap-3">
        <div>
          <div className="text-[11px] text-gray-600 mb-1">Academic Year</div>
          <select value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300">
            <option value="all">All Years</option>
            {(opts?.academicYears || []).map((y: any) => (
              <option key={normalizePrimitiveOption(y).key} value={normalizePrimitiveOption(y).value}>
                {normalizePrimitiveOption(y).label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="text-[11px] text-gray-600 mb-1">Term</div>
          <select value={term} onChange={(e) => setTerm(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300">
            <option value="all">All</option>
            {(opts?.terms || []).map((t) => (
              <option key={normalizePrimitiveOption(t).key} value={normalizePrimitiveOption(t).value}>
                {normalizePrimitiveOption(t).label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="text-[11px] text-gray-600 mb-1">Grade</div>
          <select value={gradeId} onChange={(e) => setGradeId(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300">
            <option value="all">All Grades</option>
            {(opts?.grades || []).map((g) => (
              <option key={normalizeEntityOption(g).key} value={normalizeEntityOption(g).value}>
                {normalizeEntityOption(g).label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="text-[11px] text-gray-600 mb-1">Subject</div>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300">
            <option value="all">All Subjects</option>
            {(opts?.subjects || []).map((s) => (
              <option key={normalizeEntityOption(s).key} value={normalizeEntityOption(s).value}>
                {normalizeEntityOption(s).label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="text-[11px] text-gray-600 mb-1">Teacher</div>
          <select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300">
            <option value="all">All Teachers</option>
            <option value="all">(From assignments)</option>
          </select>
        </div>
        <div className="flex items-end">
          <label className="inline-flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
            Compare toggle (this vs last)
          </label>
        </div>
      </div>

      {loading ? (
        <div className="mt-6 text-sm text-gray-500">Loading student analytics…</div>
      ) : error ? (
        <div className="mt-6 text-sm text-red-600">{error}</div>
      ) : (
        <>
          {/* Advanced Insights Panel (visual indicators, no KPIs) */}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
            {insights.map((i) => (
              <Card
                key={i.label}
                title={i.label}
                subtitle="Signal derived from selected filters."
                right={<span className={`text-xs font-semibold ${i.tone === 'bad' ? 'text-red-700' : i.tone === 'good' ? 'text-emerald-700' : 'text-slate-700'}`}>{i.value}</span>}
              >
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-2 ${i.tone === 'bad' ? 'bg-red-400' : i.tone === 'good' ? 'bg-emerald-400' : 'bg-slate-400'}`}
                    style={{ width: `${Math.min(100, Math.max(6, parseInt(String(i.value || '0'), 10) || 0))}%` }}
                  />
                </div>
              </Card>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Scatter (RIT vs Score) */}
            <div className="xl:col-span-8">
              <Card
                title="Student performance distribution (Scatter)"
                subtitle="X=RIT, Y=Avg Score, size=Growth, color=band. Click a dot to drill-down."
                right={
                  <div className="flex items-center gap-2">
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search student…"
                      className="px-3 py-2 text-sm rounded-lg border border-gray-300 w-56"
                    />
                    <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value as any)} className="px-3 py-2 text-sm rounded-lg border border-gray-300">
                      <option value="all">All</option>
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Risk</option>
                    </select>
                  </div>
                }
              >
                <div className="h-[420px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 6 }}>
                      <CartesianGrid stroke={COLORS.grid} strokeDasharray="4 4" />
                      <XAxis dataKey="rit" type="number" domain={[150, 250]} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis dataKey="avgScore" type="number" domain={[30, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <ZAxis dataKey="growth" range={[60, 220]} />
                      <Tooltip
                        cursor={{ strokeDasharray: '3 3' }}
                        content={({ active, payload }: any) => {
                          if (!active || !payload?.length) return null;
                          const p = payload[0].payload;
                          return (
                            <div className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs shadow-sm">
                              <div className="font-semibold text-gray-900">{p.name}</div>
                              <div className="text-gray-700">RIT: {Number(p.rit).toFixed(1)}</div>
                              <div className="text-gray-700">Avg Score: {Number(p.avgScore).toFixed(1)}%</div>
                              <div className="text-gray-700">Growth: {Number(p.growth).toFixed(1)}</div>
                              <div className="mt-1 font-semibold" style={{ color: bandColor(p.tag) }}>
                                {p.tag === 'Low' ? 'At Risk' : p.tag}
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Legend />
                      {(['High', 'Medium', 'Low'] as const).map((tag) => (
                        <Scatter
                          key={tag}
                          name={tag === 'Low' ? 'At Risk' : tag}
                          data={scatter.filter((p) => p.tag === tag)}
                          fill={bandColor(tag)}
                          onClick={(p: any) => openStudent(Number(p?.studentId))}
                          isAnimationActive
                        />
                      ))}
                      <ReferenceLine y={60} stroke="#fca5a5" strokeDasharray="6 6" />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            {/* Segmentation pie */}
            <div className="xl:col-span-4">
              <Card title="Student segmentation" subtitle="Classification: High / Medium / At Risk.">
                <div className="h-[420px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Tooltip />
                      <Legend />
                      <Pie data={segmentationPie} dataKey="value" nameKey="name" innerRadius={60} outerRadius={110} paddingAngle={2}>
                        {segmentationPie.map((p: any, idx: number) => (
                          <Cell key={idx} fill={idx === 0 ? COLORS.high : idx === 1 ? COLORS.med : COLORS.low} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            {/* Histogram + Box plot */}
            <div className="xl:col-span-7">
              <Card
                title="Average score distribution (Histogram)"
                subtitle="Buckets: 0–40, 40–60, 60–75, 75–90, 90–100 — bar height = % of students in each bucket"
              >
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={histogramChartData}
                      margin={{ top: 10, right: 12, left: 0, bottom: 6 }}
                      barCategoryGap="20%"
                      barGap={4}
                    >
                      <CartesianGrid stroke="#cbd5e1" strokeOpacity={0.65} vertical={false} />
                      <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: '#64748b' }} interval={0} />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 25, 50, 75, 100]}
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        tickFormatter={(v) => `${v}%`}
                        width={40}
                      />
                      <Tooltip
                        content={({ active, payload, label }: any) => {
                          if (!active || !payload?.length) return null;
                          const p = payload[0].payload as { bucket?: string; count?: number; pct?: number };
                          return (
                            <div className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs shadow-sm">
                              <div className="font-semibold text-gray-900">{label}</div>
                              <div className="text-gray-700">{p.pct ?? 0}% of students</div>
                              <div className="text-gray-500">Count: {p.count ?? 0}</div>
                            </div>
                          );
                        }}
                      />
                      <Bar dataKey="pct" name="% of students" radius={[14, 14, 0, 0]} maxBarSize={44}>
                        {histogramChartData.map((_, index) => (
                          <Cell key={`hist-${index}`} fill={CANDLE_BAR_PALETTE[index % CANDLE_BAR_PALETTE.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
            <div className="xl:col-span-5">
              <Card title="Score spread (Box Plot)" subtitle="Median, quartiles and whiskers across student avg score.">
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={scoreBoxData} margin={{ top: 10, right: 16, left: 0, bottom: 6 }}>
                      <CartesianGrid stroke={COLORS.grid} strokeDasharray="4 4" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip />
                      {/* IQR box */}
                      <Bar dataKey="q3" stackId="a" fill="rgba(37,99,235,0.10)" />
                      <Bar dataKey="q1" stackId="a" fill="rgba(37,99,235,0.35)" />
                      {/* Whiskers + median */}
                      <ReferenceLine y={box?.median ?? 0} stroke="#1d4ed8" strokeWidth={2} />
                      <ReferenceLine y={box?.min ?? 0} stroke="#94a3b8" strokeDasharray="4 4" />
                      <ReferenceLine y={box?.max ?? 0} stroke="#94a3b8" strokeDasharray="4 4" />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 text-[11px] text-gray-500">Box plot is rendered with reference lines to keep UI clean and readable.</div>
              </Card>
            </div>

            {/* Growth analysis + Participation & Engagement */}
            <div className="xl:col-span-7">
              <Card title="Top 10 student trend (Multi-line)" subtitle="Monthly avg score for top performers under current filters.">
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={topTrend} margin={{ top: 10, right: 16, left: 0, bottom: 6 }}>
                      <CartesianGrid stroke={COLORS.grid} strokeDasharray="4 4" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip />
                      <Legend />
                      {topStudents.slice(0, 10).map((s: any, idx: number) => (
                        <Line key={s.studentId} type="monotone" dataKey={`s${s.studentId}`} name={s.name} stroke={idx % 2 === 0 ? '#60a5fa' : '#34d399'} dot={false} />
                      ))}
                      <ReferenceLine y={60} stroke="#fca5a5" strokeDasharray="6 6" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            <div className="xl:col-span-5">
              <Card title="Participation & engagement" subtitle="Donut + Funnel (Assigned → Started → Completed)">
                <div className="grid grid-cols-1 gap-3">
                  <div className="h-40">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Tooltip />
                        <Legend />
                        <Pie data={donut} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70} paddingAngle={2}>
                          {donut.map((p: any, idx: number) => (
                            <Cell key={idx} fill={idx === 0 ? '#34d399' : '#fde68a'} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="h-40">
                    <ResponsiveContainer width="100%" height="100%">
                      <FunnelChart>
                        <Tooltip />
                        <Funnel
                          data={[
                            { name: 'Assigned', value: funnel.assigned },
                            { name: 'Started', value: funnel.started },
                            { name: 'Completed', value: funnel.completed }
                          ]}
                          dataKey="value"
                          nameKey="name"
                          isAnimationActive
                        >
                          <LabelList position="right" fill="#334155" stroke="none" dataKey="name" />
                        </Funnel>
                      </FunnelChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </Card>
            </div>

            {/* Time spent vs score scatter */}
            <div className="xl:col-span-6">
              <Card title="Time spent vs score (Scatter)" subtitle="Detect disengagement (low time, low score) and inefficiency (high time, low score).">
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 6 }}>
                      <CartesianGrid stroke={COLORS.grid} strokeDasharray="4 4" />
                      <XAxis dataKey="minutes" name="Minutes" type="number" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis dataKey="score" name="Score" type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip />
                      <Scatter data={timeScatter} fill="#a78bfa" />
                      <ReferenceLine y={60} stroke="#fca5a5" strokeDasharray="6 6" />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            {/* Competency heatmap */}
            <div className="xl:col-span-6">
              <Card title="Competency mastery heatmap" subtitle="Students × Competencies (top competencies by attempts). Click student name for drill-down.">
                <div className="overflow-auto border border-gray-200 rounded-lg">
                  <table className="min-w-[900px] w-full text-xs">
                    <thead className="bg-gray-50 sticky top-0">
                      <tr>
                        <th className="text-left px-3 py-2 border-b border-gray-200">Student</th>
                        {(heatmap.competencies || []).map((c: any) => (
                          <th key={c.competencyId} className="text-left px-2 py-2 border-b border-gray-200">
                            {c.code || c.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {heatmapPaginatedStudents.map((s: any) => (
                        <tr key={s.studentId} className="hover:bg-gray-50">
                          <td className="px-3 py-2 border-b border-gray-100 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openStudent(Number(s.studentId))}
                              className="text-blue-700 hover:underline font-semibold"
                            >
                              {s.name}
                            </button>
                            <div className="text-[11px] text-gray-500">{s.gradeName}</div>
                          </td>
                          {(heatmap.competencies || []).map((c: any) => {
                            const v = heatCells.get(`${s.studentId}::${c.competencyId}`);
                            const pct = v == null ? null : Number(v);
                            const bg =
                              pct == null
                                ? '#f8fafc'
                                : pct >= 80
                                ? 'rgba(52,211,153,0.35)'
                                : pct >= 60
                                ? 'rgba(96,165,250,0.30)'
                                : 'rgba(252,165,165,0.35)';
                            return (
                              <td key={c.competencyId} className="px-2 py-2 border-b border-gray-100" style={{ background: bg }}>
                                {pct == null ? '—' : `${pct.toFixed(0)}%`}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <div className="text-[11px] text-gray-500">
                    Showing {heatmapStudents.length ? heatmapStart + 1 : 0}-
                    {Math.min(heatmapStart + heatmapPageSize, heatmapStudents.length)} of {heatmapStudents.length} students
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setHeatmapPage((p) => Math.max(1, p - 1))}
                      disabled={heatmapPage <= 1}
                      className="px-2.5 py-1.5 text-xs rounded border border-gray-300 bg-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                    >
                      Previous
                    </button>
                    <div className="text-xs text-gray-700">
                      Page {heatmapPage} of {heatmapTotalPages}
                    </div>
                    <button
                      type="button"
                      onClick={() => setHeatmapPage((p) => Math.min(heatmapTotalPages, p + 1))}
                      disabled={heatmapPage >= heatmapTotalPages}
                      className="px-2.5 py-1.5 text-xs rounded border border-gray-300 bg-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </Card>
            </div>

            {/* Advanced student table */}
            <div className="xl:col-span-12">
              <Card
                title="Advanced student table (interactive)"
                subtitle="Search, filter, sort, expand rows for drill-down charts."
                right={
                  <div className="text-xs text-gray-600">
                    Click a row to expand • Click “View” to open drill-down modal
                  </div>
                }
              >
                <div className="overflow-auto border border-gray-200 rounded-lg">
                  <table className="min-w-[1100px] w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        {['Student Name', 'Grade', 'Avg Score', 'RIT', 'Growth', 'Participation %', 'Competency %', 'Tag', ''].map((h) => (
                          <th key={h} className="text-left px-3 py-2 text-xs font-semibold text-gray-700 border-b border-gray-200">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedStudentRows.map((r) => {
                        const isRisk = r.performanceTag === 'Low';
                        const isHigh = r.performanceTag === 'High';
                        return (
                          <React.Fragment key={r.studentId}>
                            <tr
                              className={`border-b border-gray-100 hover:bg-gray-50 cursor-pointer ${isRisk ? 'bg-red-50/30' : isHigh ? 'bg-emerald-50/30' : ''}`}
                              onClick={() => setExpanded((x) => (x === r.studentId ? null : r.studentId))}
                            >
                              <td className="px-3 py-2 font-semibold text-gray-900">{r.name}</td>
                              <td className="px-3 py-2 text-gray-700">{r.gradeName || '—'}</td>
                              <td className="px-3 py-2 text-gray-700">{r.avgScore == null ? '—' : `${Number(r.avgScore).toFixed(1)}%`}</td>
                              <td className="px-3 py-2 text-gray-700">{r.rit == null ? '—' : Number(r.rit).toFixed(1)}</td>
                              <td className="px-3 py-2 text-gray-700">{r.growth == null ? '—' : Number(r.growth).toFixed(1)}</td>
                              <td className="px-3 py-2 text-gray-700">{r.participation == null ? '—' : `${Number(r.participation).toFixed(0)}%`}</td>
                              <td className="px-3 py-2 text-gray-700">{r.competencyMastery == null ? '—' : `${Number(r.competencyMastery).toFixed(0)}%`}</td>
                              <td className="px-3 py-2">
                                <span
                                  className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${
                                    isHigh
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : isRisk
                                      ? 'bg-red-50 text-red-800 border-red-200'
                                      : 'bg-blue-50 text-blue-800 border-blue-200'
                                  }`}
                                >
                                  {isRisk ? 'At Risk' : r.performanceTag}
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openStudent(Number(r.studentId));
                                  }}
                                  className="px-3 py-1.5 text-xs rounded-lg border border-gray-300 hover:bg-gray-50"
                                >
                                  View
                                </button>
                              </td>
                            </tr>
                            {expanded === r.studentId ? (
                              <tr className="bg-white">
                                <td colSpan={9} className="px-3 py-3">
                                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                                    <div className="rounded-lg border border-gray-200 p-3">
                                      <div className="text-xs font-semibold text-gray-900">Participation</div>
                                      <div className="mt-2 h-2 bg-slate-100 rounded-full overflow-hidden">
                                        <div className="h-2 bg-emerald-400" style={{ width: `${Math.min(100, Math.max(0, Number(r.participation || 0)))}%` }} />
                                      </div>
                                    </div>
                                    <div className="rounded-lg border border-gray-200 p-3">
                                      <div className="text-xs font-semibold text-gray-900">Score band</div>
                                      <div className="mt-2 h-2 bg-slate-100 rounded-full overflow-hidden">
                                        <div className="h-2" style={{ width: `${Math.min(100, Math.max(0, Number(r.avgScore || 0)))}%`, background: bandColor(r.performanceTag) }} />
                                      </div>
                                    </div>
                                    <div className="rounded-lg border border-gray-200 p-3">
                                      <div className="text-xs font-semibold text-gray-900">Growth indicator</div>
                                      <div className="mt-1 text-xs text-gray-600">Bubble size in scatter matches growth.</div>
                                      <div className="mt-2 text-sm font-semibold" style={{ color: (r.growth ?? 0) >= 0 ? '#16a34a' : '#dc2626' }}>
                                        {r.growth == null ? '—' : `${Number(r.growth).toFixed(1)}`}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            ) : null}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <div className="text-[11px] text-gray-500">
                    Showing {filteredRows.length ? studentTableStart + 1 : 0}-
                    {Math.min(studentTableStart + studentTablePageSize, filteredRows.length)} of {filteredRows.length} students
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStudentTablePage((p) => Math.max(1, p - 1))}
                      disabled={studentTablePage <= 1}
                      className="px-2.5 py-1.5 text-xs rounded border border-gray-300 bg-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                    >
                      Previous
                    </button>
                    <div className="text-xs text-gray-700">
                      Page {studentTablePage} of {studentTableTotalPages}
                    </div>
                    <button
                      type="button"
                      onClick={() => setStudentTablePage((p) => Math.min(studentTableTotalPages, p + 1))}
                      disabled={studentTablePage >= studentTableTotalPages}
                      className="px-2.5 py-1.5 text-xs rounded border border-gray-300 bg-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </Card>
            </div>
          </div>

          {/* Drill-down modal */}
          {modalLoading || modalStudent ? (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
              <div className="w-full max-w-5xl bg-white rounded-2xl border border-gray-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-gray-900">Student drill-down</div>
                    <div className="text-xs text-gray-600">Growth trend, competency profile, and growth contributions.</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalStudent(null);
                    }}
                    className="px-3 py-1.5 text-xs rounded-lg border border-gray-300 hover:bg-gray-50"
                  >
                    Close
                  </button>
                </div>
                <div className="p-5">
                  {modalLoading ? (
                    <div className="text-sm text-gray-500">Loading drill-down…</div>
                  ) : !modalStudent ? (
                    <div className="text-sm text-gray-500">No drill-down data available.</div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-6">
                        <Card title="Growth trend (BOY → MOY → EOY)" subtitle="RIT and Score movement across terms.">
                          <div className="h-64">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={modalStudent.growthLine || []}>
                                <CartesianGrid stroke={COLORS.grid} strokeDasharray="4 4" vertical={false} />
                                <XAxis dataKey="term" tick={{ fontSize: 11, fill: '#64748b' }} />
                                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748b' }} />
                                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                                <Tooltip />
                                <Legend />
                                <Line yAxisId="left" type="monotone" dataKey="rit" name="RIT" stroke="#60a5fa" strokeWidth={2.5} dot />
                                <Line yAxisId="right" type="monotone" dataKey="score" name="Score (%)" stroke="#34d399" strokeWidth={2.5} dot />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        </Card>
                      </div>

                      <div className="lg:col-span-6">
                        <Card title="Competency profile (Radar)" subtitle="Mastery % for top competencies.">
                          <div className="h-64">
                            <ResponsiveContainer width="100%" height="100%">
                              <RadarChart data={modalStudent.radar || []}>
                                <PolarGrid />
                                <PolarAngleAxis dataKey="competency" tick={{ fontSize: 10 }} />
                                <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                                <Tooltip />
                                <Radar dataKey="mastery" stroke="#2563eb" fill="#93c5fd" fillOpacity={0.55} />
                              </RadarChart>
                            </ResponsiveContainer>
                          </div>
                        </Card>
                      </div>

                      <div className="lg:col-span-12">
                        <Card title="Growth contribution per assessment (Waterfall)" subtitle="Delta RIT between consecutive assessments (approx waterfall).">
                          <div className="h-72">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={modalStudent.waterfall || []} margin={{ top: 10, right: 16, left: 0, bottom: 6 }}>
                                <CartesianGrid stroke={COLORS.grid} strokeDasharray="4 4" vertical={false} />
                                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                                <Tooltip />
                                <Bar dataKey="delta" name="Δ RIT" fill="#a78bfa" radius={[8, 8, 0, 0]} />
                                <ReferenceLine y={0} stroke="#94a3b8" />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </Card>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

