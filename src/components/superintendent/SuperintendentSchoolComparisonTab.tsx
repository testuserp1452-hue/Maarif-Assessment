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
  Cell,
  PieChart,
  Pie,
  ReferenceLine
} from 'recharts';
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  Download,
  FileSpreadsheet,
  Loader2,
  Share2,
  TrendingDown,
  TrendingUp,
  AlertTriangle,
  Sparkles
} from 'lucide-react';
import { regionsAPI, gradesAPI, subjectsAPI } from '../../services/api';
import { downloadSuperintendentReportsPdf } from '../../utils/superintendentReportsPdf';

type TrendLine = { id: number; name: string; points: { dateLabel: string; avgScorePct: number; n: number }[] };

type Payload = {
  schoolScores: {
    id: number;
    name: string;
    regionName?: string;
    avgScorePct: number | null;
    sampleSize: number;
    hasData?: boolean;
  }[];
  schoolTrend: TrendLine[];
  distributionBySchool: {
    id: number;
    name: string;
    low: number;
    belowAvg: number;
    average: number;
    high: number;
    totalN: number;
    hasData?: boolean;
  }[];
  subjectMatrix: {
    subjects: { id: number; name: string }[];
    bySchool: { schoolId: number; name: string; scores: Record<number, number> }[];
  };
  gradeSchoolGrouped: {
    grades: { id: number; name: string }[];
    schools: { schoolId: number; schoolName: string; scoresByGradeId: Record<number, number> }[];
  };
  engagementBySchool: {
    id: number;
    name: string;
    completionPct: number;
    participationPct: number;
    totalSlots: number;
    hasData?: boolean;
  }[];
  growthComparison: { id: number; name: string; points: { label: string; growthPct: number; avgScorePct: number }[] }[];
  customFocusSeries: {
    schoolId: number;
    schoolName: string;
    avgScorePct: number | null;
    sampleSize: number;
    hasData?: boolean;
  }[];
  segmentCards: {
    topSchool: { id: number; name: string; avgScorePct: number; sampleSize?: number; regionName?: string | null } | null;
    lowestSchool: { id: number; name: string; avgScorePct: number; sampleSize?: number; regionName?: string | null } | null;
    fastestGrowing: { schoolId: number; name: string; growthPct: number; label: string } | null;
    mostDeclining: { schoolId: number; name: string; growthPct: number; label: string } | null;
  };
  insights: { severity: string; text: string }[];
  meta: { recordCount: number; focus?: string | null; focusId?: number | null; truncated?: boolean };
};

const COLORS = [
  '#2563eb',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
  '#f43f5e',
  '#84cc16',
  '#64748b',
  '#d946ef'
];

const TREND_EMPTY_SENTINEL = 0.2;
/** Flat “no MoM data” line — inside typical negative domain so auto Y-scale always includes it */
const GROWTH_EMPTY_SENTINEL = -6;
const GRADE_NULL_SENTINEL = 0.35;
const MAX_TREND_SERIES = 26;

function sortDateLabelsChrono(dates: string[]) {
  return [...new Set(dates)].sort((a, b) => {
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta - tb;
    return String(a).localeCompare(String(b));
  });
}

function schoolKey(id: number) {
  return `s${id}`;
}

/** Prioritize higher-avg schools so line charts stay readable */
function limitTrendLines(lines: TrendLine[], scores: Payload['schoolScores'], max: number): TrendLine[] {
  const byAvg = new Map(scores.map((s) => [s.id, s.avgScorePct ?? -1]));
  const sorted = [...lines].sort((a, b) => (byAvg.get(b.id) ?? -1) - (byAvg.get(a.id) ?? -1));
  return sorted.slice(0, max);
}

function mergeTrendLinesSchools(lines: TrendLine[]) {
  const allLines = lines || [];
  const dateSet = new Set<string>();
  allLines.forEach((l) => l.points.forEach((p) => dateSet.add(p.dateLabel)));
  const dates = sortDateLabelsChrono([...dateSet]);
  const keys = allLines.map((l) => schoolKey(l.id));
  const emptyKeys = new Set(allLines.filter((l) => !l.points.length).map((l) => schoolKey(l.id)));

  const rows = dates.map((d) => {
    const row: Record<string, number | string | null> = { dateLabel: d };
    allLines.forEach((l) => {
      const k = schoolKey(l.id);
      const pt = l.points.find((p) => p.dateLabel === d);
      if (pt != null) {
        row[k] = pt.avgScorePct;
      } else if (emptyKeys.has(k)) {
        row[k] = TREND_EMPTY_SENTINEL;
      } else {
        row[k] = null;
      }
    });
    return row;
  });

  if (!rows.length && keys.length) {
    const row: Record<string, number | string | null> = { dateLabel: '—' };
    keys.forEach((k) => {
      row[k] = emptyKeys.has(k) ? TREND_EMPTY_SENTINEL : null;
    });
    return { rows: [row], keys, emptyKeys, idOrder: allLines.map((l) => l.id) };
  }

  return { rows, keys, emptyKeys, idOrder: allLines.map((l) => l.id) };
}

function mergeGrowthLinesSchools(
  series: { id: number; name: string; points: { label: string; growthPct: number }[] }[]
) {
  const all = series || [];
  const labelSet = new Set<string>();
  all.forEach((s) => s.points.forEach((p) => labelSet.add(p.label)));
  const labels = [...labelSet].sort((a, b) => a.localeCompare(b));
  const keys = all.map((s) => schoolKey(s.id));
  const emptyKeys = new Set(all.filter((s) => !s.points.length).map((s) => schoolKey(s.id)));

  const rows = labels.map((lb) => {
    const row: Record<string, number | string | null> = { label: lb };
    all.forEach((s) => {
      const k = schoolKey(s.id);
      const pt = s.points.find((p) => p.label === lb);
      if (pt != null) {
        row[k] = pt.growthPct;
      } else if (emptyKeys.has(k)) {
        row[k] = GROWTH_EMPTY_SENTINEL;
      } else {
        row[k] = null;
      }
    });
    return row;
  });

  if (!rows.length && keys.length) {
    const row: Record<string, number | string | null> = { label: '—' };
    keys.forEach((k) => {
      row[k] = emptyKeys.has(k) ? GROWTH_EMPTY_SENTINEL : null;
    });
    return { rows: [row], keys, emptyKeys, idOrder: all.map((s) => s.id) };
  }

  return { rows, keys, emptyKeys, idOrder: all.map((s) => s.id) };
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
            'max-h-52 w-full overflow-auto rounded-lg border border-gray-200 bg-white p-2 shadow-lg',
            'origin-top transition-all duration-150 ease-out',
            open ? 'pointer-events-auto scale-100 opacity-100' : 'pointer-events-none scale-95 opacity-0'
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

type GradeChartRow = Record<string, string | number | null | undefined>;

type GradeSchoolKey = { key: string; name: string; schoolId: number };

/** Isolated chart: stable dimensions + no animation + explicit legend colors (fixes black squares & flicker). */
const GradeWiseSchoolAnalysisChart = React.memo(function GradeWiseSchoolAnalysisChart({
  rows,
  schoolKeys
}: {
  rows: GradeChartRow[];
  schoolKeys: GradeSchoolKey[];
}) {
  const chartWidth = useMemo(
    () => Math.min(2200, Math.max(480, 56 + rows.length * 100 + schoolKeys.length * 28)),
    [rows.length, schoolKeys.length]
  );

  const tooltipFormatter = useCallback(
    (value: number, name: string, props: { payload?: GradeChartRow; dataKey?: string }) => {
      const payload = props?.payload;
      let sid: number | null = null;
      const dk = typeof props?.dataKey === 'string' ? props.dataKey : '';
      const m = dk.match(/^s(\d+)$/);
      if (m) sid = parseInt(m[1], 10);
      else {
        const rk = schoolKeys.find((k) => k.name === name);
        if (rk) sid = rk.schoolId;
      }
      if (sid == null || !payload) {
        return [typeof value === 'number' ? `${value.toFixed(1)}%` : String(value), name];
      }
      const raw = payload[`__raw_s${sid}`];
      if (raw == null) return ['No scored data in current filters', name];
      return [`${Number(raw).toFixed(1)}%`, name];
    },
    [schoolKeys]
  );

  if (!rows.length || !schoolKeys.length) return null;

  return (
    <div className="overflow-x-auto pb-1" style={{ maxWidth: '100%' }}>
      <div className="h-[392px] min-w-0" style={{ width: chartWidth }}>
        <ResponsiveContainer width="100%" height={392} minWidth={0}>
          <BarChart
            data={rows}
            margin={{ top: 8, right: 12, bottom: 2, left: 2 }}
            barCategoryGap="12%"
            barGap={3}
            maxBarSize={52}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
            <XAxis dataKey="grade" tick={{ fontSize: 11 }} interval={0} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} width={40} />
            <Tooltip contentStyle={{ fontSize: 12 }} formatter={tooltipFormatter as any} />
            <Legend verticalAlign="bottom" align="center" wrapperStyle={{ fontSize: 10, paddingTop: 4 }} />
            {schoolKeys.map((rk, i) => (
              <Bar
                key={rk.key}
                dataKey={rk.key}
                name={rk.name}
                fill={COLORS[i % COLORS.length]}
                radius={[2, 2, 0, 0]}
                minPointSize={4}
                isAnimationActive={false}
              >
                {rows.map((row, idx) => (
                  <Cell
                    key={`${rk.key}-g-${idx}`}
                    fill={row[`__raw_s${rk.schoolId}`] == null ? '#cbd5e1' : COLORS[i % COLORS.length]}
                  />
                ))}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
});

export type SuperintendentSchoolComparisonTabProps = {
  initialRegionIds?: number[];
};

const SuperintendentSchoolComparisonTab: React.FC<SuperintendentSchoolComparisonTabProps> = ({
  initialRegionIds = []
}) => {
  const navigate = useNavigate();
  const reportsPdfRef = useRef<HTMLDivElement>(null);
  const [pdfMode, setPdfMode] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<Payload | null>(null);

  const [regions, setRegions] = useState<any[]>([]);
  const [schools, setSchools] = useState<{ id: number; name: string; region_id?: number }[]>([]);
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

  const [sortSchoolsBy, setSortSchoolsBy] = useState<'score' | 'name'>('score');
  const [sortSchoolsDesc, setSortSchoolsDesc] = useState(true);

  const [focusType, setFocusType] = useState<'subject' | 'grade' | 'assignment'>('subject');
  const [focusId, setFocusId] = useState('');

  useEffect(() => {
    if (initialRegionIds?.length) {
      setRegionIds(initialRegionIds);
    }
  }, [initialRegionIds]);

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
        const sl = sch?.schools || sch;
        setSchools(Array.isArray(sl) ? sl : []);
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

  const schoolOptions = useMemo(() => {
    const byId = new Map<number, string>();
    schools.forEach((s) => {
      const id = Number(s.id);
      if (!byId.has(id)) byId.set(id, String(s.name || `School ${id}`));
    });
    let list = [...byId.entries()].map(([id, name]) => ({ id, name }));
    if (regionIds.length) {
      const allowed = new Set(
        schools
          .filter((s) => s.region_id != null && regionIds.includes(Number(s.region_id)))
          .map((s) => Number(s.id))
      );
      list = list.filter((b) => allowed.has(b.id));
    }
    return list;
  }, [schools, regionIds]);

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
      const res = (await regionsAPI.getSchoolComparisonAnalytics({
        regionIds: regionIds.length ? regionIds : undefined,
        schoolIds: schoolIds.length ? schoolIds : undefined,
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
      setError(e?.response?.data?.error || 'Failed to load school comparison.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [regionIds, schoolIds, gradeIds, subjectIds, assignmentId, startDate, endDate, focusType, focusId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const trendForChart = useMemo(
    () => limitTrendLines(data?.schoolTrend ?? [], data?.schoolScores ?? [], MAX_TREND_SERIES),
    [data?.schoolTrend, data?.schoolScores]
  );
  /** Show every school in catalog — no cap (trend chart above stays capped for readability). */
  const growthForChart = useMemo(() => data?.growthComparison ?? [], [data?.growthComparison]);

  const trendMerged = useMemo(() => mergeTrendLinesSchools(trendForChart), [trendForChart]);
  const growthMerged = useMemo(() => mergeGrowthLinesSchools(growthForChart), [growthForChart]);

  const trendNameByKey = useMemo(() => {
    const m = new Map<string, string>();
    trendForChart.forEach((l) => m.set(schoolKey(l.id), l.name));
    return m;
  }, [trendForChart]);

  const sortedSchoolScores = useMemo(() => {
    const rows = [...(data?.schoolScores ?? [])];
    const scoreVal = (x: (typeof rows)[0]) => (x.avgScorePct == null ? Number.NEGATIVE_INFINITY : x.avgScorePct);
    rows.sort((a, b) => {
      if (sortSchoolsBy === 'name') {
        return sortSchoolsDesc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name);
      }
      const d = scoreVal(a) - scoreVal(b);
      return sortSchoolsDesc ? -d : d;
    });
    return rows;
  }, [data?.schoolScores, sortSchoolsBy, sortSchoolsDesc]);

  const schoolBarData = useMemo(
    () => sortedSchoolScores.map((r) => ({ ...r, barValue: r.avgScorePct ?? 0 })),
    [sortedSchoolScores]
  );

  /** Custom builder chart: API slice when focus is set; otherwise overall school averages (same basis as main bar chart). */
  const customBuilderBarData = useMemo(() => {
    if (!data) return [];
    if (focusId) {
      return (data.customFocusSeries || []).map((r) => ({
        name: r.schoolName,
        score: r.avgScorePct ?? 0,
        has: !!(r.hasData && r.avgScorePct != null),
        schoolId: r.schoolId
      }));
    }
    return (data.schoolScores || []).map((r) => ({
      name: r.name,
      score: r.avgScorePct ?? 0,
      has: r.avgScorePct != null && (r.sampleSize ?? 0) > 0,
      schoolId: r.id
    }));
  }, [data, focusId]);

  const maxScoreId = useMemo(() => {
    const r = (data?.schoolScores || []).filter((x) => x.avgScorePct != null);
    if (!r.length) return null;
    return [...r].sort((a, b) => (b.avgScorePct ?? 0) - (a.avgScorePct ?? 0))[0]?.id ?? null;
  }, [data?.schoolScores]);

  const minScoreId = useMemo(() => {
    const r = (data?.schoolScores || []).filter((x) => x.avgScorePct != null);
    if (!r.length) return null;
    return [...r].sort((a, b) => (a.avgScorePct ?? 0) - (b.avgScorePct ?? 0))[0]?.id ?? null;
  }, [data?.schoolScores]);

  const gradeChartData = useMemo(() => {
    const g = data?.gradeSchoolGrouped;
    if (!g?.grades?.length || !g?.schools?.length) return [];
    return g.grades.map((gr) => {
      const row: Record<string, string | number | null | undefined> = { grade: gr.name };
      g.schools.forEach((sch, i) => {
        const raw = sch.scoresByGradeId[gr.id];
        const rk = `s${sch.schoolId}`;
        row[rk] = raw != null ? raw : GRADE_NULL_SENTINEL;
        row[`__raw_${rk}`] = raw;
        row[`__color_${i}`] = i;
      });
      return row;
    });
  }, [data?.gradeSchoolGrouped]);

  const gradeSchoolKeys = useMemo(() => {
    return (data?.gradeSchoolGrouped?.schools || []).map((s) => ({
      key: `s${s.schoolId}`,
      name: s.schoolName,
      schoolId: s.schoolId
    }));
  }, [data?.gradeSchoolGrouped]);

  const distributionChartData = useMemo(() => {
    return (data?.distributionBySchool || []).map((r) => ({
      ...r,
      noDataStack: r.totalN > 0 ? 0 : 100,
      low: r.totalN > 0 ? r.low : 0,
      belowAvg: r.totalN > 0 ? r.belowAvg : 0,
      average: r.totalN > 0 ? r.average : 0,
      high: r.totalN > 0 ? r.high : 0
    }));
  }, [data?.distributionBySchool]);

  const exportCsv = () => {
    if (!data) return;
    const lines: string[] = ['School Comparison Report'];
    lines.push('School,Avg score %,Sample size,Region');
    (data.schoolScores || []).forEach((r) =>
      lines.push(`"${r.name}",${r.avgScorePct ?? ''},${r.sampleSize},"${r.regionName || ''}"`)
    );
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `school-comparison-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareSummary = async () => {
    const t = [
      `Regions: ${regionIds.length || 'All'}`,
      `Schools: ${schoolIds.length || 'All'}`,
      `Grades: ${gradeIds.length || 'All'}`,
      `Subjects: ${subjectIds.length || 'All'}`,
      `Assessment: ${assignmentId || 'All'}`,
      `Dates: ${startDate || '…'} – ${endDate || '…'}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(t);
    } catch {
      /* ignore */
    }
  };

  const downloadPdf = () => {
    if (!data) return;
    void downloadSuperintendentReportsPdf(
      reportsPdfRef.current,
      'reports-school-comparison',
      setPdfMode,
      setPdfExporting
    );
  };

  const drillToSchool = (sid: number) => {
    navigate(`/superintendent/schools/${sid}`);
  };

  const segColors = { low: '#94a3b8', belowAvg: '#fbbf24', average: '#3b82f6', high: '#10b981' };

  const insightIcon = (sev: string) => {
    if (sev === 'success') return <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />;
    if (sev === 'warning') return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />;
    return <span className="h-4 w-4 shrink-0 rounded-full bg-slate-300" />;
  };

  const barChartWidth = Math.max(720, sortedSchoolScores.length * 52);

  const schoolBandPieData = useMemo(() => {
    const rows = (data?.schoolScores || []).filter((s) => s.avgScorePct != null);
    let low = 0;
    let below = 0;
    let avg = 0;
    let high = 0;
    for (const s of rows) {
      const v = s.avgScorePct as number;
      if (v < 40) low += 1;
      else if (v < 60) below += 1;
      else if (v < 80) avg += 1;
      else high += 1;
    }
    return [
      { name: '0–40%', value: low, fill: '#94a3b8' },
      { name: '40–60%', value: below, fill: '#fbbf24' },
      { name: '60–80%', value: avg, fill: '#3b82f6' },
      { name: '80–100%', value: high, fill: '#10b981' }
    ].filter((x) => x.value > 0);
  }, [data?.schoolScores]);

  const topVsLowBarData = useMemo(() => {
    const t = data?.segmentCards?.topSchool;
    const l = data?.segmentCards?.lowestSchool;
    if (!t && !l) return [];
    if (t && l && t.id !== l.id) {
      return [
        { label: t.name, score: t.avgScorePct ?? 0, kind: 'top' as const },
        { label: l.name, score: l.avgScorePct ?? 0, kind: 'low' as const }
      ];
    }
    const one = t || l;
    if (!one) return [];
    // Keep the union stable for chart generics: treat a single available row as top/low based on source.
    return [{ label: one.name, score: one.avgScorePct ?? 0, kind: (t ? 'top' : 'low') as 'top' | 'low' }];
  }, [data?.segmentCards]);

  const growthMoMBarData = useMemo(() => {
    const f = data?.segmentCards?.fastestGrowing;
    const d = data?.segmentCards?.mostDeclining;
    const out: { label: string; growth: number; key: string }[] = [];
    if (f) out.push({ label: `${f.name} (fastest MoM)`, growth: f.growthPct, key: 'fast' });
    if (d) out.push({ label: `${d.name} (most declining)`, growth: d.growthPct, key: 'decl' });
    return out;
  }, [data?.segmentCards]);

  return (
    <div className="space-y-6 print:block">
      <div className="space-y-6">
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
              onMouseDown={() => setActiveDropdown(null)}
              onFocus={() => setActiveDropdown(null)}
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
                onMouseDown={() => setActiveDropdown(null)}
                onFocus={() => setActiveDropdown(null)}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <div className="mb-1 text-[11px] text-gray-500">To</div>
              <input
                type="date"
                className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm"
                value={endDate}
                onMouseDown={() => setActiveDropdown(null)}
                onFocus={() => setActiveDropdown(null)}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
        </div>

        {data?.meta?.truncated && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            School list was capped for performance — use region or school filters to include specific schools. Bar charts
            still reflect all schools returned in this scope.
          </div>
        )}

        {error && <div className="text-sm text-rose-600">{error}</div>}

        {data && (
          <div
            ref={reportsPdfRef}
            className={['reports-pdf-root w-full min-w-0 space-y-6', pdfMode ? 'reports-pdf-capture-active' : ''].filter(Boolean).join(' ')}
          >
            <section className="su-chart-card p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">School Performance Comparison</h3>
                <div className="flex flex-wrap gap-2" data-pdf-hide>
                  <button
                    type="button"
                    onClick={() => {
                      setSortSchoolsBy('score');
                      setSortSchoolsDesc((d) => !d);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-xs"
                  >
                    <ArrowDownWideNarrow className="h-3.5 w-3.5" />
                    Score
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSortSchoolsBy('name');
                      setSortSchoolsDesc((d) => !d);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-xs"
                  >
                    <ArrowDownAZ className="h-3.5 w-3.5" />
                    Name
                  </button>
                </div>
              </div>
              <div className="h-80 min-w-0 overflow-x-auto">
                {sortedSchoolScores.length ? (
                  <div style={{ width: barChartWidth, minWidth: '100%' }}>
                    <ResponsiveContainer width="100%" height={320} minWidth={0}>
                      <BarChart
                        data={schoolBarData}
                        margin={{ bottom: sortedSchoolScores.length > 8 ? 56 : 32 }}
                        onClick={(s: any) => {
                          const id = s?.activePayload?.[0]?.payload?.id;
                          if (id != null) drillToSchool(Number(id));
                        }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 9 }}
                          angle={sortedSchoolScores.length > 6 ? -35 : 0}
                          textAnchor={sortedSchoolScores.length > 6 ? 'end' : 'middle'}
                          height={sortedSchoolScores.length > 6 ? 72 : 36}
                          interval={0}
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
                          {sortedSchoolScores.map((entry) => (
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
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No school scores.</div>
                )}
              </div>
              <p className="mt-2 text-xs text-gray-500">
                Green = highest average among schools with data, red = lowest, grey = no scored data. Click a bar to open
                school detail.
              </p>
            </section>

            <section className="su-chart-card p-4">
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">School Growth Trend</h3>
                <span className="text-[11px] text-gray-500">
                  Up to {MAX_TREND_SERIES} schools (highest avg first) — add filters to compare specific schools.
                </span>
              </div>
              <div className="h-80 min-w-0">
                {trendMerged.rows.length ? (
                  <ResponsiveContainer width="100%" height={320} minWidth={0}>
                    <LineChart data={trendMerged.rows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis
                        dataKey="dateLabel"
                        tick={{ fontSize: 10 }}
                        tickFormatter={(v) => formatTrendDateTick(String(v))}
                      />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={((v: unknown, name: unknown, item: any) => {
                          const key = (item?.dataKey as string | undefined) || '';
                          const display = String(name);
                          if (key && trendMerged.emptyKeys.has(key)) return ['No scored data in current filters', display];
                          if (v == null || Number.isNaN(Number(v))) return ['—', display];
                          return [`${Number(v).toFixed(1)}%`, display];
                        }) as any}
                        labelFormatter={(label) =>
                          label === '—' ? 'No dates in range' : formatTrendDateTick(String(label))
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      {trendMerged.keys.map((k, i) => {
                        const empty = trendMerged.emptyKeys.has(k);
                        const nm = trendNameByKey.get(k) || k;
                        return (
                          <Line
                            key={k}
                            name={nm}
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
                <h3 className="mb-3 text-sm font-semibold text-gray-900">School Performance Distribution</h3>
                <div className="h-72 overflow-x-auto">
                  {distributionChartData.length ? (
                    <div style={{ width: Math.max(640, distributionChartData.length * 48), minWidth: '100%' }}>
                      <ResponsiveContainer width="100%" height={280}>
                        <BarChart data={distributionChartData} margin={{ bottom: 40 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis dataKey="name" tick={{ fontSize: 8 }} angle={-25} textAnchor="end" height={56} />
                          <YAxis
                            domain={[0, 100]}
                            tick={{ fontSize: 10 }}
                            tickFormatter={(x) => String(Math.round(Number(x)))}
                          />
                          <Tooltip
                            formatter={((v: unknown, name: unknown, p: any) => {
                              const nn = String(name);
                              const n = (p?.payload?.totalN as number | undefined) ?? 0;
                              if (n === 0) return ['No scored data in current filters', nn];
                              return [`${Number(v).toFixed(1)}%`, nn];
                            }) as any}
                          />
                          <Legend />
                          <Bar dataKey="noDataStack" stackId="a" fill="#e2e8f0" name="No scored data" />
                          <Bar dataKey="low" stackId="a" fill={segColors.low} name="0–40%" />
                          <Bar dataKey="belowAvg" stackId="a" fill={segColors.belowAvg} name="40–60%" />
                          <Bar dataKey="average" stackId="a" fill={segColors.average} name="60–80%" />
                          <Bar dataKey="high" stackId="a" fill={segColors.high} name="80–100%" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-gray-500">No data.</div>
                  )}
                </div>
              </section>

              <section className="su-chart-card p-4">
                <h3 className="mb-3 text-sm font-semibold text-gray-900">School Engagement Analysis</h3>
                <div className="h-72 overflow-x-auto">
                  {(data.engagementBySchool || []).length ? (
                    <div
                      style={{ width: Math.max(640, (data.engagementBySchool || []).length * 52), minWidth: '100%' }}
                    >
                      <ResponsiveContainer width="100%" height={280}>
                        <BarChart data={data.engagementBySchool} margin={{ bottom: 48 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis dataKey="name" tick={{ fontSize: 8 }} angle={-25} textAnchor="end" height={56} />
                          <YAxis
                            domain={[0, 100]}
                            tick={{ fontSize: 10 }}
                            tickFormatter={(x) => String(Math.round(Number(x)))}
                          />
                          <Tooltip
                            formatter={((v: unknown, name: unknown, item: any) => {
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
                            }) as any}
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
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-gray-500">No engagement data.</div>
                  )}
                </div>
              </section>
            </div>

            <section className="su-chart-card p-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Subject-wise School Comparison</h3>
              <p className="mb-2 text-xs text-gray-500">Average score % — weaker cells highlighted</p>
              {data.subjectMatrix.bySchool.length && data.subjectMatrix.subjects.length ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="border border-gray-200 bg-gray-50 px-2 py-2 text-left">School</th>
                        {data.subjectMatrix.subjects.map((s) => (
                          <th key={s.id} className="border border-gray-200 bg-gray-50 px-2 py-2 text-center">
                            {s.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.subjectMatrix.bySchool.map((row) => (
                        <tr key={row.schoolId}>
                          <td className="border border-gray-200 px-2 py-1 font-medium">
                            <button
                              type="button"
                              className="text-left text-indigo-700 hover:underline"
                              onClick={() => drillToSchool(row.schoolId)}
                            >
                              {row.name}
                            </button>
                          </td>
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
                <div className="py-8 text-center text-sm text-gray-500">No subject–school data.</div>
              )}
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-1 text-sm font-semibold text-gray-900">Grade-wise School Analysis</h3>
              <p className="mb-3 text-xs text-gray-500">
                All grades in the catalog are shown on the axis (or only grades you selected in filters). Grey bars = no
                scored data for that school–grade in the current filters.
              </p>
              {gradeChartData.length && gradeSchoolKeys.length ? (
                <GradeWiseSchoolAnalysisChart rows={gradeChartData} schoolKeys={gradeSchoolKeys} />
              ) : (
                <div className="flex h-48 items-center justify-center text-sm text-gray-500">
                  No grade–school breakdown.
                </div>
              )}
            </section>

            <section className="su-chart-card p-4">
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900">Growth Comparison Across Schools</h3>
                <span className="text-[11px] text-gray-500">
                  Month-over-month % change in average score — all schools listed; dashed grey = no MoM data in filters
                </span>
              </div>
              <div className="h-80 min-w-0">
                {growthMerged.rows.length ? (
                  <ResponsiveContainer width="100%" height={320} minWidth={0}>
                    <LineChart data={growthMerged.rows} margin={{ top: 6, right: 8, left: 4, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis
                        tick={{ fontSize: 10 }}
                        domain={['auto', 'auto']}
                        allowDataOverflow={false}
                        padding={{ top: 8, bottom: 8 }}
                      />
                      <Tooltip
                        formatter={((v: unknown, name: unknown, item: any) => {
                          const key = (item?.dataKey as string | undefined) || '';
                          const display = String(name);
                          if (key && growthMerged.emptyKeys.has(key)) return ['No MoM data in current filters', display];
                          if (v == null || Number.isNaN(Number(v))) return ['—', display];
                          return [`${Number(v).toFixed(1)}%`, display];
                        }) as any}
                        labelFormatter={(label) => (label === '—' ? 'No months in range' : String(label))}
                      />
                      <Legend
                        wrapperStyle={{ fontSize: 9, maxHeight: 120, overflowY: 'auto' }}
                        verticalAlign="bottom"
                      />
                      {growthMerged.keys.map((k, i) => {
                        const empty = growthMerged.emptyKeys.has(k);
                        const id = growthMerged.idOrder[i];
                        const display = (data.growthComparison || []).find((x) => x.id === id)?.name || k;
                        return (
                          <Line
                            key={k}
                            name={display}
                            type={empty ? 'linear' : 'monotone'}
                            dataKey={k}
                            stroke={empty ? '#94a3b8' : COLORS[i % COLORS.length]}
                            strokeWidth={empty ? 2 : 2}
                            strokeDasharray={empty ? '6 4' : undefined}
                            dot={empty ? { r: 3, strokeWidth: 1, fill: '#94a3b8' } : { r: 2 }}
                            activeDot={{ r: empty ? 4 : 5 }}
                            connectNulls={!empty}
                            isAnimationActive={false}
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
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Custom School Comparison Builder</h3>
              <p className="mb-3 text-xs text-gray-500">
                {focusId
                  ? `Average score % for the selected ${focusType} only (current filters apply).`
                  : 'All (school averages): each school’s overall average score for the current filters — same values as School Performance Comparison above.'}
              </p>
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
                    <option value="">All (school averages)</option>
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
              <div className="h-72 min-w-0">
                {customBuilderBarData.length ? (
                  <ResponsiveContainer width="100%" height={288} minWidth={0}>
                    <BarChart data={customBuilderBarData} margin={{ bottom: 56 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-30} textAnchor="end" height={70} />
                      <YAxis domain={[0, 100]} />
                      <Tooltip
                        formatter={((v: unknown, _n: unknown, item: any) => [
                          item?.payload?.has === false ? 'No data' : `${Number(v).toFixed(1)}%`,
                          'Avg score'
                        ]) as any}
                      />
                      <Bar
                        dataKey="score"
                        fill="#6366f1"
                        radius={[4, 4, 0, 0]}
                        onClick={(_entry: unknown, index: number) => {
                          const row = customBuilderBarData[index];
                          if (row?.schoolId) drillToSchool(row.schoolId);
                        }}
                        cursor="pointer"
                        isAnimationActive={false}
                      >
                        {customBuilderBarData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.has ? '#6366f1' : '#e2e8f0'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">
                    {focusId
                      ? 'No scores for this focus in the current filters.'
                      : 'No schools in scope for the current filters.'}
                  </div>
                )}
              </div>
            </section>

            <section className="su-chart-card p-4 print:break-inside-avoid">
              <h3 className="text-sm font-semibold text-gray-900">Performance summary &amp; insights</h3>
              <p className="mb-4 text-xs text-gray-500">
                Visual snapshot: how schools spread across score bands, top vs lowest averages, MoM growth highlights, and
                key figures. Scroll down for the full insights report.
              </p>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-gray-100 bg-gradient-to-b from-white to-slate-50/80 p-4 shadow-sm">
                  <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-600">
                    Schools by average score band
                  </h4>
                  <p className="mb-2 text-[11px] text-gray-500">Count of schools in each RIT-based % band</p>
                  <div className="h-72 min-w-0">
                    {schoolBandPieData.length ? (
                      <ResponsiveContainer width="100%" height={288} minWidth={0}>
                        <PieChart>
                          <Pie
                            data={schoolBandPieData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="48%"
                            innerRadius={52}
                            outerRadius={96}
                            paddingAngle={2}
                            labelLine={false}
                            label={({ name, value, percent }) =>
                              `${name}\n${value} (${((percent ?? 0) * 100).toFixed(0)}%)`
                            }
                          >
                            {schoolBandPieData.map((e, i) => (
                              <Cell key={i} fill={e.fill} stroke="#fff" strokeWidth={2} />
                            ))}
                          </Pie>
                          <Tooltip formatter={((v: unknown) => [`${Number(v)} schools`, 'Count']) as any} />
                          <Legend verticalAlign="bottom" wrapperStyle={{ fontSize: 11 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-gray-500">
                        No scored schools in view.
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-gray-100 bg-gradient-to-b from-white to-slate-50/80 p-4 shadow-sm">
                  <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-600">
                    Top vs lowest average score
                  </h4>
                  <p className="mb-2 text-[11px] text-gray-500">Side-by-side comparison (%)</p>
                  <div className="h-72 min-w-0">
                    {topVsLowBarData.length ? (
                      <ResponsiveContainer width="100%" height={288} minWidth={0}>
                        <BarChart data={topVsLowBarData} layout="vertical" margin={{ left: 12, right: 16 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="label" width={118} tick={{ fontSize: 10 }} />
                          <Tooltip formatter={((v: unknown) => [`${Number(v).toFixed(1)}%`, 'Average']) as any} />
                          <Bar dataKey="score" radius={[0, 6, 6, 0]} maxBarSize={44}>
                            {topVsLowBarData.map((e, i) => (
                              <Cell
                                key={i}
                                fill={
                                  e.kind === 'low' ? '#f43f5e' : e.kind === 'top' ? '#10b981' : '#6366f1'
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-gray-500">—</div>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-gray-100 bg-gradient-to-b from-white to-slate-50/80 p-4 shadow-sm">
                  <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-600">
                    Month-over-month growth (highlighted schools)
                  </h4>
                  <p className="mb-2 text-[11px] text-gray-500">Latest period vs prior month (% change in avg score)</p>
                  <div className="h-64 min-w-0">
                    {growthMoMBarData.length ? (
                      <ResponsiveContainer width="100%" height={256} minWidth={0}>
                        <BarChart data={growthMoMBarData} layout="vertical" margin={{ left: 8, right: 12 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis type="number" tick={{ fontSize: 10 }} domain={['auto', 'auto']} />
                          <YAxis type="category" dataKey="label" width={128} tick={{ fontSize: 9 }} />
                          <Tooltip formatter={((v: unknown) => [`${Number(v).toFixed(1)}%`, 'MoM growth']) as any} />
                          <ReferenceLine x={0} stroke="#94a3b8" strokeDasharray="4 4" />
                          <Bar dataKey="growth" radius={[0, 6, 6, 0]} maxBarSize={40}>
                            {growthMoMBarData.map((e) => (
                              <Cell key={e.key} fill={e.growth >= 0 ? '#0ea5e9' : '#f97316'} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-gray-500">
                        Not enough months in range for MoM growth.
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-gray-100 bg-gradient-to-b from-white to-slate-50/80 p-4 shadow-sm">
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-600">
                    Top &amp; low performers — at a glance
                  </h4>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/60 p-3">
                      <div className="text-[10px] font-semibold uppercase text-emerald-800">Top school</div>
                      {data.segmentCards.topSchool ? (
                        <>
                          <button
                            type="button"
                            className="mt-1 block w-full truncate text-left text-sm font-semibold text-emerald-950 hover:underline"
                            onClick={() => drillToSchool(data.segmentCards.topSchool!.id)}
                          >
                            {data.segmentCards.topSchool.name}
                          </button>
                          <div className="mt-2 text-lg font-bold text-emerald-900">
                            {data.segmentCards.topSchool.avgScorePct?.toFixed(1)}%
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-emerald-200/60">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${Math.min(100, data.segmentCards.topSchool.avgScorePct ?? 0)}%` }}
                            />
                          </div>
                        </>
                      ) : (
                        <div className="text-xs text-gray-500">—</div>
                      )}
                    </div>
                    <div className="rounded-lg border border-rose-200/80 bg-rose-50/60 p-3">
                      <div className="text-[10px] font-semibold uppercase text-rose-800">Lowest school</div>
                      {data.segmentCards.lowestSchool ? (
                        <>
                          <button
                            type="button"
                            className="mt-1 block w-full truncate text-left text-sm font-semibold text-rose-950 hover:underline"
                            onClick={() => drillToSchool(data.segmentCards.lowestSchool!.id)}
                          >
                            {data.segmentCards.lowestSchool.name}
                          </button>
                          <div className="mt-2 text-lg font-bold text-rose-900">
                            {data.segmentCards.lowestSchool.avgScorePct?.toFixed(1)}%
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-rose-200/60">
                            <div
                              className="h-full rounded-full bg-rose-500"
                              style={{ width: `${Math.min(100, data.segmentCards.lowestSchool.avgScorePct ?? 0)}%` }}
                            />
                          </div>
                        </>
                      ) : (
                        <div className="text-xs text-gray-500">—</div>
                      )}
                    </div>
                    <div className="rounded-lg border border-sky-200/80 bg-sky-50/60 p-3">
                      <div className="text-[10px] font-semibold uppercase text-sky-800">Fastest growing (MoM)</div>
                      {data.segmentCards.fastestGrowing ? (
                        <>
                          <button
                            type="button"
                            className="mt-1 block w-full truncate text-left text-sm font-semibold text-sky-950 hover:underline"
                            onClick={() => drillToSchool(data.segmentCards.fastestGrowing!.schoolId)}
                          >
                            {data.segmentCards.fastestGrowing.name}
                          </button>
                          <div className="mt-1 flex items-center gap-1 text-lg font-bold text-sky-900">
                            <TrendingUp className="h-4 w-4" />
                            {data.segmentCards.fastestGrowing.growthPct}%
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-sky-200/60">
                            <div
                              className="h-full rounded-full bg-sky-500"
                              style={{
                                width: `${Math.min(100, Math.abs(data.segmentCards.fastestGrowing.growthPct))}%`
                              }}
                            />
                          </div>
                        </>
                      ) : (
                        <div className="text-xs text-gray-500">—</div>
                      )}
                    </div>
                    <div className="rounded-lg border border-orange-200/80 bg-orange-50/60 p-3">
                      <div className="text-[10px] font-semibold uppercase text-orange-800">Most declining</div>
                      {data.segmentCards.mostDeclining ? (
                        <>
                          <button
                            type="button"
                            className="mt-1 block w-full truncate text-left text-sm font-semibold text-orange-950 hover:underline"
                            onClick={() => drillToSchool(data.segmentCards.mostDeclining!.schoolId)}
                          >
                            {data.segmentCards.mostDeclining.name}
                          </button>
                          <div className="mt-1 flex items-center gap-1 text-lg font-bold text-orange-900">
                            <TrendingDown className="h-4 w-4" />
                            {data.segmentCards.mostDeclining.growthPct}%
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-orange-200/60">
                            <div
                              className="h-full rounded-full bg-orange-500"
                              style={{
                                width: `${Math.min(100, Math.abs(data.segmentCards.mostDeclining.growthPct))}%`
                              }}
                            />
                          </div>
                        </>
                      ) : (
                        <div className="text-xs text-gray-500">—</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/90 to-white p-5 shadow-sm">
                <h4 className="text-sm font-semibold text-gray-900">Insights &amp; alerts report</h4>
                <p className="mb-3 text-[11px] text-gray-500">
                  Auto-generated from current filters (weakest subjects, trends, engagement).
                </p>
                <ul className="space-y-2.5 text-sm text-gray-800">
                  {(data.insights || []).length ? (
                    data.insights.map((ins, i) => (
                      <li
                        key={i}
                        className="flex gap-3 rounded-lg border border-white/60 bg-white/80 px-3 py-2.5 shadow-sm"
                      >
                        {insightIcon(ins.severity)}
                        <span className="leading-snug">{ins.text}</span>
                      </li>
                    ))
                  ) : (
                    <li className="rounded-lg border border-dashed border-gray-200 bg-white/50 px-3 py-4 text-center text-xs text-gray-500">
                      No automated insights for this filter set.
                    </li>
                  )}
                </ul>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-indigo-100/80 pt-3 text-[11px] text-gray-600">
                  <span>
                    Records in view: <strong>{data.meta?.recordCount ?? 0}</strong>
                    {data.meta?.focus ? (
                      <span className="text-gray-500">
                        {' '}
                        · Custom focus: {data.meta.focus} #{data.meta.focusId}
                      </span>
                    ) : null}
                  </span>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};

export default SuperintendentSchoolComparisonTab;
