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
  ReferenceLine,
  PieChart,
  Pie
} from 'recharts';
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  Download,
  FileSpreadsheet,
  Loader2,
  Share2,
  AlertTriangle,
  Sparkles
} from 'lucide-react';
import { regionsAPI, gradesAPI, subjectsAPI } from '../../services/api';
import { downloadSuperintendentReportsPdf } from '../../utils/superintendentReportsPdf';

type Payload = {
  subjectScores: { id: number; name: string; avgScorePct: number | null; sampleSize: number; hasData?: boolean }[];
  subjectTrend: { id: number; name: string; points: { dateLabel: string; avgScorePct: number; n: number }[] }[];
  distributionBySubject: {
    id: number;
    name: string;
    low: number;
    belowAvg: number;
    average: number;
    high: number;
    totalN: number;
    hasData?: boolean;
  }[];
  subjectMatrixByRegion: {
    subjects: { id: number; name: string }[];
    byRegion: { regionId: number; name: string; scores: Record<number, number> }[];
  };
  subjectMatrixBySchool: {
    subjects: { id: number; name: string }[];
    bySchool: { schoolId: number; name: string; scores: Record<number, number> }[];
  };
  gradeSubjectGrouped: {
    grades: { id: number; name: string }[];
    subjects: { subjectId: number; subjectName: string; scoresByGradeId: Record<number, number> }[];
  };
  growthComparison: { id: number; name: string; points: { label: string; growthPct: number; avgScorePct: number }[] }[];
  customBuilder: {
    subjects: { id: number; name: string }[];
    dimensions: { id: number; name: string; scores: Record<number, number> }[];
  };
  segmentCards: {
    bestSubject: { id: number; name: string; avgScorePct: number; sampleSize?: number } | null;
    weakestSubject: { id: number; name: string; avgScorePct: number; sampleSize?: number } | null;
    mostImprovedSubject: { subjectId: number; name: string; growthPct: number; label: string } | null;
    mostDecliningSubject: { subjectId: number; name: string; growthPct: number; label: string } | null;
  };
  insights: { severity: string; text: string }[];
  meta: { recordCount: number; customDim?: string | null };
};

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f43f5e', '#84cc16', '#64748b', '#d946ef'];
const TREND_EMPTY_SENTINEL = 0.2;
const GROWTH_EMPTY_SENTINEL = -6;
const GRADE_NULL_SENTINEL = 0.35;

function sortDateLabelsChrono(dates: string[]) {
  return [...new Set(dates)].sort((a, b) => {
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta - tb;
    return String(a).localeCompare(String(b));
  });
}

function subKey(id: number) {
  return `sub${id}`;
}

function mergeTrendLinesSubjects(
  lines: { id: number; name: string; points: { dateLabel: string; avgScorePct: number; n: number }[] }[]
) {
  const allLines = lines || [];
  const dateSet = new Set<string>();
  allLines.forEach((l) => l.points.forEach((p) => dateSet.add(p.dateLabel)));
  const dates = sortDateLabelsChrono([...dateSet]);
  const keys = allLines.map((l) => subKey(l.id));
  const emptyKeys = new Set(allLines.filter((l) => !l.points.length).map((l) => subKey(l.id)));
  const rows = dates.map((d) => {
    const row: Record<string, number | string | null> = { dateLabel: d };
    allLines.forEach((l) => {
      const k = subKey(l.id);
      const pt = l.points.find((p) => p.dateLabel === d);
      if (pt != null) row[k] = pt.avgScorePct;
      else if (emptyKeys.has(k)) row[k] = TREND_EMPTY_SENTINEL;
      else row[k] = null;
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

function mergeGrowthLinesSubjects(
  series: { id: number; name: string; points: { label: string; growthPct: number }[] }[]
) {
  const all = series || [];
  const labelSet = new Set<string>();
  all.forEach((s) => s.points.forEach((p) => labelSet.add(p.label)));
  const labels = [...labelSet].sort((a, b) => a.localeCompare(b));
  const keys = all.map((s) => subKey(s.id));
  const emptyKeys = new Set(all.filter((s) => !s.points.length).map((s) => subKey(s.id)));
  const rows = labels.map((lb) => {
    const row: Record<string, number | string | null> = { label: lb };
    all.forEach((s) => {
      const k = subKey(s.id);
      const pt = s.points.find((p) => p.label === lb);
      if (pt != null) row[k] = pt.growthPct;
      else if (emptyKeys.has(k)) row[k] = GROWTH_EMPTY_SENTINEL;
      else row[k] = null;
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

const segColors = { low: '#94a3b8', belowAvg: '#fbbf24', average: '#3b82f6', high: '#10b981' };

const SuperintendentSubjectAnalysisTab: React.FC = () => {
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
  const [subjectList, setSubjectList] = useState<{ id: number; name: string }[]>([]);
  const [assignments, setAssignments] = useState<{ id: number; name: string }[]>([]);

  const [regionIds, setRegionIds] = useState<number[]>([]);
  const [schoolIds, setSchoolIds] = useState<number[]>([]);
  const [gradeIds, setGradeIds] = useState<number[]>([]);
  const [subjectIds, setSubjectIds] = useState<number[]>([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [sortBy, setSortBy] = useState<'score' | 'name'>('score');
  const [sortDesc, setSortDesc] = useState(true);

  const [customDim, setCustomDim] = useState<'region' | 'school' | 'grade'>('region');
  const [customSubjectPick, setCustomSubjectPick] = useState<number[]>([]);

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
        setSubjectList(Array.isArray(sub) ? sub.map((s: any) => ({ id: Number(s.id), name: s.name })) : []);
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
    () => regions.map((r) => ({ id: Number(r.id || r.region_id), name: r.name || `Region ${r.id}` })),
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
        schools.filter((s) => s.region_id != null && regionIds.includes(Number(s.region_id))).map((s) => Number(s.id))
      );
      list = list.filter((b) => allowed.has(b.id));
    }
    return list;
  }, [schools, regionIds]);
  const gradeOptions = useMemo(
    () => grades.map((g) => ({ id: Number(g.id), name: g.display_name || g.name || `Grade ${g.id}` })),
    [grades]
  );

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = (await regionsAPI.getSubjectAnalysisAnalytics({
        regionIds: regionIds.length ? regionIds : undefined,
        schoolIds: schoolIds.length ? schoolIds : undefined,
        gradeIds: gradeIds.length ? gradeIds : undefined,
        subjectIds: subjectIds.length ? subjectIds : undefined,
        assignmentId: assignmentId ? Number(assignmentId) : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        customDim,
        customSubjectIds: customSubjectPick.length ? customSubjectPick : undefined
      })) as Payload;
      setData(res);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load subject analysis.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [regionIds, schoolIds, gradeIds, subjectIds, assignmentId, startDate, endDate, customDim, customSubjectPick]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const sortedSubjects = useMemo(() => {
    const rows = [...(data?.subjectScores ?? [])];
    const scoreVal = (x: (typeof rows)[0]) => (x.avgScorePct == null ? Number.NEGATIVE_INFINITY : x.avgScorePct);
    rows.sort((a, b) => {
      if (sortBy === 'name') return sortDesc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name);
      const d = scoreVal(a) - scoreVal(b);
      return sortDesc ? -d : d;
    });
    return rows;
  }, [data?.subjectScores, sortBy, sortDesc]);

  const overviewBarData = useMemo(
    () => sortedSubjects.map((r) => ({ ...r, barValue: r.avgScorePct ?? 0 })),
    [sortedSubjects]
  );

  const maxSubId = useMemo(() => {
    const r = (data?.subjectScores || []).filter((x) => x.avgScorePct != null);
    if (!r.length) return null;
    return [...r].sort((a, b) => (b.avgScorePct ?? 0) - (a.avgScorePct ?? 0))[0]?.id ?? null;
  }, [data?.subjectScores]);

  const minSubId = useMemo(() => {
    const r = (data?.subjectScores || []).filter((x) => x.avgScorePct != null);
    if (!r.length) return null;
    return [...r].sort((a, b) => (a.avgScorePct ?? 0) - (b.avgScorePct ?? 0))[0]?.id ?? null;
  }, [data?.subjectScores]);

  const trendMerged = useMemo(
    () => mergeTrendLinesSubjects(data?.subjectTrend ?? []),
    [data?.subjectTrend]
  );
  const growthMerged = useMemo(
    () => mergeGrowthLinesSubjects(data?.growthComparison ?? []),
    [data?.growthComparison]
  );

  const distributionChartData = useMemo(() => {
    return (data?.distributionBySubject || []).map((r) => ({
      ...r,
      noDataStack: r.totalN > 0 ? 0 : 100,
      low: r.totalN > 0 ? r.low : 0,
      belowAvg: r.totalN > 0 ? r.belowAvg : 0,
      average: r.totalN > 0 ? r.average : 0,
      high: r.totalN > 0 ? r.high : 0
    }));
  }, [data?.distributionBySubject]);

  const gradeChartData = useMemo(() => {
    const g = data?.gradeSubjectGrouped;
    if (!g?.grades?.length || !g?.subjects?.length) return [];
    return g.grades.map((gr) => {
      const row: Record<string, string | number | null | undefined> = { grade: gr.name };
      g.subjects.forEach((sub, i) => {
        const raw = sub.scoresByGradeId[gr.id];
        const k = subKey(sub.subjectId);
        row[k] = raw != null ? raw : GRADE_NULL_SENTINEL;
        row[`__raw_${k}`] = raw;
        row[`__color_${i}`] = i;
      });
      return row;
    });
  }, [data?.gradeSubjectGrouped]);

  const gradeSubjectKeys = useMemo(
    () =>
      (data?.gradeSubjectGrouped?.subjects || []).map((s) => ({
        key: subKey(s.subjectId),
        name: s.subjectName,
        subjectId: s.subjectId
      })),
    [data?.gradeSubjectGrouped]
  );

  const customBuilderChartRows = useMemo(() => {
    const b = data?.customBuilder;
    if (!b?.dimensions?.length || !b.subjects?.length) return [];
    return b.dimensions.map((d) => {
      const row: Record<string, string | number> = { name: d.name };
      b.subjects.forEach((s) => {
        const v = d.scores[s.id];
        row[`s${s.id}`] = v != null ? v : 0;
        row[`__has_s${s.id}`] = v != null ? 1 : 0;
      });
      return row;
    });
  }, [data?.customBuilder]);

  /** Pie: slice size ∝ average score (shows relative standing across subjects). */
  const highlightsPieData = useMemo(() => {
    return (data?.subjectScores || [])
      .filter((s) => s.avgScorePct != null && (s.hasData !== false || s.sampleSize > 0))
      .map((s) => ({
        name: s.name,
        value: Math.max(0, Math.min(100, Number(s.avgScorePct)))
      }));
  }, [data?.subjectScores]);

  /** Trend lines for best vs weakest subject only (executive snapshot). */
  const bestWeakTrendMerged = useMemo(() => {
    const bestId = data?.segmentCards?.bestSubject?.id;
    const weakId = data?.segmentCards?.weakestSubject?.id;
    const want = new Set([bestId, weakId].filter((x): x is number => x != null));
    if (!want.size) return mergeTrendLinesSubjects([]);
    const lines = (data?.subjectTrend || []).filter((l) => want.has(l.id));
    return mergeTrendLinesSubjects(lines);
  }, [data?.subjectTrend, data?.segmentCards?.bestSubject?.id, data?.segmentCards?.weakestSubject?.id]);

  /** MoM growth snapshot for improved vs declining cards. */
  const momGrowthBars = useMemo(() => {
    const imp = data?.segmentCards?.mostImprovedSubject;
    const dec = data?.segmentCards?.mostDecliningSubject;
    const rows: { name: string; growth: number; kind: 'improved' | 'declining' }[] = [];
    if (imp && imp.growthPct != null) {
      rows.push({ name: `${imp.name} (MoM)`, growth: Number(imp.growthPct), kind: 'improved' });
    }
    if (dec && dec.growthPct != null) {
      rows.push({ name: `${dec.name} (MoM)`, growth: Number(dec.growthPct), kind: 'declining' });
    }
    return rows;
  }, [data?.segmentCards]);

  /** Best vs weakest average scores for a compact comparison bar. */
  const bestWeakAvgBars = useMemo(() => {
    const b = data?.segmentCards?.bestSubject;
    const w = data?.segmentCards?.weakestSubject;
    const rows: { name: string; avg: number; tone: 'best' | 'weak' }[] = [];
    if (b?.avgScorePct != null) rows.push({ name: b.name, avg: Number(b.avgScorePct), tone: 'best' });
    if (w?.avgScorePct != null) rows.push({ name: w.name, avg: Number(w.avgScorePct), tone: 'weak' });
    return rows;
  }, [data?.segmentCards]);

  const exportCsv = () => {
    if (!data) return;
    const lines = ['Subject Analysis', 'Subject,Avg %,N'];
    (data.subjectScores || []).forEach((r) =>
      lines.push(`"${r.name}",${r.avgScorePct ?? ''},${r.sampleSize}`)
    );
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subject-analysis-${new Date().toISOString().slice(0, 10)}.csv`;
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
      'reports-subject-analysis',
      setPdfMode,
      setPdfExporting
    );
  };

  const drillSubject = (sid: number) => setSubjectIds([sid]);

  const insightIcon = (sev: string) => {
    if (sev === 'success') return <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />;
    if (sev === 'warning') return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />;
    return <span className="h-4 w-4 shrink-0 rounded-full bg-slate-300" />;
  };

  const overviewWidth = Math.max(640, sortedSubjects.length * 56);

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
          <MultiSelect label="Schools" options={schoolOptions} selected={schoolIds} onChange={setSchoolIds} />
          <MultiSelect label="Grades" options={gradeOptions} selected={gradeIds} onChange={setGradeIds} />
          <MultiSelect label="Subjects" options={subjectList} selected={subjectIds} onChange={setSubjectIds} />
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
                <h3 className="text-sm font-semibold text-gray-900">Subject Performance Overview</h3>
                <div className="flex gap-2" data-pdf-hide>
                  <button
                    type="button"
                    onClick={() => {
                      setSortBy('score');
                      setSortDesc((d) => !d);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-xs"
                  >
                    <ArrowDownWideNarrow className="h-3.5 w-3.5" />
                    Score
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSortBy('name');
                      setSortDesc((d) => !d);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-xs"
                  >
                    <ArrowDownAZ className="h-3.5 w-3.5" />
                    Name
                  </button>
                </div>
              </div>
              <div className="h-80 overflow-x-auto">
                {sortedSubjects.length ? (
                  <div style={{ width: overviewWidth, minWidth: '100%' }}>
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart
                        data={overviewBarData}
                        margin={{ bottom: sortedSubjects.length > 6 ? 48 : 28 }}
                        onClick={(s: any) => {
                          const id = s?.activePayload?.[0]?.payload?.id;
                          if (id != null) drillSubject(Number(id));
                        }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" height={56} />
                        <YAxis domain={[0, 100]} />
                        <Tooltip
                          formatter={((_v: unknown, _n: unknown, item: any) => {
                            const raw = item?.payload?.avgScorePct as number | null | undefined;
                            if (raw == null) return ['No data', 'Avg'];
                            return [`${Number(raw).toFixed(1)}%`, 'Avg'];
                          }) as any}
                        />
                        <Bar dataKey="barValue" radius={[4, 4, 0, 0]} cursor="pointer">
                          {sortedSubjects.map((entry) => (
                            <Cell
                              key={entry.id}
                              fill={
                                entry.avgScorePct == null
                                  ? '#e2e8f0'
                                  : entry.id === maxSubId
                                    ? '#10b981'
                                    : entry.id === minSubId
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
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No subjects.</div>
                )}
              </div>
              <p className="mt-2 text-xs text-gray-500">Click a bar to filter the report to that subject. Green = highest, red = lowest.</p>
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Subject Performance Trend</h3>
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
                      <YAxis domain={[0, 100]} />
                      <Tooltip
                        formatter={((v: unknown, name: unknown, item: any) => {
                          const key = (item?.dataKey as string | undefined) || '';
                          const nn = String(name);
                          if (key && trendMerged.emptyKeys.has(key)) return ['No scored data', nn];
                          if (v == null || Number.isNaN(Number(v))) return ['—', nn];
                          return [`${Number(v).toFixed(1)}%`, nn];
                        }) as any}
                      />
                      <Legend wrapperStyle={{ fontSize: 9, maxHeight: 100, overflowY: 'auto' }} />
                      {trendMerged.keys.map((k, i) => {
                        const empty = trendMerged.emptyKeys.has(k);
                        const id = trendMerged.idOrder[i];
                        const display = (data.subjectTrend || []).find((x) => x.id === id)?.name || k;
                        return (
                          <Line
                            key={k}
                            name={display}
                            type={empty ? 'linear' : 'monotone'}
                            dataKey={k}
                            stroke={empty ? '#94a3b8' : COLORS[i % COLORS.length]}
                            strokeWidth={empty ? 1.5 : 2}
                            strokeDasharray={empty ? '5 4' : undefined}
                            dot={{ r: empty ? 2 : 3 }}
                            connectNulls
                            isAnimationActive={false}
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

            <div className="grid gap-4 lg:grid-cols-1">
              <section className="su-chart-card p-4">
                <h3 className="mb-3 text-sm font-semibold text-gray-900">Subject Performance Distribution</h3>
                <div className="h-72 overflow-x-auto">
                  {distributionChartData.length ? (
                    <div style={{ width: Math.max(640, distributionChartData.length * 44), minWidth: '100%' }}>
                      <ResponsiveContainer width="100%" height={260}>
                        <BarChart data={distributionChartData} margin={{ bottom: 40 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-20} textAnchor="end" height={52} />
                          <YAxis domain={[0, 100]} tickFormatter={(x) => String(Math.round(Number(x)))} />
                          <Tooltip
                            formatter={((v: unknown, name: unknown, p: any) => {
                              const nn = String(name);
                              if (((p?.payload?.totalN as number | undefined) ?? 0) === 0) return ['No data', nn];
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
                    <div className="text-center text-sm text-gray-500">No distribution.</div>
                  )}
                </div>
              </section>
            </div>

            <section className="su-chart-card p-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Region-wise Subject Comparison</h3>
              <p className="mb-2 text-xs text-gray-500">Average score % — lower scores highlighted</p>
              {data.subjectMatrixByRegion.byRegion.length && data.subjectMatrixByRegion.subjects.length ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="border border-gray-200 bg-gray-50 px-2 py-2 text-left">Region</th>
                        {data.subjectMatrixByRegion.subjects.map((s) => (
                          <th key={s.id} className="border border-gray-200 bg-gray-50 px-2 py-2 text-center">
                            {s.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.subjectMatrixByRegion.byRegion.map((row) => (
                        <tr key={row.regionId}>
                          <td className="border border-gray-200 px-2 py-1 font-medium">{row.name}</td>
                          {data.subjectMatrixByRegion.subjects.map((s) => {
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
                <div className="py-6 text-center text-sm text-gray-500">No region–subject data.</div>
              )}
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">School-wise Subject Comparison</h3>
              <div className="overflow-x-auto">
                {data.subjectMatrixBySchool.bySchool.length && data.subjectMatrixBySchool.subjects.length ? (
                  <table className="min-w-full border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="border border-gray-200 bg-gray-50 px-2 py-2 text-left">School</th>
                        {data.subjectMatrixBySchool.subjects.map((s) => (
                          <th key={s.id} className="border border-gray-200 bg-gray-50 px-2 py-2 text-center">
                            {s.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.subjectMatrixBySchool.bySchool.map((row) => (
                        <tr key={row.schoolId}>
                          <td className="border border-gray-200 px-2 py-1">
                            <button
                              type="button"
                              className="text-left text-indigo-700 hover:underline"
                              onClick={() => navigate(`/superintendent/schools/${row.schoolId}`)}
                            >
                              {row.name}
                            </button>
                          </td>
                          {data.subjectMatrixBySchool.subjects.map((s) => {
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
                ) : (
                  <div className="py-6 text-center text-sm text-gray-500">No school–subject data.</div>
                )}
              </div>
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Grade-wise Subject Analysis</h3>
              <p className="mb-2 text-xs text-gray-500">Grey = no data for that grade–subject</p>
              <div className="h-96 overflow-x-auto">
                {gradeChartData.length && gradeSubjectKeys.length ? (
                  <div style={{ minWidth: Math.max(640, gradeSubjectKeys.length * 100) }}>
                    <ResponsiveContainer width="100%" height={360}>
                      <BarChart data={gradeChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="grade" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} />
                        <Tooltip
                          formatter={((_value: unknown, name: unknown, item: any) => {
                            const nn = String(name);
                            const rk = gradeSubjectKeys.find((x) => x.name === nn);
                            const raw = rk ? (item?.payload?.[`__raw_${subKey(rk.subjectId)}`] as number | null | undefined) : undefined;
                            if (raw == null) return ['No data', nn];
                            return [`${Number(raw).toFixed(1)}%`, nn];
                          }) as any}
                        />
                        <Legend wrapperStyle={{ fontSize: 9 }} />
                        {gradeSubjectKeys.map((rk, i) => (
                          <Bar key={rk.key} dataKey={rk.key} name={rk.name} radius={[2, 2, 0, 0]} minPointSize={3}>
                            {gradeChartData.map((_, idx) => (
                              <Cell
                                key={`${rk.subjectId}-${idx}`}
                                fill={
                                  gradeChartData[idx]?.[`__raw_${rk.key}`] == null ? '#e2e8f0' : COLORS[i % COLORS.length]
                                }
                              />
                            ))}
                          </Bar>
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="flex h-48 items-center justify-center text-sm text-gray-500">No grade–subject rows.</div>
                )}
              </div>
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-1 text-sm font-semibold text-gray-900">Subject Growth Analysis</h3>
              <p className="mb-2 text-[11px] text-gray-500">Month-over-month % change in average score</p>
              <div className="h-80">
                {growthMerged.rows.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={growthMerged.rows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} padding={{ top: 8, bottom: 8 }} />
                      <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
                      <Tooltip
                        formatter={((v: unknown, name: unknown, item: any) => {
                          const key = (item?.dataKey as string | undefined) || '';
                          const nn = String(name);
                          if (key && growthMerged.emptyKeys.has(key)) return ['No MoM data', nn];
                          if (v == null || Number.isNaN(Number(v))) return ['—', nn];
                          return [`${Number(v).toFixed(1)}%`, nn];
                        }) as any}
                      />
                      <Legend wrapperStyle={{ fontSize: 9, maxHeight: 100, overflowY: 'auto' }} />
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
                            strokeWidth={2}
                            strokeDasharray={empty ? '6 4' : undefined}
                            dot={{ r: 2 }}
                            connectNulls={!empty}
                            isAnimationActive={false}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">No growth data.</div>
                )}
              </div>
            </section>

            <section className="su-chart-card p-4">
              <h3 className="mb-2 text-sm font-semibold text-gray-900">Custom Subject Comparison Builder</h3>
              <p className="mb-3 text-xs text-gray-500">
                Pick comparison dimension and one or more subjects (defaults to first six if none selected). Chart updates
                with filters.
              </p>
              <div className="mb-4 flex flex-wrap gap-3">
                <div>
                  <div className="mb-1 text-[11px] text-gray-500">Compare across</div>
                  <select
                    className="rounded-md border border-gray-300 px-2 py-2 text-sm"
                    value={customDim}
                    onChange={(e) => setCustomDim(e.target.value as typeof customDim)}
                  >
                    <option value="region">Region</option>
                    <option value="school">School</option>
                    <option value="grade">Grade</option>
                  </select>
                </div>
                <div className="min-w-[220px]">
                  <div className="mb-1 text-[11px] text-gray-500">Subjects (multi)</div>
                  <MultiSelect
                    label="Builder subjects"
                    options={subjectList}
                    selected={customSubjectPick}
                    onChange={setCustomSubjectPick}
                  />
                </div>
              </div>
              <div className="h-80 overflow-x-auto">
                {customBuilderChartRows.length ? (
                  <div style={{ width: Math.max(600, customBuilderChartRows.length * 120), minWidth: '100%' }}>
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={customBuilderChartRows}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-25} textAnchor="end" height={64} />
                        <YAxis domain={[0, 100]} />
                        <Tooltip />
                        <Legend />
                        {(data.customBuilder?.subjects || []).map((s, i) => (
                          <Bar
                            key={s.id}
                            dataKey={`s${s.id}`}
                            name={s.name}
                            fill={COLORS[i % COLORS.length]}
                            radius={[2, 2, 0, 0]}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-gray-500">
                    No custom builder data — adjust filters or subject selection.
                  </div>
                )}
              </div>
            </section>

            <section className="su-chart-card print:break-inside-avoid p-4">
              <h3 className="mb-1 text-sm font-semibold text-gray-900">Subject highlights &amp; insights</h3>
              <p className="mb-4 text-xs text-gray-500">
                Visual snapshot of best / weakest subjects, score mix, trends, and MoM movement for quick reading.
              </p>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-gray-100 bg-gradient-to-b from-white to-slate-50/80 p-3">
                  <div className="mb-2 text-xs font-semibold text-gray-800">Average score mix by subject</div>
                  <p className="mb-2 text-[11px] text-gray-500">Pie shows each subject&apos;s share of total average (higher slice = stronger relative weight).</p>
                  <div className="h-[260px]">
                    {highlightsPieData.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={highlightsPieData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={44}
                            outerRadius={88}
                            paddingAngle={1}
                            label={({ name, percent }) => {
                              const pct = (percent ?? 0) * 100;
                              return `${String(name).slice(0, 14)}${String(name).length > 14 ? '…' : ''} ${pct.toFixed(0)}%`;
                            }}
                          >
                            {highlightsPieData.map((_, i) => (
                              <Cell key={`cell-${i}`} fill={COLORS[i % COLORS.length]} stroke="#fff" strokeWidth={1} />
                            ))}
                          </Pie>
                          <Tooltip formatter={((v: unknown) => [`${Number(v).toFixed(1)}% avg`, 'Score']) as any} />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-gray-500">No scored subjects.</div>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-xl border border-gray-100 bg-white p-3">
                    <div className="mb-2 text-xs font-semibold text-gray-800">Best vs weakest (average %)</div>
                    <div className="h-[120px]">
                      {bestWeakAvgBars.length ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            layout="vertical"
                            data={bestWeakAvgBars}
                            margin={{ left: 8, right: 16 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                            <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} />
                            <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 10 }} />
                            <Tooltip formatter={((v: unknown) => [`${Number(v).toFixed(1)}%`, 'Average']) as any} />
                            <Bar dataKey="avg" radius={[0, 4, 4, 0]} barSize={22}>
                              {bestWeakAvgBars.map((e, i) => (
                                <Cell key={i} fill={e.tone === 'best' ? '#10b981' : '#f43f5e'} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="flex h-full items-center text-sm text-gray-500">No comparison.</div>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-gray-100 bg-white p-3">
                    <div className="mb-2 text-xs font-semibold text-gray-800">MoM growth — most improved vs most declining</div>
                    <div className="h-[120px]">
                      {momGrowthBars.length ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={momGrowthBars} margin={{ bottom: 28 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                            <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-12} textAnchor="end" height={48} />
                            <YAxis tick={{ fontSize: 10 }} />
                            <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
                            <Tooltip formatter={((v: unknown) => [`${Number(v).toFixed(1)}%`, 'MoM']) as any} />
                            <Bar dataKey="growth" radius={[4, 4, 0, 0]} barSize={36}>
                              {momGrowthBars.map((e, i) => (
                                <Cell key={i} fill={e.kind === 'improved' ? '#0ea5e9' : '#f97316'} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="flex h-full items-center text-sm text-gray-500">No MoM movement data.</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
                <div className="mb-2 text-xs font-semibold text-indigo-900">Trend: best vs weakest subject</div>
                <div className="h-[220px]">
                  {bestWeakTrendMerged.rows.length && bestWeakTrendMerged.keys.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={bestWeakTrendMerged.rows}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis
                          dataKey="dateLabel"
                          tick={{ fontSize: 9 }}
                          tickFormatter={(v) => formatTrendDateTick(String(v))}
                        />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                        <Tooltip
                          formatter={((v: unknown, name: unknown, item: any) => {
                            const key = (item?.dataKey as string | undefined) || '';
                            const nn = String(name);
                            if (key && bestWeakTrendMerged.emptyKeys.has(key)) return ['No scored data', nn];
                            if (v == null || Number.isNaN(Number(v))) return ['—', nn];
                            return [`${Number(v).toFixed(1)}%`, nn];
                          }) as any}
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        {bestWeakTrendMerged.keys.map((k, i) => {
                          const empty = bestWeakTrendMerged.emptyKeys.has(k);
                          const id = bestWeakTrendMerged.idOrder[i];
                          const display = (data.subjectTrend || []).find((x) => x.id === id)?.name || k;
                          const isBest = id === data.segmentCards.bestSubject?.id;
                          return (
                            <Line
                              key={k}
                              name={display}
                              type={empty ? 'linear' : 'monotone'}
                              dataKey={k}
                              stroke={empty ? '#94a3b8' : isBest ? '#10b981' : '#f43f5e'}
                              strokeWidth={empty ? 1.5 : 2.5}
                              strokeDasharray={empty ? '5 4' : undefined}
                              dot={{ r: empty ? 2 : 4 }}
                              connectNulls
                              isAnimationActive={false}
                            />
                          );
                        })}
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-gray-500">
                      No overlapping trend for best/weakest — widen date range or relax filters.
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 border-t border-gray-200 pt-4">
                <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-900">
                  <Sparkles className="h-4 w-4 text-amber-500" />
                  Insights
                </h4>
                <ul className="mb-3 grid gap-2 sm:grid-cols-2">
                  {(data.insights || []).length ? (
                    data.insights.map((ins, i) => (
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
                    <li className="col-span-full rounded-lg border border-dashed border-gray-200 p-3 text-sm text-gray-500">
                      No insights for this filter set.
                    </li>
                  )}
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-100/80 px-3 py-2 text-xs text-gray-600">
                  <span>
                    <span className="font-semibold text-gray-800">Records:</span> {data.meta?.recordCount ?? 0}
                  </span>
                  <span className="text-gray-500">Filters apply to all charts on this page.</span>
                </div>
              </div>
            </section>
          </div>
        )}
    </div>
  );
};

export default SuperintendentSubjectAnalysisTab;
