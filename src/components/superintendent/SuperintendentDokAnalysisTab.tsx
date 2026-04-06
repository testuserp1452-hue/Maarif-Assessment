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
  ReferenceLine
} from 'recharts';
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  FileSpreadsheet,
  Printer,
  Share2,
  AlertTriangle,
  Sparkles
} from 'lucide-react';
import { regionsAPI, gradesAPI, subjectsAPI } from '../../services/api';
import '../../pages/superintendent.css';

const DOK_LEVEL_OPTIONS = [
  { id: 1, name: 'DOK1' },
  { id: 2, name: 'DOK2' },
  { id: 3, name: 'DOK3' },
  { id: 4, name: 'DOK4' }
];

type Payload = {
  dokScores: { id: number; name: string; accuracyPct: number | null; sampleSize: number; hasData?: boolean }[];
  dokTrend: { id: number; name: string; points: { dateLabel: string; avgScorePct: number; n: number }[] }[];
  distributionByDok: {
    id: number;
    name: string;
    low: number;
    belowAvg: number;
    average: number;
    high: number;
    totalN: number;
    hasData?: boolean;
  }[];
  comparisonByRegion: {
    dokLevels: { id: number; name: string }[];
    entities: { id: number; name: string; scores: Record<number, number> }[];
  };
  comparisonBySchool: {
    dokLevels: { id: number; name: string }[];
    entities: { id: number; name: string; scores: Record<number, number> }[];
  };
  subjectDokMatrix: {
    subjects: { id: number; name: string; scores: Record<number, number> }[];
    dokLevels: { id: number; name: string }[];
  };
  gradeDokGrouped: {
    grades: { id: number; name: string; scores: Record<number, number> }[];
    dokLevels: { id: number; name: string }[];
  };
  growthComparison: { id: number; name: string; points: { label: string; growthPct: number; avgScorePct: number }[] }[];
  hotLotAnalysis: { lotPct: number | null; hotPct: number | null; gapPct: number | null; lotAttempts: number; hotAttempts: number };
  customBuilder: { dokLevels: { id: number; name: string }[]; dimensions: { id: number; name: string; scores: Record<number, number> }[] };
  segmentCards: {
    strongest: { id: number; name: string; accuracyPct: number; sampleSize?: number } | null;
    weakest: { id: number; name: string; accuracyPct: number; sampleSize?: number } | null;
    mostImproved: { dokId: number; name: string; growthPct: number; label: string } | null;
    mostDeclining: { dokId: number; name: string; growthPct: number; label: string } | null;
  };
  insights: { severity: string; text: string }[];
  meta: { recordCount: number; customDim?: string | null };
};

const COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f43f5e', '#84cc16', '#64748b'];
const TREND_EMPTY = 0.2;
const GROWTH_EMPTY = -6;
const segColors = { low: '#94a3b8', belowAvg: '#fbbf24', average: '#3b82f6', high: '#10b981' };

function dokKey(id: number) {
  return `d${id}`;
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
  const keys = allLines.map((l) => dokKey(l.id));
  const emptyKeys = new Set(allLines.filter((l) => !l.points.length).map((l) => dokKey(l.id)));
  const rows = dates.map((d) => {
    const row: Record<string, number | string | null> = { dateLabel: d };
    allLines.forEach((l) => {
      const k = dokKey(l.id);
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
  const keys = all.map((s) => dokKey(s.id));
  const emptyKeys = new Set(all.filter((s) => !s.points.length).map((s) => dokKey(s.id)));
  const rows = labels.map((lb) => {
    const row: Record<string, number | string | null> = { label: lb };
    all.forEach((s) => {
      const k = dokKey(s.id);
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

const SuperintendentDokAnalysisTab: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<Payload | null>(null);

  const [regions, setRegions] = useState<{ id: number; name: string }[]>([]);
  const [schools, setSchools] = useState<{ id: number; name: string; region_id?: number }[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [subjectList, setSubjectList] = useState<{ id: number; name: string }[]>([]);
  const [assignments, setAssignments] = useState<{ id: number; name: string }[]>([]);

  const [regionIds, setRegionIds] = useState<number[]>([]);
  const [schoolIds, setSchoolIds] = useState<number[]>([]);
  const [gradeIds, setGradeIds] = useState<number[]>([]);
  const [subjectIds, setSubjectIds] = useState<number[]>([]);
  const [dokLevelIds, setDokLevelIds] = useState<number[]>([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [sortBy, setSortBy] = useState<'score' | 'name'>('score');
  const [sortDesc, setSortDesc] = useState(true);
  const [customDim, setCustomDim] = useState<'region' | 'school' | 'grade' | 'subject'>('region');
  const [customDokPick, setCustomDokPick] = useState<number[]>([]);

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
      const res = (await regionsAPI.getDokAnalysisAnalytics({
        regionIds: regionIds.length ? regionIds : undefined,
        schoolIds: schoolIds.length ? schoolIds : undefined,
        gradeIds: gradeIds.length ? gradeIds : undefined,
        subjectIds: subjectIds.length ? subjectIds : undefined,
        dokLevels: dokLevelIds.length ? dokLevelIds : undefined,
        assignmentId: assignmentId ? Number(assignmentId) : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        customDim,
        customDokLevels: customDokPick.length ? customDokPick : undefined
      })) as Payload;
      setData(res);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load DOK analysis.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [regionIds, schoolIds, gradeIds, subjectIds, dokLevelIds, assignmentId, startDate, endDate, customDim, customDokPick]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const sortedDok = useMemo(() => {
    const rows = [...(data?.dokScores ?? [])];
    const scoreVal = (x: (typeof rows)[0]) => (x.accuracyPct == null ? Number.NEGATIVE_INFINITY : x.accuracyPct);
    rows.sort((a, b) => {
      if (sortBy === 'name') return sortDesc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name);
      const d = scoreVal(a) - scoreVal(b);
      return sortDesc ? -d : d;
    });
    return rows;
  }, [data?.dokScores, sortBy, sortDesc]);

  const overviewBarData = useMemo(() => sortedDok.map((r) => ({ ...r, barValue: r.accuracyPct ?? 0 })), [sortedDok]);

  const maxDokId = useMemo(() => {
    const r = (data?.dokScores || []).filter((x) => x.accuracyPct != null);
    if (!r.length) return null;
    return [...r].sort((a, b) => (b.accuracyPct ?? 0) - (a.accuracyPct ?? 0))[0]?.id ?? null;
  }, [data?.dokScores]);

  const minDokId = useMemo(() => {
    const r = (data?.dokScores || []).filter((x) => x.accuracyPct != null);
    if (!r.length) return null;
    return [...r].sort((a, b) => (a.accuracyPct ?? 0) - (b.accuracyPct ?? 0))[0]?.id ?? null;
  }, [data?.dokScores]);

  const trendMerged = useMemo(() => mergeTrendLines(data?.dokTrend ?? []), [data?.dokTrend]);
  const growthMerged = useMemo(() => mergeGrowthLines(data?.growthComparison ?? []), [data?.growthComparison]);

  const distributionChartData = useMemo(() => {
    return (data?.distributionByDok || []).map((r) => ({
      ...r,
      noDataStack: r.totalN > 0 ? 0 : 100,
      low: r.totalN > 0 ? r.low : 0,
      belowAvg: r.totalN > 0 ? r.belowAvg : 0,
      average: r.totalN > 0 ? r.average : 0,
      high: r.totalN > 0 ? r.high : 0
    }));
  }, [data?.distributionByDok]);

  const regionDokChart = useMemo(() => {
    const comp = data?.comparisonByRegion;
    if (!comp?.dokLevels?.length || !comp?.entities?.length) return { rows: [] as Record<string, unknown>[], keys: [] as { key: string; name: string }[] };
    const ents = comp.entities.slice(0, 10);
    const keys = ents.map((e) => ({ key: `e${e.id}`, name: e.name }));
    const rows = comp.dokLevels.map((dl) => {
      const row: Record<string, unknown> = { dok: dl.name, dokId: dl.id };
      ents.forEach((e) => {
        row[`e${e.id}`] = e.scores[dl.id] ?? null;
      });
      return row;
    });
    return { rows, keys };
  }, [data?.comparisonByRegion]);

  const schoolDokChart = useMemo(() => {
    const comp = data?.comparisonBySchool;
    if (!comp?.dokLevels?.length || !comp?.entities?.length) return { rows: [] as Record<string, unknown>[], keys: [] as { key: string; name: string }[] };
    const ents = comp.entities.slice(0, 12);
    const keys = ents.map((e) => ({ key: `s${e.id}`, name: e.name }));
    const rows = comp.dokLevels.map((dl) => {
      const row: Record<string, unknown> = { dok: dl.name, dokId: dl.id };
      ents.forEach((e) => {
        row[`s${e.id}`] = e.scores[dl.id] ?? null;
      });
      return row;
    });
    return { rows, keys };
  }, [data?.comparisonBySchool]);

  const gradeDokChart = useMemo(() => {
    const g = data?.gradeDokGrouped;
    if (!g?.grades?.length) return { rows: [] as Record<string, unknown>[], dokKeys: [] as { id: number; key: string; name: string }[] };
    const doks = g.dokLevels || [
      { id: 1, name: 'DOK1' },
      { id: 2, name: 'DOK2' },
      { id: 3, name: 'DOK3' },
      { id: 4, name: 'DOK4' }
    ];
    const dokKeys = doks.map((d) => ({ id: d.id, key: dokKey(d.id), name: d.name }));
    const rows = g.grades.map((gr) => {
      const row: Record<string, unknown> = { grade: gr.name, gradeId: gr.id };
      dokKeys.forEach((dk) => {
        row[dk.key] = gr.scores[dk.id] ?? null;
      });
      return row;
    });
    return { rows, dokKeys };
  }, [data?.gradeDokGrouped]);

  const customBuilderRows = useMemo(() => {
    const b = data?.customBuilder;
    if (!b?.dimensions?.length || !b.dokLevels?.length) return [];
    return b.dimensions.map((d) => {
      const row: Record<string, string | number> = { name: d.name };
      b.dokLevels.forEach((dk) => {
        const v = d.scores[dk.id];
        row[`d${dk.id}`] = v != null ? v : 0;
      });
      return row;
    });
  }, [data?.customBuilder]);

  const exportCsv = () => {
    if (!data) return;
    const lines = ['DOK Analysis', 'DOK level,Avg accuracy %,Attempts'];
    (data.dokScores || []).forEach((r) => lines.push(`"${r.name}",${r.accuracyPct ?? ''},${r.sampleSize}`));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dok-analysis-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareSummary = async () => {
    const t = [
      `Regions: ${regionIds.length || 'All'}`,
      `Schools: ${schoolIds.length || 'All'}`,
      `Grades: ${gradeIds.length || 'All'}`,
      `Subjects: ${subjectIds.length || 'All'}`,
      `DOK: ${dokLevelIds.length ? dokLevelIds.map((d) => `DOK${d}`).join(', ') : 'All'}`,
      `Assessment: ${assignmentId || 'All'}`,
      `Dates: ${startDate || '…'} – ${endDate || '…'}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(t);
    } catch {
      /* ignore */
    }
  };

  const drillDok = (id: number) => setDokLevelIds([id]);

  const insightIcon = (sev: string) => {
    if (sev === 'success') return <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />;
    if (sev === 'warning') return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />;
    return <span className="h-4 w-4 shrink-0 rounded-full bg-slate-300" />;
  };

  const overviewWidth = Math.max(480, sortedDok.length * 72);
  const hot = data?.hotLotAnalysis;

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
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700"
          >
            <Printer className="h-4 w-4" />
            Print / PDF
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
        <MultiSelect label="DOK levels" options={DOK_LEVEL_OPTIONS} selected={dokLevelIds} onChange={setDokLevelIds} />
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
        <>
          <section className="su-chart-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">DOK Performance Overview</h3>
              <div className="flex gap-2">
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
            <div className="h-72 overflow-x-auto">
              {sortedDok.length ? (
                <div style={{ width: overviewWidth, minWidth: '100%' }}>
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart
                      data={overviewBarData}
                      margin={{ bottom: 28 }}
                      onClick={(s: { activePayload?: { payload: { id: number } }[] }) => {
                        const id = s?.activePayload?.[0]?.payload?.id;
                        if (id != null) drillDok(Number(id));
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tickFormatter={(x) => `${x}%`} />
                      <Tooltip formatter={(v: number) => [`${Number(v).toFixed(1)}%`, 'Accuracy']} />
                      <Bar dataKey="barValue" radius={[4, 4, 0, 0]} cursor="pointer">
                        {sortedDok.map((entry) => (
                          <Cell
                            key={entry.id}
                            fill={
                              entry.accuracyPct == null
                                ? '#e2e8f0'
                                : entry.id === maxDokId
                                  ? '#10b981'
                                  : entry.id === minDokId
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
                <div className="flex h-full items-center justify-center text-sm text-gray-500">No DOK data (questions need dok_level).</div>
              )}
            </div>
            <p className="mt-2 text-xs text-gray-500">Click a bar to filter to that DOK level.</p>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="su-kpi border border-emerald-200 bg-emerald-50/80 p-4">
              <div className="text-[10px] font-semibold uppercase text-emerald-800">Strongest DOK</div>
              {data.segmentCards.strongest ? (
                <>
                  <button type="button" className="mt-1 text-left font-semibold text-emerald-900 hover:underline" onClick={() => drillDok(data.segmentCards.strongest!.id)}>
                    {data.segmentCards.strongest.name}
                  </button>
                  <div className="text-sm text-emerald-800">{data.segmentCards.strongest.accuracyPct?.toFixed(1)}%</div>
                </>
              ) : (
                <div className="text-xs text-gray-500">—</div>
              )}
            </div>
            <div className="su-kpi border border-rose-200 bg-rose-50/80 p-4">
              <div className="text-[10px] font-semibold uppercase text-rose-800">Weakest DOK</div>
              {data.segmentCards.weakest ? (
                <>
                  <button type="button" className="mt-1 text-left font-semibold text-rose-900 hover:underline" onClick={() => drillDok(data.segmentCards.weakest!.id)}>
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

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">DOK Performance Distribution</h3>
            <p className="mb-2 text-xs text-gray-500">Students by average accuracy band per DOK level</p>
            <div className="h-72">
              {distributionChartData.length ? (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={distributionChartData} margin={{ bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} />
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
              ) : (
                <div className="text-center text-sm text-gray-500">No distribution.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Region-wise DOK Analysis</h3>
            <div className="h-96 overflow-x-auto">
              {regionDokChart.rows.length ? (
                <div style={{ width: Math.max(700, regionDokChart.rows.length * 88), minWidth: '100%' }}>
                  <ResponsiveContainer width="100%" height={360}>
                    <BarChart data={regionDokChart.rows as any[]} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="dok" tick={{ fontSize: 10 }} />
                      <YAxis domain={[0, 100]} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 9 }} />
                      {regionDokChart.keys.map((k, i) => (
                        <Bar key={k.key} dataKey={k.key} name={k.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-48 items-center justify-center text-sm text-gray-500">No regional DOK breakdown.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">School-wise DOK Analysis</h3>
            <div className="h-96 overflow-x-auto">
              {schoolDokChart.rows.length ? (
                <div style={{ width: Math.max(700, schoolDokChart.rows.length * 88), minWidth: '100%' }}>
                  <ResponsiveContainer width="100%" height={360}>
                    <BarChart data={schoolDokChart.rows as any[]} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="dok" tick={{ fontSize: 10 }} />
                      <YAxis domain={[0, 100]} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 8, maxHeight: 72, overflowY: 'auto' }} />
                      {schoolDokChart.keys.map((k, i) => (
                        <Bar key={k.key} dataKey={k.key} name={k.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-48 items-center justify-center text-sm text-gray-500">No school DOK breakdown.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Subject-wise DOK Analysis</h3>
            <p className="mb-2 text-xs text-gray-500">Accuracy % — subjects × DOK levels</p>
            {data.subjectDokMatrix.subjects.length && data.subjectDokMatrix.dokLevels.length ? (
              <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
                <table className="min-w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="sticky left-0 z-10 border border-gray-200 bg-gray-50 px-2 py-2 text-left">Subject</th>
                      {data.subjectDokMatrix.dokLevels.map((d) => (
                        <th key={d.id} className="border border-gray-200 bg-gray-50 px-2 py-2 text-center">
                          {d.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.subjectDokMatrix.subjects.map((s) => (
                      <tr key={s.id}>
                        <td className="sticky left-0 border border-gray-200 bg-white px-2 py-1 font-medium">{s.name}</td>
                        {data.subjectDokMatrix.dokLevels.map((d) => {
                          const v = s.scores[d.id];
                          return (
                            <td key={d.id} className="border border-gray-200 px-1 py-1 text-center" style={{ background: heatColor(v) }}>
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
              <div className="py-8 text-center text-sm text-gray-500">No subject × DOK data.</div>
            )}
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Grade-wise DOK Analysis</h3>
            <div className="h-96 overflow-x-auto">
              {gradeDokChart.rows.length ? (
                <div style={{ minWidth: 560 }}>
                  <ResponsiveContainer width="100%" height={360}>
                    <BarChart data={gradeDokChart.rows as any[]} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="grade" tick={{ fontSize: 9 }} />
                      <YAxis domain={[0, 100]} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 9 }} />
                      {gradeDokChart.dokKeys.map((dk, i) => (
                        <Bar key={dk.key} dataKey={dk.key} name={dk.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-48 items-center justify-center text-sm text-gray-500">No grade × DOK rows.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">DOK Growth Trend</h3>
            <p className="mb-2 text-[11px] text-gray-500">Daily accuracy by DOK level</p>
            <div className="h-80 min-w-0">
              {trendMerged.rows.length ? (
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
                    <Legend wrapperStyle={{ fontSize: 9 }} />
                    {trendMerged.keys.map((k, i) => {
                      const empty = trendMerged.emptyKeys.has(k);
                      const id = trendMerged.idOrder[i];
                      const display = (data.dokTrend || []).find((x) => x.id === id)?.name || k;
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
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">No trend data.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card border-indigo-100 bg-indigo-50/30 p-4">
            <h3 className="mb-2 text-sm font-semibold text-indigo-900">Higher vs Lower Order Thinking Analysis</h3>
            <p className="mb-3 text-xs text-indigo-800/80">Lower order = DOK1 + DOK2 · Higher order = DOK3 + DOK4 (accuracy on linked items)</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-white bg-white/90 p-4 shadow-sm">
                <div className="text-[10px] font-semibold uppercase text-gray-500">DOK1–2 (lower order)</div>
                <div className="mt-1 text-2xl font-bold text-gray-900">{hot?.lotPct != null ? `${hot.lotPct.toFixed(1)}%` : '—'}</div>
                <div className="text-xs text-gray-500">Attempts: {hot?.lotAttempts ?? 0}</div>
              </div>
              <div className="rounded-lg border border-white bg-white/90 p-4 shadow-sm">
                <div className="text-[10px] font-semibold uppercase text-gray-500">DOK3–4 (higher order)</div>
                <div className="mt-1 text-2xl font-bold text-gray-900">{hot?.hotPct != null ? `${hot.hotPct.toFixed(1)}%` : '—'}</div>
                <div className="text-xs text-gray-500">Attempts: {hot?.hotAttempts ?? 0}</div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/90 p-4 shadow-sm">
                <div className="text-[10px] font-semibold uppercase text-amber-800">Gap (LO − HO)</div>
                <div className="mt-1 text-2xl font-bold text-amber-950">
                  {hot?.gapPct != null ? `${hot.gapPct >= 0 ? '+' : ''}${hot.gapPct.toFixed(1)} pts` : '—'}
                </div>
                <div className="text-xs text-amber-900/80">Positive = lower-order accuracy higher than higher-order</div>
              </div>
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-1 text-sm font-semibold text-gray-900">MoM growth by DOK</h3>
            <p className="mb-2 text-[11px] text-gray-500">Month-over-month % change in accuracy</p>
            <div className="h-72 min-w-0">
              {growthMerged.rows.length ? (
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
                    <Legend wrapperStyle={{ fontSize: 9 }} />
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
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">No growth series.</div>
              )}
            </div>
          </section>

          <section className="su-chart-card p-4">
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Custom DOK Comparison Builder</h3>
            <p className="mb-3 text-xs text-gray-500">Pick dimension and DOK levels to compare.</p>
            <div className="mb-4 flex flex-wrap gap-3">
              <div>
                <div className="mb-1 text-[11px] text-gray-500">Dimension</div>
                <select
                  className="rounded-md border border-gray-300 px-2 py-2 text-sm"
                  value={customDim}
                  onChange={(e) => setCustomDim(e.target.value as typeof customDim)}
                >
                  <option value="region">Region</option>
                  <option value="school">School</option>
                  <option value="grade">Grade</option>
                  <option value="subject">Subject</option>
                </select>
              </div>
              <div className="min-w-[220px]">
                <MultiSelect label="DOK levels (builder)" options={DOK_LEVEL_OPTIONS} selected={customDokPick} onChange={setCustomDokPick} />
              </div>
            </div>
            <div className="h-80 overflow-x-auto">
              {customBuilderRows.length ? (
                <div style={{ width: Math.max(600, customBuilderRows.length * 90), minWidth: '100%' }}>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={customBuilderRows as any[]} isAnimationActive={false}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="name" tick={{ fontSize: 9 }} angle={-18} textAnchor="end" height={56} />
                      <YAxis domain={[0, 100]} />
                      <Tooltip />
                      <Legend />
                      {(data.customBuilder?.dokLevels || []).map((d, i) => (
                        <Bar key={d.id} dataKey={`d${d.id}`} name={d.name} fill={COLORS[i % COLORS.length]} radius={[2, 2, 0, 0]} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-gray-500">Adjust filters for builder data.</div>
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
              <span className="font-semibold text-gray-700">Responses (DOK-tagged items):</span> {data.meta?.recordCount ?? 0}
            </p>
            <p className="mt-2 text-xs text-gray-500">
              <button type="button" className="text-indigo-600 hover:underline" onClick={() => navigate('/superintendent/students')}>
                Open student directory
              </button>{' '}
              for learner-level review; use filters above to align scope.
            </p>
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

export default SuperintendentDokAnalysisTab;
