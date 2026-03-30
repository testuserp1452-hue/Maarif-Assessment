import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell
} from 'recharts';
import { FileSpreadsheet, Printer, Share2, TrendingDown, TrendingUp } from 'lucide-react';
import { regionsAPI, gradesAPI, subjectsAPI } from '../../services/api';

type TrendLine = { id: number; name: string; points: { dateLabel: string; avgScorePct: number; n: number }[] };
type CmpRow = { id: number; name: string; avgScorePct: number; sampleSize: number };
type DistRow = { id: number; name: string; low: number; belowAvg: number; average: number; high: number; totalN: number };
type AnalyticsPayload = {
  performanceTrend: { byRegion: TrendLine[]; bySchool: TrendLine[] };
  performanceComparison: { region: CmpRow[]; school: CmpRow[]; grade: CmpRow[]; subject: CmpRow[] };
  distribution: { byRegion: DistRow[]; bySchool: DistRow[] };
  subjectMatrix: { subjects: { id: number; name: string }[]; byRegion: { regionId: number; name: string; scores: Record<number, number> }[] };
  gradeWise: { gradeId: number; gradeName: string; avgScorePct: number; sampleSize: number }[];
  topLowSegments: {
    topRegion: { id: number; name: string; avgScorePct: number } | null;
    lowestRegion: { id: number; name: string; avgScorePct: number } | null;
    topSchool: { id: number; name: string; avgScorePct: number } | null;
    lowestSchool: { id: number; name: string; avgScorePct: number } | null;
    bestGrade: { id: number; name: string; avgScorePct: number } | null;
    weakestGrade: { id: number; name: string; avgScorePct: number } | null;
  };
  growthComparison: {
    byRegion: { id: number; name: string; points: { label: string; growthPct: number; avgScorePct: number }[] }[];
    bySchool: { id: number; name: string; points: { label: string; growthPct: number; avgScorePct: number }[] }[];
  };
  customComparison: {
    dim1Key: number | string;
    dim1Label: string;
    dim2Key: number | string | null;
    dim2Label: string | null;
    avgScorePct: number;
    sampleSize: number;
  }[];
  insights: { severity: string; text: string }[];
  meta: { recordCount: number; customDim1?: string; customDim2?: string | null };
};

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f43f5e', '#84cc16'];

const MultiSelect: React.FC<{
  label: string;
  options: { id: number; name: string }[];
  selected: number[];
  onChange: (ids: number[]) => void;
}> = ({ label, options, selected, onChange }) => {
  const [open, setOpen] = useState(false);
  const toggle = (id: number) => {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id));
    else onChange([...selected, id]);
  };
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm"
      >
        <span className="mr-2 text-gray-500">{label}</span>
        <span className="text-gray-900">{selected.length ? `${selected.length} selected` : 'All'}</span>
      </button>
      {open && (
        <div className="absolute z-40 mt-1 max-h-52 w-full overflow-auto rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
          {options.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
              <input type="checkbox" checked={selected.includes(o.id)} onChange={() => toggle(o.id)} />
              {o.name}
            </label>
          ))}
          {!options.length && <div className="text-xs text-gray-500">No options</div>}
        </div>
      )}
    </div>
  );
};

function mergeTrendLines(lines: TrendLine[], maxSeries = 8): { rows: Record<string, number | string | null>[]; keys: string[] } {
  const trimmed = lines.slice(0, maxSeries);
  const dateSet = new Set<string>();
  trimmed.forEach((l) => l.points.forEach((p) => dateSet.add(p.dateLabel)));
  const dates = [...dateSet].sort();
  const keys = trimmed.map((l) => l.name);
  const rows = dates.map((d) => {
    const row: Record<string, number | string | null> = { dateLabel: d };
    trimmed.forEach((l) => {
      const pt = l.points.find((p) => p.dateLabel === d);
      row[l.name] = pt != null ? pt.avgScorePct : null;
    });
    return row;
  });
  return { rows, keys };
}

function mergeGrowthLines(
  series: { id: number; name: string; points: { label: string; growthPct: number; avgScorePct: number }[] }[],
  maxSeries = 8
) {
  const trimmed = series.slice(0, maxSeries);
  const labelSet = new Set<string>();
  trimmed.forEach((s) => s.points.forEach((p) => labelSet.add(p.label)));
  const labels = [...labelSet].sort();
  const keys = trimmed.map((s) => s.name);
  const rows = labels.map((lb) => {
    const row: Record<string, number | string | null> = { label: lb };
    trimmed.forEach((s) => {
      const pt = s.points.find((p) => p.label === lb);
      row[s.name] = pt != null ? pt.growthPct : null;
    });
    return row;
  });
  return { rows, keys };
}

function heatColor(v: number | undefined) {
  if (v == null || Number.isNaN(v)) return '#f1f5f9';
  if (v < 50) return '#fecaca';
  if (v < 65) return '#fed7aa';
  if (v < 80) return '#fef08a';
  return '#bbf7d0';
}

const SuperintendentStudentPerformanceTab: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<AnalyticsPayload | null>(null);

  const [regions, setRegions] = useState<any[]>([]);
  const [schools, setSchools] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<{ id: number; name: string }[]>([]);

  const [regionIds, setRegionIds] = useState<number[]>([]);
  const [schoolIds, setSchoolIds] = useState<number[]>([]);
  const [gradeIds, setGradeIds] = useState<number[]>([]);
  const [subjectIds, setSubjectIds] = useState<number[]>([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [trendMode, setTrendMode] = useState<'region' | 'school'>('region');
  const [comparisonDimension, setComparisonDimension] = useState<'region' | 'school' | 'grade' | 'subject'>('region');
  const [distributionMode, setDistributionMode] = useState<'region' | 'school'>('region');
  const [growthMode, setGrowthMode] = useState<'region' | 'school'>('region');

  const [customDim1, setCustomDim1] = useState<'region' | 'school' | 'grade' | 'subject'>('region');
  const [customDim2, setCustomDim2] = useState<'' | 'region' | 'school' | 'grade' | 'subject'>('grade');

  useEffect(() => {
    const load = async () => {
      try {
        const [reg, sch, gr, sub] = await Promise.all([
          regionsAPI.getMyRegion(),
          regionsAPI.getMyRegionSchools(),
          gradesAPI.getActive().catch(() => []),
          subjectsAPI.getAll().catch(() => [])
        ]);
        setRegions(Array.isArray(reg?.regions) ? reg.regions : []);
        setSchools(Array.isArray(sch?.schools) ? sch.schools : []);
        setGrades(Array.isArray(gr) ? gr : []);
        setSubjects(Array.isArray(sub) ? sub : []);
      } catch {
        /* ignore */
      }
    };
    load();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const t = window.setTimeout(async () => {
      try {
        const raw = await regionsAPI.getMyRegionAssignments();
        if (cancelled) return;
        const list = Array.isArray(raw) ? raw : [];
        setAssignments(list.map((a: any) => ({ id: Number(a.id), name: String(a.name || `Assignment ${a.id}`) })));
      } catch {
        /* ignore */
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, []);

  const regionOptions = useMemo(
    () => regions.map((r) => ({ id: Number(r.id || r.region_id), name: r.name || r.region_name || `Region ${r.id}` })),
    [regions]
  );

  const schoolOptions = useMemo(() => {
    return schools
      .filter((s) => !regionIds.length || regionIds.includes(Number(s.region_id || s.regionId)))
      .map((s) => ({ id: Number(s.id), name: s.name || s.school_name || `School ${s.id}` }));
  }, [schools, regionIds]);

  const gradeOptions = useMemo(
    () => grades.map((g) => ({ id: Number(g.id), name: g.display_name || g.name || `Grade ${g.id}` })),
    [grades]
  );

  const subjectOptions = useMemo(
    () => subjects.map((s) => ({ id: Number(s.id), name: s.name || `Subject ${s.id}` })),
    [subjects]
  );

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = (await regionsAPI.getStudentPerformanceAnalytics({
        regionIds: regionIds.length ? regionIds : undefined,
        schoolIds: schoolIds.length ? schoolIds : undefined,
        gradeIds: gradeIds.length ? gradeIds : undefined,
        subjectIds: subjectIds.length ? subjectIds : undefined,
        assignmentId: assignmentId ? Number(assignmentId) : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        customDim1,
        customDim2: customDim2 || undefined
      })) as AnalyticsPayload;
      setData(res);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load analytics.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [regionIds, schoolIds, gradeIds, subjectIds, assignmentId, startDate, endDate, customDim1, customDim2]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const trendLines = trendMode === 'region' ? data?.performanceTrend.byRegion ?? [] : data?.performanceTrend.bySchool ?? [];
  const trendMerged = useMemo(() => mergeTrendLines(trendLines, 8), [trendLines]);

  const comparisonRows = data?.performanceComparison[comparisonDimension] ?? [];

  const distRows = distributionMode === 'region' ? data?.distribution.byRegion ?? [] : data?.distribution.bySchool ?? [];

  const growthSeries = growthMode === 'region' ? data?.growthComparison.byRegion ?? [] : data?.growthComparison.bySchool ?? [];
  const growthMerged = useMemo(() => mergeGrowthLines(growthSeries, 8), [growthSeries]);

  const subjectMatrix = data?.subjectMatrix;
  const matrixRows = subjectMatrix?.byRegion ?? [];
  const matrixSubjects = subjectMatrix?.subjects ?? [];

  const exportCsv = () => {
    if (!data) return;
    const lines: string[] = [];
    lines.push('Student Performance Report (aggregated)');
    lines.push(`Record count (trend samples),${data.meta?.recordCount ?? ''}`);
    lines.push('');
    lines.push('Comparison,' + comparisonDimension);
    lines.push('Name,Avg score %,Sample size');
    comparisonRows.forEach((r) => {
      lines.push(`"${r.name}",${r.avgScorePct},${r.sampleSize}`);
    });
    lines.push('');
    lines.push('Insights');
    (data.insights || []).forEach((i) => lines.push(`"${i.text.replace(/"/g, '""')}"`));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `superintendent-student-performance-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareFilters = async () => {
    const summary = [
      `Regions: ${regionIds.length || 'All'}`,
      `Schools: ${schoolIds.length || 'All'}`,
      `Grades: ${gradeIds.length || 'All'}`,
      `Subjects: ${subjectIds.length || 'All'}`,
      `Assignment: ${assignmentId || 'All'}`,
      `Dates: ${startDate || '…'} – ${endDate || '…'}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
    } catch {
      /* ignore */
    }
  };

  const onBarClickRegion = (id: number) => {
    setRegionIds([id]);
    setComparisonDimension('school');
  };

  const onBarClickSchool = (id: number) => {
    setSchoolIds([id]);
    setComparisonDimension('grade');
  };

  const segColors = { low: '#94a3b8', belowAvg: '#fbbf24', average: '#3b82f6', high: '#10b981' };

  return (
    <div className="min-w-0 space-y-6 print:block">
        <div className="su-surface no-print flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportCsv}
              disabled={!data}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-40"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700"
            >
              <Printer className="h-4 w-4" />
              Print / PDF
            </button>
            <button
              type="button"
              onClick={shareFilters}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700"
            >
              <Share2 className="h-4 w-4" />
              Copy filter summary
            </button>
          </div>
          {loading && <span className="text-sm text-gray-500">Updating…</span>}
        </div>

        <div className="su-surface grid gap-3 p-4 lg:grid-cols-2 xl:grid-cols-3">
          <MultiSelect label="Regions" options={regionOptions} selected={regionIds} onChange={setRegionIds} />
          <MultiSelect label="Schools" options={schoolOptions} selected={schoolIds} onChange={setSchoolIds} />
          <MultiSelect label="Grades" options={gradeOptions} selected={gradeIds} onChange={setGradeIds} />
          <MultiSelect label="Subjects" options={subjectOptions} selected={subjectIds} onChange={setSubjectIds} />
          <div>
            <div className="mb-1 text-[11px] text-gray-500">Assessment</div>
            <select
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              value={assignmentId}
              onChange={(e) => setAssignmentId(e.target.value)}
            >
              <option value="">All assessments</option>
              {assignments.map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1 text-[11px] text-gray-500">From</div>
              <input
                type="date"
                className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <div className="mb-1 text-[11px] text-gray-500">To</div>
              <input
                type="date"
                className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
        </div>

        {error && <div className="text-sm text-rose-600">{error}</div>}

        {data && (
          <>
            <section className="su-chart-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">Student Performance Trend</h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setTrendMode('region')}
                    className={`rounded-md px-3 py-1 text-xs font-medium ${
                      trendMode === 'region' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    By region
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendMode('school')}
                    className={`rounded-md px-3 py-1 text-xs font-medium ${
                      trendMode === 'school' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    By school
                  </button>
                </div>
              </div>
              <div className="h-80">
                {trendMerged.rows.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendMerged.rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="dateLabel" tick={{ fontSize: 10 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: number) => (v != null ? `${Number(v).toFixed(1)}%` : '—')} />
                      <Legend />
                      {trendMerged.keys.map((k, i) => (
                        <Line
                          key={k}
                          type="monotone"
                          dataKey={k}
                          stroke={COLORS[i % COLORS.length]}
                          strokeWidth={2}
                          dot={{ r: 2 }}
                          connectNulls
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No trend data for filters.</div>
                )}
              </div>
            </section>

            <section className="su-chart-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">Performance Comparison</h3>
                <select
                  className="rounded-md border border-gray-300 px-2 py-1.5 text-xs"
                  value={comparisonDimension}
                  onChange={(e) => setComparisonDimension(e.target.value as typeof comparisonDimension)}
                >
                  <option value="region">Region-wise</option>
                  <option value="school">School-wise</option>
                  <option value="grade">Grade-wise</option>
                  <option value="subject">Subject-wise</option>
                </select>
              </div>
              <div className="h-80">
                {comparisonRows.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={comparisonRows.slice(0, 24)}
                      margin={{ bottom: comparisonDimension === 'school' ? 64 : 32 }}
                      onClick={(state: any) => {
                        const p = state?.activePayload?.[0]?.payload;
                        if (!p) return;
                        if (comparisonDimension === 'region') onBarClickRegion(p.id);
                        if (comparisonDimension === 'school') onBarClickSchool(p.id);
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 10 }}
                        interval={0}
                        angle={comparisonDimension === 'school' ? -35 : 0}
                        textAnchor={comparisonDimension === 'school' ? 'end' : 'middle'}
                        height={comparisonDimension === 'school' ? 70 : 36}
                      />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: number) => [`${Number(v).toFixed(1)}%`, 'Avg']} />
                      <Bar dataKey="avgScorePct" radius={[4, 4, 0, 0]} cursor="pointer">
                        {comparisonRows.slice(0, 24).map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No comparison data.</div>
                )}
              </div>
              <p className="mt-2 text-xs text-gray-500">
                Tip: Click a region bar to filter that region and switch toward school comparison; click a school bar to drill into grades.
              </p>
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              <section className="su-chart-card p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-gray-900">Performance Distribution by Segment</h3>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setDistributionMode('region')}
                      className={`rounded-md px-2 py-1 text-xs ${
                        distributionMode === 'region' ? 'bg-indigo-600 text-white' : 'bg-gray-100'
                      }`}
                    >
                      Region
                    </button>
                    <button
                      type="button"
                      onClick={() => setDistributionMode('school')}
                      className={`rounded-md px-2 py-1 text-xs ${
                        distributionMode === 'school' ? 'bg-indigo-600 text-white' : 'bg-gray-100'
                      }`}
                    >
                      School
                    </button>
                  </div>
                </div>
                <div className="h-72">
                  {distRows.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={distRows.slice(0, 16)} layout="vertical" margin={{ left: 8, right: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
                        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} />
                        <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 9 }} />
                        <Tooltip />
                        <Bar dataKey="high" stackId="a" fill={segColors.high} name="80–100%" />
                        <Bar dataKey="average" stackId="a" fill={segColors.average} name="60–80%" />
                        <Bar dataKey="belowAvg" stackId="a" fill={segColors.belowAvg} name="40–60%" />
                        <Bar dataKey="low" stackId="a" fill={segColors.low} name="0–40%" />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-gray-500">No distribution data.</div>
                  )}
                </div>
                <p className="mt-1 text-xs text-gray-500">Stacked segments show % of scored attempts in each band (RIT → % scale).</p>
              </section>

              <section className="su-chart-card p-4">
                <h3 className="mb-3 text-sm font-semibold text-gray-900">Grade-wise Performance Analysis</h3>
                <div className="h-72">
                  {(data.gradeWise || []).length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.gradeWise} margin={{ bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="gradeName" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v: number) => [`${Number(v).toFixed(1)}%`, 'Avg']} />
                        <Bar dataKey="avgScorePct" fill="#6366f1" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-gray-500">No grade data.</div>
                  )}
                </div>
              </section>
            </div>

            <section className="su-chart-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">Subject-wise Performance Comparison</h3>
                <span className="text-xs text-gray-500">Rows: regions · Columns: subjects · Color = avg %</span>
              </div>
              {matrixRows.length && matrixSubjects.length ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="border border-gray-200 bg-gray-50 px-2 py-2 text-left">Region</th>
                        {matrixSubjects.map((s) => (
                          <th key={s.id} className="border border-gray-200 bg-gray-50 px-2 py-2 text-center font-medium">
                            {s.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {matrixRows.map((row) => (
                        <tr key={row.regionId}>
                          <td className="border border-gray-200 px-2 py-1 font-medium text-gray-800">{row.name}</td>
                          {matrixSubjects.map((s) => {
                            const v = row.scores[s.id];
                            return (
                              <td
                                key={s.id}
                                className="border border-gray-200 px-1 py-1 text-center"
                                style={{ background: heatColor(v) }}
                              >
                                {v != null ? `${v.toFixed(0)}%` : '—'}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-gray-500">No matrix data (try widening filters).</div>
              )}
            </section>

            <section className="su-chart-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">Growth Comparison</h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setGrowthMode('region')}
                    className={`rounded-md px-2 py-1 text-xs ${
                      growthMode === 'region' ? 'bg-indigo-600 text-white' : 'bg-gray-100'
                    }`}
                  >
                    Regions
                  </button>
                  <button
                    type="button"
                    onClick={() => setGrowthMode('school')}
                    className={`rounded-md px-2 py-1 text-xs ${
                      growthMode === 'school' ? 'bg-indigo-600 text-white' : 'bg-gray-100'
                    }`}
                  >
                    Schools
                  </button>
                </div>
              </div>
              <p className="mb-2 text-xs text-gray-500">Month-over-month % change in average score (first month = 0).</p>
              <div className="h-72">
                {growthMerged.rows.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={growthMerged.rows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: number) => (v != null ? `${Number(v).toFixed(1)}%` : '—')} />
                      <Legend />
                      {growthMerged.keys.map((k, i) => (
                        <Line key={k} type="monotone" dataKey={k} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={{ r: 2 }} connectNulls />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No growth series.</div>
                )}
              </div>
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-3 text-sm font-semibold text-gray-900">Custom Comparison Builder</h3>
              <div className="mb-3 flex flex-wrap gap-3">
                <div>
                  <div className="mb-1 text-[11px] text-gray-500">Dimension 1</div>
                  <select
                    className="rounded-md border border-gray-300 px-2 py-2 text-sm"
                    value={customDim1}
                    onChange={(e) => setCustomDim1(e.target.value as typeof customDim1)}
                  >
                    <option value="region">Region</option>
                    <option value="school">School</option>
                    <option value="grade">Grade</option>
                    <option value="subject">Subject</option>
                  </select>
                </div>
                <div>
                  <div className="mb-1 text-[11px] text-gray-500">Dimension 2 (optional)</div>
                  <select
                    className="rounded-md border border-gray-300 px-2 py-2 text-sm"
                    value={customDim2}
                    onChange={(e) => setCustomDim2(e.target.value as typeof customDim2)}
                  >
                    <option value="">None (1D)</option>
                    <option value="region">Region</option>
                    <option value="school">School</option>
                    <option value="grade">Grade</option>
                    <option value="subject">Subject</option>
                  </select>
                </div>
              </div>
              <div className="h-64">
                {data.customComparison?.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.customComparison.slice(0, 30).map((r) => ({
                        label: r.dim2Label ? `${r.dim1Label} / ${r.dim2Label}` : r.dim1Label,
                        avg: r.avgScorePct
                      }))}
                      margin={{ bottom: 48 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 8 }} angle={-25} textAnchor="end" height={60} />
                      <YAxis domain={[0, 100]} />
                      <Tooltip formatter={(v: number) => [`${Number(v).toFixed(1)}%`, 'Avg']} />
                      <Bar dataKey="avg" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">
                    Adjust dimensions and filters — 2D comparisons need sufficient sample sizes.
                  </div>
                )}
              </div>
            </section>

            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { label: 'Top region', seg: data.topLowSegments.topRegion, up: true },
                { label: 'Lowest region', seg: data.topLowSegments.lowestRegion, up: false },
                { label: 'Top school', seg: data.topLowSegments.topSchool, up: true },
                { label: 'Lowest school', seg: data.topLowSegments.lowestSchool, up: false },
                { label: 'Strongest grade', seg: data.topLowSegments.bestGrade, up: true },
                { label: 'Weakest grade', seg: data.topLowSegments.weakestGrade, up: false }
              ].map((c) => (
                <div key={c.label} className="su-kpi p-4">
                  <div className="su-kpi-label">{c.label}</div>
                  {c.seg ? (
                    <>
                      <div className="mt-1 flex items-center gap-2">
                        {c.up ? <TrendingUp className="h-4 w-4 text-emerald-600" /> : <TrendingDown className="h-4 w-4 text-rose-500" />}
                        <span className="su-kpi-value text-lg">{c.seg.name}</span>
                      </div>
                      <div className="text-sm text-gray-600">{c.seg.avgScorePct.toFixed(1)}% avg</div>
                    </>
                  ) : (
                    <div className="mt-2 text-sm text-gray-500">—</div>
                  )}
                </div>
              ))}
            </section>
          </>
        )}

      <style>{`
        @media print {
          .no-print { display: none !important; }
          .su-chart-card { break-inside: avoid; }
        }
      `}</style>
    </div>
  );
};

export default SuperintendentStudentPerformanceTab;
