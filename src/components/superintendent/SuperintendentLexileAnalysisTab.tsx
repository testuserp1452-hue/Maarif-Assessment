import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Cell,
  PieChart,
  Pie
} from 'recharts';
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  FileSpreadsheet,
  Printer,
  Share2,
  Sparkles,
  AlertTriangle
} from 'lucide-react';
import { regionsAPI } from '../../services/api';
import '../../pages/superintendent.css';

type TrendLine = { id: number; name: string; points: { dateLabel: string; avgLexile: number; n: number }[] };

function mergeEntityTrendLines(lines: TrendLine[]) {
  const all = lines || [];
  const dateSet = new Set<string>();
  all.forEach((l) => l.points.forEach((p) => dateSet.add(p.dateLabel)));
  const dates = [...dateSet].sort((a, b) => {
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta - tb;
    return String(a).localeCompare(String(b));
  });
  const keys = all.map((l) => `e${l.id}`);
  const rows = dates.map((d) => {
    const row: Record<string, number | string | null> = { dateLabel: d };
    all.forEach((l) => {
      const pt = l.points.find((p) => p.dateLabel === d);
      row[`e${l.id}`] = pt != null ? pt.avgLexile : null;
    });
    return row;
  });
  return { rows, keys, lineMeta: all };
}

function formatTrendDateTick(v: string) {
  if (!v || v === '—') return v;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return v;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f43f5e', '#84cc16', '#64748b'];
const PIE_COLORS = { belowBasic: '#f87171', basic: '#fbbf24', proficient: '#34d399', advanced: '#3b82f6' };

const SuperintendentLexileAnalysisTab: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<any>(null);

  const [regionIds, setRegionIds] = useState<number[]>([]);
  const [schoolIds, setSchoolIds] = useState<number[]>([]);
  const [gradeIds, setGradeIds] = useState<number[]>([]);

  const [trendMode, setTrendMode] = useState<'region' | 'school'>('region');
  const [sortRegionsBy, setSortRegionsBy] = useState<'lexile' | 'name'>('lexile');
  const [customDim, setCustomDim] = useState<'region' | 'school' | 'grade'>('region');
  const [customMetric, setCustomMetric] = useState<'avgLexile' | 'growth'>('avgLexile');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await regionsAPI.getLexileAnalysisAnalytics({
        regionIds: regionIds.length ? regionIds : undefined,
        schoolIds: schoolIds.length ? schoolIds : undefined,
        gradeIds: gradeIds.length ? gradeIds : undefined,
        customDim,
        customMetric
      });
      setData(res);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load Lexile analysis.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [regionIds, schoolIds, gradeIds, customDim, customMetric]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const trendMerged = useMemo(() => {
    const lines: TrendLine[] = trendMode === 'region' ? data?.trendByRegion || [] : data?.trendBySchool || [];
    return mergeEntityTrendLines(lines);
  }, [data?.trendByRegion, data?.trendBySchool, trendMode]);

  const sortedRegionAvgs = useMemo(() => {
    const rows = [...(data?.regionAvgs || [])];
    rows.sort((a: any, b: any) => {
      if (sortRegionsBy === 'name') return a.name.localeCompare(b.name);
      return (b.avgLexile ?? -1) - (a.avgLexile ?? -1);
    });
    return rows;
  }, [data?.regionAvgs, sortRegionsBy]);

  const maxRegId = useMemo(() => {
    const r = (data?.regionAvgs || []).filter((x: any) => x.avgLexile != null);
    if (!r.length) return null;
    return [...r].sort((a: any, b: any) => (b.avgLexile ?? 0) - (a.avgLexile ?? 0))[0]?.id ?? null;
  }, [data?.regionAvgs]);

  const minRegId = useMemo(() => {
    const r = (data?.regionAvgs || []).filter((x: any) => x.avgLexile != null);
    if (!r.length) return null;
    return [...r].sort((a: any, b: any) => (a.avgLexile ?? 0) - (b.avgLexile ?? 0))[0]?.id ?? null;
  }, [data?.regionAvgs]);

  const sortedSchoolAvgs = useMemo(() => {
    const rows = [...(data?.schoolAvgs || [])];
    rows.sort((a: any, b: any) => (b.avgLexile ?? -1) - (a.avgLexile ?? -1));
    return rows;
  }, [data?.schoolAvgs]);

  const maxSchId = useMemo(() => {
    const r = (data?.schoolAvgs || []).filter((x: any) => x.avgLexile != null);
    if (!r.length) return null;
    return [...r].sort((a: any, b: any) => (b.avgLexile ?? 0) - (a.avgLexile ?? 0))[0]?.id ?? null;
  }, [data?.schoolAvgs]);

  const minSchId = useMemo(() => {
    const r = (data?.schoolAvgs || []).filter((x: any) => x.avgLexile != null);
    if (!r.length) return null;
    return [...r].sort((a: any, b: any) => (a.avgLexile ?? 0) - (b.avgLexile ?? 0))[0]?.id ?? null;
  }, [data?.schoolAvgs]);

  const growthStackData = useMemo(() => {
    const g = data?.growthDistribution;
    if (!g) return [];
    return [
      { name: 'Declined', v: g.declined || 0, fill: '#f87171' },
      { name: 'No change', v: g.noChange || 0, fill: '#94a3b8' },
      { name: 'Moderate growth', v: g.moderate || 0, fill: '#38bdf8' },
      { name: 'High growth', v: g.high || 0, fill: '#10b981' }
    ];
  }, [data?.growthDistribution]);

  const readingPieData = useMemo(() => {
    const r = data?.readingCategories;
    if (!r) return [];
    return [
      { name: 'Below Basic', value: r.belowBasic || 0, key: 'belowBasic' },
      { name: 'Basic', value: r.basic || 0, key: 'basic' },
      { name: 'Proficient', value: r.proficient || 0, key: 'proficient' },
      { name: 'Advanced', value: r.advanced || 0, key: 'advanced' }
    ].filter((x) => x.value > 0);
  }, [data?.readingCategories]);

  const customChartRows = useMemo(() => {
    const series = data?.customBuilder?.series || [];
    const metric = data?.customBuilder?.metric === 'avgGrowth' || customMetric === 'growth' ? 'avgGrowth' : 'avgLexile';
    return series.map((s: any) => ({
      name: s.name,
      value: metric === 'avgGrowth' ? (s.avgGrowth != null ? s.avgGrowth : 0) : (s.avgLexile != null ? s.avgLexile : 0),
      rawGrowth: s.avgGrowth,
      rawLexile: s.avgLexile
    }));
  }, [data?.customBuilder, customMetric]);

  const exportCsv = () => {
    if (!data) return;
    const lines = ['Lexile Analysis', 'Entity,Avg Lexile L,N'];
    (data.regionAvgs || []).forEach((r: any) => lines.push(`"${r.name}",${r.avgLexile ?? ''},${r.n ?? ''}`));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lexile-analysis-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareSummary = async () => {
    const t = [
      `Regions: ${regionIds.length ? regionIds.join(', ') : 'All'}`,
      `Schools: ${schoolIds.length ? schoolIds.join(', ') : 'All'}`,
      `Grades: ${gradeIds.length ? gradeIds.join(', ') : 'All'}`,
      'Subjects: All (English/Lexile default)',
      'Assessment & dates: All'
    ].join('\n');
    try {
      await navigator.clipboard.writeText(t);
    } catch {
      /* ignore */
    }
  };

  const insightIcon = (sev: string) => {
    if (sev === 'success') return <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />;
    if (sev === 'warning') return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />;
    return <span className="h-4 w-4 shrink-0 rounded-full bg-slate-300" />;
  };

  return (
    <div className="space-y-6 print:block">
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
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700">
            <Printer className="h-4 w-4" />
            Print / PDF
          </button>
          <button type="button" onClick={shareSummary} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700">
            <Share2 className="h-4 w-4" />
            Copy scope summary
          </button>
        </div>
        {loading && <span className="text-sm text-gray-500">Updating…</span>}
      </div>

      {error && <div className="text-sm text-rose-600">{error}</div>}
      {data?.meta?.message && <div className="text-sm text-amber-700">{data.meta.message}</div>}

      {data && (
        <>
          <section className="su-chart-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">Lexile Growth Trend</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTrendMode('region')}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${trendMode === 'region' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}
                >
                  By region
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMode('school')}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${trendMode === 'school' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}
                >
                  By school
                </button>
              </div>
            </div>
            <p className="mb-2 text-xs text-gray-500">Average Lexile (L) over time — {trendMode === 'region' ? 'one line per region' : `up to ${data.trendBySchool?.length || 0} schools`}</p>
            <div className="h-80 min-w-0">
              {trendMerged.rows.length ? (
                <ResponsiveContainer width="100%" height={320} minWidth={0}>
                  <LineChart data={trendMerged.rows} isAnimationActive={false}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="dateLabel" tick={{ fontSize: 9 }} tickFormatter={(v) => formatTrendDateTick(String(v))} />
                    <YAxis tick={{ fontSize: 10 }} domain={['auto', 'auto']} />
                    <Tooltip formatter={(v: number) => (v != null ? [`${Math.round(v)}L`, 'Avg Lexile'] : ['—', ''])} />
                    <Legend wrapperStyle={{ fontSize: 9, maxHeight: 90, overflowY: 'auto' }} />
                    {trendMerged.keys.map((k, i) => {
                      const meta = trendMerged.lineMeta[i];
                      return <Line key={k} name={meta?.name || k} type="monotone" dataKey={k} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />;
                    })}
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">No trend data.</div>
              )}
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="su-chart-card p-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Lexile Distribution</h3>
              <p className="mb-2 text-xs text-gray-500">Students by latest Lexile band (one count per student)</p>
              <div className="h-72 min-w-0">
                {(data.lexileHistogram || []).length ? (
                  <ResponsiveContainer width="100%" height={288} minWidth={0}>
                    <BarChart data={data.lexileHistogram} margin={{ bottom: 28 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} angle={-15} textAnchor="end" height={48} />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#6366f1" radius={[4, 4, 0, 0]} name="Students" />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No histogram data.</div>
                )}
              </div>
            </div>
            <div className="su-chart-card p-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Reading Level Categories</h3>
              <p className="mb-2 text-xs text-gray-500">&lt;600L Below Basic · 600–799 Basic · 800–999 Proficient · 1000L+ Advanced</p>
              <div className="h-72 min-w-0">
                {readingPieData.length ? (
                  <ResponsiveContainer width="100%" height={288} minWidth={0}>
                    <PieChart>
                      <Pie data={readingPieData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={90} paddingAngle={2} label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(0)}%`}>
                        {readingPieData.map((entry: any, i: number) => (
                          <Cell key={i} fill={PIE_COLORS[entry.key as keyof typeof PIE_COLORS] || COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No category data.</div>
                )}
              </div>
            </div>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="su-kpi border border-emerald-200 bg-emerald-50/80 p-4">
              <div className="text-[10px] font-semibold uppercase text-emerald-800">Highest Lexile region</div>
              {data.segmentCards?.highestRegion ? (
                <>
                  <button type="button" className="mt-1 text-left font-semibold text-emerald-900 hover:underline" onClick={() => setRegionIds([data.segmentCards.highestRegion.id])}>
                    {data.segmentCards.highestRegion.name}
                  </button>
                  <div className="text-sm">{data.segmentCards.highestRegion.avgLexile != null ? `${Math.round(data.segmentCards.highestRegion.avgLexile)}L` : '—'}</div>
                </>
              ) : (
                <div className="text-xs text-gray-500">—</div>
              )}
            </div>
            <div className="su-kpi border border-rose-200 bg-rose-50/80 p-4">
              <div className="text-[10px] font-semibold uppercase text-rose-800">Lowest Lexile region</div>
              {data.segmentCards?.lowestRegion ? (
                <>
                  <button type="button" className="mt-1 text-left font-semibold text-rose-900 hover:underline" onClick={() => setRegionIds([data.segmentCards.lowestRegion.id])}>
                    {data.segmentCards.lowestRegion.name}
                  </button>
                  <div className="text-sm">{data.segmentCards.lowestRegion.avgLexile != null ? `${Math.round(data.segmentCards.lowestRegion.avgLexile)}L` : '—'}</div>
                </>
              ) : (
                <div className="text-xs text-gray-500">—</div>
              )}
            </div>
            <div className="su-kpi border border-sky-200 bg-sky-50/80 p-4">
              <div className="text-[10px] font-semibold uppercase text-sky-800">Most improved region (MoM)</div>
              {data.segmentCards?.mostImprovedRegion ? (
                <div className="mt-1 text-sm">
                  <span className="font-semibold">{data.segmentCards.mostImprovedRegion.name}</span>
                  <div>{data.segmentCards.mostImprovedRegion.growthLexile != null ? `${data.segmentCards.mostImprovedRegion.growthLexile > 0 ? '+' : ''}${data.segmentCards.mostImprovedRegion.growthLexile.toFixed(1)}L` : '—'}</div>
                </div>
              ) : (
                <div className="text-xs text-gray-500">—</div>
              )}
            </div>
            <div className="su-kpi border border-orange-200 bg-orange-50/80 p-4">
              <div className="text-[10px] font-semibold uppercase text-orange-800">Most declining region</div>
              {data.segmentCards?.mostDecliningRegion ? (
                <div className="mt-1 text-sm">
                  <span className="font-semibold">{data.segmentCards.mostDecliningRegion.name}</span>
                  <div>{data.segmentCards.mostDecliningRegion.growthLexile != null ? `${data.segmentCards.mostDecliningRegion.growthLexile.toFixed(1)}L` : '—'}</div>
                </div>
              ) : (
                <div className="text-xs text-gray-500">—</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">Region-wise Lexile Performance</h3>
              <button type="button" onClick={() => setSortRegionsBy((s) => (s === 'lexile' ? 'name' : 'lexile'))} className="rounded-md border border-gray-200 bg-white px-2 py-1 text-xs">
                Sort: {sortRegionsBy === 'lexile' ? 'Lexile' : 'Name'}
              </button>
            </div>
            <div className="h-80 overflow-x-auto">
              {sortedRegionAvgs.length ? (
                <div style={{ width: Math.max(520, sortedRegionAvgs.length * 72), minWidth: '100%' }}>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={sortedRegionAvgs} margin={{ bottom: 28 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-18} textAnchor="end" height={52} />
                      <YAxis domain={['auto', 'auto']} />
                      <Tooltip formatter={(v: number) => [`${Math.round(v)}L`, 'Avg']} />
                      <Bar
                        dataKey="avgLexile"
                        radius={[4, 4, 0, 0]}
                        cursor="pointer"
                        onClick={(d: any) => {
                          const id = d?.payload?.id;
                          if (id != null) setRegionIds([Number(id)]);
                        }}
                      >
                        {sortedRegionAvgs.map((entry: any) => (
                          <Cell key={entry.id} fill={entry.id === maxRegId ? '#10b981' : entry.id === minRegId ? '#f43f5e' : '#6366f1'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-gray-500">No regional averages.</div>
              )}
            </div>
            <p className="mt-1 text-xs text-gray-500">Click a region to filter the report to that region.</p>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">School-wise Lexile Performance</h3>
            <div className="h-96 overflow-x-auto">
              {sortedSchoolAvgs.length ? (
                <div style={{ width: Math.max(640, sortedSchoolAvgs.length * 56), minWidth: '100%' }}>
                  <ResponsiveContainer width="100%" height={360}>
                    <BarChart data={sortedSchoolAvgs} margin={{ bottom: 48 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 8 }} angle={-35} textAnchor="end" height={72} />
                      <YAxis domain={['auto', 'auto']} />
                      <Tooltip formatter={(v: number) => [`${Math.round(v)}L`, 'Avg']} />
                      <Bar
                        dataKey="avgLexile"
                        radius={[3, 3, 0, 0]}
                        cursor="pointer"
                        onClick={(d: any) => {
                          const id = d?.payload?.id;
                          if (id != null) {
                            setSchoolIds([Number(id)]);
                            navigate(`/superintendent/schools/${id}`);
                          }
                        }}
                      >
                        {sortedSchoolAvgs.map((entry: any) => (
                          <Cell key={entry.id} fill={entry.id === maxSchId ? '#10b981' : entry.id === minSchId ? '#f43f5e' : '#8b5cf6'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-gray-500">No school averages.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Grade-wise Lexile Analysis</h3>
            <div className="h-80 min-w-0">
              {(data.gradeAvgs || []).length ? (
                <ResponsiveContainer width="100%" height={320} minWidth={0}>
                  <BarChart data={data.gradeAvgs} margin={{ bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis domain={['auto', 'auto']} />
                    <Tooltip formatter={(v: number) => [`${Math.round(v)}L`, 'Avg']} />
                    <Bar
                      dataKey="avgLexile"
                      fill="#0ea5e9"
                      radius={[4, 4, 0, 0]}
                      cursor="pointer"
                      onClick={(d: any) => {
                        const id = d?.payload?.id;
                        if (id != null) setGradeIds([Number(id)]);
                      }}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">No grade data.</div>
              )}
            </div>
            <p className="mt-1 text-xs text-gray-500">Click a grade to filter students in that grade (scope).</p>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Lexile Growth Distribution</h3>
            <p className="mb-2 text-xs text-gray-500">Latest vs previous Lexile per student: &lt;−10 declined · −10 to 10 no change · 10–75 moderate · 75+ high</p>
            <div className="h-64 min-w-0">
              {growthStackData.some((x) => x.v > 0) ? (
                <ResponsiveContainer width="100%" height={256} minWidth={0}>
                  <BarChart data={growthStackData} margin={{ bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-12} textAnchor="end" height={56} />
                    <YAxis allowDecimals={false} />
                    <Tooltip formatter={(v: number) => [v, 'Students']} />
                    <Bar dataKey="v" radius={[4, 4, 0, 0]} name="Students">
                      {growthStackData.map((x, i) => (
                        <Cell key={i} fill={x.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">No paired assessments for growth buckets.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Custom Lexile Comparison Builder</h3>
            <div className="mb-3 flex flex-wrap gap-3">
              <div>
                <div className="mb-1 text-[11px] text-gray-500">Compare</div>
                <select className="rounded-md border border-gray-300 px-2 py-2 text-sm" value={customDim} onChange={(e) => setCustomDim(e.target.value as 'region' | 'school' | 'grade')}>
                  <option value="region">Regions</option>
                  <option value="school">Schools</option>
                  <option value="grade">Grades</option>
                </select>
              </div>
              <div>
                <div className="mb-1 text-[11px] text-gray-500">Metric</div>
                <select className="rounded-md border border-gray-300 px-2 py-2 text-sm" value={customMetric} onChange={(e) => setCustomMetric(e.target.value as 'avgLexile' | 'growth')}>
                  <option value="avgLexile">Avg Lexile</option>
                  <option value="growth">Avg growth (L)</option>
                </select>
              </div>
            </div>
            <div className="h-72 overflow-x-auto">
              {customChartRows.length ? (
                <div style={{ width: Math.max(560, customChartRows.length * 48), minWidth: '100%' }}>
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={customChartRows} margin={{ bottom: 48 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 8 }} angle={-25} textAnchor="end" height={64} />
                      <YAxis domain={['auto', 'auto']} />
                      <Tooltip
                        formatter={(v: number, _n: string, p: any) => {
                          const rawG = p?.payload?.rawGrowth;
                          const rawL = p?.payload?.rawLexile;
                          if (customMetric === 'growth') return [rawG != null ? `${rawG > 0 ? '+' : ''}${rawG.toFixed(1)}L` : '—', 'Avg growth'];
                          return [rawL != null ? `${Math.round(rawL)}L` : '—', 'Avg Lexile'];
                        }}
                      />
                      <Bar dataKey="value" fill="#6366f1" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">No builder series.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4 print:break-inside-avoid">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
              <Sparkles className="h-4 w-4 text-amber-500" />
              Insights &amp; alerts
            </h3>
            <ul className="mb-3 grid gap-2 sm:grid-cols-2">
              {(data.insights || []).length ? (
                data.insights.map((ins: any, i: number) => (
                  <li
                    key={i}
                    className={`flex gap-2 rounded-lg border p-3 text-sm ${
                      ins.severity === 'warning'
                        ? 'border-amber-200 bg-amber-50/90 text-amber-950'
                        : ins.severity === 'success'
                          ? 'border-emerald-200 bg-emerald-50/90 text-emerald-950'
                          : 'border-gray-200 bg-gray-50 text-gray-800'
                    }`}
                  >
                    {insightIcon(ins.severity)}
                    <span>{ins.text}</span>
                  </li>
                ))
              ) : (
                <li className="col-span-full rounded-lg border border-dashed border-gray-200 p-3 text-sm text-gray-500">No insights for this filter set.</li>
              )}
            </ul>
            <p className="text-xs text-gray-500">
              <span className="font-semibold text-gray-700">Lexile assessments in view:</span> {data.meta?.recordCount ?? 0}
            </p>
            <button type="button" className="mt-2 text-sm text-indigo-600 hover:underline" onClick={() => navigate('/superintendent/students')}>
              Student directory
            </button>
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

export default SuperintendentLexileAnalysisTab;
