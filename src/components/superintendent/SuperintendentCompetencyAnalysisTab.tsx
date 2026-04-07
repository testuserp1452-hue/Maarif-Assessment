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
  ReferenceLine
} from 'recharts';
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  Download,
  FileSpreadsheet,
  Loader2,
  Printer,
  Share2,
  AlertTriangle,
  Sparkles
} from 'lucide-react';
import { regionsAPI, gradesAPI, subjectsAPI, competenciesAPI } from '../../services/api';
import { downloadSuperintendentReportsPdf } from '../../utils/superintendentReportsPdf';
import '../../pages/superintendent.css';

type Payload = {
  competencyScores: { id: number; name: string; code?: string; accuracyPct: number | null; sampleSize: number; hasData?: boolean }[];
  competencyTrend: { id: number; name: string; points: { dateLabel: string; avgScorePct: number; n: number }[] }[];
  distributionByCompetency: {
    id: number;
    name: string;
    low: number;
    belowAvg: number;
    average: number;
    high: number;
    totalN: number;
    hasData?: boolean;
  }[];
  matrixByRegion: { competencies: { id: number; name: string }[]; byRegion: { regionId: number; name: string; scores: Record<number, number> }[] };
  matrixBySchool: { competencies: { id: number; name: string }[]; bySchool: { schoolId: number; name: string; scores: Record<number, number> }[] };
  subjectCompetencyGrouped: {
    subjects: { id: number; name: string }[];
    competencies: { id: number; name: string }[];
    rows: { subjectId: number; competencyId: number; accuracyPct: number }[];
  };
  gradeCompetencyGrouped: {
    grades: { id: number; name: string }[];
    competencies: { id: number; name: string }[];
    rows: { gradeId: number; competencyId: number; accuracyPct: number }[];
  };
  growthComparison: { id: number; name: string; points: { label: string; growthPct: number; avgScorePct: number }[] }[];
  comparisonByRegion: { competencies: { id: number; name: string }[]; entities: { id: number; name: string; scores: Record<number, number> }[] };
  comparisonBySchool: { competencies: { id: number; name: string }[]; entities: { id: number; name: string; scores: Record<number, number> }[] };
  customBuilder: { competencies: { id: number; name: string }[]; dimensions: { id: number; name: string; scores: Record<number, number> }[] };
  segmentCards: {
    strongest: { id: number; name: string; accuracyPct: number; sampleSize?: number } | null;
    weakest: { id: number; name: string; accuracyPct: number; sampleSize?: number } | null;
    mostImproved: { competencyId: number; name: string; growthPct: number; label: string } | null;
    mostDeclining: { competencyId: number; name: string; growthPct: number; label: string } | null;
  };
  insights: { severity: string; text: string }[];
  meta: { recordCount: number; customDim?: string | null };
};

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f43f5e', '#84cc16', '#64748b'];
const TREND_EMPTY = 0.2;
const GROWTH_EMPTY = -6;
const segColors = { low: '#94a3b8', belowAvg: '#fbbf24', average: '#3b82f6', high: '#10b981' };

/** Inner chart width for html2pdf (700px capture root minus `su-chart-card` horizontal padding). */
const REPORTS_PDF_CHART_WIDTH = 668;

function subKey(id: number) {
  return `c${id}`;
}

function mergeTrendLines(
  lines: { id: number; name: string; points: { dateLabel: string; avgScorePct: number; n: number }[] }[]
) {
  const allLines = lines || [];
  const dateSet = new Set<string>();
  allLines.forEach((l) => l.points.forEach((p) => dateSet.add(p.dateLabel)));
  const dates = [...dateSet].sort((a, b) => {
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta - tb;
    return String(a).localeCompare(String(b));
  });
  const keys = allLines.map((l) => subKey(l.id));
  const emptyKeys = new Set(allLines.filter((l) => !l.points.length).map((l) => subKey(l.id)));
  const rows = dates.map((d) => {
    const row: Record<string, number | string | null> = { dateLabel: d };
    allLines.forEach((l) => {
      const k = subKey(l.id);
      const pt = l.points.find((p) => p.dateLabel === d);
      if (pt != null) row[k] = pt.avgScorePct;
      else if (emptyKeys.has(k)) row[k] = TREND_EMPTY;
      else row[k] = null;
    });
    return row;
  });
  if (!rows.length && keys.length) {
    const row: Record<string, number | string> = { dateLabel: '—' };
    keys.forEach((k) => {
      row[k] = emptyKeys.has(k) ? TREND_EMPTY : null;
    });
    return { rows: [row], keys, emptyKeys, idOrder: allLines.map((l) => l.id) };
  }
  return { rows, keys, emptyKeys, idOrder: allLines.map((l) => l.id) };
}

function mergeGrowthLines(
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
      else if (emptyKeys.has(k)) row[k] = GROWTH_EMPTY;
      else row[k] = null;
    });
    return row;
  });
  if (!rows.length && keys.length) {
    const row: Record<string, number | string> = { label: '—' };
    keys.forEach((k) => {
      row[k] = emptyKeys.has(k) ? GROWTH_EMPTY : null;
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

type CompetencyFilterActiveDropdown =
  | 'regions'
  | 'schools'
  | 'grades'
  | 'subjects'
  | 'competencies'
  | 'customCompetencies'
  | null;

const MultiSelect: React.FC<{
  dropdownKey: Exclude<CompetencyFilterActiveDropdown, null>;
  activeDropdown: CompetencyFilterActiveDropdown;
  setActiveDropdown: React.Dispatch<React.SetStateAction<CompetencyFilterActiveDropdown>>;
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
            open ? 'pointer-events-auto scale-100 opacity-100' : 'scale-95 opacity-0'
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

const SuperintendentCompetencyAnalysisTab: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<Payload | null>(null);

  const [regions, setRegions] = useState<{ id: number; name: string }[]>([]);
  const [schools, setSchools] = useState<{ id: number; name: string; region_id?: number }[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [subjectList, setSubjectList] = useState<{ id: number; name: string }[]>([]);
  const [competencyOptions, setCompetencyOptions] = useState<{ id: number; name: string }[]>([]);
  const [assignments, setAssignments] = useState<{ id: number; name: string }[]>([]);

  const [regionIds, setRegionIds] = useState<number[]>([]);
  const [schoolIds, setSchoolIds] = useState<number[]>([]);
  const [gradeIds, setGradeIds] = useState<number[]>([]);
  const [subjectIds, setSubjectIds] = useState<number[]>([]);
  const [competencyIds, setCompetencyIds] = useState<number[]>([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [sortBy, setSortBy] = useState<'score' | 'name'>('score');
  const [sortDesc, setSortDesc] = useState(true);
  const [heatmapMode, setHeatmapMode] = useState<'region' | 'school'>('region');
  const [comparisonMode, setComparisonMode] = useState<'region' | 'school'>('region');

  const [customDim, setCustomDim] = useState<'region' | 'school' | 'grade' | 'subject'>('region');
  const [customCompetencyPick, setCustomCompetencyPick] = useState<number[]>([]);
  const [activeDropdown, setActiveDropdown] = useState<CompetencyFilterActiveDropdown>(null);
  const [pdfMode, setPdfMode] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);
  const reportsPdfRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        // NOTE: `competenciesAPI.getActive()` is an admin endpoint; superintendents can be forbidden (403).
        // Competency options are populated from analytics payload below once data loads.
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
      const res = (await regionsAPI.getCompetencyAnalysisAnalytics({
        regionIds: regionIds.length ? regionIds : undefined,
        schoolIds: schoolIds.length ? schoolIds : undefined,
        gradeIds: gradeIds.length ? gradeIds : undefined,
        subjectIds: subjectIds.length ? subjectIds : undefined,
        competencyIds: competencyIds.length ? competencyIds : undefined,
        assignmentId: assignmentId ? Number(assignmentId) : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        customDim,
        customCompetencyIds: customCompetencyPick.length ? customCompetencyPick : undefined
      })) as Payload;
      setData(res);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load competency analysis.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [regionIds, schoolIds, gradeIds, subjectIds, competencyIds, assignmentId, startDate, endDate, customDim, customCompetencyPick]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!data?.competencyScores?.length) return;
    setCompetencyOptions((prev) => {
      const m = new Map(prev.map((p) => [p.id, p]));
      data.competencyScores.forEach((c) => {
        if (!m.has(c.id)) m.set(c.id, { id: c.id, name: c.name });
      });
      return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
    });
  }, [data?.competencyScores]);

  const sortedComps = useMemo(() => {
    const rows = [...(data?.competencyScores ?? [])];
    const scoreVal = (x: (typeof rows)[0]) => (x.accuracyPct == null ? Number.NEGATIVE_INFINITY : x.accuracyPct);
    rows.sort((a, b) => {
      if (sortBy === 'name') return sortDesc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name);
      const d = scoreVal(a) - scoreVal(b);
      return sortDesc ? -d : d;
    });
    return rows;
  }, [data?.competencyScores, sortBy, sortDesc]);

  const overviewBarData = useMemo(
    () => sortedComps.map((r) => ({ ...r, barValue: r.accuracyPct ?? 0 })),
    [sortedComps]
  );

  const maxCid = useMemo(() => {
    const r = (data?.competencyScores || []).filter((x) => x.accuracyPct != null);
    if (!r.length) return null;
    return [...r].sort((a, b) => (b.accuracyPct ?? 0) - (a.accuracyPct ?? 0))[0]?.id ?? null;
  }, [data?.competencyScores]);

  const minCid = useMemo(() => {
    const r = (data?.competencyScores || []).filter((x) => x.accuracyPct != null);
    if (!r.length) return null;
    return [...r].sort((a, b) => (a.accuracyPct ?? 0) - (b.accuracyPct ?? 0))[0]?.id ?? null;
  }, [data?.competencyScores]);

  const trendMerged = useMemo(() => mergeTrendLines(data?.competencyTrend ?? []), [data?.competencyTrend]);
  const growthMerged = useMemo(() => mergeGrowthLines(data?.growthComparison ?? []), [data?.growthComparison]);

  const distributionChartData = useMemo(() => {
    return (data?.distributionByCompetency || []).map((r) => ({
      ...r,
      noDataStack: r.totalN > 0 ? 0 : 100,
      low: r.totalN > 0 ? r.low : 0,
      belowAvg: r.totalN > 0 ? r.belowAvg : 0,
      average: r.totalN > 0 ? r.average : 0,
      high: r.totalN > 0 ? r.high : 0
    }));
  }, [data?.distributionByCompetency]);

  const subjectCompBars = useMemo(() => {
    const g = data?.subjectCompetencyGrouped;
    if (!g?.competencies?.length || !g.subjects?.length) return { rows: [] as Record<string, unknown>[], keys: [] as { key: string; name: string }[] };
    const topSubs = g.subjects.slice(0, 8);
    const keys = topSubs.map((s) => ({ key: `s${s.id}`, name: s.name }));
    const rows = g.competencies.map((c) => {
      const row: Record<string, unknown> = { comp: c.name, compId: c.id };
      topSubs.forEach((s) => {
        const found = g.rows.find((r) => r.competencyId === c.id && r.subjectId === s.id);
        row[`s${s.id}`] = found ? found.accuracyPct : null;
      });
      return row;
    });
    return { rows, keys };
  }, [data?.subjectCompetencyGrouped]);

  const gradeCompBars = useMemo(() => {
    const g = data?.gradeCompetencyGrouped;
    if (!g?.grades?.length || !g.competencies?.length) return { rows: [] as Record<string, unknown>[], keys: [] as { key: string; name: string }[] };
    const topComp = g.competencies.slice(0, 8);
    const keys = topComp.map((c) => ({ key: subKey(c.id), name: c.name }));
    const rows = g.grades.map((gr) => {
      const row: Record<string, unknown> = { grade: gr.name, gradeId: gr.id };
      topComp.forEach((c) => {
        const found = g.rows.find((r) => r.gradeId === gr.id && r.competencyId === c.id);
        row[subKey(c.id)] = found ? found.accuracyPct : null;
      });
      return row;
    });
    return { rows, keys };
  }, [data?.gradeCompetencyGrouped]);

  const comparisonChartData = useMemo(() => {
    const bundle = comparisonMode === 'region' ? data?.comparisonByRegion : data?.comparisonBySchool;
    if (!bundle?.entities?.length || !bundle.competencies?.length) return [];
    const comps = bundle.competencies.slice(0, 10);
    const ents = bundle.entities.slice(0, 12);
    return ents.map((e) => {
      const row: Record<string, string | number> = { name: e.name };
      comps.forEach((c) => {
        const v = e.scores[c.id];
        row[`k${c.id}`] = v != null ? v : 0;
      });
      return row;
    });
  }, [data?.comparisonByRegion, data?.comparisonBySchool, comparisonMode]);

  const customBuilderRows = useMemo(() => {
    const b = data?.customBuilder;
    if (!b?.dimensions?.length || !b.competencies?.length) return [];
    return b.dimensions.map((d) => {
      const row: Record<string, string | number> = { name: d.name };
      b.competencies.forEach((c) => {
        const v = d.scores[c.id];
        row[`c${c.id}`] = v != null ? v : 0;
      });
      return row;
    });
  }, [data?.customBuilder]);

  const exportCsv = () => {
    if (!data) return;
    const lines = ['Competency Analysis', 'Competency,Avg accuracy %,Attempts'];
    (data.competencyScores || []).forEach((r) =>
      lines.push(`"${r.name}",${r.accuracyPct ?? ''},${r.sampleSize}`)
    );
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `competency-analysis-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareSummary = async () => {
    const t = [
      `Regions: ${regionIds.length || 'All'}`,
      `Schools: ${schoolIds.length || 'All'}`,
      `Grades: ${gradeIds.length || 'All'}`,
      `Subjects: ${subjectIds.length || 'All'}`,
      `Competencies: ${competencyIds.length || 'All'}`,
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
      'analytics-competency-analysis',
      setPdfMode,
      setPdfExporting
    );
  };

  const drillCompetency = (cid: number) => setCompetencyIds([cid]);

  const insightIcon = (sev: string) => {
    if (sev === 'success') return <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />;
    if (sev === 'warning') return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />;
    return <span className="h-4 w-4 shrink-0 rounded-full bg-slate-300" />;
  };

  const overviewWidth = Math.max(640, sortedComps.length * 52);
  const heatmapMatrix = heatmapMode === 'region' ? data?.matrixByRegion : data?.matrixBySchool;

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
            {pdfExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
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
          options={subjectList}
          selected={subjectIds}
          onChange={setSubjectIds}
        />
        <MultiSelect
          dropdownKey="competencies"
          activeDropdown={activeDropdown}
          setActiveDropdown={setActiveDropdown}
          label="Competencies"
          options={competencyOptions}
          selected={competencyIds}
          onChange={setCompetencyIds}
        />
        <div>
          <div className="mb-1 text-[11px] text-gray-500">Assessment</div>
          <select
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            value={assignmentId}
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
              onFocus={() => setActiveDropdown(null)}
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
              <h3 className="text-sm font-semibold text-gray-900">Competency Performance Overview</h3>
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
                  Accuracy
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
            <div className={pdfMode ? 'min-w-0' : 'h-80 overflow-x-auto'}>
              {sortedComps.length ? (
                pdfMode ? (
                  <div className="reports-pdf-chart-host">
                    <BarChart
                      width={REPORTS_PDF_CHART_WIDTH}
                      height={300}
                      data={overviewBarData}
                      margin={{ bottom: sortedComps.length > 6 ? 48 : 28 }}
                      isAnimationActive={false}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 8 }} angle={-22} textAnchor="end" height={52} interval={0} />
                      <YAxis domain={[0, 100]} tickFormatter={(x) => `${x}%`} width={36} />
                      <Tooltip formatter={(v: number) => [`${Number(v).toFixed(1)}%`, 'Accuracy']} />
                      <Bar dataKey="barValue" radius={[4, 4, 0, 0]}>
                        {sortedComps.map((entry) => (
                          <Cell
                            key={entry.id}
                            fill={
                              entry.accuracyPct == null
                                ? '#e2e8f0'
                                : entry.id === maxCid
                                  ? '#10b981'
                                  : entry.id === minCid
                                    ? '#f43f5e'
                                    : '#6366f1'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </div>
                ) : (
                  <div style={{ width: overviewWidth, minWidth: '100%' }}>
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart
                        data={overviewBarData}
                        margin={{ bottom: sortedComps.length > 6 ? 48 : 28 }}
                        onClick={(s: { activePayload?: { payload: { id: number } }[] }) => {
                          const id = s?.activePayload?.[0]?.payload?.id;
                          if (id != null) drillCompetency(Number(id));
                        }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-22} textAnchor="end" height={52} />
                        <YAxis domain={[0, 100]} tickFormatter={(x) => `${x}%`} />
                        <Tooltip formatter={(v: number) => [`${Number(v).toFixed(1)}%`, 'Accuracy']} />
                        <Bar dataKey="barValue" radius={[4, 4, 0, 0]} cursor="pointer">
                          {sortedComps.map((entry) => (
                            <Cell
                              key={entry.id}
                              fill={
                                entry.accuracyPct == null
                                  ? '#e2e8f0'
                                  : entry.id === maxCid
                                    ? '#10b981'
                                    : entry.id === minCid
                                      ? '#f43f5e'
                                      : '#6366f1'
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">No competency data.</div>
              )}
            </div>
            <p className="mt-2 text-xs text-gray-500">Click a bar to filter to that competency. Green = highest accuracy, red = lowest.</p>
          </section>

          <section className={['grid gap-3', pdfMode ? 'grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-4'].join(' ')}>
            <div className="su-kpi border border-emerald-200 bg-emerald-50/80 p-4">
              <div className="text-[10px] font-semibold uppercase text-emerald-800">Strongest</div>
              {data.segmentCards.strongest ? (
                <>
                  <button type="button" className="mt-1 text-left font-semibold text-emerald-900 hover:underline" onClick={() => drillCompetency(data.segmentCards.strongest!.id)}>
                    {data.segmentCards.strongest.name}
                  </button>
                  <div className="text-sm text-emerald-800">{data.segmentCards.strongest.accuracyPct?.toFixed(1)}%</div>
                </>
              ) : (
                <div className="text-xs text-gray-500">—</div>
              )}
            </div>
            <div className="su-kpi border border-rose-200 bg-rose-50/80 p-4">
              <div className="text-[10px] font-semibold uppercase text-rose-800">Weakest</div>
              {data.segmentCards.weakest ? (
                <>
                  <button type="button" className="mt-1 text-left font-semibold text-rose-900 hover:underline" onClick={() => drillCompetency(data.segmentCards.weakest!.id)}>
                    {data.segmentCards.weakest.name}
                  </button>
                  <div className="text-sm text-rose-800">{data.segmentCards.weakest.accuracyPct?.toFixed(1)}%</div>
                </>
              ) : (
                <div className="text-xs text-gray-500">—</div>
              )}
            </div>
            <div className="su-kpi border border-sky-200 bg-sky-50/80 p-4">
              <div className="text-[10px] font-semibold uppercase text-sky-800">Most improved (MoM)</div>
              {data.segmentCards.mostImproved ? (
                <div className="mt-1 text-sm text-sky-900">
                  <span className="font-semibold">{data.segmentCards.mostImproved.name}</span>
                  <div>{data.segmentCards.mostImproved.growthPct}%</div>
                </div>
              ) : (
                <div className="text-xs text-gray-500">—</div>
              )}
            </div>
            <div className="su-kpi border border-orange-200 bg-orange-50/80 p-4">
              <div className="text-[10px] font-semibold uppercase text-orange-800">Most declining</div>
              {data.segmentCards.mostDeclining ? (
                <div className="mt-1 text-sm text-orange-900">
                  <span className="font-semibold">{data.segmentCards.mostDeclining.name}</span>
                  <div>{data.segmentCards.mostDeclining.growthPct}%</div>
                </div>
              ) : (
                <div className="text-xs text-gray-500">—</div>
              )}
            </div>
          </section>

          <section className="su-chart-card su-chart-card--pdf-splittable p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">Competency Heatmap</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setHeatmapMode('region')}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${heatmapMode === 'region' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}
                >
                  By region
                </button>
                <button
                  type="button"
                  onClick={() => setHeatmapMode('school')}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${heatmapMode === 'school' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}
                >
                  By school
                </button>
              </div>
            </div>
            <p className="mb-2 text-xs text-gray-500">Accuracy % — lighter = stronger, red tint = weaker</p>
            {heatmapMode === 'region' && heatmapMatrix?.byRegion?.length && heatmapMatrix.competencies.length ? (
              <div className={['reports-pdf-competency-heatmap-wrap', pdfMode ? '' : 'overflow-x-auto'].filter(Boolean).join(' ')}>
                <table className="reports-pdf-competency-heatmap-table min-w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="border border-gray-200 bg-gray-50 px-2 py-2 text-left">Region</th>
                      {heatmapMatrix.competencies.map((c) => (
                        <th key={c.id} className="border border-gray-200 bg-gray-50 px-1 py-2 text-center">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {heatmapMatrix.byRegion.map((row) => (
                      <tr key={row.regionId}>
                        <td className="border border-gray-200 px-2 py-1 font-medium">{row.name}</td>
                        {heatmapMatrix.competencies.map((c) => {
                          const v = row.scores[c.id];
                          return (
                            <td key={c.id} className="border border-gray-200 px-1 py-1 text-center" style={{ background: heatColor(v) }}>
                              {v != null ? `${v.toFixed(0)}%` : '—'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : heatmapMode === 'school' && heatmapMatrix?.bySchool?.length && heatmapMatrix.competencies.length ? (
              <div
                className={[
                  'reports-pdf-competency-heatmap-wrap',
                  pdfMode ? '' : 'overflow-x-auto max-h-[420px] overflow-y-auto'
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <table className="reports-pdf-competency-heatmap-table min-w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="sticky top-0 border border-gray-200 bg-gray-50 px-2 py-2 text-left">School</th>
                      {heatmapMatrix.competencies.map((c) => (
                        <th key={c.id} className="sticky top-0 border border-gray-200 bg-gray-50 px-1 py-2 text-center">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {heatmapMatrix.bySchool.map((row) => (
                      <tr key={row.schoolId}>
                        <td className="border border-gray-200 px-2 py-1">
                          <button type="button" className="text-left text-indigo-700 hover:underline" onClick={() => navigate(`/superintendent/schools/${row.schoolId}`)}>
                            {row.name}
                          </button>
                        </td>
                        {heatmapMatrix.competencies.map((c) => {
                          const v = row.scores[c.id];
                          return (
                            <td key={c.id} className="border border-gray-200 px-1 py-1 text-center" style={{ background: heatColor(v) }}>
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
              <div className="py-8 text-center text-sm text-gray-500">No heatmap data for current filters.</div>
            )}
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Competency Distribution</h3>
            <p className="mb-2 text-xs text-gray-500">Share of students by average accuracy band per competency</p>
            <div className={pdfMode ? 'min-w-0' : 'h-72 overflow-x-auto'}>
              {distributionChartData.length ? (
                pdfMode ? (
                  <div className="reports-pdf-chart-host">
                    <BarChart width={REPORTS_PDF_CHART_WIDTH} height={260} data={distributionChartData} margin={{ bottom: 36 }} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 7 }} angle={-20} textAnchor="end" height={48} interval={0} />
                      <YAxis domain={[0, 100]} tickFormatter={(x) => String(Math.round(Number(x)))} width={32} />
                      <Tooltip
                        formatter={(v: number, name: string, p: { payload?: { totalN?: number } }) => {
                          if ((p.payload?.totalN ?? 0) === 0) return ['No data', name];
                          return [`${Number(v).toFixed(1)}%`, name];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 8 }} />
                      <Bar dataKey="noDataStack" stackId="a" fill="#e2e8f0" name="No data" />
                      <Bar dataKey="low" stackId="a" fill={segColors.low} name="0–40%" />
                      <Bar dataKey="belowAvg" stackId="a" fill={segColors.belowAvg} name="40–60%" />
                      <Bar dataKey="average" stackId="a" fill={segColors.average} name="60–80%" />
                      <Bar dataKey="high" stackId="a" fill={segColors.high} name="80–100%" />
                    </BarChart>
                  </div>
                ) : (
                  <div style={{ width: Math.max(640, distributionChartData.length * 40), minWidth: '100%' }}>
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={distributionChartData} margin={{ bottom: 36 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="name" tick={{ fontSize: 8 }} angle={-20} textAnchor="end" height={48} />
                        <YAxis domain={[0, 100]} tickFormatter={(x) => String(Math.round(Number(x)))} />
                        <Tooltip
                          formatter={(v: number, name: string, p: { payload?: { totalN?: number } }) => {
                            if ((p.payload?.totalN ?? 0) === 0) return ['No data', name];
                            return [`${Number(v).toFixed(1)}%`, name];
                          }}
                        />
                        <Legend />
                        <Bar dataKey="noDataStack" stackId="a" fill="#e2e8f0" name="No data" />
                        <Bar dataKey="low" stackId="a" fill={segColors.low} name="0–40%" />
                        <Bar dataKey="belowAvg" stackId="a" fill={segColors.belowAvg} name="40–60%" />
                        <Bar dataKey="average" stackId="a" fill={segColors.average} name="60–80%" />
                        <Bar dataKey="high" stackId="a" fill={segColors.high} name="80–100%" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )
              ) : (
                <div className="text-center text-sm text-gray-500">No distribution.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Subject-wise Competency Analysis</h3>
            <div className={pdfMode ? 'min-w-0' : 'h-96 overflow-x-auto'}>
              {subjectCompBars.rows.length ? (
                pdfMode ? (
                  <div className="reports-pdf-chart-host">
                    <BarChart width={REPORTS_PDF_CHART_WIDTH} height={360} data={subjectCompBars.rows as any[]} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="comp" tick={{ fontSize: 8 }} angle={-18} textAnchor="end" height={56} interval={0} />
                      <YAxis domain={[0, 100]} width={36} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 8 }} />
                      {subjectCompBars.keys.map((k, i) => (
                        <Bar key={k.key} dataKey={k.key} name={k.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                      ))}
                    </BarChart>
                  </div>
                ) : (
                  <div style={{ minWidth: Math.max(640, (data?.subjectCompetencyGrouped?.competencies?.length || 0) * 56) }}>
                    <ResponsiveContainer width="100%" height={360}>
                      <BarChart data={subjectCompBars.rows as any[]} isAnimationActive={false}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="comp" tick={{ fontSize: 9 }} angle={-18} textAnchor="end" height={56} />
                        <YAxis domain={[0, 100]} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 9 }} />
                        {subjectCompBars.keys.map((k, i) => (
                          <Bar key={k.key} dataKey={k.key} name={k.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )
              ) : (
                <div className="flex h-48 items-center justify-center text-sm text-gray-500">No subject–competency rows.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Grade-wise Competency Analysis</h3>
            <div className={pdfMode ? 'min-w-0' : 'h-96 overflow-x-auto'}>
              {gradeCompBars.rows.length ? (
                pdfMode ? (
                  <div className="reports-pdf-chart-host">
                    <BarChart width={REPORTS_PDF_CHART_WIDTH} height={360} data={gradeCompBars.rows as any[]} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="grade" tick={{ fontSize: 9 }} interval={0} />
                      <YAxis domain={[0, 100]} width={36} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 8 }} />
                      {gradeCompBars.keys.map((k, i) => (
                        <Bar key={k.key} dataKey={k.key} name={k.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                      ))}
                    </BarChart>
                  </div>
                ) : (
                  <div style={{ minWidth: Math.max(500, (gradeCompBars.keys.length || 1) * 72) }}>
                    <ResponsiveContainer width="100%" height={360}>
                      <BarChart data={gradeCompBars.rows as any[]} isAnimationActive={false}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="grade" tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 9 }} />
                        {gradeCompBars.keys.map((k, i) => (
                          <Bar key={k.key} dataKey={k.key} name={k.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )
              ) : (
                <div className="flex h-48 items-center justify-center text-sm text-gray-500">No grade–competency rows.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Competency Growth Trend</h3>
            <p className="mb-2 text-[11px] text-gray-500">Accuracy over time (by day)</p>
            <div className={pdfMode ? 'min-w-0' : 'h-80 min-w-0'}>
              {trendMerged.rows.length ? (
                pdfMode ? (
                  <div className="reports-pdf-chart-host">
                    <LineChart width={REPORTS_PDF_CHART_WIDTH} height={320} data={trendMerged.rows} isAnimationActive={false} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="dateLabel" tick={{ fontSize: 8 }} tickFormatter={(v) => formatTrendDateTick(String(v))} />
                      <YAxis domain={[0, 100]} width={36} />
                      <Tooltip
                        formatter={(v: number, name: string, item: { dataKey?: string }) => {
                          const key = item?.dataKey || '';
                          if (key && trendMerged.emptyKeys.has(key)) return ['No data', name];
                          if (v == null || Number.isNaN(Number(v))) return ['—', name];
                          return [`${Number(v).toFixed(1)}%`, name];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 8, maxHeight: 72, overflowY: 'auto' }} />
                      {trendMerged.keys.map((k, i) => {
                        const empty = trendMerged.emptyKeys.has(k);
                        const id = trendMerged.idOrder[i];
                        const display = (data.competencyTrend || []).find((x) => x.id === id)?.name || k;
                        return (
                          <Line
                            key={k}
                            name={display}
                            type={empty ? 'linear' : 'monotone'}
                            dataKey={k}
                            stroke={empty ? '#94a3b8' : COLORS[i % COLORS.length]}
                            strokeWidth={empty ? 1.5 : 2}
                            dot={{ r: empty ? 2 : 3 }}
                            connectNulls
                            isAnimationActive={false}
                          />
                        );
                      })}
                    </LineChart>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={320} minWidth={0}>
                    <LineChart data={trendMerged.rows} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="dateLabel" tick={{ fontSize: 9 }} tickFormatter={(v) => formatTrendDateTick(String(v))} />
                      <YAxis domain={[0, 100]} />
                      <Tooltip
                        formatter={(v: number, name: string, item: { dataKey?: string }) => {
                          const key = item?.dataKey || '';
                          if (key && trendMerged.emptyKeys.has(key)) return ['No data', name];
                          if (v == null || Number.isNaN(Number(v))) return ['—', name];
                          return [`${Number(v).toFixed(1)}%`, name];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 9, maxHeight: 96, overflowY: 'auto' }} />
                      {trendMerged.keys.map((k, i) => {
                        const empty = trendMerged.emptyKeys.has(k);
                        const id = trendMerged.idOrder[i];
                        const display = (data.competencyTrend || []).find((x) => x.id === id)?.name || k;
                        return (
                          <Line
                            key={k}
                            name={display}
                            type={empty ? 'linear' : 'monotone'}
                            dataKey={k}
                            stroke={empty ? '#94a3b8' : COLORS[i % COLORS.length]}
                            strokeWidth={empty ? 1.5 : 2}
                            dot={{ r: empty ? 2 : 3 }}
                            connectNulls
                            isAnimationActive={false}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>
                )
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">No trend data.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">Competency Comparison</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setComparisonMode('region')}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${comparisonMode === 'region' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}
                >
                  Regions
                </button>
                <button
                  type="button"
                  onClick={() => setComparisonMode('school')}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${comparisonMode === 'school' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}
                >
                  Schools
                </button>
              </div>
            </div>
            <div className={pdfMode ? 'min-w-0' : 'h-96 overflow-x-auto'}>
              {comparisonChartData.length && data ? (
                pdfMode ? (
                  <div className="reports-pdf-chart-host">
                    <BarChart width={REPORTS_PDF_CHART_WIDTH} height={360} data={comparisonChartData as any[]} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 8 }} angle={-15} textAnchor="end" height={72} interval={0} />
                      <YAxis domain={[0, 100]} width={36} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 8 }} />
                      {(comparisonMode === 'region' ? data.comparisonByRegion : data.comparisonBySchool).competencies.slice(0, 10).map((c, i) => (
                        <Bar key={c.id} dataKey={`k${c.id}`} name={c.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                      ))}
                    </BarChart>
                  </div>
                ) : (
                  <div style={{ width: Math.max(700, comparisonChartData.length * 80), minWidth: '100%' }}>
                    <ResponsiveContainer width="100%" height={360}>
                      <BarChart data={comparisonChartData as any[]} isAnimationActive={false}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-15} textAnchor="end" height={72} />
                        <YAxis domain={[0, 100]} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 9 }} />
                        {(comparisonMode === 'region' ? data.comparisonByRegion : data.comparisonBySchool).competencies.slice(0, 10).map((c, i) => (
                          <Bar key={c.id} dataKey={`k${c.id}`} name={c.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )
              ) : (
                <div className="flex h-48 items-center justify-center text-sm text-gray-500">No comparison data.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Custom Competency Comparison Builder</h3>
            <p className="mb-3 text-xs text-gray-500">Choose dimension and one or more competencies (defaults to first set if empty).</p>
            <div className="mb-4 flex flex-wrap gap-3">
              <div>
                <div className="mb-1 text-[11px] text-gray-500">Dimension</div>
                <select
                  className="rounded-md border border-gray-300 px-2 py-2 text-sm"
                  value={customDim}
                  onFocus={() => setActiveDropdown(null)}
                  onChange={(e) => setCustomDim(e.target.value as typeof customDim)}
                >
                  <option value="region">Region</option>
                  <option value="school">School</option>
                  <option value="grade">Grade</option>
                  <option value="subject">Subject</option>
                </select>
              </div>
              <div className="min-w-[220px]">
                <MultiSelect
                  dropdownKey="customCompetencies"
                  activeDropdown={activeDropdown}
                  setActiveDropdown={setActiveDropdown}
                  label="Competencies"
                  options={competencyOptions}
                  selected={customCompetencyPick}
                  onChange={setCustomCompetencyPick}
                />
              </div>
            </div>
            <div className={pdfMode ? 'min-w-0' : 'h-80 overflow-x-auto'}>
              {customBuilderRows.length ? (
                pdfMode ? (
                  <div className="reports-pdf-chart-host">
                    <BarChart width={REPORTS_PDF_CHART_WIDTH} height={300} data={customBuilderRows as any[]} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 8 }} angle={-22} textAnchor="end" height={64} interval={0} />
                      <YAxis domain={[0, 100]} width={36} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 8 }} />
                      {(data.customBuilder?.competencies || []).map((c, i) => (
                        <Bar key={c.id} dataKey={`c${c.id}`} name={c.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                      ))}
                    </BarChart>
                  </div>
                ) : (
                  <div style={{ width: Math.max(600, customBuilderRows.length * 100), minWidth: '100%' }}>
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={customBuilderRows as any[]} isAnimationActive={false}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-22} textAnchor="end" height={64} />
                        <YAxis domain={[0, 100]} />
                        <Tooltip />
                        <Legend />
                        {(data.customBuilder?.competencies || []).map((c, i) => (
                          <Bar key={c.id} dataKey={`c${c.id}`} name={c.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">Adjust filters to load builder data.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-1 text-sm font-semibold text-gray-900">MoM growth by competency</h3>
            <p className="mb-2 text-[11px] text-gray-500">Month-over-month % change in accuracy</p>
            <div className={pdfMode ? 'min-w-0' : 'h-72 min-w-0'}>
              {growthMerged.rows.length ? (
                pdfMode ? (
                  <div className="reports-pdf-chart-host">
                    <LineChart width={REPORTS_PDF_CHART_WIDTH} height={288} data={growthMerged.rows} isAnimationActive={false} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 8 }} />
                      <YAxis tick={{ fontSize: 8 }} width={40} />
                      <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
                      <Tooltip
                        formatter={(v: number, name: string, item: { dataKey?: string }) => {
                          const key = item?.dataKey || '';
                          if (key && growthMerged.emptyKeys.has(key)) return ['No MoM data', name];
                          if (v == null || Number.isNaN(Number(v))) return ['—', name];
                          return [`${Number(v).toFixed(1)}%`, name];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 8, maxHeight: 64, overflowY: 'auto' }} />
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
                            dot={{ r: 2 }}
                            connectNulls={!empty}
                            isAnimationActive={false}
                          />
                        );
                      })}
                    </LineChart>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={288} minWidth={0}>
                    <LineChart data={growthMerged.rows} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 9 }} />
                      <YAxis tick={{ fontSize: 9 }} />
                      <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="4 4" />
                      <Tooltip
                        formatter={(v: number, name: string, item: { dataKey?: string }) => {
                          const key = item?.dataKey || '';
                          if (key && growthMerged.emptyKeys.has(key)) return ['No MoM data', name];
                          if (v == null || Number.isNaN(Number(v))) return ['—', name];
                          return [`${Number(v).toFixed(1)}%`, name];
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 9, maxHeight: 80, overflowY: 'auto' }} />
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
                            dot={{ r: 2 }}
                            connectNulls={!empty}
                            isAnimationActive={false}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>
                )
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">No growth series.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4 print:break-inside-avoid">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
              <Sparkles className="h-4 w-4 text-amber-500" />
              Insights &amp; alerts
            </h3>
            <ul className={['mb-3 grid gap-2', pdfMode ? 'grid-cols-1' : 'sm:grid-cols-2'].join(' ')}>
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
                <li className="col-span-full rounded-lg border border-dashed border-gray-200 p-3 text-sm text-gray-500">No insights for this filter set.</li>
              )}
            </ul>
            <p className="text-xs text-gray-500">
              <span className="font-semibold text-gray-700">Records (competency-linked responses):</span> {data.meta?.recordCount ?? 0}
            </p>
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

export default SuperintendentCompetencyAnalysisTab;
