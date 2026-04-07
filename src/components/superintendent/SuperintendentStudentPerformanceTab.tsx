import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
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
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { Download, FileSpreadsheet, Loader2, Share2, TrendingDown, TrendingUp } from 'lucide-react';
import { regionsAPI, gradesAPI, subjectsAPI } from '../../services/api';
import { downloadSuperintendentReportsPdf } from '../../utils/superintendentReportsPdf';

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

type ActiveDropdown = 'regions' | 'schools' | 'grades' | 'subjects' | null;

const MultiSelect: React.FC<{
  dropdownKey: Exclude<ActiveDropdown, null>;
  activeDropdown: ActiveDropdown;
  setActiveDropdown: React.Dispatch<React.SetStateAction<ActiveDropdown>>;
  label: string;
  options: { id: number; name: string }[];
  selected: number[];
  onChange: (ids: number[]) => void;
}> = ({ dropdownKey, activeDropdown, setActiveDropdown, label, options, selected, onChange }) => {
  const open = activeDropdown === dropdownKey;
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e: MouseEvent) => {
      const el = rootRef.current;
      if (el && !el.contains(e.target as Node)) setActiveDropdown(null);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [open, setActiveDropdown]);

  const toggle = (id: number) => {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id));
    else onChange([...selected, id]);
  };
  return (
    <div
      ref={rootRef}
      className="relative"
      onMouseLeave={() => {
        if (open) setActiveDropdown(null);
      }}
    >
      <button
        type="button"
        onClick={() => setActiveDropdown((cur) => (cur === dropdownKey ? null : dropdownKey))}
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm"
      >
        <span className="mr-2 text-gray-500">{label}</span>
        <span className="text-gray-900">{selected.length ? `${selected.length} selected` : 'All'}</span>
      </button>
      <div
        className={['absolute left-0 right-0 top-full z-40 pt-1', open ? '' : 'pointer-events-none'].join(' ')}
      >
        <div
          className={[
            'w-full rounded-lg border border-gray-200 bg-white p-2 shadow-lg max-h-52 overflow-auto',
            'origin-top transition-all duration-150 ease-out',
            open ? 'pointer-events-auto opacity-100 scale-100' : 'opacity-0 scale-95'
          ].join(' ')}
        >
          {options.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
              <input type="checkbox" checked={selected.includes(o.id)} onChange={() => toggle(o.id)} />
              {o.name}
            </label>
          ))}
          {!options.length && <div className="text-xs text-gray-500">No options</div>}
        </div>
      </div>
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

type DistributionPieDatum = {
  name: string;
  value: number;
  color: string;
  tooltipBg: string;
  pct: number;
};

const DIST_STACK_COLORS = {
  high: '#26B9B1',
  average: '#62D2F9',
  belowAvg: '#8ECAE6',
  low: '#E6E6E6'
} as const;

const DIST_LEGEND_ITEMS = [
  { name: '80–100%', color: DIST_STACK_COLORS.high },
  { name: '60–80%', color: DIST_STACK_COLORS.average },
  { name: '40–60%', color: DIST_STACK_COLORS.belowAvg },
  { name: '0–40%', color: DIST_STACK_COLORS.low }
] as const;

function buildDistributionPieData(rows: DistRow[]): DistributionPieDatum[] {
  if (!rows.length) return [];

  const bandDefs: {
    name: string;
    color: string;
    tooltipBg: string;
  }[] = [
    { name: '80–100%', color: DIST_STACK_COLORS.high, tooltipBg: '#E0F7F6' },
    { name: '60–80%', color: DIST_STACK_COLORS.average, tooltipBg: '#E3F5FE' },
    { name: '40–60%', color: DIST_STACK_COLORS.belowAvg, tooltipBg: '#E8F4FA' },
    { name: '0–40%', color: DIST_STACK_COLORS.low, tooltipBg: '#F2F2F2' }
  ];

  let nHigh = 0;
  let nAvg = 0;
  let nBelow = 0;
  let nLow = 0;
  let totalAttempts = 0;
  for (const r of rows) {
    const n = r.totalN;
    if (n == null || n <= 0) continue;
    totalAttempts += n;
    nHigh += (Number(r.high) / 100) * n;
    nAvg += (Number(r.average) / 100) * n;
    nBelow += (Number(r.belowAvg) / 100) * n;
    nLow += (Number(r.low) / 100) * n;
  }

  const counts = [nHigh, nAvg, nBelow, nLow];

  if (totalAttempts > 0) {
    return bandDefs
      .map((b, i) => {
        const value = counts[i];
        return {
          name: b.name,
          value,
          color: b.color,
          tooltipBg: b.tooltipBg,
          pct: (value / totalAttempts) * 100
        };
      })
      .filter((d) => d.value > 0.0001);
  }

  const m = rows.length;
  const meanPct = (key: keyof Pick<DistRow, 'high' | 'average' | 'belowAvg' | 'low'>) =>
    rows.reduce((s, r) => s + Number(r[key]), 0) / m;
  const pHigh = meanPct('high');
  const pAvg = meanPct('average');
  const pBelow = meanPct('belowAvg');
  const pLow = meanPct('low');
  const synth = [pHigh, pAvg, pBelow, pLow];

  return bandDefs
    .map((b, i) => ({
      name: b.name,
      value: synth[i],
      color: b.color,
      tooltipBg: b.tooltipBg,
      pct: synth[i]
    }))
    .filter((d) => d.value > 0.0001);
}

function formatDistributionCount(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function distRowForSchoolOrEmpty(id: number, displayName: string, apiRows: DistRow[]): DistRow {
  const found = apiRows.find((r) => r.id === id);
  if (found) return found;
  return { id, name: displayName, low: 0, belowAvg: 0, average: 0, high: 0, totalN: 0 };
}

function DistributionPieTooltip({
  active,
  payload
}: {
  active?: boolean;
  payload?: { payload?: DistributionPieDatum; value?: number }[];
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  if (!item) return null;
  const val = typeof item.value === 'number' ? item.value : Number(payload[0].value ?? 0);
  const bg = item.tooltipBg;
  return (
    <div className="pointer-events-none flex flex-col items-center">
      <div
        className="rounded-lg px-3 py-2 text-sm font-semibold text-gray-800 shadow-sm"
        style={{ backgroundColor: bg }}
      >
        {formatDistributionCount(val)}
        <div className="mt-0.5 text-center text-xs font-normal text-gray-600">{item.pct.toFixed(1)}%</div>
      </div>
      <div
        className="h-0 w-0 border-x-[7px] border-t-[8px] border-x-transparent"
        style={{ borderTopColor: bg }}
      />
    </div>
  );
}

function DistributionPieChartView({ pieData, heightPx = 288 }: { pieData: DistributionPieDatum[]; heightPx?: number }) {
  if (!pieData.length) {
    return (
      <div className="flex h-full min-h-[180px] items-center justify-center text-xs text-gray-500">No band data for this school.</div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={heightPx} minWidth={0}>
      <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
        <Pie
          data={pieData}
          dataKey="value"
          nameKey="name"
          cx="50%"
          cy="50%"
          innerRadius={0}
          outerRadius="78%"
          paddingAngle={2}
          stroke="#ffffff"
          strokeWidth={2}
        >
          {pieData.map((d) => (
            <Cell key={d.name} fill={d.color} stroke="#ffffff" />
          ))}
        </Pie>
        <Tooltip content={<DistributionPieTooltip />} />
      </PieChart>
    </ResponsiveContainer>
  );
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
  const reportsPdfRef = useRef<HTMLDivElement>(null);
  const [pdfMode, setPdfMode] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);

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
  const [activeDropdown, setActiveDropdown] = useState<ActiveDropdown>(null);

  const [trendMode, setTrendMode] = useState<'region' | 'school'>('region');
  const [comparisonDimension, setComparisonDimension] = useState<'region' | 'school' | 'grade' | 'subject'>('region');
  const [distributionMode, setDistributionMode] = useState<'region' | 'school'>('region');
  const [distCompareSchoolAId, setDistCompareSchoolAId] = useState<number | null>(null);
  const [distCompareSchoolBId, setDistCompareSchoolBId] = useState<number | null>(null);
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
  const comparisonChartId = useId().replace(/:/g, '');

  const distRows = distributionMode === 'region' ? data?.distribution.byRegion ?? [] : data?.distribution.bySchool ?? [];
  const distributionPieData = useMemo(() => buildDistributionPieData(distRows), [distRows]);

  const schoolDistRows = data?.distribution.bySchool ?? [];
  const distSchoolResolvedA = useMemo(() => {
    if (distCompareSchoolAId != null && schoolOptions.some((s) => s.id === distCompareSchoolAId)) {
      return distCompareSchoolAId;
    }
    return schoolOptions[0]?.id ?? null;
  }, [distCompareSchoolAId, schoolOptions]);

  const distSchoolResolvedB = useMemo(() => {
    if (distCompareSchoolBId != null && schoolOptions.some((s) => s.id === distCompareSchoolBId)) {
      return distCompareSchoolBId;
    }
    const first = schoolOptions[0]?.id ?? null;
    const second = schoolOptions.find((s) => s.id !== first)?.id ?? first;
    return second;
  }, [distCompareSchoolBId, schoolOptions]);

  const distRowA = useMemo(() => {
    if (distSchoolResolvedA == null) return undefined;
    const label = schoolOptions.find((s) => s.id === distSchoolResolvedA)?.name ?? `School ${distSchoolResolvedA}`;
    return distRowForSchoolOrEmpty(distSchoolResolvedA, label, schoolDistRows);
  }, [distSchoolResolvedA, schoolOptions, schoolDistRows]);

  const distRowB = useMemo(() => {
    if (distSchoolResolvedB == null) return undefined;
    const label = schoolOptions.find((s) => s.id === distSchoolResolvedB)?.name ?? `School ${distSchoolResolvedB}`;
    return distRowForSchoolOrEmpty(distSchoolResolvedB, label, schoolDistRows);
  }, [distSchoolResolvedB, schoolOptions, schoolDistRows]);

  const distSchoolStackA = useMemo(
    () => (distRowA ? [{ name: distRowA.name, high: distRowA.high, average: distRowA.average, belowAvg: distRowA.belowAvg, low: distRowA.low }] : []),
    [distRowA]
  );
  const distSchoolStackB = useMemo(
    () => (distRowB ? [{ name: distRowB.name, high: distRowB.high, average: distRowB.average, belowAvg: distRowB.belowAvg, low: distRowB.low }] : []),
    [distRowB]
  );

  const distTwoSchoolCompareRows = useMemo(() => {
    if (!distRowA || !distRowB) return [];
    return [
      { band: '80–100%', s1: distRowA.high, s2: distRowB.high },
      { band: '60–80%', s1: distRowA.average, s2: distRowB.average },
      { band: '40–60%', s1: distRowA.belowAvg, s2: distRowB.belowAvg },
      { band: '0–40%', s1: distRowA.low, s2: distRowB.low }
    ];
  }, [distRowA, distRowB]);

  const distributionPieDataA = useMemo(() => (distRowA ? buildDistributionPieData([distRowA]) : []), [distRowA]);
  const distributionPieDataB = useMemo(() => (distRowB ? buildDistributionPieData([distRowB]) : []), [distRowB]);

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

  const downloadPdf = () => {
    if (!data) return;
    void downloadSuperintendentReportsPdf(
      reportsPdfRef.current,
      'reports-student-performance',
      setPdfMode,
      setPdfExporting
    );
  };

  const onBarClickRegion = (id: number) => {
    setRegionIds([id]);
    setComparisonDimension('school');
  };

  const onBarClickSchool = (id: number) => {
    setSchoolIds([id]);
    setComparisonDimension('grade');
  };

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
          <MultiSelect
            dropdownKey="regions"
            activeDropdown={activeDropdown}
            setActiveDropdown={setActiveDropdown}
            label="Regions"
            options={regionOptions}
            selected={regionIds}
            onChange={(ids) => {
              setRegionIds(ids);
              setSchoolIds([]);
            }}
          />
          <MultiSelect
            dropdownKey="schools"
            activeDropdown={activeDropdown}
            setActiveDropdown={setActiveDropdown}
            label="Schools"
            options={schoolOptions}
            selected={schoolIds}
            onChange={setSchoolIds}
          />
          <MultiSelect
            dropdownKey="grades"
            activeDropdown={activeDropdown}
            setActiveDropdown={setActiveDropdown}
            label="Grades"
            options={gradeOptions}
            selected={gradeIds}
            onChange={setGradeIds}
          />
          <MultiSelect
            dropdownKey="subjects"
            activeDropdown={activeDropdown}
            setActiveDropdown={setActiveDropdown}
            label="Subjects"
            options={subjectOptions}
            selected={subjectIds}
            onChange={setSubjectIds}
          />
          <div>
            <div className="mb-1 text-[11px] text-gray-500">Assessment</div>
            <select
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              value={assignmentId}
              onFocus={() => setActiveDropdown(null)}
              onMouseDown={() => setActiveDropdown(null)}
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
                onFocus={() => setActiveDropdown(null)}
                onMouseDown={() => setActiveDropdown(null)}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <div className="mb-1 text-[11px] text-gray-500">To</div>
              <input
                type="date"
                className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm"
                value={endDate}
                onFocus={() => setActiveDropdown(null)}
                onMouseDown={() => setActiveDropdown(null)}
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
                <h3 className="text-sm font-semibold text-gray-900">Student Performance Trend</h3>
                <div className="flex gap-2" data-pdf-hide>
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

              
              <div className="h-80 min-w-0">
                {trendMerged.rows.length ? (
                  <ResponsiveContainer width="100%" height={320} minWidth={0}>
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
                  data-pdf-hide
                  value={comparisonDimension}
                  onChange={(e) => setComparisonDimension(e.target.value as typeof comparisonDimension)}
                >
                  <option value="region">Region-wise</option>
                  <option value="school">School-wise</option>
                  <option value="grade">Grade-wise</option>
                  <option value="subject">Subject-wise</option>
                </select>
              </div>
              <div
                className="relative h-80 min-w-0 overflow-hidden rounded-xl bg-gradient-to-b from-sky-50/90 via-white to-slate-50/70 ring-1 ring-slate-200/80"
                style={{
                  backgroundImage:
                    'radial-gradient(ellipse 85% 55% at 50% 88%, rgba(56, 189, 248, 0.12) 0%, transparent 52%), radial-gradient(circle at 50% 42%, rgba(148, 163, 184, 0.07) 0%, transparent 45%)'
                }}
              >
                {comparisonRows.length ? (
                  <ResponsiveContainer width="100%" height={320} minWidth={0}>
                    <BarChart
                      data={comparisonRows.slice(0, 24)}
                      margin={{ top: 14, right: 14, left: 0, bottom: comparisonDimension === 'school' ? 64 : 32 }}
                      onClick={(state: any) => {
                        const p = state?.activePayload?.[0]?.payload;
                        if (!p) return;
                        if (comparisonDimension === 'region') onBarClickRegion(p.id);
                        if (comparisonDimension === 'school') onBarClickSchool(p.id);
                      }}
                    >
                      <defs>
                        <linearGradient id={`perfCmp-bar-${comparisonChartId}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#7dd3fc" stopOpacity={0.95} />
                          <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.28} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={{ stroke: '#cbd5e1' }}
                        interval={0}
                        angle={comparisonDimension === 'school' ? -35 : 0}
                        textAnchor={comparisonDimension === 'school' ? 'end' : 'middle'}
                        height={comparisonDimension === 'school' ? 70 : 36}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={{ stroke: '#cbd5e1' }}
                        tickLine={{ stroke: '#cbd5e1' }}
                      />
                      <Tooltip
                        content={({ active, payload, label }) => {
                          if (!active || !payload?.[0]) return null;
                          const row = payload[0].payload as CmpRow;
                          const v = row?.avgScorePct;
                          return (
                            <div className="rounded-lg border border-slate-200 bg-white/95 px-2.5 py-2 text-xs shadow-md backdrop-blur-sm">
                              <div className="font-semibold text-slate-900">{label}</div>
                              <div className="mt-0.5 text-slate-600">
                                {v != null ? `${Number(v).toFixed(1)}%` : '—'}{' '}
                                <span className="text-slate-400">Avg</span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar
                        dataKey="avgScorePct"
                        fill={`url(#perfCmp-bar-${comparisonChartId})`}
                        radius={[10, 10, 0, 0]}
                        maxBarSize={48}
                        cursor="pointer"
                      />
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
              <section className={`su-chart-card p-4 ${distributionMode === 'school' ? 'lg:col-span-2' : ''}`}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-indigo-900">Performance distribution</h3>
                  <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                    {(distributionMode === 'region' ? distributionPieData.length > 0 : schoolOptions.length > 0) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        {(distributionMode === 'region' ? distributionPieData : [...DIST_LEGEND_ITEMS]).map((d) => (
                          <span key={d.name} className="inline-flex items-center gap-1.5 text-xs text-gray-700">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />
                            {d.name}
                          </span>
                        ))}
                      </div>
                    )}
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
                        className={`rounded-md border px-2 py-1 text-xs ${
                          distributionMode === 'school' ? 'border-indigo-700 bg-indigo-600 text-white' : 'border-transparent bg-gray-100'
                        }`}
                      >
                        School
                      </button>
                    </div>
                  </div>
                </div>

                {distributionMode === 'school' ? (
                  <div className="space-y-5">
                    {schoolOptions.length ? (
                      <>
                        <div className="flex flex-wrap items-end gap-4">
                          <label className="flex min-w-[10rem] flex-col gap-1 text-xs font-medium text-gray-600">
                            School A
                            <select
                              className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900"
                              value={distSchoolResolvedA ?? ''}
                              onChange={(e) => setDistCompareSchoolAId(Number(e.target.value))}
                            >
                              {schoolOptions.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="flex min-w-[10rem] flex-col gap-1 text-xs font-medium text-gray-600">
                            School B
                            <select
                              className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900"
                              value={distSchoolResolvedB ?? ''}
                              onChange={(e) => setDistCompareSchoolBId(Number(e.target.value))}
                            >
                              {schoolOptions.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="rounded-lg border border-gray-100 bg-gray-50/50 p-2">
                            <p className="mb-1 text-center text-xs font-semibold text-gray-800">{distRowA?.name ?? 'School A'}</p>
                            <div className="h-52 min-w-0">
                              {distSchoolStackA.length ? (
                                <ResponsiveContainer width="100%" height={208} minWidth={0}>
                                  <BarChart data={distSchoolStackA} layout="vertical" margin={{ left: 4, right: 12, top: 4, bottom: 4 }}>
                                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
                                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} />
                                    <YAxis type="category" dataKey="name" width={88} tick={{ fontSize: 9 }} />
                                    <Tooltip formatter={(v) => [`${Number(v ?? 0).toFixed(1)}%`, '']} />
                                    <Bar dataKey="high" stackId="a" fill={DIST_STACK_COLORS.high} name="80–100%" />
                                    <Bar dataKey="average" stackId="a" fill={DIST_STACK_COLORS.average} name="60–80%" />
                                    <Bar dataKey="belowAvg" stackId="a" fill={DIST_STACK_COLORS.belowAvg} name="40–60%" />
                                    <Bar dataKey="low" stackId="a" fill={DIST_STACK_COLORS.low} name="0–40%" />
                                  </BarChart>
                                </ResponsiveContainer>
                              ) : (
                                <div className="flex h-full items-center justify-center text-xs text-gray-500">No data.</div>
                              )}
                            </div>
                          </div>
                          <div className="rounded-lg border border-gray-100 bg-gray-50/50 p-2">
                            <p className="mb-1 text-center text-xs font-semibold text-gray-800">{distRowB?.name ?? 'School B'}</p>
                            <div className="h-52 min-w-0">
                              {distSchoolStackB.length ? (
                                <ResponsiveContainer width="100%" height={208} minWidth={0}>
                                  <BarChart data={distSchoolStackB} layout="vertical" margin={{ left: 4, right: 12, top: 4, bottom: 4 }}>
                                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
                                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} />
                                    <YAxis type="category" dataKey="name" width={88} tick={{ fontSize: 9 }} />
                                    <Tooltip formatter={(v) => [`${Number(v ?? 0).toFixed(1)}%`, '']} />
                                    <Bar dataKey="high" stackId="a" fill={DIST_STACK_COLORS.high} name="80–100%" />
                                    <Bar dataKey="average" stackId="a" fill={DIST_STACK_COLORS.average} name="60–80%" />
                                    <Bar dataKey="belowAvg" stackId="a" fill={DIST_STACK_COLORS.belowAvg} name="40–60%" />
                                    <Bar dataKey="low" stackId="a" fill={DIST_STACK_COLORS.low} name="0–40%" />
                                  </BarChart>
                                </ResponsiveContainer>
                              ) : (
                                <div className="flex h-full items-center justify-center text-xs text-gray-500">No data.</div>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-lg border border-gray-100 p-2">
                          <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-600">Compare two schools</h4>
                          <div className="h-64 min-w-0">
                            {distTwoSchoolCompareRows.length ? (
                              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                                <BarChart data={distTwoSchoolCompareRows} margin={{ bottom: 8, top: 8 }}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                                  <XAxis dataKey="band" tick={{ fontSize: 10 }} />
                                  <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                                  <Tooltip formatter={(v) => [`${Number(v ?? 0).toFixed(1)}%`, 'Share']} />
                                  <Legend wrapperStyle={{ fontSize: 11 }} />
                                  <Bar
                                    dataKey="s1"
                                    name={distRowA?.name ?? 'School A'}
                                    fill="#4f46e5"
                                    radius={[4, 4, 0, 0]}
                                    maxBarSize={36}
                                  />
                                  <Bar
                                    dataKey="s2"
                                    name={distRowB?.name ?? 'School B'}
                                    fill="#0891b2"
                                    radius={[4, 4, 0, 0]}
                                    maxBarSize={36}
                                  />
                                </BarChart>
                              </ResponsiveContainer>
                            ) : (
                              <div className="flex h-full items-center justify-center text-sm text-gray-500">Select two schools to compare.</div>
                            )}
                          </div>
                        </div>

                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="rounded-lg border border-gray-100 p-2">
                            <p className="mb-2 text-center text-xs font-semibold text-gray-800">{distRowA?.name ?? 'School A'}</p>
                            <div className="h-56 min-w-0">
                              <DistributionPieChartView pieData={distributionPieDataA} heightPx={224} />
                            </div>
                          </div>
                          <div className="rounded-lg border border-gray-100 p-2">
                            <p className="mb-2 text-center text-xs font-semibold text-gray-800">{distRowB?.name ?? 'School B'}</p>
                            <div className="h-56 min-w-0">
                              <DistributionPieChartView pieData={distributionPieDataB} heightPx={224} />
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="flex min-h-[200px] items-center justify-center text-sm text-gray-500">
                        No schools in your scope. Adjust region filters or permissions.
                      </div>
                    )}
                    <p className="text-xs text-gray-500">
                      School lists come from your region scope (same as filters above). If a school has no scored attempts for the current
                      filters, charts show empty bands. Stacked bars and pies use each school&apos;s band mix; comparison uses % of scored
                      attempts per band.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="h-72 min-w-0">
                      {distributionPieData.length ? (
                        <DistributionPieChartView pieData={distributionPieData} heightPx={288} />
                      ) : distRows.length ? (
                        <div className="flex h-full items-center justify-center text-sm text-gray-500">
                          No scored attempts in distribution bands for this view.
                        </div>
                      ) : (
                        <div className="flex h-full items-center justify-center text-sm text-gray-500">No distribution data.</div>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      Pie shows estimated scored attempts per band (weighted by sample size per region); tooltip shows count and share of
                      total.
                    </p>
                  </>
                )}
              </section>

              <section className="su-chart-card p-4">
                <h3 className="mb-3 text-sm font-semibold text-gray-900">Grade-wise Performance Analysis</h3>
                <div className="h-72 min-w-0">
                  {(data.gradeWise || []).length ? (
                    <ResponsiveContainer width="100%" height={288} minWidth={0}>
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
              <div className="h-72 min-w-0">
                {growthMerged.rows.length ? (
                  <ResponsiveContainer width="100%" height={288} minWidth={0}>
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
              <div className="h-64 min-w-0">
                {data.customComparison?.length ? (
                  <ResponsiveContainer width="100%" height={256} minWidth={0}>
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

export default SuperintendentStudentPerformanceTab;
