import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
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
  PieChart,
  Pie,
  Cell,
  LabelList
} from 'recharts';
import {
  Download,
  FileSpreadsheet,
  Loader2,
  Search,
  TrendingUp,
  AlertTriangle,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { regionsAPI, gradesAPI, subjectsAPI } from '../services/api';

const COLORS = {
  primary: '#2563eb',
  emerald: '#10b981',
  amber: '#f59e0b',
  rose: '#f43f5e',
  violet: '#7c3aed',
  slate: '#64748b',
  grid: '#e2e8f0'
};

const PIE_COLORS = ['#10b981', '#3b82f6', '#f43f5e'];
const BAR_PALETTE = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'];
const REGION_LINE_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

type OverviewData = {
  kpis: {
    totalStudents: number;
    averageScore: number;
    averageGrowth: number;
    completionRate: number;
    activeAssessments: number;
  };
  performanceTrend: Array<{ label: string; avgScore: number }>;
  growthTrend: Array<{ label: string; avgScore: number }>;
  scoreDistribution: Array<{ bucket: string; count: number }>;
  subjectPerformance: Array<{ subject: string; avgScore: number }>;
  segmentation: { high: number; medium: number; low: number };
  topStudents: Array<{ studentId: number; name: string; school: string; region: string; score: number }>;
  lowStudents: Array<{ studentId: number; name: string; school: string; region: string; score: number }>;
  students: Array<{
    studentId: number;
    name: string;
    school: string;
    region: string;
    grade: string;
    averageScore: number;
    growth: number;
    completionRate: number;
  }>;
  pagination: { page: number; totalPages: number; total: number; limit: number };
};

type ActiveDropdown = 'regions' | 'schools' | 'grades' | 'subjects' | null;

type StudentTableRow = OverviewData['students'][number];

const STUDENTS_PDF_PAGE_LIMIT = 100;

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
        <span className="text-gray-500 mr-2">{label}</span>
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

const SuperintendentStudentsPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<OverviewData | null>(null);

  const [regions, setRegions] = useState<any[]>([]);
  const [schools, setSchools] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [regionIds, setRegionIds] = useState<number[]>([]);
  const [schoolIds, setSchoolIds] = useState<number[]>([]);
  const [gradeIds, setGradeIds] = useState<number[]>([]);
  const [subjectIds, setSubjectIds] = useState<number[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<'name' | 'score' | 'growth' | 'completion'>('score');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [trendCompare, setTrendCompare] = useState<'overall' | 'region'>('overall');
  const [regionTrendData, setRegionTrendData] = useState<any[]>([]);
  const [activeDropdown, setActiveDropdown] = useState<ActiveDropdown>(null);

  const studentsPdfRef = useRef<HTMLDivElement>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfMode, setPdfMode] = useState(false);
  const [pdfExportTableRows, setPdfExportTableRows] = useState<StudentTableRow[] | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 320);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const loadOpts = async () => {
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
    loadOpts();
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

  const selectedSubjectId = subjectIds.length ? subjectIds[0] : undefined;

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await regionsAPI.getMyRegionStudentsOverview({
        regionIds: regionIds.length ? regionIds : undefined,
        schoolIds: schoolIds.length ? schoolIds : undefined,
        gradeIds: gradeIds.length ? gradeIds : undefined,
        subjectId: selectedSubjectId,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page,
        limit: 25,
        sortKey,
        sortDir,
        search: debouncedSearch || undefined
      });
      setData(res as OverviewData);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load students overview.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [regionIds, schoolIds, gradeIds, selectedSubjectId, startDate, endDate, page, sortKey, sortDir, debouncedSearch]);

  const fetchAllStudentsForPdf = useCallback(async (): Promise<StudentTableRow[]> => {
    const total = data?.pagination.total ?? 0;
    if (total <= 0) return [];
    const limit = STUDENTS_PDF_PAGE_LIMIT;
    const totalPages = Math.ceil(total / limit);
    const all: StudentTableRow[] = [];
    for (let p = 1; p <= totalPages; p++) {
      const res = (await regionsAPI.getMyRegionStudentsOverview({
        regionIds: regionIds.length ? regionIds : undefined,
        schoolIds: schoolIds.length ? schoolIds : undefined,
        gradeIds: gradeIds.length ? gradeIds : undefined,
        subjectId: selectedSubjectId,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page: p,
        limit,
        sortKey,
        sortDir,
        search: debouncedSearch || undefined
      })) as OverviewData;
      all.push(...(res.students ?? []));
    }
    return all;
  }, [
    data?.pagination.total,
    regionIds,
    schoolIds,
    gradeIds,
    selectedSubjectId,
    startDate,
    endDate,
    sortKey,
    sortDir,
    debouncedSearch
  ]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    setPage(1);
  }, [regionIds, schoolIds, gradeIds, subjectIds, startDate, endDate, debouncedSearch]);

  useEffect(() => {
    let alive = true;
    const loadRegionTrend = async () => {
      if (trendCompare !== 'region') {
        setRegionTrendData([]);
        return;
      }
      try {
        const g = await regionsAPI.getMyRegionGrowthData({
          schoolIds: schoolIds.length ? schoolIds : undefined,
          subjectId: selectedSubjectId
        });
        if (!alive) return;
        const series = Array.isArray(g?.perRegionSeries) ? g.perRegionSeries : [];
        const labels = new Set<string>();
        series.forEach((row: any) => labels.add(row.label || `${row.assessmentPeriod || ''} ${row.year || ''}`.trim()));
        const ordered = Array.from(labels);
        const regionNames: string[] = [...new Set<string>(series.map((r: any) => String(r.regionName || '')).filter(Boolean))];
        const byLabel: Record<string, any> = {};
        ordered.forEach((lb) => {
          const row: any = { x: lb };
          regionNames.forEach((n) => (row[n] = 0));
          byLabel[lb] = row;
        });
        series.forEach((row: any) => {
          const lb = row.label || `${row.assessmentPeriod || ''} ${row.year || ''}`.trim();
          if (!byLabel[lb]) byLabel[lb] = { x: lb };
          const regionKey = String(row.regionName || '');
          if (regionKey) byLabel[lb][regionKey] = Number(row.averageScorePct || 0);
        });
        setRegionTrendData(ordered.map((k) => byLabel[k]));
      } catch {
        if (alive) setRegionTrendData([]);
      }
    };
    loadRegionTrend();
    return () => {
      alive = false;
    };
  }, [trendCompare, schoolIds, selectedSubjectId]);

  const weakestSubject = useMemo(() => {
    const sp = data?.subjectPerformance || [];
    if (!sp.length) return null;
    return [...sp].sort((a, b) => a.avgScore - b.avgScore)[0];
  }, [data]);

  const pieData = useMemo(() => {
    const s = data?.segmentation;
    if (!s) return [];
    return [
      { name: 'High (80–100)', value: s.high },
      { name: 'Average (50–80)', value: s.medium },
      { name: 'Low (<50)', value: s.low }
    ].filter((x) => x.value > 0);
  }, [data]);

  const studentsTableRows = useMemo(() => {
    if (pdfMode && pdfExportTableRows != null) return pdfExportTableRows;
    return data?.students ?? [];
  }, [pdfMode, pdfExportTableRows, data?.students]);

  const exportCsv = () => {
    if (!data?.students?.length) return;
    const cols = ['Student Name', 'School', 'Region', 'Grade', 'Average Score', 'Growth %', 'Completion %'];
    const rows = data.students.map((r) =>
      [r.name, r.school, r.region, r.grade, r.averageScore.toFixed(1), r.growth.toFixed(1), r.completionRate.toFixed(1)].join(',')
    );
    const blob = new Blob([[cols.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `students-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadStudentsPdf = async () => {
    const el = studentsPdfRef.current;
    if (!data || !el) return;
    setPdfExporting(true);
    try {
      const allRows = await fetchAllStudentsForPdf();
      flushSync(() => {
        setPdfExportTableRows(allRows);
        setPdfMode(true);
      });
      await new Promise<void>((r) => setTimeout(r, 600));
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      await new Promise<void>((r) => setTimeout(r, 500));
      window.dispatchEvent(new Event('resize'));
      await new Promise<void>((r) => setTimeout(r, 400));
      const html2pdf = (await import('html2pdf.js')).default;
      const filename = `students-analytics-${new Date().toISOString().slice(0, 10)}.pdf`;
      const captureW = Math.max(el.scrollWidth, 780);
      await html2pdf()
        .set({
          margin: [8, 8, 8, 8],
          filename,
          pagebreak: {
            mode: ['css', 'legacy'],
            avoid: [
              '.students-pdf-root .su-chart-card',
              '.students-pdf-root .su-surface',
              '.students-pdf-root .su-kpi',
              '.students-pdf-root .pdf-all-students-block'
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
              const root = doc.querySelector('.students-pdf-root');
              if (root) {
                const r = root as HTMLElement;
                r.style.width = '780px';
                r.style.maxWidth = '780px';
                r.style.minWidth = '780px';
                r.classList.add('students-pdf-capture-active');
              }
            }
          },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        } as Record<string, unknown>)
        .from(el)
        .save();
    } finally {
      setPdfMode(false);
      setPdfExportTableRows(null);
      setPdfExporting(false);
    }
  };

  const onSort = (key: typeof sortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const kpiCard = (label: string, value: string | number, hint?: string) => (
    <div className="su-kpi p-4">
      <div className="su-kpi-label">{label}</div>
      <div className="su-kpi-value">{value}</div>
      {hint && <div className="mt-1 text-xs text-gray-500">{hint}</div>}
    </div>
  );

  return (
    <SuperintendentLayout
      title="Students"
      subtitle="Analyze and compare student performance across your regions with live data."
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void downloadStudentsPdf()}
            disabled={!data || pdfExporting}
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

      
      {/* Global filters */}
      <div className="su-surface mb-4 p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Filters</div>
        <div className="filters-container grid gap-3 md:grid-cols-2 xl:grid-cols-4">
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
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1 text-[11px] text-gray-500">From</div>
              <input type="date" className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <div className="mb-1 text-[11px] text-gray-500">To</div>
              <input type="date" className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
        </div>
      </div>

      {loading && !data && <div className="text-sm text-gray-500">Loading analytics…</div>}
      {error && <div className="mb-4 text-sm text-rose-600">{error}</div>}

      {data && (
        <div
          ref={studentsPdfRef}
          className={['students-pdf-root w-full min-w-0 space-y-4', pdfMode ? 'students-pdf-capture-active' : ''].filter(Boolean).join(' ')}
        >
          {/* KPIs */}
          <div className="pdf-students-kpi-row mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {kpiCard('Total Students', data.kpis.totalStudents)}
            {kpiCard('Average Score', `${data.kpis.averageScore.toFixed(1)}%`)}
            {kpiCard('Average Growth', `${data.kpis.averageGrowth.toFixed(1)}%`, 'RIT spread–based estimate')}
            {kpiCard('Completion Rate', `${data.kpis.completionRate.toFixed(1)}%`, 'Assignments in scope')}
            {kpiCard('Active Assessments', data.kpis.activeAssessments, 'Distinct assignments with students')}
          </div>

          <div className="space-y-4">
              <div className="su-chart-card p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-gray-900">Student Performance Trend</div>
                  <div className="flex items-center gap-2 text-xs" data-pdf-hide>
                    <span className="text-gray-500">View:</span>
                    <button
                      type="button"
                      className={`rounded-md px-2 py-1 ${trendCompare === 'overall' ? 'bg-indigo-100 text-indigo-800' : 'text-gray-600'}`}
                      onClick={() => setTrendCompare('overall')}
                    >
                      Overall
                    </button>
                    <button
                      type="button"
                      className={`rounded-md px-2 py-1 ${trendCompare === 'region' ? 'bg-indigo-100 text-indigo-800' : 'text-gray-600'}`}
                      onClick={() => setTrendCompare('region')}
                    >
                      By region
                    </button>
                  </div>
                </div>
                <div className="h-72 min-w-0">
                  <ResponsiveContainer width="100%" height={288} minWidth={0}>
                    {trendCompare === 'overall' ? (
                      <LineChart data={data.performanceTrend}>
                        <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v) => [`${Number(v || 0).toFixed(1)}%`, 'Avg score']} />
                        <Line type="monotone" dataKey="avgScore" name="Avg score" stroke={COLORS.primary} strokeWidth={2} dot={{ r: 3 }} />
                      </LineChart>
                    ) : (
                      <LineChart data={regionTrendData}>
                        <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" />
                        <XAxis dataKey="x" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        {regionTrendData[0] &&
                          Object.keys(regionTrendData[0])
                            .filter((k) => k !== 'x')
                            .map((k, idx) => (
                              <Line key={k} type="monotone" dataKey={k} name={k} stroke={REGION_LINE_COLORS[idx % REGION_LINE_COLORS.length]} strokeWidth={2} dot={{ r: 2 }} />
                            ))}
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="pdf-students-chart-pair grid gap-4 md:grid-cols-2">
                <div className="su-chart-card p-4">
                  <div className="mb-2 text-sm font-semibold text-gray-900">Score Distribution</div>
                  <div className="h-64 min-w-0">
                    <ResponsiveContainer width="100%" height={256} minWidth={0}>
                      <BarChart data={data.scoreDistribution}>
                        <CartesianGrid stroke={COLORS.grid} vertical={false} />
                        <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill={COLORS.primary} radius={[6, 6, 0, 0]}>
                          <LabelList dataKey="count" position="top" fontSize={11} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="su-chart-card p-4">
                  <div className="mb-2 text-sm font-semibold text-gray-900">Performance Segmentation</div>
                  <div className="h-64 min-w-0">
                    <ResponsiveContainer width="100%" height={256} minWidth={0}>
                      <PieChart>
                        <Tooltip />
                        <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2}>
                          {pieData.map((_, i) => (
                            <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="pdf-students-chart-pair grid gap-4 md:grid-cols-2">
                <div className="su-chart-card p-4">
                  <div className="mb-2 text-sm font-semibold text-gray-900">Subject-wise Student Performance</div>
                  <div className="h-64 min-w-0">
                    <ResponsiveContainer width="100%" height={256} minWidth={0}>
                      <BarChart data={data.subjectPerformance} margin={{ top: 8, right: 8, left: 0, bottom: 40 }}>
                        <CartesianGrid stroke={COLORS.grid} vertical={false} />
                        <XAxis dataKey="subject" angle={-20} textAnchor="end" height={56} tick={{ fontSize: 10 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v) => [`${Number(v || 0).toFixed(1)}%`, 'Avg']} />
                        <Bar dataKey="avgScore" radius={[6, 6, 0, 0]} maxBarSize={40}>
                          {data.subjectPerformance.map((entry, idx) => (
                            <Cell key={entry.subject} fill={weakestSubject?.subject === entry.subject ? COLORS.rose : BAR_PALETTE[idx % BAR_PALETTE.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  {weakestSubject && (
                    <p className="mt-2 text-xs text-rose-600">
                      Lowest: {weakestSubject.subject} ({weakestSubject.avgScore.toFixed(1)}%)
                    </p>
                  )}
                </div>

                <div className="su-chart-card p-4">
                  <div className="mb-2 text-sm font-semibold text-gray-900">Student Growth Analysis</div>
                  <div className="h-64 min-w-0">
                    <ResponsiveContainer width="100%" height={256} minWidth={0}>
                      <LineChart data={data.growthTrend}>
                        <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v) => [`${Number(v || 0).toFixed(1)}%`, '']} />
                        <Line type="monotone" dataKey="avgScore" name="Trend" stroke={COLORS.emerald} strokeWidth={2} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Top / Low */}
              <div className="pdf-students-chart-pair grid gap-4 md:grid-cols-2">
                <div className="su-surface p-4">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
                    <TrendingUp className="h-4 w-4 text-emerald-600" />
                    Top performing students
                  </div>
                  <ul className="space-y-2">
                    {data.topStudents.map((s, i) => (
                      <li key={s.studentId}>
                        <button
                          type="button"
                          onClick={() => navigate(`/superintendent/students/${s.studentId}`)}
                          className="flex w-full items-center justify-between rounded-lg border border-transparent px-2 py-1.5 text-left text-sm hover:border-gray-200 hover:bg-gray-50"
                        >
                          <span>
                            <span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-100 text-[10px] font-bold text-amber-800">
                              {i + 1}
                            </span>
                            {s.name}
                            <span className="block text-xs text-gray-500">{s.school} · {s.region}</span>
                          </span>
                          <span className="font-semibold text-emerald-700">{s.score.toFixed(1)}%</span>
                        </button>
                      </li>
                    ))}
                    {!data.topStudents.length && <li className="text-sm text-gray-500">No data.</li>}
                  </ul>
                </div>
                <div className="su-surface p-4">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
                    <AlertTriangle className="h-4 w-4 text-rose-600" />
                    Low performing students
                  </div>
                  <ul className="space-y-2">
                    {data.lowStudents.map((s) => (
                      <li key={s.studentId}>
                        <button
                          type="button"
                          onClick={() => navigate(`/superintendent/students/${s.studentId}`)}
                          className="flex w-full items-center justify-between rounded-lg border border-transparent px-2 py-1.5 text-left text-sm hover:border-gray-200 hover:bg-rose-50"
                        >
                          <span>
                            {s.name}
                            <span className="block text-xs text-gray-500">{s.school} · {s.region}</span>
                          </span>
                          <span className="font-semibold text-rose-600">{s.score.toFixed(1)}%</span>
                        </button>
                      </li>
                    ))}
                    {!data.lowStudents.length && <li className="text-sm text-gray-500">No data.</li>}
                  </ul>
                </div>
              </div>

              {/* Table */}
              <div className="pdf-all-students-block su-surface overflow-hidden p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-gray-900">All students</div>
                  <div className="relative" data-pdf-hide>
                    <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name…"
                      className="w-56 rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm"
                    />
                  </div>
                </div>
                <div className="pdf-students-table-scroll overflow-x-auto">
                  <table className="pdf-students-table w-full min-w-[800px] text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold uppercase text-gray-600">
                        <th className="cursor-pointer px-3 py-2" onClick={() => onSort('name')}>
                          Student {sortKey === 'name' && (sortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th className="px-3 py-2">School</th>
                        <th className="px-3 py-2">Region</th>
                        <th className="px-3 py-2">Grade</th>
                        <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('score')}>
                          Avg score {sortKey === 'score' && (sortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('growth')}>
                          Growth % {sortKey === 'growth' && (sortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('completion')}>
                          Completion {sortKey === 'completion' && (sortDir === 'asc' ? '↑' : '↓')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {studentsTableRows.map((r) => (
                        <tr
                          key={r.studentId}
                          className="cursor-pointer border-b border-gray-100 hover:bg-indigo-50/40"
                          onClick={() => navigate(`/superintendent/students/${r.studentId}`)}
                        >
                          <td className="px-3 py-2 font-medium text-gray-900">{r.name}</td>
                          <td className="px-3 py-2 text-gray-700">{r.school}</td>
                          <td className="px-3 py-2 text-gray-700">{r.region}</td>
                          <td className="px-3 py-2 text-gray-700">{r.grade}</td>
                          <td className="px-3 py-2 text-right">{r.averageScore.toFixed(1)}%</td>
                          <td className="px-3 py-2 text-right">{r.growth.toFixed(1)}%</td>
                          <td className="px-3 py-2 text-right">{r.completionRate.toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-gray-600">
                  <span>
                    {pdfMode && pdfExportTableRows != null ? (
                      <>
                        {pdfExportTableRows.length} student{pdfExportTableRows.length === 1 ? '' : 's'} (all) · {data.pagination.total} total
                      </>
                    ) : (
                      <>
                        Page {data.pagination.page} of {data.pagination.totalPages} · {data.pagination.total} students
                      </>
                    )}
                  </span>
                  <div className="flex gap-2" data-pdf-hide>
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={page >= data.pagination.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 disabled:opacity-40"
                    >
                      Next <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
          </div>
        </div>
      )}
    </SuperintendentLayout>
  );
};

export default SuperintendentStudentsPage;
