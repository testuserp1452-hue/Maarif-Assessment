import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Cell
} from 'recharts';
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  Download,
  FileSpreadsheet,
  Loader2,
  Share2,
  TrendingDown,
  TrendingUp
} from 'lucide-react';
import { regionsAPI, gradesAPI, subjectsAPI } from '../../services/api';
import { downloadSuperintendentReportsPdf } from '../../utils/superintendentReportsPdf';

type TrendLine = { id: number; name: string; points: { dateLabel: string; avgScorePct: number; n: number }[] };

type Payload = {
  regionScores: {
    id: number;
    name: string;
    avgScorePct: number | null;
    sampleSize: number;
    hasData?: boolean;
  }[];
  regionTrend: TrendLine[];
  distributionByRegion: {
    id: number;
    name: string;
    low: number;
    belowAvg: number;
    average: number;
    high: number;
    totalN: number;
  }[];
  subjectMatrix: { subjects: { id: number; name: string }[]; byRegion: { regionId: number; name: string; scores: Record<number, number> }[] };
  gradeRegionGrouped: {
    grades: { id: number; name: string }[];
    regions: { regionId: number; regionName: string; scoresByGradeId: Record<number, number> }[];
  };
  engagementByRegion: { id: number; name: string; completionPct: number; participationPct: number; totalSlots: number }[];
  growthComparison: { id: number; name: string; points: { label: string; growthPct: number; avgScorePct: number }[] }[];
  customFocusSeries: {
    regionId: number;
    regionName: string;
    avgScorePct: number | null;
    sampleSize: number;
    hasData?: boolean;
  }[];
  segmentCards: {
    topRegion: { id: number; name: string; avgScorePct: number } | null;
    lowestRegion: { id: number; name: string; avgScorePct: number } | null;
    fastestGrowing: { regionId: number; name: string; growthPct: number; label: string } | null;
    mostDeclining: { regionId: number; name: string; growthPct: number; label: string } | null;
  };
  insights: { severity: string; text: string }[];
  meta: { recordCount: number; focus?: string | null; focusId?: number | null };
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

/** Sort date labels (prefer ISO YYYY-MM-DD) chronologically */
function sortDateLabelsChrono(dates: string[]) {
  return [...new Set(dates)].sort((a, b) => {
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta - tb;
    return String(a).localeCompare(String(b));
  });
}

/** Tiny Y value so a line is visible for “no data” regions (tooltip explains) */
const TREND_EMPTY_SENTINEL = 0.2;
/** Slightly below 0 so it’s visible on a negative growth axis without colliding with real 0% MoM */
const GROWTH_EMPTY_SENTINEL = -0.12;

const GRADE_NULL_SENTINEL = 0.35;

function mergeTrendLines(lines: TrendLine[]) {
  const allLines = lines || [];
  const dateSet = new Set<string>();
  allLines.forEach((l) => l.points.forEach((p) => dateSet.add(p.dateLabel)));
  const dates = sortDateLabelsChrono([...dateSet]);
  const keys = allLines.map((l) => l.name);
  const emptyKeys = new Set(allLines.filter((l) => !l.points.length).map((l) => l.name));

  const rows = dates.map((d) => {
    const row: Record<string, number | string | null> = { dateLabel: d };
    allLines.forEach((l) => {
      const pt = l.points.find((p) => p.dateLabel === d);
      if (pt != null) {
        row[l.name] = pt.avgScorePct;
      } else if (emptyKeys.has(l.name)) {
        row[l.name] = TREND_EMPTY_SENTINEL;
      } else {
        row[l.name] = null;
      }
    });
    return row;
  });

  if (!rows.length && keys.length) {
    const row: Record<string, number | string | null> = { dateLabel: '—' };
    keys.forEach((k) => {
      row[k] = emptyKeys.has(k) ? TREND_EMPTY_SENTINEL : null;
    });
    return { rows: [row], keys, emptyKeys };
  }

  return { rows, keys, emptyKeys };
}

function mergeGrowthLines(series: { id: number; name: string; points: { label: string; growthPct: number }[] }[]) {
  const all = series || [];
  const labelSet = new Set<string>();
  all.forEach((s) => s.points.forEach((p) => labelSet.add(p.label)));
  const labels = [...labelSet].sort((a, b) => a.localeCompare(b));
  const keys = all.map((s) => s.name);
  const emptyKeys = new Set(all.filter((s) => !s.points.length).map((s) => s.name));

  const rows = labels.map((lb) => {
    const row: Record<string, number | string | null> = { label: lb };
    all.forEach((s) => {
      const pt = s.points.find((p) => p.label === lb);
      if (pt != null) {
        row[s.name] = pt.growthPct;
      } else if (emptyKeys.has(s.name)) {
        row[s.name] = GROWTH_EMPTY_SENTINEL;
      } else {
        row[s.name] = null;
      }
    });
    return row;
  });

  if (!rows.length && keys.length) {
    const row: Record<string, number | string | null> = { label: '—' };
    keys.forEach((k) => {
      row[k] = emptyKeys.has(k) ? GROWTH_EMPTY_SENTINEL : null;
    });
    return { rows: [row], keys, emptyKeys };
  }

  return { rows, keys, emptyKeys };
}

function formatTrendDateTick(v: string) {
  if (!v || v === '—') return v;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return v;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function heatColor(v: number | undefined) {
  if (v == null || Number.isNaN(v)) return '#f1f5f9';
  if (v < 50) return '#fecaca';
  if (v < 65) return '#fed7aa';
  if (v < 80) return '#fef08a';
  return '#bbf7d0';
}

const SuperintendentRegionComparisonTab: React.FC = () => {
  const navigate = useNavigate();
  const reportsPdfRef = useRef<HTMLDivElement>(null);
  const [pdfMode, setPdfMode] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<Payload | null>(null);

  const [regions, setRegions] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<{ id: number; name: string }[]>([]);

  const [regionIds, setRegionIds] = useState<number[]>([]);
  const [gradeIds, setGradeIds] = useState<number[]>([]);
  const [subjectIds, setSubjectIds] = useState<number[]>([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [sortRegionsBy, setSortRegionsBy] = useState<'score' | 'name'>('score');
  const [sortRegionsDesc, setSortRegionsDesc] = useState(true);

  const [focusType, setFocusType] = useState<'subject' | 'grade' | 'assignment'>('subject');
  const [focusId, setFocusId] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const [reg, gr, sub] = await Promise.all([
          regionsAPI.getMyRegion(),
          gradesAPI.getActive().catch(() => []),
          subjectsAPI.getAll().catch(() => [])
        ]);
        setRegions(Array.isArray(reg?.regions) ? reg.regions : []);
        setGrades(Array.isArray(gr) ? gr : []);
        setSubjects(Array.isArray(sub) ? sub : []);
      } catch {
        /* ignore */
      }
    };
    load();
  }, []);

  useEffect(() => {
    let c = false;
    const t = window.setTimeout(async () => {
      try {
        const raw = await regionsAPI.getMyRegionAssignments();
        if (c) return;
        const list = Array.isArray(raw) ? raw : [];
        setAssignments(list.map((a: any) => ({ id: Number(a.id), name: String(a.name || `Assignment ${a.id}`) })));
      } catch {
        /* ignore */
      }
    }, 0);
    return () => {
      c = true;
      window.clearTimeout(t);
    };
  }, []);

  const regionOptions = useMemo(
    () => regions.map((r) => ({ id: Number(r.id || r.region_id), name: r.name || r.region_name || `Region ${r.id}` })),
    [regions]
  );
  const gradeOptions = useMemo(
    () => grades.map((g) => ({ id: Number(g.id), name: g.display_name || g.name || `Grade ${g.id}` })),
    [grades]
  );
  const subjectOptions = useMemo(
    () => subjects.map((s) => ({ id: Number(s.id), name: s.name || `Subject ${s.id}` })),
    [subjects]
  );

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const fi = focusId ? parseInt(focusId, 10) : undefined;
      const res = (await regionsAPI.getRegionComparisonAnalytics({
        regionIds: regionIds.length ? regionIds : undefined,
        gradeIds: gradeIds.length ? gradeIds : undefined,
        subjectIds: subjectIds.length ? subjectIds : undefined,
        assignmentId: assignmentId ? Number(assignmentId) : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        focus: fi ? focusType : undefined,
        focusId: fi && !Number.isNaN(fi) ? fi : undefined
      })) as Payload;
      setData(res);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load region comparison.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [regionIds, gradeIds, subjectIds, assignmentId, startDate, endDate, focusType, focusId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const trendMerged = useMemo(() => mergeTrendLines(data?.regionTrend ?? []), [data?.regionTrend]);
  const growthMerged = useMemo(() => mergeGrowthLines(data?.growthComparison ?? []), [data?.growthComparison]);

  const sortedRegionScores = useMemo(() => {
    const rows = [...(data?.regionScores ?? [])];
    const scoreVal = (x: (typeof rows)[0]) => (x.avgScorePct == null ? Number.NEGATIVE_INFINITY : x.avgScorePct);
    rows.sort((a, b) => {
      if (sortRegionsBy === 'name') {
        return sortRegionsDesc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name);
      }
      const d = scoreVal(a) - scoreVal(b);
      return sortRegionsDesc ? -d : d;
    });
    return rows;
  }, [data?.regionScores, sortRegionsBy, sortRegionsDesc]);

  const regionBarData = useMemo(
    () => sortedRegionScores.map((r) => ({ ...r, barValue: r.avgScorePct ?? 0 })),
    [sortedRegionScores]
  );

  const maxScoreId = useMemo(() => {
    const r = (data?.regionScores || []).filter((x) => x.avgScorePct != null);
    if (!r.length) return null;
    return [...r].sort((a, b) => (b.avgScorePct ?? 0) - (a.avgScorePct ?? 0))[0]?.id ?? null;
  }, [data?.regionScores]);

  const minScoreId = useMemo(() => {
    const r = (data?.regionScores || []).filter((x) => x.avgScorePct != null);
    if (!r.length) return null;
    return [...r].sort((a, b) => (a.avgScorePct ?? 0) - (b.avgScorePct ?? 0))[0]?.id ?? null;
  }, [data?.regionScores]);

  const gradeChartData = useMemo(() => {
    const g = data?.gradeRegionGrouped;
    if (!g?.grades?.length || !g?.regions?.length) return [];
    return g.grades.map((gr) => {
      const row: Record<string, string | number | null> = { grade: gr.name };
      g.regions.forEach((reg, i) => {
        const raw = reg.scoresByGradeId[gr.id];
        row[`r${reg.regionId}`] = raw != null ? raw : GRADE_NULL_SENTINEL;
        row[`__raw_r${reg.regionId}`] = raw;
        row[`__name_${reg.regionId}`] = reg.regionName;
        row[`__color_${i}`] = i;
      });
      return row;
    });
  }, [data?.gradeRegionGrouped]);

  const gradeRegionKeys = useMemo(() => {
    return (data?.gradeRegionGrouped?.regions || []).map((r) => ({
      key: `r${r.regionId}`,
      name: r.regionName,
      regionId: r.regionId
    }));
  }, [data?.gradeRegionGrouped]);

  const distributionChartData = useMemo(() => {
    return (data?.distributionByRegion || []).map((r) => ({
      ...r,
      noDataStack: r.totalN > 0 ? 0 : 100,
      low: r.totalN > 0 ? r.low : 0,
      belowAvg: r.totalN > 0 ? r.belowAvg : 0,
      average: r.totalN > 0 ? r.average : 0,
      high: r.totalN > 0 ? r.high : 0
    }));
  }, [data?.distributionByRegion]);

  const exportCsv = () => {
    if (!data) return;
    const lines: string[] = ['Region Comparison Report'];
    lines.push('Region,Avg score %,Sample size');
    (data.regionScores || []).forEach((r) =>
      lines.push(`"${r.name}",${r.avgScorePct ?? ''},${r.sampleSize}`)
    );
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `region-comparison-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareSummary = async () => {
    const t = [
      `Regions: ${regionIds.length || 'All'}`,
      `Grades: ${gradeIds.length || 'All'}`,
      `Subjects: ${subjectIds.length || 'All'}`,
      `Assignment: ${assignmentId || 'All'}`,
      `Dates: ${startDate || '…'} – ${endDate || '…'}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(t);
    } catch {
      /* ignore */
    }
  };

  const drillToSchools = (rid: number) => {
    navigate('/superintendent/reports', {
      state: { openSchoolTab: true, regionIds: [rid] }
    });
  };

  const downloadPdf = () => {
    if (!data) return;
    void downloadSuperintendentReportsPdf(
      reportsPdfRef.current,
      'reports-region-comparison',
      setPdfMode,
      setPdfExporting
    );
  };

  const segColors = { low: '#94a3b8', belowAvg: '#fbbf24', average: '#3b82f6', high: '#10b981' };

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
            <button
              type="button"
              onClick={downloadPdf}
              disabled={!data || pdfExporting}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {pdfExporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {pdfExporting ? 'Preparing PDF…' : 'Download PDF'}
            </button>
            <button
              type="button"
              onClick={shareSummary}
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
          <div className="grid grid-cols-2 gap-2 xl:col-span-2">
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
          <div
            ref={reportsPdfRef}
            className={['reports-pdf-root w-full min-w-0 space-y-6', pdfMode ? 'reports-pdf-capture-active' : ''].filter(Boolean).join(' ')}
          >
            <section className="su-chart-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">Region Performance Comparison</h3>
                <div className="flex flex-wrap gap-2" data-pdf-hide>
                  <button
                    type="button"
                    onClick={() => {
                      setSortRegionsBy('score');
                      setSortRegionsDesc((d) => !d);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-xs"
                  >
                    <ArrowDownWideNarrow className="h-3.5 w-3.5" />
                    Score
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSortRegionsBy('name');
                      setSortRegionsDesc((d) => !d);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-xs"
                  >
                    <ArrowDownAZ className="h-3.5 w-3.5" />
                    Name
                  </button>
                </div>
              </div>
              <div className="h-80">
                {sortedRegionScores.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={regionBarData}
                      margin={{ bottom: sortedRegionScores.length > 8 ? 56 : 32 }}
                      onClick={(s: any) => {
                        const id = s?.activePayload?.[0]?.payload?.id;
                        if (id != null) drillToSchools(Number(id));
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 10 }}
                        angle={sortedRegionScores.length > 6 ? -30 : 0}
                        textAnchor={sortedRegionScores.length > 6 ? 'end' : 'middle'}
                        height={sortedRegionScores.length > 6 ? 70 : 36}
                      />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(_value: unknown, _name: unknown, item: any) => {
                          const raw = item?.payload?.avgScorePct as number | null | undefined;
                          if (raw == null) return ['No data', 'Avg'];
                          return [`${Number(raw).toFixed(1)}%`, 'Avg'];
                        }}
                      />
                      <Bar dataKey="barValue" radius={[4, 4, 0, 0]} cursor="pointer">
                        {sortedRegionScores.map((entry) => (
                          <Cell
                            key={entry.id}
                            fill={
                              entry.avgScorePct == null
                                ? '#e2e8f0'
                                : entry.id === maxScoreId
                                  ? '#10b981'
                                  : entry.id === minScoreId
                                    ? '#f43f5e'
                                    : '#6366f1'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No regional scores.</div>
                )}
              </div>
              <p className="mt-2 text-xs text-gray-500">
                All regions you can access are listed. Green = highest avg among regions with data, red = lowest, grey = no scored data in current filters. Click a bar to open School Comparison for that region.
              </p>
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-3 text-sm font-semibold text-gray-900">Region Growth Trend</h3>
              <div className="h-80">
                {trendMerged.rows.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendMerged.rows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis
                        dataKey="dateLabel"
                        tick={{ fontSize: 10 }}
                        tickFormatter={(v) => formatTrendDateTick(String(v))}
                      />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(v: unknown, name: unknown) => {
                          const nn = String(name);
                          if (trendMerged.emptyKeys.has(nn)) return ['No scored data in current filters', nn];
                          if (v == null || Number.isNaN(Number(v))) return ['—', nn];
                          return [`${Number(v).toFixed(1)}%`, nn];
                        }}
                        labelFormatter={(label) =>
                          label === '—' ? 'No dates in range' : formatTrendDateTick(String(label))
                        }
                      />
                      <Legend />
                      {trendMerged.keys.map((k, i) => {
                        const empty = trendMerged.emptyKeys.has(k);
                        return (
                          <Line
                            key={k}
                            type="monotone"
                            dataKey={k}
                            stroke={empty ? '#94a3b8' : COLORS[i % COLORS.length]}
                            strokeWidth={empty ? 1.5 : 2}
                            strokeDasharray={empty ? '5 4' : undefined}
                            dot={{ r: empty ? 2 : 3 }}
                            connectNulls
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No trend data.</div>
                )}
              </div>
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              <section className="su-chart-card p-4">
                <h3 className="mb-3 text-sm font-semibold text-gray-900">Region Performance Distribution</h3>
                <div className="h-72">
                  {distributionChartData.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={distributionChartData} margin={{ bottom: 40 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-25} textAnchor="end" height={60} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} tickFormatter={(x) => String(Math.round(Number(x)))} />
                        <Tooltip
                          formatter={(v: unknown, name: unknown, p: any) => {
                            const nn = String(name);
                            const n = (p?.payload?.totalN as number | undefined) ?? 0;
                            if (n === 0) return ['No scored data in current filters', nn];
                            return [`${Number(v).toFixed(1)}%`, nn];
                          }}
                        />
                        <Legend />
                        <Bar dataKey="noDataStack" stackId="a" fill="#e2e8f0" name="No scored data" />
                        <Bar dataKey="low" stackId="a" fill={segColors.low} name="0–40%" />
                        <Bar dataKey="belowAvg" stackId="a" fill={segColors.belowAvg} name="40–60%" />
                        <Bar dataKey="average" stackId="a" fill={segColors.average} name="60–80%" />
                        <Bar dataKey="high" stackId="a" fill={segColors.high} name="80–100%" />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-gray-500">No data.</div>
                  )}
                </div>
              </section>

              <section className="su-chart-card p-4">
                <h3 className="mb-3 text-sm font-semibold text-gray-900">Region Engagement Analysis</h3>
                <div className="h-72">
                  {(data.engagementByRegion || []).length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.engagementByRegion} margin={{ bottom: 48 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-25} textAnchor="end" height={60} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} tickFormatter={(x) => String(Math.round(Number(x)))} />
                        <Tooltip
                          formatter={(v: unknown, name: unknown, item: any) => {
                            const nn = String(name);
                            const pl = item?.payload as { completionPct?: number; participationPct?: number } | undefined;
                            if (nn === 'Completion %') {
                              const raw = pl?.completionPct ?? Number(v);
                              return [`${Number(raw).toFixed(1)}%`, nn];
                            }
                            if (nn === 'Participation %') {
                              const raw = pl?.participationPct ?? Number(v);
                              return [`${Number(raw).toFixed(1)}%`, nn];
                            }
                            return [`${Number(v).toFixed(1)}%`, nn];
                          }}
                        />
                        <Legend />
                        <Bar
                          dataKey="completionPct"
                          name="Completion %"
                          fill="#4f46e5"
                          radius={[4, 4, 0, 0]}
                          minPointSize={4}
                        />
                        <Bar
                          dataKey="participationPct"
                          name="Participation %"
                          fill="#06b6d4"
                          radius={[4, 4, 0, 0]}
                          minPointSize={4}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-gray-500">No engagement data.</div>
                  )}
                </div>
              </section>
            </div>

            <section className="su-chart-card p-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Subject-wise Region Comparison</h3>
              <p className="mb-2 text-xs text-gray-500">Average score % (RIT scale)</p>
              {data.subjectMatrix.byRegion.length && data.subjectMatrix.subjects.length ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="border border-gray-200 bg-gray-50 px-2 py-2 text-left">Region</th>
                        {data.subjectMatrix.subjects.map((s) => (
                          <th key={s.id} className="border border-gray-200 bg-gray-50 px-2 py-2 text-center">
                            {s.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.subjectMatrix.byRegion.map((row) => (
                        <tr key={row.regionId}>
                          <td className="border border-gray-200 px-2 py-1 font-medium">{row.name}</td>
                          {data.subjectMatrix.subjects.map((s) => {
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
                <div className="py-8 text-center text-sm text-gray-500">No subject–region data.</div>
              )}
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-3 text-sm font-semibold text-gray-900">Grade-wise Region Analysis</h3>
              <div className="h-96 w-full">
                {gradeChartData.length && gradeRegionKeys.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={gradeChartData} margin={{ bottom: 8, left: 4, right: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="grade" tick={{ fontSize: 10 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                      <Tooltip
                        formatter={(_value: unknown, name: unknown, item: any) => {
                          const nn = String(name);
                          const rk = gradeRegionKeys.find((x) => x.name === nn);
                          const raw = rk ? (item?.payload?.[`__raw_r${rk.regionId}`] as number | null | undefined) : undefined;
                          if (raw == null) return ['No scored data in current filters', nn];
                          return [`${Number(raw).toFixed(1)}%`, nn];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {gradeRegionKeys.map((rk, i) => (
                        <Bar
                          key={rk.key}
                          dataKey={rk.key}
                          name={rk.name}
                          radius={[2, 2, 0, 0]}
                          minPointSize={3}
                        >
                          {gradeChartData.map((_, idx) => (
                            <Cell
                              key={`g-${rk.regionId}-${idx}`}
                              fill={
                                gradeChartData[idx]?.[`__raw_r${rk.regionId}`] == null
                                  ? '#e2e8f0'
                                  : COLORS[i % COLORS.length]
                              }
                            />
                          ))}
                        </Bar>
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No grade–region breakdown.</div>
                )}
              </div>
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Growth Comparison Across Regions</h3>
              <p className="mb-2 text-xs text-gray-500">Month-over-month % change in average score</p>
              <div className="h-72">
                {growthMerged.rows.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={growthMerged.rows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip
                        formatter={(v: unknown, name: unknown) => {
                          const nn = String(name);
                          if (growthMerged.emptyKeys.has(nn)) return ['No MoM data in current filters', nn];
                          if (v == null || Number.isNaN(Number(v))) return ['—', nn];
                          return [`${Number(v).toFixed(1)}%`, nn];
                        }}
                        labelFormatter={(label) => (label === '—' ? 'No months in range' : String(label))}
                      />
                      <Legend />
                      {growthMerged.keys.map((k, i) => {
                        const empty = growthMerged.emptyKeys.has(k);
                        return (
                          <Line
                            key={k}
                            type="monotone"
                            dataKey={k}
                            stroke={empty ? '#94a3b8' : COLORS[i % COLORS.length]}
                            strokeWidth={empty ? 1.5 : 2}
                            strokeDasharray={empty ? '5 4' : undefined}
                            dot={{ r: empty ? 2 : 2 }}
                            connectNulls
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No growth series.</div>
                )}
              </div>
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-3 text-sm font-semibold text-gray-900">Custom Region Comparison Builder</h3>
              <div className="mb-4 flex flex-wrap gap-3">
                <div>
                  <div className="mb-1 text-[11px] text-gray-500">Dimension</div>
                  <select
                    className="rounded-md border border-gray-300 px-2 py-2 text-sm"
                    value={focusType}
                    onChange={(e) => {
                      setFocusType(e.target.value as typeof focusType);
                      setFocusId('');
                    }}
                  >
                    <option value="subject">Subject</option>
                    <option value="grade">Grade</option>
                    <option value="assignment">Assessment</option>
                  </select>
                </div>
                <div>
                  <div className="mb-1 text-[11px] text-gray-500">Focus on</div>
                  <select
                    className="min-w-[200px] rounded-md border border-gray-300 px-2 py-2 text-sm"
                    value={focusId}
                    onChange={(e) => setFocusId(e.target.value)}
                  >
                    <option value="">All (region averages)</option>
                    {focusType === 'subject' &&
                      subjectOptions.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name}
                        </option>
                      ))}
                    {focusType === 'grade' &&
                      gradeOptions.map((g) => (
                        <option key={g.id} value={String(g.id)}>
                          {g.name}
                        </option>
                      ))}
                    {focusType === 'assignment' &&
                      assignments.map((a) => (
                        <option key={a.id} value={String(a.id)}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div className="h-64">
                {(data.customFocusSeries || []).length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.customFocusSeries.map((r) => ({
                        name: r.regionName,
                        avg: r.avgScorePct ?? 0,
                        rawAvg: r.avgScorePct,
                        id: r.regionId
                      }))}
                      margin={{ bottom: 48 }}
                      onClick={(ev: any) => {
                        const id = ev?.activePayload?.[0]?.payload?.id;
                        if (id != null) drillToSchools(Number(id));
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-20} textAnchor="end" height={56} />
                      <YAxis domain={[0, 100]} />
                      <Tooltip
                        formatter={(_v: unknown, _n: unknown, item: any) => {
                          const raw = item?.payload?.rawAvg as number | null | undefined;
                          if (raw == null) return ['No data', 'Avg'];
                          return [`${Number(raw).toFixed(1)}%`, 'Avg'];
                        }}
                      />
                      <Bar dataKey="avg" fill="#0d9488" radius={[4, 4, 0, 0]} cursor="pointer" />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">
                    Select a subject, grade, or assessment above to compare regions on that slice.
                  </div>
                )}
              </div>
            </section>

            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="su-kpi border-l-4 border-l-emerald-500 p-4">
                <div className="su-kpi-label">Top region</div>
                {data.segmentCards.topRegion ? (
                  <>
                    <div className="mt-1 flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-emerald-600" />
                      <span className="text-lg font-bold text-gray-900">{data.segmentCards.topRegion.name}</span>
                    </div>
                    <div className="text-sm text-gray-600">{data.segmentCards.topRegion.avgScorePct.toFixed(1)}% avg</div>
                  </>
                ) : (
                  <div className="mt-2 text-sm text-gray-500">—</div>
                )}
              </div>
              <div className="su-kpi border-l-4 border-l-rose-500 p-4">
                <div className="su-kpi-label">Lowest region</div>
                {data.segmentCards.lowestRegion ? (
                  <>
                    <div className="mt-1 flex items-center gap-2">
                      <TrendingDown className="h-4 w-4 text-rose-600" />
                      <span className="text-lg font-bold text-gray-900">{data.segmentCards.lowestRegion.name}</span>
                    </div>
                    <div className="text-sm text-gray-600">{data.segmentCards.lowestRegion.avgScorePct.toFixed(1)}% avg</div>
                  </>
                ) : (
                  <div className="mt-2 text-sm text-gray-500">—</div>
                )}
              </div>
              <div className="su-kpi border-l-4 border-l-teal-500 p-4">
                <div className="su-kpi-label">Fastest growing</div>
                {data.segmentCards.fastestGrowing ? (
                  <>
                    <div className="mt-1 text-lg font-bold text-gray-900">{data.segmentCards.fastestGrowing.name}</div>
                    <div className="text-sm text-teal-700">
                      +{data.segmentCards.fastestGrowing.growthPct.toFixed(1)}% ({data.segmentCards.fastestGrowing.label})
                    </div>
                  </>
                ) : (
                  <div className="mt-2 text-sm text-gray-500">—</div>
                )}
              </div>
              <div className="su-kpi border-l-4 border-l-amber-500 p-4">
                <div className="su-kpi-label">Most declining</div>
                {data.segmentCards.mostDeclining ? (
                  <>
                    <div className="mt-1 text-lg font-bold text-gray-900">{data.segmentCards.mostDeclining.name}</div>
                    <div className="text-sm text-amber-800">
                      {data.segmentCards.mostDeclining.growthPct.toFixed(1)}% ({data.segmentCards.mostDeclining.label})
                    </div>
                  </>
                ) : (
                  <div className="mt-2 text-sm text-gray-500">—</div>
                )}
              </div>
            </section>
          </div>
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

export default SuperintendentRegionComparisonTab;
