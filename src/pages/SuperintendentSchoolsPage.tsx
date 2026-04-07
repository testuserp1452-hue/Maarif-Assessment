import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Download, FileSpreadsheet, Loader2, Search } from 'lucide-react';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { gradesAPI, regionsAPI, subjectsAPI } from '../services/api';

type SortKey = 'avg' | 'growth' | 'students';
type Option = { id: number; name: string };

/** Candle-style bar colors (cycle when more than five schools) */
const CANDLE_BAR_PALETTE = ['#2563eb', '#16a34a', '#ea580c', '#9333ea', '#dc2626'] as const;

const Y_TICK_MAX_CHARS = 26;

/** Match `.schools-pdf-root.schools-pdf-capture-active` width; fixed charts avoid html2canvas/Recharts legend glitches */
const PDF_SCHOOLS_ROOT_PX = 700;
const PDF_SCHOOLS_CARD_PAD_X = 32;
const PDF_SCHOOLS_CHART_W = PDF_SCHOOLS_ROOT_PX - PDF_SCHOOLS_CARD_PAD_X;
const PDF_SCHOOLS_BAR_H = 260;
const PDF_SCHOOLS_LINE_H = 300;
/** Keep title + chart + HTML legend under one printable page after html2pdf padding (avoid nPages>1 split). */
const PDF_SCHOOLS_SUBJECT_H = 252;

function truncateSchoolTick(label: string) {
  if (!label) return '';
  if (label.length <= Y_TICK_MAX_CHARS) return label;
  return `${label.slice(0, Y_TICK_MAX_CHARS - 1)}…`;
}

/** Rounded right edge for horizontal bars; skip drawing when share is ~0 (avoids Recharts gray/ghost bar) */
function StudentDistBarShape(props: any) {
  const { fill, x, y, width, height, payload } = props;
  const v = Number(payload?.pctShare);
  const w = Number(width);
  if (!Number.isFinite(v) || v <= 0 || !Number.isFinite(w) || w < 0.5) return null;
  const r = Math.min(10, Math.max(0, w / 2, height / 2));
  return <Rectangle x={x} y={y} width={w} height={height} fill={fill} radius={[0, r, r, 0]} />;
}

type OpenMultiFilter = 'region' | 'school' | 'grade' | null;

const MultiSelectFilter: React.FC<{
  dropdownKey: Exclude<OpenMultiFilter, null>;
  activeDropdown: OpenMultiFilter;
  setActiveDropdown: React.Dispatch<React.SetStateAction<OpenMultiFilter>>;
  label: string;
  options: Option[];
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
    if (selected.includes(id)) onChange(selected.filter((v) => v !== id));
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
        <span className="text-gray-500 mr-2">{label}</span>
        <span className="text-gray-800">{selected.length ? `${selected.length} selected` : 'All'}</span>
      </button>
      {/* pt-1 keeps pointer inside root while moving from button to panel (mt-1 gap was outside hit target). */}
      <div className={['absolute left-0 right-0 top-full z-20 pt-1', open ? '' : 'pointer-events-none'].join(' ')}>
        <div
          className={[
            'w-full rounded-lg border border-gray-300 bg-white p-2 shadow-lg max-h-56 overflow-auto',
            'origin-top transition-all duration-150 ease-out',
            open ? 'pointer-events-auto opacity-100 scale-100' : 'opacity-0 scale-95'
          ].join(' ')}
        >
          {options.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
              <input type="checkbox" checked={selected.includes(o.id)} onChange={() => toggle(o.id)} />
              <span>{o.name}</span>
            </label>
          ))}
          {!options.length && <div className="text-xs text-gray-500">No options</div>}
        </div>
      </div>
    </div>
  );
};

const SmallTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload || !payload.length) return null;
  return (
    <div style={{ background: '#fff', border: '1px solid #d8e3f0', borderRadius: 8, boxShadow: '0 6px 16px rgba(15,23,42,.12)', padding: '8px 10px', minWidth: 120 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#111827', marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {payload.map((p: any) => (
          <div key={p.dataKey} style={{ fontSize: 11, color: p.color }}>
            {p.name}: {Number(p.value || 0).toFixed(1)}
          </div>
        ))}
      </div>
    </div>
  );
};

/** HTML legend below chart — Recharts SVG legend mis-renders in html2pdf (oversized icons, overlapping labels). */
const PdfSchoolSeriesLegend: React.FC<{
  schools: { id: number; name: string }[];
  palette: string[];
  variant: 'line' | 'bar';
}> = ({ schools, palette, variant }) => (
  <div
    className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5 border-t border-gray-100 pt-2 text-[9px] leading-snug text-gray-800"
    style={{ maxWidth: PDF_SCHOOLS_CHART_W }}
  >
    {schools.map((s, idx) => (
      <span key={s.id} className="inline-flex max-w-[min(100%,16rem)] items-center gap-1.5">
        {variant === 'line' ? (
          <span className="inline-block h-0.5 w-3 shrink-0 rounded-sm" style={{ backgroundColor: palette[idx % palette.length] }} />
        ) : (
          <span className="h-2 w-2 shrink-0 rounded-[2px]" style={{ backgroundColor: palette[idx % palette.length] }} />
        )}
        <span className="min-w-0 break-words">{s.name}</span>
      </span>
    ))}
  </div>
);

const SuperintendentSchoolsPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openMultiFilter, setOpenMultiFilter] = useState<OpenMultiFilter>(null);

  const [regions, setRegions] = useState<any[]>([]);
  const [schools, setSchools] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [schoolBreakdown, setSchoolBreakdown] = useState<any[]>([]);
  const [trendBySchool, setTrendBySchool] = useState<Record<number, any[]>>({});

  const [filters, setFilters] = useState({
    regionIds: [] as number[],
    schoolIds: [] as number[],
    gradeIds: [] as number[],
    subjectId: '',
    assessmentId: '',
    startDate: '',
    endDate: ''
  });
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('avg');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [r, s, st, a, sp, g, sbj] = await Promise.all([
          regionsAPI.getMyRegion(),
          regionsAPI.getMyRegionSchools().catch(() => ({ schools: [] })),
          regionsAPI.getMyRegionStudents(1, 5000).catch(() => ({ students: [] })),
          regionsAPI.getMyRegionAssignments().catch(() => []),
          regionsAPI.getMyRegionSubjectPerformance().catch(() => ({ schoolBreakdown: [] })),
          gradesAPI.getActive().catch(() => []),
          subjectsAPI.getAll().catch(() => [])
        ]);
        setRegions(Array.isArray(r?.regions) ? r.regions : []);
        setSchools(Array.isArray(s?.schools) ? s.schools : []);
        setStudents(Array.isArray(st?.students) ? st.students : []);
        setAssignments(Array.isArray(a) ? a : []);
        setSchoolBreakdown(Array.isArray(sp?.schoolBreakdown) ? sp.schoolBreakdown : []);
        setGrades(Array.isArray(g) ? g : []);
        setSubjects(Array.isArray(sbj) ? sbj : []);
      } catch (e: any) {
        setError(e?.response?.data?.error || 'Failed to load schools dashboard');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const regionOptions = useMemo(() => regions.map((r) => ({ id: Number(r.id || r.region_id), name: r.name || r.region_name })), [regions]);
  const schoolOptions = useMemo(
    () =>
      schools
        .filter((s) => !filters.regionIds.length || filters.regionIds.includes(Number(s.region_id || s.regionId)))
        .map((s) => ({ id: Number(s.id), name: s.name || s.school_name || `School ${s.id}` })),
    [schools, filters.regionIds]
  );
  const gradeOptions = useMemo(() => grades.map((g) => ({ id: Number(g.id), name: g.display_name || g.name || `Grade ${g.id}` })), [grades]);

  const selectedSchoolIds = useMemo(() => {
    const byRegion = schools
      .filter((s) => !filters.regionIds.length || filters.regionIds.includes(Number(s.region_id || s.regionId)))
      .map((s) => Number(s.id));
    return (filters.schoolIds.length ? filters.schoolIds : byRegion).filter((id) => byRegion.includes(id));
  }, [schools, filters.regionIds, filters.schoolIds]);

  useEffect(() => {
    const loadSchoolTrends = async () => {
      const ids = selectedSchoolIds.slice(0, 8);
      if (!ids.length) {
        setTrendBySchool({});
        return;
      }
      const entries = await Promise.all(
        ids.map(async (schoolId) => {
          try {
            const res = await regionsAPI.getMyRegionSchoolReports(schoolId, {
              gradeId: filters.gradeIds[0] || undefined,
              subjectId: filters.subjectId ? Number(filters.subjectId) : undefined
            });
            return [schoolId, Array.isArray(res?.assessments) ? res.assessments : []] as const;
          } catch {
            return [schoolId, []] as const;
          }
        })
      );
      setTrendBySchool(Object.fromEntries(entries));
    };
    loadSchoolTrends();
  }, [selectedSchoolIds, filters.gradeIds, filters.subjectId]);

  const schoolMetrics = useMemo(() => {
    const selected = new Set(selectedSchoolIds);
    const schoolMap = new Map<number, any>();
    schools.forEach((s) => {
      const id = Number(s.id);
      if (!selected.has(id)) return;
      schoolMap.set(id, {
        id,
        name: s.name || s.school_name || `School ${id}`,
        region: s.region_name || s.regionName || '-',
        avg: Number(s.avg_score || 0),
        students: 0,
        growth: 0,
        completion: 0
      });
    });

    students.forEach((st) => {
      const sid = Number(st.school_id || st.schoolId);
      if (!schoolMap.has(sid)) return;
      if (filters.gradeIds.length && !filters.gradeIds.includes(Number(st.grade_id || st.gradeId))) return;
      schoolMap.get(sid).students += 1;
    });

    const perfRows = schoolBreakdown.filter((r) => {
      const sid = Number(r.school_id || r.schoolId);
      if (!schoolMap.has(sid)) return false;
      if (filters.subjectId && Number(r.subject_id || r.subjectId) !== Number(filters.subjectId)) return false;
      return true;
    });
    const avgBySchool = new Map<number, { sum: number; count: number }>();
    perfRows.forEach((r) => {
      const sid = Number(r.school_id || r.schoolId);
      const rit = Number(r.average_rit_score || r.avg_rit_score || 0);
      if (!avgBySchool.has(sid)) avgBySchool.set(sid, { sum: 0, count: 0 });
      const obj = avgBySchool.get(sid)!;
      obj.sum += rit;
      obj.count += 1;
    });
    avgBySchool.forEach((v, sid) => {
      const pct = v.count ? (v.sum / v.count / 300) * 100 : 0;
      schoolMap.get(sid).avg = Math.max(0, Math.min(100, pct));
    });

    const assignmentFiltered = assignments.filter((a) => {
      if (filters.assessmentId && Number(a.id) !== Number(filters.assessmentId)) return false;
      if (filters.subjectId && Number(a.subjectId || a.subject_id) !== Number(filters.subjectId)) return false;
      const date = new Date(a.createdAt || a.startDate || a.updatedAt || Date.now());
      if (filters.startDate && date < new Date(filters.startDate)) return false;
      if (filters.endDate && date > new Date(filters.endDate)) return false;
      return true;
    });
    assignmentFiltered.forEach((a) => {
      const assSchools = Array.isArray(a.schoolIds) ? a.schoolIds.map((x: any) => Number(x)) : [];
      const completed = Number(a.completedCount || 0);
      const assigned = Number(a.assignedCount || 0);
      assSchools.forEach((sid: number) => {
        if (!schoolMap.has(sid)) return;
        const item = schoolMap.get(sid);
        item.__assigned = (item.__assigned || 0) + assigned;
        item.__completed = (item.__completed || 0) + completed;
      });
    });
    schoolMap.forEach((item, sid) => {
      const tr = trendBySchool[sid] || [];
      if (tr.length >= 2) {
        const labels = tr
          .map((x: any) => ({
            label: x.assessmentPeriod && x.year ? `${x.assessmentPeriod} ${x.year}` : `${x.year || ''}`.trim() || 'N/A',
            value: Number(x.ritScore || 0)
          }))
          .filter((x) => x.value > 0);
        if (labels.length >= 2) {
          const first = labels[labels.length - 1].value;
          const last = labels[0].value;
          item.growth = first > 0 ? ((last - first) / first) * 100 : 0;
        }
      }
      item.completion = item.__assigned > 0 ? (item.__completed / item.__assigned) * 100 : 0;
    });

    return Array.from(schoolMap.values()).filter((s) => s.name.toLowerCase().includes(search.toLowerCase()));
  }, [schools, students, schoolBreakdown, assignments, selectedSchoolIds, filters, trendBySchool, search]);

  const kpis = useMemo(() => {
    const totalSchools = schoolMetrics.length;
    const totalStudents = schoolMetrics.reduce((a, b) => a + Number(b.students || 0), 0);
    const averageScore = totalSchools ? schoolMetrics.reduce((a, b) => a + Number(b.avg || 0), 0) / totalSchools : 0;
    const averageGrowth = totalSchools ? schoolMetrics.reduce((a, b) => a + Number(b.growth || 0), 0) / totalSchools : 0;
    const completionRate = totalSchools ? schoolMetrics.reduce((a, b) => a + Number(b.completion || 0), 0) / totalSchools : 0;
    return { totalSchools, totalStudents, averageScore, averageGrowth, completionRate };
  }, [schoolMetrics]);

  const schoolPerformance = useMemo(
    () => schoolMetrics.map((s) => ({ schoolId: s.id, school: s.name, avg: Number(s.avg || 0) })),
    [schoolMetrics]
  );

  const schoolGrowthTrend = useMemo(() => {
    const labels = new Set<string>();
    Object.values(trendBySchool).forEach((rows) => {
      (rows || []).forEach((r: any) => labels.add(`${r.assessmentPeriod || ''} ${r.year || ''}`.trim() || 'N/A'));
    });
    const ordered = Array.from(labels);
    const byLabel = new Map<string, any>();
    ordered.forEach((l) => {
      const row: any = { x: l };
      schoolMetrics.slice(0, 6).forEach((s) => (row[s.name] = 0));
      byLabel.set(l, row);
    });
    schoolMetrics.slice(0, 6).forEach((s) => {
      const rows = trendBySchool[s.id] || [];
      rows.forEach((r: any) => {
        const label = `${r.assessmentPeriod || ''} ${r.year || ''}`.trim() || 'N/A';
        const pct = Math.max(0, Math.min(100, (Number(r.ritScore || 0) / 300) * 100));
        if (byLabel.has(label)) byLabel.get(label)[s.name] = pct;
      });
    });
    return ordered.map((k) => byLabel.get(k));
  }, [trendBySchool, schoolMetrics]);

  const subjectBySchool = useMemo(() => {
    const selectedIds = new Set(schoolMetrics.slice(0, 6).map((s) => s.id));
    const rows = schoolBreakdown.filter((r) => selectedIds.has(Number(r.school_id || r.schoolId)));
    const subjectsSet = new Set<string>();
    rows.forEach((r) => subjectsSet.add(r.subject_name || r.subjectName || 'Subject'));
    const subjectsList = Array.from(subjectsSet);
    return subjectsList.map((subject) => {
      const row: any = { subject };
      schoolMetrics.slice(0, 6).forEach((s) => {
        const entries = rows.filter((r) => Number(r.school_id || r.schoolId) === s.id && (r.subject_name || r.subjectName || 'Subject') === subject);
        const avg = entries.length ? entries.reduce((a, b) => a + Number(b.average_rit_score || 0), 0) / entries.length : 0;
        row[s.name] = Math.max(0, Math.min(100, (avg / 300) * 100));
      });
      return row;
    });
  }, [schoolBreakdown, schoolMetrics]);

  /** One row per school, unique X labels (duplicate names disambiguated), pct = share of total students in view */
  const studentDistributionChartData = useMemo(() => {
    const rows = schoolMetrics
      .map((s) => ({
        id: s.id,
        name: String(s.name || `School ${s.id}`).trim() || `School ${s.id}`,
        students: Math.max(0, Math.floor(Number(s.students || 0)))
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    const nameCounts = new Map<string, number>();
    rows.forEach((r) => nameCounts.set(r.name, (nameCounts.get(r.name) || 0) + 1));

    const withLabels = rows.map((r) => {
      const dup = (nameCounts.get(r.name) || 0) > 1;
      const schoolLabel = dup ? `${r.name} (#${r.id})` : r.name;
      return { ...r, schoolLabel };
    });

    const totalStudents = withLabels.reduce((a, b) => a + b.students, 0);
    return withLabels.map((r) => {
      const raw = totalStudents > 0 ? (r.students / totalStudents) * 100 : 0;
      const pctShare = Math.min(100, Math.max(0, Math.round(raw * 10) / 10));
      return { ...r, pctShare: Number.isFinite(pctShare) ? pctShare : 0 };
    });
  }, [schoolMetrics]);

  const studentDistributionChartHeight = useMemo(
    () => Math.min(520, Math.max(280, studentDistributionChartData.length * 36 + 48)),
    [studentDistributionChartData]
  );

  const topSchools = useMemo(() => [...schoolMetrics].sort((a, b) => b.avg - a.avg).slice(0, 5), [schoolMetrics]);
  const lowSchools = useMemo(() => [...schoolMetrics].sort((a, b) => a.avg - b.avg).slice(0, 5), [schoolMetrics]);

  const sortedRows = useMemo(() => {
    const rows = [...schoolMetrics];
    const dir = sortDir === 'asc' ? 1 : -1;
    rows.sort((a, b) => (Number((a as any)[sortKey]) - Number((b as any)[sortKey])) * dir);
    return rows;
  }, [schoolMetrics, sortKey, sortDir]);

  const onSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const schoolsPdfRef = useRef<HTMLDivElement>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfMode, setPdfMode] = useState(false);

  const exportCsv = () => {
    if (!sortedRows.length) return;
    const cols = ['School Name', 'Region', 'Students', 'Average Score %', 'Growth %', 'Completion Rate %'];
    const rows = sortedRows.map((s) =>
      [s.name, s.region, s.students, s.avg.toFixed(1), s.growth.toFixed(1), s.completion.toFixed(1)].join(',')
    );
    const blob = new Blob([[cols.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `schools-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadSchoolsPdf = async () => {
    const el = schoolsPdfRef.current;
    if (!el || loading) return;
    setPdfExporting(true);
    try {
      flushSync(() => setPdfMode(true));
      await new Promise<void>((r) => setTimeout(r, 600));
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      await new Promise<void>((r) => setTimeout(r, 500));
      window.dispatchEvent(new Event('resize'));
      await new Promise<void>((r) => setTimeout(r, 400));
      const html2pdf = (await import('html2pdf.js')).default;
      const filename = `schools-analytics-${new Date().toISOString().slice(0, 10)}.pdf`;
      const captureW = Math.max(el.scrollWidth, PDF_SCHOOLS_ROOT_PX);
      await html2pdf()
        .set({
          margin: [8, 8, 8, 8],
          filename,
          pagebreak: {
            mode: ['css', 'legacy'],
            avoid: [
              '.schools-pdf-root .su-chart-card',
              '.schools-pdf-root .su-surface',
              '.schools-pdf-root .su-kpi',
              '.schools-pdf-root .pdf-schools-table-block',
              '.schools-pdf-root .pdf-schools-subject-section',
              '.schools-pdf-root .pdf-schools-subject-chart',
              '.schools-pdf-root .pdf-schools-subject-chart-inner'
            ]
          },
          image: { type: 'jpeg', quality: 0.92 },
          html2canvas: {
            scale: 2,
            useCORS: true,
            logging: false,
            scrollX: 0,
            scrollY: 0,
            backgroundColor: '#ffffff',
            windowWidth: captureW,
            windowHeight: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
            onclone: (doc: Document) => {
              doc.querySelectorAll('[data-pdf-hide]').forEach((node) => {
                (node as HTMLElement).style.setProperty('display', 'none', 'important');
              });
              const root = doc.querySelector('.schools-pdf-root');
              if (root) {
                const r = root as HTMLElement;
                r.style.width = `${PDF_SCHOOLS_ROOT_PX}px`;
                r.style.maxWidth = `${PDF_SCHOOLS_ROOT_PX}px`;
                r.style.minWidth = `${PDF_SCHOOLS_ROOT_PX}px`;
                r.classList.add('schools-pdf-capture-active');
              }
            }
          },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        } as Record<string, unknown>)
        .from(el)
        .save();
    } finally {
      setPdfMode(false);
      setPdfExporting(false);
    }
  };

  const colors = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#0ea5e9'];

  return (
    <SuperintendentLayout
      title="Schools"
      subtitle="Comparison-driven view across regions with performance, growth, and completion insights."
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={!sortedRows.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void downloadSchoolsPdf()}
            disabled={loading || pdfExporting}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {pdfExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {pdfExporting ? 'Preparing PDF…' : 'Download PDF'}
          </button>
        </div>
      }
    >
      <div
        ref={schoolsPdfRef}
        className={['schools-pdf-root w-full min-w-0 space-y-4', pdfMode ? 'schools-pdf-capture-active' : ''].filter(Boolean).join(' ')}
      >
        <div className="pdf-schools-kpi-row mb-3 grid gap-3 md:grid-cols-5">
          <div className="su-kpi p-4"><div className="su-kpi-label">Total Schools</div><div className="su-kpi-value">{kpis.totalSchools}</div></div>
          <div className="su-kpi p-4"><div className="su-kpi-label">Total Students</div><div className="su-kpi-value">{kpis.totalStudents}</div></div>
          <div className="su-kpi p-4"><div className="su-kpi-label">Average Score</div><div className="su-kpi-value">{kpis.averageScore.toFixed(1)}%</div></div>
          <div className="su-kpi p-4"><div className="su-kpi-label">Average Growth</div><div className="su-kpi-value">{kpis.averageGrowth.toFixed(1)}%</div></div>
          <div className="su-kpi p-4"><div className="su-kpi-label">Completion Rate</div><div className="su-kpi-value">{kpis.completionRate.toFixed(1)}%</div></div>
        </div>

        <div className="su-surface p-3 mb-3" data-pdf-hide>
        <div className="grid gap-2 md:grid-cols-3 xl:grid-cols-6">
          <MultiSelectFilter
            dropdownKey="region"
            activeDropdown={openMultiFilter}
            setActiveDropdown={setOpenMultiFilter}
            label="Region"
            options={regionOptions}
            selected={filters.regionIds}
            onChange={(ids) => setFilters((p) => ({ ...p, regionIds: ids, schoolIds: [] }))}
          />
          <MultiSelectFilter
            dropdownKey="school"
            activeDropdown={openMultiFilter}
            setActiveDropdown={setOpenMultiFilter}
            label="School"
            options={schoolOptions}
            selected={filters.schoolIds}
            onChange={(ids) => setFilters((p) => ({ ...p, schoolIds: ids }))}
          />
          <MultiSelectFilter
            dropdownKey="grade"
            activeDropdown={openMultiFilter}
            setActiveDropdown={setOpenMultiFilter}
            label="Grade"
            options={gradeOptions}
            selected={filters.gradeIds}
            onChange={(ids) => setFilters((p) => ({ ...p, gradeIds: ids }))}
          />
          <select
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
            value={filters.subjectId}
            onMouseDown={() => setOpenMultiFilter(null)}
            onFocus={() => setOpenMultiFilter(null)}
            onChange={(e) => setFilters((p) => ({ ...p, subjectId: e.target.value }))}
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
          </select>
          <select
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
            value={filters.assessmentId}
            onMouseDown={() => setOpenMultiFilter(null)}
            onFocus={() => setOpenMultiFilter(null)}
            onChange={(e) => setFilters((p) => ({ ...p, assessmentId: e.target.value }))}
          >
            <option value="">All Assessments</option>
            {assignments.map((a) => <option key={a.id} value={String(a.id)}>{a.name || `Assessment ${a.id}`}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-1">
            <input
              type="date"
              className="rounded-lg border border-gray-300 px-2 py-2 text-sm"
              value={filters.startDate}
              onMouseDown={() => setOpenMultiFilter(null)}
              onFocus={() => setOpenMultiFilter(null)}
              onChange={(e) => setFilters((p) => ({ ...p, startDate: e.target.value }))}
            />
            <input
              type="date"
              className="rounded-lg border border-gray-300 px-2 py-2 text-sm"
              value={filters.endDate}
              onMouseDown={() => setOpenMultiFilter(null)}
              onFocus={() => setOpenMultiFilter(null)}
              onChange={(e) => setFilters((p) => ({ ...p, endDate: e.target.value }))}
            />
          </div>
        </div>
      </div>

      <div className={['grid gap-3 mb-3', pdfMode ? 'grid-cols-1' : 'xl:grid-cols-4'].join(' ')}>
        <div className={['su-chart-card p-4', pdfMode ? '' : 'xl:col-span-2'].filter(Boolean).join(' ')}>
          <div className="text-sm font-semibold mb-2">School Performance Comparison</div>
          <div className={pdfMode ? 'min-w-0' : 'h-64 min-w-0'}>
            {pdfMode ? (
              <div style={{ width: PDF_SCHOOLS_CHART_W, height: PDF_SCHOOLS_BAR_H }}>
                <BarChart
                  width={PDF_SCHOOLS_CHART_W}
                  height={PDF_SCHOOLS_BAR_H}
                  data={schoolPerformance}
                  margin={{ top: 8, right: 12, left: 4, bottom: 68 }}
                  barCategoryGap="12%"
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="school"
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    interval={0}
                    angle={-28}
                    textAnchor="end"
                    height={70}
                  />
                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} width={36} />
                  <Tooltip content={<SmallTooltip />} />
                  <Bar dataKey="avg" isAnimationActive={false} onClick={(d: any) => navigate(`/superintendent/schools/${d.schoolId}`)}>
                    {schoolPerformance.map((entry, idx) => {
                      const max = Math.max(...schoolPerformance.map((r) => r.avg), 0);
                      const min = Math.min(...schoolPerformance.map((r) => r.avg), 0);
                      const fill = entry.avg === max ? '#16a34a' : entry.avg === min ? '#dc2626' : '#2563eb';
                      return <Cell key={`sc-${idx}`} fill={fill} />;
                    })}
                  </Bar>
                </BarChart>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <BarChart data={schoolPerformance}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="school" />
                  <YAxis />
                  <Tooltip content={<SmallTooltip />} />
                  <Bar dataKey="avg" onClick={(d: any) => navigate(`/superintendent/schools/${d.schoolId}`)}>
                    {schoolPerformance.map((entry, idx) => {
                      const max = Math.max(...schoolPerformance.map((r) => r.avg), 0);
                      const min = Math.min(...schoolPerformance.map((r) => r.avg), 0);
                      const fill = entry.avg === max ? '#16a34a' : entry.avg === min ? '#dc2626' : '#2563eb';
                      return <Cell key={`sc-${idx}`} fill={fill} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <div className={['su-chart-card p-4', pdfMode ? '' : 'xl:col-span-2'].filter(Boolean).join(' ')}>
          <div className="text-sm font-semibold mb-2">School Growth Trend</div>
          <div className={pdfMode ? 'min-w-0' : 'h-64 min-w-0'}>
            {pdfMode ? (
              <div>
                <div style={{ width: PDF_SCHOOLS_CHART_W, height: PDF_SCHOOLS_LINE_H }}>
                  <LineChart
                    width={PDF_SCHOOLS_CHART_W}
                    height={PDF_SCHOOLS_LINE_H}
                    data={schoolGrowthTrend}
                    margin={{ top: 12, right: 16, left: 44, bottom: 36 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="x" tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#64748b' }} width={40} domain={[0, 100]} />
                    <Tooltip content={<SmallTooltip />} />
                    {schoolMetrics.slice(0, 6).map((s, idx) => (
                      <Line
                        key={s.id}
                        type="monotone"
                        dataKey={s.name}
                        stroke={colors[idx % colors.length]}
                        strokeWidth={2}
                        dot={{ r: 2.5 }}
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </div>
                <PdfSchoolSeriesLegend schools={schoolMetrics.slice(0, 6)} palette={colors} variant="line" />
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <LineChart data={schoolGrowthTrend}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="x" />
                  <YAxis />
                  <Tooltip content={<SmallTooltip />} />
                  <Legend />
                  {schoolMetrics.slice(0, 6).map((s, idx) => (
                    <Line key={s.id} type="monotone" dataKey={s.name} stroke={colors[idx % colors.length]} strokeWidth={2} dot={{ r: 2.5 }} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 mb-3">
        {pdfMode && <div className="html2pdf__page-break" aria-hidden />}
        <div className="pdf-schools-subject-section min-w-0">
          <div className="su-chart-card pdf-schools-subject-chart p-4">
            <div className="pdf-schools-subject-chart-inner">
              <div className="text-sm font-semibold mb-2">Subject-wise Performance by School</div>
              <div className={pdfMode ? 'min-w-0' : 'h-64 min-w-0'}>
                {pdfMode ? (
                  <div>
                    <div style={{ width: PDF_SCHOOLS_CHART_W, height: PDF_SCHOOLS_SUBJECT_H }}>
                      <BarChart
                        width={PDF_SCHOOLS_CHART_W}
                        height={PDF_SCHOOLS_SUBJECT_H}
                        data={subjectBySchool}
                        margin={{ top: 8, right: 12, left: 8, bottom: 52 }}
                        barCategoryGap="18%"
                      >
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis
                          dataKey="subject"
                          tick={{ fontSize: 10, fill: '#64748b' }}
                          interval={0}
                          angle={-22}
                          textAnchor="end"
                          height={58}
                        />
                        <YAxis tick={{ fontSize: 10, fill: '#64748b' }} width={32} domain={[0, 100]} />
                        <Tooltip content={<SmallTooltip />} />
                        {schoolMetrics.slice(0, 6).map((s, idx) => (
                          <Bar key={s.id} dataKey={s.name} fill={colors[idx % colors.length]} isAnimationActive={false} />
                        ))}
                      </BarChart>
                    </div>
                    <PdfSchoolSeriesLegend schools={schoolMetrics.slice(0, 6)} palette={colors} variant="bar" />
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={256} minWidth={0}>
                    <BarChart data={subjectBySchool}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="subject" />
                      <YAxis />
                      <Tooltip content={<SmallTooltip />} />
                      <Legend />
                      {schoolMetrics.slice(0, 6).map((s, idx) => (
                        <Bar key={s.id} dataKey={s.name} fill={colors[idx % colors.length]} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="su-chart-card p-4">
          <div className="text-sm font-semibold mb-1">Student Distribution by School</div>
          <p className="text-[11px] text-gray-500 mb-3 leading-snug">
            Bar length = % of students in this view (tooltip shows full school name and headcount). All schools in the table are included.
          </p>
          <div className="min-w-0 w-full" style={{ height: studentDistributionChartHeight }}>
            {pdfMode ? (
              <div style={{ width: PDF_SCHOOLS_CHART_W, height: studentDistributionChartHeight }}>
                <BarChart
                  layout="vertical"
                  width={PDF_SCHOOLS_CHART_W}
                  height={studentDistributionChartHeight}
                  data={studentDistributionChartData}
                  margin={{ top: 4, right: 12, left: 8, bottom: 8 }}
                  barCategoryGap={10}
                  barGap={4}
                >
                  <CartesianGrid stroke="#cbd5e1" strokeOpacity={0.55} horizontal={false} vertical />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    ticks={[0, 25, 50, 75, 100]}
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    tickFormatter={(v) => `${v}%`}
                    axisLine={{ stroke: '#e2e8f0' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="schoolLabel"
                    width={160}
                    interval={0}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tick={{ fontSize: 10, fill: '#334155' }}
                    tickFormatter={truncateSchoolTick}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                    content={({ active, payload }: any) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload as { schoolLabel?: string; students?: number; pctShare?: number };
                      return (
                        <div className="max-w-xs rounded-lg border border-gray-200 bg-white px-3 py-2 text-[11px] shadow-md">
                          <div className="font-semibold text-gray-900 break-words">{p.schoolLabel}</div>
                          <div className="text-gray-700 mt-1">Students: {p.students ?? 0}</div>
                          <div className="text-gray-600">Share of cohort: {(p.pctShare ?? 0).toFixed(1)}%</div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="pctShare"
                    name="Share %"
                    maxBarSize={26}
                    isAnimationActive={false}
                    background={false}
                    shape={StudentDistBarShape}
                  >
                    {studentDistributionChartData.map((row, idx) => (
                      <Cell key={`sd-${row.id}`} fill={CANDLE_BAR_PALETTE[idx % CANDLE_BAR_PALETTE.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={studentDistributionChartHeight} minWidth={0}>
                <BarChart
                  layout="vertical"
                  data={studentDistributionChartData}
                  margin={{ top: 4, right: 16, left: 8, bottom: 8 }}
                  barCategoryGap={10}
                  barGap={4}
                >
                  <CartesianGrid stroke="#cbd5e1" strokeOpacity={0.55} horizontal={false} vertical />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    ticks={[0, 25, 50, 75, 100]}
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    tickFormatter={(v) => `${v}%`}
                    axisLine={{ stroke: '#e2e8f0' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="schoolLabel"
                    width={168}
                    interval={0}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    tickFormatter={truncateSchoolTick}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                    content={({ active, payload }: any) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload as { schoolLabel?: string; students?: number; pctShare?: number };
                      return (
                        <div className="max-w-xs rounded-lg border border-gray-200 bg-white px-3 py-2 text-[11px] shadow-md">
                          <div className="font-semibold text-gray-900 break-words">{p.schoolLabel}</div>
                          <div className="text-gray-700 mt-1">Students: {p.students ?? 0}</div>
                          <div className="text-gray-600">Share of cohort: {(p.pctShare ?? 0).toFixed(1)}%</div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="pctShare"
                    name="Share %"
                    maxBarSize={26}
                    isAnimationActive={false}
                    background={false}
                    shape={StudentDistBarShape}
                  >
                    {studentDistributionChartData.map((row, idx) => (
                      <Cell key={`sd-${row.id}`} fill={CANDLE_BAR_PALETTE[idx % CANDLE_BAR_PALETTE.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 mb-3">
        <div className="su-surface p-4">
          <div className="text-sm font-semibold mb-2">Top Performing Schools</div>
          <div className="space-y-2">
            {topSchools.map((s, idx) => (
              <div key={s.id} className="flex items-center justify-between text-sm">
                <span className="font-medium text-gray-800">Top {idx + 1} - {s.name}</span>
                <span className="text-emerald-600 font-semibold">{s.avg.toFixed(1)}%</span>
              </div>
            ))}
          </div>
        </div>
        <div className="su-surface p-4">
          <div className="text-sm font-semibold mb-2">Low Performing Schools</div>
          <div className="space-y-2">
            {lowSchools.map((s) => (
              <div key={s.id} className="flex items-center justify-between text-sm">
                <span className="font-medium text-gray-800">{s.name}</span>
                <span className="text-rose-600 font-semibold">{s.avg.toFixed(1)}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="su-surface p-4 pdf-schools-table-block">
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-semibold">Schools Detailed View</div>
          <div className="relative" data-pdf-hide>
            <Search className="h-3.5 w-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search schools..." className="pl-7 pr-2 py-1.5 text-xs border border-gray-300 rounded-md" />
          </div>
        </div>
        <div className="overflow-x-auto pdf-schools-table-scroll">
          <table className="su-table text-sm pdf-schools-table">
            <thead>
              <tr>
                <th className="px-3 py-2 text-left">School Name</th>
                <th className="px-3 py-2 text-left">Region</th>
                <th className="px-3 py-2 text-right cursor-pointer" onClick={() => onSort('students')}>Students</th>
                <th className="px-3 py-2 text-right cursor-pointer" onClick={() => onSort('avg')}>Average Score</th>
                <th className="px-3 py-2 text-right cursor-pointer" onClick={() => onSort('growth')}>Growth (%)</th>
                <th className="px-3 py-2 text-right">Completion Rate (%)</th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((s) => (
                <tr key={s.id} className="cursor-pointer" onClick={() => navigate(`/superintendent/schools/${s.id}`)}>
                  <td className="px-3 py-2">{s.name}</td>
                  <td className="px-3 py-2">{s.region}</td>
                  <td className="px-3 py-2 text-right">{s.students}</td>
                  <td className="px-3 py-2 text-right">{s.avg.toFixed(1)}%</td>
                  <td className={`px-3 py-2 text-right font-semibold ${s.growth >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{s.growth.toFixed(1)}%</td>
                  <td className="px-3 py-2 text-right">{s.completion.toFixed(1)}%</td>
                </tr>
              ))}
              {!sortedRows.length && (
                <tr><td colSpan={6} className="px-3 py-6 text-gray-500">No schools found for current filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      </div>

      {loading && <div className="mt-3 text-sm text-gray-500">Loading schools analytics...</div>}
      {error && <div className="mt-3 text-sm text-rose-600">{error}</div>}
    </SuperintendentLayout>
  );
};

export default SuperintendentSchoolsPage;
