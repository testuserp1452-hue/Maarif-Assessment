import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  FileSpreadsheet,
  Loader2,
  Search,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import SuperintendentLayout from '../components/SuperintendentLayout';
import { regionsAPI, gradesAPI, subjectsAPI } from '../services/api';
import type { DashboardData } from './SuperintendentAssessmentsPage.types';

const SuperintendentAssessmentsChartsBlock = lazy(() => import('./SuperintendentAssessmentsChartsBlock'));

/** Match `.assessments-pdf-root.assessments-pdf-capture-active` width for html2canvas/Recharts (~A4 printable width at 96dpi). */
const PDF_ASSESSMENTS_ROOT_PX = 794;
/** Horizontal padding inside chart cards (p-4 × 2) for fixed-width PDF charts. */
const PDF_ASSESSMENTS_CHART_INSET = 32;

/** Single open filter at a time; click to toggle, outside click / leaving the control closes (aligned with Teachers filters). */
type AssessmentsFilterDropdownKey =
  | 'regions'
  | 'schools'
  | 'grades'
  | 'subject'
  | 'assignment'
  | 'status';

const MultiSelect: React.FC<{
  label: string;
  options: { id: number; name: string }[];
  selected: number[];
  onChange: (ids: number[]) => void;
  dropdownId: AssessmentsFilterDropdownKey;
  activeDropdown: AssessmentsFilterDropdownKey | null;
  setActiveDropdown: (key: AssessmentsFilterDropdownKey | null) => void;
}> = ({ label, options, selected, onChange, dropdownId, activeDropdown, setActiveDropdown }) => {
  const open = activeDropdown === dropdownId;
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
        onClick={() => setActiveDropdown(activeDropdown === dropdownId ? null : dropdownId)}
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="mr-2 text-gray-500">{label}</span>
        <span className="text-gray-900">{selected.length ? `${selected.length} selected` : 'All'}</span>
      </button>
      <div
        className={['absolute left-0 right-0 top-full z-40 pt-1', open ? '' : 'pointer-events-none'].join(' ')}
      >
        <div
          className={[
            'max-h-52 w-full origin-top overflow-auto rounded-lg border border-gray-200 bg-white p-2 shadow-lg',
            'transition-all duration-150 ease-out',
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

const SingleSelectDropdown: React.FC<{
  label: string;
  options: { value: string; name: string }[];
  value: string;
  onChange: (value: string) => void;
  dropdownId: AssessmentsFilterDropdownKey;
  activeDropdown: AssessmentsFilterDropdownKey | null;
  setActiveDropdown: (key: AssessmentsFilterDropdownKey | null) => void;
}> = ({ label, options, value, onChange, dropdownId, activeDropdown, setActiveDropdown }) => {
  const open = activeDropdown === dropdownId;
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = value ? options.find((o) => o.value === value) : undefined;

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e: MouseEvent) => {
      const el = rootRef.current;
      if (el && !el.contains(e.target as Node)) setActiveDropdown(null);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [open, setActiveDropdown]);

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
        onClick={() => setActiveDropdown(activeDropdown === dropdownId ? null : dropdownId)}
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-left text-sm"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="mr-2 text-gray-500">{label}</span>
        <span className="text-gray-900">{selected ? selected.name : 'All'}</span>
      </button>
      <div
        className={['absolute left-0 right-0 top-full z-40 pt-1', open ? '' : 'pointer-events-none'].join(' ')}
      >
        <div
          className={[
            'max-h-52 w-full overflow-auto rounded-lg border border-gray-200 bg-white p-2 shadow-lg',
            'transition-all duration-150 ease-out',
            open ? 'pointer-events-auto scale-100 opacity-100' : 'scale-95 opacity-0'
          ].join(' ')}
        >
          <button
            type="button"
            className="w-full rounded px-2 py-1.5 text-left text-sm text-gray-900 hover:bg-gray-50"
            onClick={() => {
              onChange('');
              setActiveDropdown(null);
            }}
          >
            All
          </button>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              className={`w-full rounded px-2 py-1.5 text-left text-sm hover:bg-gray-50 ${
                value === o.value ? 'bg-indigo-50 font-medium text-gray-900' : 'text-gray-900'
              }`}
              onClick={() => {
                onChange(o.value);
                setActiveDropdown(null);
              }}
            >
              {o.name}
            </button>
          ))}
          {!options.length && <div className="text-xs text-gray-500">No options</div>}
        </div>
      </div>
    </div>
  );
};

const AssessmentsDashboardSkeleton: React.FC = () => (
  <div className="space-y-4" aria-busy="true" aria-label="Loading assessments">
    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="su-kpi h-[5.25rem] animate-pulse rounded-lg bg-gray-100" />
      ))}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="h-72 animate-pulse rounded-xl border border-gray-100 bg-gray-50" />
      <div className="h-72 animate-pulse rounded-xl border border-gray-100 bg-gray-50" />
    </div>
    <div className="h-40 animate-pulse rounded-xl border border-gray-100 bg-gray-50 lg:max-w-xl" />
    <div className="overflow-hidden rounded-xl border border-gray-200">
      <div className="h-10 animate-pulse bg-gray-100" />
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="h-12 animate-pulse border-t border-gray-100 bg-white" />
      ))}
    </div>
  </div>
);

const ChartsBlockFallback: React.FC = () => (
  <div className="grid gap-4 lg:grid-cols-2">
    <div className="h-72 animate-pulse rounded-xl border border-gray-100 bg-gray-50" />
    <div className="h-72 animate-pulse rounded-xl border border-gray-100 bg-gray-50" />
    <div className="h-64 animate-pulse rounded-xl border border-gray-100 bg-gray-50 lg:col-span-2" />
    <div className="h-40 animate-pulse rounded-xl border border-gray-100 bg-gray-50 md:col-span-2" />
  </div>
);

const SuperintendentAssessmentsPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);

  const [regions, setRegions] = useState<any[]>([]);
  const [schools, setSchools] = useState<any[]>([]);
  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [assignmentOptions, setAssignmentOptions] = useState<{ id: number; name: string }[]>([]);

  const [regionIds, setRegionIds] = useState<number[]>([]);
  const [schoolIds, setSchoolIds] = useState<number[]>([]);
  const [gradeIds, setGradeIds] = useState<number[]>([]);
  const [subjectId, setSubjectId] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [assignmentStatus, setAssignmentStatus] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [sortKey, setSortKey] = useState<'name' | 'score' | 'completion' | 'participation' | 'students'>('score');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [activeDropdown, setActiveDropdown] = useState<AssessmentsFilterDropdownKey | null>(null);

  const assessmentsPdfRef = useRef<HTMLDivElement>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfMode, setPdfMode] = useState(false);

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

  useEffect(() => {
    let cancelled = false;
    const loadAssignments = async () => {
      try {
        const assigns = await regionsAPI.getMyRegionAssignments();
        if (cancelled) return;
        const list = Array.isArray(assigns) ? assigns : [];
        setAssignmentOptions(
          list.map((a: any) => ({
            id: Number(a.id),
            name: String(a.name || `Assignment ${a.id}`)
          }))
        );
      } catch {
        /* ignore */
      }
    };
    const t = window.setTimeout(loadAssignments, 0);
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

  const subjectFilterOptions = useMemo(
    () =>
      subjects.map((s: any) => ({
        value: String(s.id),
        name: s.name || `Subject ${s.id}`
      })),
    [subjects]
  );

  const assignmentFilterOptions = useMemo(
    () => assignmentOptions.map((a) => ({ value: String(a.id), name: a.name })),
    [assignmentOptions]
  );

  const statusFilterOptions = useMemo(
    () => [
      { value: 'not_started', name: 'Not started' },
      { value: 'in_progress', name: 'In progress' },
      { value: 'completed', name: 'Completed' }
    ],
    []
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await regionsAPI.getMyRegionAssessmentsDashboard({
        regionIds: regionIds.length ? regionIds : undefined,
        schoolIds: schoolIds.length ? schoolIds : undefined,
        gradeIds: gradeIds.length ? gradeIds : undefined,
        subjectId: subjectId ? Number(subjectId) : undefined,
        assignmentId: assignmentId ? Number(assignmentId) : undefined,
        assignmentStatus: assignmentStatus || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page,
        limit: pageSize,
        sortKey,
        sortDir,
        search: debouncedSearch || undefined
      });
      setData(res as DashboardData);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load assessments dashboard.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [
    regionIds,
    schoolIds,
    gradeIds,
    subjectId,
    assignmentId,
    assignmentStatus,
    startDate,
    endDate,
    page,
    sortKey,
    sortDir,
    debouncedSearch,
    pageSize
  ]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    setPage(1);
  }, [
    regionIds,
    schoolIds,
    gradeIds,
    subjectId,
    assignmentId,
    assignmentStatus,
    startDate,
    endDate,
    debouncedSearch,
    pageSize
  ]);

  const openAssessment = useCallback(
    (id: number) => {
      navigate(`/superintendent/assessments/${id}`);
    },
    [navigate]
  );

  const exportCsv = () => {
    const rows = data?.tableRows || [];
    if (!rows.length) return;
    const header = [
      'Name',
      'Region',
      'School',
      'Assigned',
      'Completed',
      'Avg score %',
      'Completion %',
      'Participation %',
      'Status'
    ];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          `"${String(r.name).replace(/"/g, '""')}"`,
          `"${String(r.region).replace(/"/g, '""')}"`,
          `"${String(r.school).replace(/"/g, '""')}"`,
          r.assigned,
          r.completed,
          r.avgScorePct ?? '',
          r.completionPct,
          r.participationPct,
          r.status
        ].join(',')
      )
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `assessments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadAssessmentsPdf = async () => {
    const el = assessmentsPdfRef.current;
    if (!el || !data || loading) return;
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
      const filename = `assessments-analytics-${new Date().toISOString().slice(0, 10)}.pdf`;
      const captureW = Math.max(el.scrollWidth, PDF_ASSESSMENTS_ROOT_PX);
      await html2pdf()
        .set({
          margin: [8, 8, 8, 8],
          filename,
          pagebreak: {
            mode: ['css', 'legacy'],
            avoid: [
              '.assessments-pdf-root .su-chart-card',
              '.assessments-pdf-root .su-surface',
              '.assessments-pdf-root .su-kpi',
              '.assessments-pdf-root .pdf-assessments-table-block'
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
              const root = doc.querySelector('.assessments-pdf-root');
              if (root) {
                const r = root as HTMLElement;
                r.style.width = `${PDF_ASSESSMENTS_ROOT_PX}px`;
                r.style.maxWidth = `${PDF_ASSESSMENTS_ROOT_PX}px`;
                r.style.minWidth = `${PDF_ASSESSMENTS_ROOT_PX}px`;
                r.classList.add('assessments-pdf-capture-active');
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

  const kpiCard = (label: string, value: string | number, hint?: string) => (
    <div className="su-kpi p-4">
      <div className="su-kpi-label">{label}</div>
      <div className="su-kpi-value">{value}</div>
      {hint && <div className="mt-1 text-xs text-gray-500">{hint}</div>}
    </div>
  );

  const onSort = (key: typeof sortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const renderPaginationBar = (pg: DashboardData['pagination']) => {
    const total = pg.total;
    const lim = pg.limit || pageSize;
    const start = total === 0 ? 0 : (pg.page - 1) * lim + 1;
    const end = total === 0 ? 0 : Math.min(pg.page * lim, total);
    const canPrev = pg.page > 1;
    const canNext = pg.page < pg.totalPages;
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-700 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-gray-600">
          {total === 0 ? (
            'No assessments to show'
          ) : (
            <>
              Showing <span className="font-medium text-gray-900">{start}</span>–
              <span className="font-medium text-gray-900">{end}</span> of{' '}
              <span className="font-medium text-gray-900">{total}</span>
              {' · '}
              Page <span className="font-medium text-gray-900">{pg.page}</span> of{' '}
              <span className="font-medium text-gray-900">{pg.totalPages}</span>
            </>
          )}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canPrev}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-800 shadow-sm hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" /> Previous
          </button>
          <button
            type="button"
            disabled={!canNext}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-800 shadow-sm hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  const actions = (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={exportCsv}
        disabled={!data?.tableRows?.length}
        className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-40"
      >
        <FileSpreadsheet className="h-4 w-4" />
        Export CSV
      </button>
      <button
        type="button"
        onClick={() => void downloadAssessmentsPdf()}
        disabled={!data || loading || pdfExporting}
        className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {pdfExporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        {pdfExporting ? 'Preparing PDF…' : 'Download PDF'}
      </button>
    </div>
  );

  return (
    <SuperintendentLayout
      title="Assessments"
      subtitle="Monitor execution, completion, and performance across assignments in your regions."
      actions={actions}
    >
      <div className="mb-4 grid gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm lg:grid-cols-2 xl:grid-cols-4">
        <MultiSelect
          label="Regions"
          options={regionOptions}
          selected={regionIds}
          onChange={setRegionIds}
          dropdownId="regions"
          activeDropdown={activeDropdown}
          setActiveDropdown={setActiveDropdown}
        />
        <MultiSelect
          label="Schools"
          options={schoolOptions}
          selected={schoolIds}
          onChange={setSchoolIds}
          dropdownId="schools"
          activeDropdown={activeDropdown}
          setActiveDropdown={setActiveDropdown}
        />
        <MultiSelect
          label="Grades"
          options={gradeOptions}
          selected={gradeIds}
          onChange={setGradeIds}
          dropdownId="grades"
          activeDropdown={activeDropdown}
          setActiveDropdown={setActiveDropdown}
        />
        <SingleSelectDropdown
          label="Subject"
          options={subjectFilterOptions}
          value={subjectId}
          onChange={setSubjectId}
          dropdownId="subject"
          activeDropdown={activeDropdown}
          setActiveDropdown={setActiveDropdown}
        />
        <SingleSelectDropdown
          label="Assessment"
          options={assignmentFilterOptions}
          value={assignmentId}
          onChange={setAssignmentId}
          dropdownId="assignment"
          activeDropdown={activeDropdown}
          setActiveDropdown={setActiveDropdown}
        />
        <SingleSelectDropdown
          label="Status"
          options={statusFilterOptions}
          value={assignmentStatus}
          onChange={setAssignmentStatus}
          dropdownId="status"
          activeDropdown={activeDropdown}
          setActiveDropdown={setActiveDropdown}
        />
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

      {loading && !data && <AssessmentsDashboardSkeleton />}
      {error && <div className="mb-4 text-sm text-rose-600">{error}</div>}

      {data && (
        <div
          ref={assessmentsPdfRef}
          className={[
            'assessments-pdf-root w-full min-w-0 space-y-4',
            pdfMode ? 'assessments-pdf-capture-active' : '',
            loading ? 'opacity-75' : ''
          ]
            .filter(Boolean)
            .join(' ')}
        >
            {loading && (
              <div className="text-xs text-gray-500" aria-live="polite">
                Updating…
              </div>
            )}
            <div className="pdf-assessments-kpi-row mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {kpiCard('Total assessments', data.kpis.totalAssessments)}
              {kpiCard('Active assessments', data.kpis.activeAssessments, 'Published & in window')}
              {kpiCard('Fully completed', data.kpis.completedAssignmentsCount, 'All students done')}
              {kpiCard('Average score', `${data.kpis.averageScorePct.toFixed(1)}%`, 'RIT-based scale')}
              {kpiCard('Avg completion', `${data.kpis.averageCompletionRatePct.toFixed(1)}%`)}
              {kpiCard('Avg participation', `${data.kpis.averageParticipationRatePct.toFixed(1)}%`, 'Started or completed')}
            </div>

            <Suspense fallback={<ChartsBlockFallback />}>
              <SuperintendentAssessmentsChartsBlock
                data={data}
                onOpenAssessment={openAssessment}
                pdfMode={pdfMode}
                pdfChartWidth={PDF_ASSESSMENTS_ROOT_PX - PDF_ASSESSMENTS_CHART_INSET}
              />
            </Suspense>

            <div className="su-surface p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-semibold text-gray-900">Assessments</div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-2" data-pdf-hide>
                    <label htmlFor="assessments-page-size" className="text-xs text-gray-500 whitespace-nowrap">
                      Rows per page
                    </label>
                    <select
                      id="assessments-page-size"
                      value={pageSize}
                      onChange={(e) => setPageSize(Number(e.target.value))}
                      className="rounded-lg border border-gray-300 px-2 py-2 text-sm"
                    >
                      <option value={10}>10</option>
                      <option value={15}>15</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                    </select>
                  </div>
                  <div className="relative" data-pdf-hide>
                    <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search by name…"
                      className="w-56 rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm"
                    />
                  </div>
                </div>
              </div>
              <div className="pdf-assessments-table-block mt-3 overflow-x-auto">
                <table className="pdf-assessments-table w-full min-w-[900px] text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold uppercase text-gray-600">
                      <th className="cursor-pointer px-3 py-2" onClick={() => onSort('name')}>
                        Assessment {sortKey === 'name' && (sortDir === 'asc' ? '↑' : '↓')}
                      </th>
                      <th className="px-3 py-2">Region</th>
                      <th className="px-3 py-2">School</th>
                      <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('students')}>
                        Students {sortKey === 'students' && (sortDir === 'asc' ? '↑' : '↓')}
                      </th>
                      <th className="px-3 py-2 text-right">Done</th>
                      <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('score')}>
                        Avg score {sortKey === 'score' && (sortDir === 'asc' ? '↑' : '↓')}
                      </th>
                      <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('completion')}>
                        Completion {sortKey === 'completion' && (sortDir === 'asc' ? '↑' : '↓')}
                      </th>
                      <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('participation')}>
                        Participation {sortKey === 'participation' && (sortDir === 'asc' ? '↑' : '↓')}
                      </th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.tableRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-3 py-10 text-center text-gray-500">
                          No assessments match your filters.
                        </td>
                      </tr>
                    ) : (
                      data.tableRows.map((r) => (
                        <tr
                          key={r.assignmentId}
                          className="cursor-pointer border-b border-gray-100 hover:bg-indigo-50/40"
                          onClick={() => navigate(`/superintendent/assessments/${r.assignmentId}`)}
                        >
                          <td className="px-3 py-2 font-medium text-gray-900">{r.name}</td>
                          <td className="px-3 py-2 text-gray-700">{r.region}</td>
                          <td className="px-3 py-2 text-gray-700">{r.school}</td>
                          <td className="px-3 py-2 text-right">{r.assigned}</td>
                          <td className="px-3 py-2 text-right">{r.completed}</td>
                          <td className="px-3 py-2 text-right">{r.avgScorePct != null ? `${r.avgScorePct.toFixed(1)}%` : '—'}</td>
                          <td className="px-3 py-2 text-right">{r.completionPct.toFixed(1)}%</td>
                          <td className="px-3 py-2 text-right">{r.participationPct.toFixed(1)}%</td>
                          <td className="px-3 py-2">{r.status}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="mt-3">
                {pdfMode ? (
                  <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-600">
                    {data.pagination.total === 0 ? (
                      'No assessments to show'
                    ) : (
                      <>
                        Showing page{' '}
                        <span className="font-medium text-gray-900">{data.pagination.page}</span> of{' '}
                        <span className="font-medium text-gray-900">{data.pagination.totalPages}</span>
                        {' · '}
                        <span className="font-medium text-gray-900">{data.pagination.total}</span> total (filtered)
                      </>
                    )}
                  </div>
                ) : (
                  renderPaginationBar(data.pagination)
                )}
              </div>
            </div>
        </div>
      )}
    </SuperintendentLayout>
  );
};

export default SuperintendentAssessmentsPage;
