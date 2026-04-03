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
  Cell,
  LabelList,
  Legend
} from 'recharts';
import {
  Download,
  FileSpreadsheet,
  Search,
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
  grid: '#e2e8f0'
};

const BAR_PALETTE = [
  '#2563eb',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ef4444',
  '#06b6d4',
  '#ec4899',
  '#84cc16'
];

type AssessmentsDashboardData = {
  kpis: {
    totalAssessments: number;
    activeAssessments: number;
    completedAssignmentsCount: number;
    averageScorePct: number;
    averageCompletionRatePct: number;
    averageParticipationRatePct: number;
  };
  statusDistribution: Array<{ key: string; name: string; value: number; pct: number }>;
  performanceComparison: Array<{ assignmentId: number; name: string; avgScorePct: number }>;
  participationByAssessment: Array<{ assignmentId: number; name: string; participationPct: number }>;
  tableRows: Array<{
    assignmentId: number;
    name: string;
    region: string;
    school: string;
    subject: string;
    grade: string;
    assigned: number;
    completed: number;
    avgScorePct: number | null;
    completionPct: number;
    participationPct: number;
    status: string;
    isActive: boolean;
    startDate: string | null;
    endDate: string | null;
  }>;
  pagination: { page: number; totalPages: number; total: number; limit: number };
};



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
  const toggle = (id: number) => {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id));
    else onChange([...selected, id]);
  };
  return (
    <div
      className="relative"
      onMouseEnter={() => setActiveDropdown(dropdownKey)}
      onMouseLeave={() => setActiveDropdown(null)}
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
        className={[
          'absolute z-40 mt-1 w-full rounded-lg border border-gray-200 bg-white p-2 shadow-lg',
          'origin-top transition-all duration-150 ease-out',
          open ? 'pointer-events-auto opacity-100 scale-100' : 'pointer-events-none opacity-0 scale-95',
          'max-h-52 overflow-auto'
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
  );
};

const SuperintendentTeachersPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dashData, setDashData] = useState<AssessmentsDashboardData | null>(null);
  const [teacherMetrics, setTeacherMetrics] = useState<{
    totalTeachers: number;
    bySchool?: Array<{ schoolId: number; name: string; count: number }>;
    byRegion?: Array<{ regionId: number; name: string; count: number }>;
    byRegionByGrade?: Array<{
      regionId: number;
      regionName: string;
      gradeId: number;
      gradeName: string;
      count: number;
    }>;
    tableRows?: Array<{
      teacherId: number;
      schoolId: number;
      name: string;
      region: string;
      school: string;
      subject: string;
      grade: string;
      assigned: number;
      avgScorePct: number | null;
      completionPct: number;
      participationPct: number;
    }>;
    pagination?: { page: number; totalPages: number; total: number; limit: number };
  } | null>(null);
  const [teachersMetricsError, setTeachersMetricsError] = useState('');
  const [teachersTableLoading, setTeachersTableLoading] = useState(true);
  const [totalStudents, setTotalStudents] = useState(0);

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
  const [activeDropdown, setActiveDropdown] = useState<ActiveDropdown>(null);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<'name' | 'score' | 'completion' | 'participation' | 'students'>('score');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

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

  const filters = useMemo(
    () => ({
      regionIds: regionIds.length ? regionIds : undefined,
      schoolIds: schoolIds.length ? schoolIds : undefined,
      gradeIds: gradeIds.length ? gradeIds : undefined
    }),
    [regionIds, schoolIds, gradeIds]
  );

  useEffect(() => {
    const fetchTeachers = async () => {
      try {
        setTeachersMetricsError('');
        setTeachersTableLoading(true);
        const res = await regionsAPI.getMyRegionTeachersMetrics({
          regionIds: filters.regionIds,
          schoolIds: filters.schoolIds,
          gradeIds: filters.gradeIds,
          subjectId: selectedSubjectId,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          page,
          limit: 25,
          sortKey,
          sortDir,
          search: debouncedSearch || undefined
        });
        setTeacherMetrics(res);
      } catch {
        setTeachersMetricsError('Failed to load teachers data');
        setTeacherMetrics(null);
      } finally {
        setTeachersTableLoading(false);
      }
    };
    fetchTeachers();
  }, [
    filters,
    selectedSubjectId,
    startDate,
    endDate,
    page,
    sortKey,
    sortDir,
    debouncedSearch
  ]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dash, studentsOv] = await Promise.all([
        regionsAPI.getMyRegionAssessmentsDashboard({
          regionIds: regionIds.length ? regionIds : undefined,
          schoolIds: schoolIds.length ? schoolIds : undefined,
          gradeIds: gradeIds.length ? gradeIds : undefined,
          subjectId: selectedSubjectId,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          page: 1,
          limit: 25,
          sortKey: 'score',
          sortDir: 'desc',
          search: undefined
        }),
        regionsAPI.getMyRegionStudentsOverview({
          regionIds: regionIds.length ? regionIds : undefined,
          schoolIds: schoolIds.length ? schoolIds : undefined,
          gradeIds: gradeIds.length ? gradeIds : undefined,
          subjectId: selectedSubjectId,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          page: 1,
          limit: 1,
          sortKey: 'score',
          sortDir: 'desc'
        })
      ]);
      setDashData(dash as AssessmentsDashboardData);
      setTotalStudents(Number(studentsOv?.kpis?.totalStudents ?? 0));
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Failed to load teacher analytics.');
      setDashData(null);
    } finally {
      setLoading(false);
    }
  }, [regionIds, schoolIds, gradeIds, selectedSubjectId, startDate, endDate]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    setPage(1);
  }, [regionIds, schoolIds, gradeIds, subjectIds, startDate, endDate, debouncedSearch]);

  const weakestAssessment = useMemo(() => {
    const pc = dashData?.performanceComparison || [];
    const withScore = pc.filter((x) => x.avgScorePct != null);
    if (!withScore.length) return null;
    return [...withScore].sort((a, b) => a.avgScorePct - b.avgScorePct)[0];
  }, [dashData]);

  const teachersByRegionGradeChart = useMemo(() => {
    const rows = teacherMetrics?.byRegionByGrade || [];
    if (!rows.length) {
      return { stackedRows: [] as Array<Record<string, string | number>>, gradeStackKeys: [] as string[], gradeLabels: new Map<string, string>() };
    }
    const gradeMeta = new Map<number, string>();
    for (const r of rows) {
      if (!gradeMeta.has(r.gradeId)) {
        gradeMeta.set(r.gradeId, r.gradeName || `Grade ${r.gradeId}`);
      }
    }
    const sortedGradeIds = [...gradeMeta.keys()].sort((a, b) => a - b);
    const gradeStackKeys = sortedGradeIds.map((id) => `g_${id}`);
    const gradeLabels = new Map<string, string>();
    sortedGradeIds.forEach((id) => {
      gradeLabels.set(`g_${id}`, gradeMeta.get(id) || `Grade ${id}`);
    });

    const byRegion = new Map<number, Record<string, string | number>>();
    for (const r of rows) {
      const gk = `g_${r.gradeId}`;
      if (!byRegion.has(r.regionId)) {
        const nm = r.regionName || `Region ${r.regionId}`;
        byRegion.set(r.regionId, {
          regionId: r.regionId,
          name: nm,
          label: nm.length > 16 ? `${nm.slice(0, 14)}…` : nm
        });
      }
      const row = byRegion.get(r.regionId)!;
      const prev = Number(row[gk] || 0);
      row[gk] = prev + (Number(r.count) || 0);
    }

    return {
      stackedRows: Array.from(byRegion.values()),
      gradeStackKeys,
      gradeLabels
    };
  }, [teacherMetrics]);

  const teachersByRegionData = useMemo(() => {
    const rows = teacherMetrics?.byRegion || [];
    return rows.map((r) => ({
      name: r.name,
      label: r.name.length > 18 ? `${r.name.slice(0, 16)}…` : r.name,
      count: r.count
    }));
  }, [teacherMetrics]);

  const teacherBarData = useMemo(() => {
    const rows = teacherMetrics?.bySchool || [];
    return rows.map((r) => ({
      name: r.name,
      label:
        r.name.length > 22 ? `${r.name.slice(0, 20)}…` : r.name,
      count: r.count
    }));
  }, [teacherMetrics]);

  const exportCsv = () => {
    const rowsData = teacherMetrics?.tableRows;
    if (!rowsData?.length) return;
    const cols = [
      'Teacher',
      'Region',
      'School',
      'Subject',
      'Grade',
      'Student slots',
      'Avg score %',
      'Completion %',
      'Participation %'
    ];
    const rows = rowsData.map((r) =>
      [
        r.name,
        r.region,
        r.school,
        r.subject,
        r.grade,
        r.assigned,
        r.avgScorePct != null ? r.avgScorePct.toFixed(1) : '',
        r.completionPct.toFixed(1),
        r.participationPct.toFixed(1)
      ].join(',')
    );
    const blob = new Blob([[cols.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `teachers-analytics-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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

  const data = dashData;

  return (
    <SuperintendentLayout
      title="Teachers"
      subtitle="Analyze and compare teacher performance across your regions with live data."
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCsv}
            disabled={!teacherMetrics?.tableRows?.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50"
          >
            <Download className="h-3.5 w-3.5" />
            Print / PDF
          </button>
        </div>
      }
    >
      <div className="su-surface mb-4 p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Filters</div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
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
          <div className="grid grid-cols-2 gap-2 md:col-span-2 xl:col-span-4 w-64">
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
      </div>

      {loading && !dashData && <div className="text-sm text-gray-500">Loading analytics…</div>}
      {error && <div className="mb-4 text-sm text-rose-600">{error}</div>}
      {teachersMetricsError && <div className="mb-4 text-sm text-rose-600">{teachersMetricsError}</div>}

      {data && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {kpiCard(
              'Total Teachers',
              teacherMetrics ? teacherMetrics.totalTeachers : '0'
            )}
            {kpiCard('Teacher Assessment', `${data.kpis.averageScorePct.toFixed(1)}%`, 'Avg score across assignments in scope')}
            {kpiCard('Active Assignment', data.kpis.activeAssessments, 'Currently active assignment windows')}
            {kpiCard('Students', totalStudents, 'Students in filtered scope')}
          </div>

          <div className="space-y-4">
            <div className="su-chart-card p-4">
              <div className="mb-3 text-sm font-semibold text-gray-900">Teacher distribution by school</div>
              <p className="mb-3 text-xs text-gray-500">
                Count of teachers in each school for the current filters (same scope as Total Teachers).
              </p>
              <div className="h-72 min-h-[18rem] w-full min-w-0">
                {teacherBarData.length ? (
                  <ResponsiveContainer width="100%" height={288}>
                    <BarChart data={teacherBarData} margin={{ top: 8, right: 8, left: 0, bottom: 48 }}>
                      <CartesianGrid stroke={COLORS.grid} vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 10 }}
                        interval={0}
                        angle={-25}
                        textAnchor="end"
                        height={52}
                      />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(v) => [`${Number(v ?? 0)}`, 'Teachers']}
                        labelFormatter={(_, payload) =>
                          payload?.[0]?.payload?.name != null ? String(payload[0].payload.name) : ''
                        }
                      />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={48}>
                        {teacherBarData.map((entry, idx) => (
                          <Cell key={`${entry.name}-${idx}`} fill={BAR_PALETTE[idx % BAR_PALETTE.length]} />
                        ))}
                        <LabelList dataKey="count" position="top" fontSize={11} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-72 items-center justify-center text-sm text-gray-500">
                    No teacher breakdown for the selected filters.
                  </div>
                )}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="su-chart-card p-4">
                <div className="mb-2 text-sm font-semibold text-gray-900">Teachers by region</div>
                <p className="mb-2 text-xs text-gray-500">
                  Number of teachers in each region for the current filters (same scope as Total Teachers).
                </p>
                <div className="h-64 min-h-[16rem] w-full min-w-0">
                  {teachersByRegionData.length ? (
                    <ResponsiveContainer width="100%" height={256}>
                      <BarChart data={teachersByRegionData} margin={{ top: 8, right: 8, left: 0, bottom: 40 }}>
                        <CartesianGrid stroke={COLORS.grid} vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10 }}
                          interval={0}
                          angle={-20}
                          textAnchor="end"
                          height={48}
                        />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip
                          formatter={(v) => [`${Number(v ?? 0)}`, 'Teachers']}
                          labelFormatter={(_, payload) =>
                            payload?.[0]?.payload?.name != null ? String(payload[0].payload.name) : ''
                          }
                        />
                        <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={56}>
                          {teachersByRegionData.map((entry, idx) => (
                            <Cell key={`${entry.name}-${idx}`} fill={BAR_PALETTE[idx % BAR_PALETTE.length]} />
                          ))}
                          <LabelList dataKey="count" position="top" fontSize={11} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-64 items-center justify-center text-sm text-gray-500">
                      No regional teacher breakdown for the selected filters.
                    </div>
                  )}
                </div>
              </div>

              <div className="su-chart-card p-4">
                <div className="mb-2 text-sm font-semibold text-gray-900">Teachers by region and grade</div>
                <p className="mb-2 text-xs text-gray-500">
                  Teacher counts per region, stacked by assigned grade (same scope as Total Teachers). Teachers with multiple grades appear in each relevant grade.
                </p>
                <div className="h-64 min-h-[16rem] w-full min-w-0">
                  {teachersByRegionGradeChart.stackedRows.length && teachersByRegionGradeChart.gradeStackKeys.length ? (
                    <ResponsiveContainer width="100%" height={256}>
                      <BarChart data={teachersByRegionGradeChart.stackedRows} margin={{ top: 8, right: 8, left: 0, bottom: 40 }}>
                        <CartesianGrid stroke={COLORS.grid} vertical={false} />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10 }}
                          interval={0}
                          angle={-20}
                          textAnchor="end"
                          height={48}
                        />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip
                          formatter={(value, name) => [`${Number(value ?? 0)}`, String(name)]}
                          labelFormatter={(_, payload) =>
                            payload?.[0]?.payload?.name != null ? String(payload[0].payload.name) : ''
                          }
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        {teachersByRegionGradeChart.gradeStackKeys.map((gk, idx) => (
                          <Bar
                            key={gk}
                            dataKey={gk}
                            stackId="rg"
                            fill={BAR_PALETTE[idx % BAR_PALETTE.length]}
                            name={teachersByRegionGradeChart.gradeLabels.get(gk) ?? gk}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-64 items-center justify-center text-sm text-gray-500">
                      No grade-by-region teacher data for the selected filters.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="su-chart-card p-4">
                <div className="mb-2 text-sm font-semibold text-gray-900">Assessment performance snapshot</div>
                <div className="h-64 min-h-[16rem] w-full min-w-0">
                  <ResponsiveContainer width="100%" height={256}>
                    <BarChart data={data.performanceComparison} margin={{ top: 8, right: 8, left: 0, bottom: 40 }}>
                      <CartesianGrid stroke={COLORS.grid} vertical={false} />
                      <XAxis dataKey="name" angle={-20} textAnchor="end" height={56} tick={{ fontSize: 10 }} interval={0} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => [`${Number(v || 0).toFixed(1)}%`, 'Avg']} />
                      <Bar dataKey="avgScorePct" radius={[6, 6, 0, 0]} maxBarSize={40}>
                        {data.performanceComparison.map((entry, idx) => (
                          <Cell
                            key={entry.assignmentId}
                            fill={
                              weakestAssessment?.assignmentId === entry.assignmentId ? COLORS.rose : BAR_PALETTE[idx % BAR_PALETTE.length]
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {weakestAssessment && (
                  <p className="mt-2 text-xs text-rose-600">
                    Lowest: {weakestAssessment.name} ({weakestAssessment.avgScorePct.toFixed(1)}%)
                  </p>
                )}
              </div>

              <div className="su-chart-card p-4">
                <div className="mb-2 text-sm font-semibold text-gray-900">Participation Analysis</div>
                <div className="h-64 min-h-[16rem] w-full min-w-0">
                  <ResponsiveContainer width="100%" height={256}>
                    <LineChart data={data.participationByAssessment}>
                      <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" />
                      <XAxis dataKey="name" tick={{ fontSize: 9 }} interval={0} angle={-15} textAnchor="end" height={48} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => [`${Number(v || 0).toFixed(1)}%`, 'Participation']} />
                      <Line type="monotone" dataKey="participationPct" name="Participation" stroke={COLORS.emerald} strokeWidth={2} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="su-surface overflow-hidden p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-semibold text-gray-900">All teachers</div>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search teacher name…"
                    className="w-56 rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm"
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold uppercase text-gray-600">
                      <th className="cursor-pointer px-3 py-2" onClick={() => onSort('name')}>
                        Teacher {sortKey === 'name' && (sortDir === 'asc' ? '↑' : '↓')}
                      </th>
                      <th className="px-3 py-2">Region</th>
                      <th className="px-3 py-2">School</th>
                      <th className="px-3 py-2">Subject</th>
                      <th className="px-3 py-2">Grade</th>
                      <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('students')}>
                        Students {sortKey === 'students' && (sortDir === 'asc' ? '↑' : '↓')}
                      </th>
                      <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('score')}>
                        Avg score {sortKey === 'score' && (sortDir === 'asc' ? '↑' : '↓')}
                      </th>
                      <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('completion')}>
                        Completion {sortKey === 'completion' && (sortDir === 'asc' ? '↑' : '↓')}
                      </th>
                      <th className="cursor-pointer px-3 py-2 text-right" onClick={() => onSort('participation')}>
                        Participation {sortKey === 'participation' && (sortDir === 'asc' ? '↑' : '↓')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {teachersTableLoading ? (
                      <tr>
                        <td colSpan={9} className="px-3 py-8 text-center text-gray-500">
                          Loading teachers…
                        </td>
                      </tr>
                    ) : (
                      (teacherMetrics?.tableRows || []).map((r) => (
                        <tr
                          key={r.teacherId}
                          className="cursor-pointer border-b border-gray-100 hover:bg-indigo-50/40"
                          onClick={() => {
                            const q = new URLSearchParams();
                            if (regionIds.length) q.set('regionIds', regionIds.join(','));
                            if (schoolIds.length) q.set('schoolIds', schoolIds.join(','));
                            if (gradeIds.length) q.set('gradeIds', gradeIds.join(','));
                            if (selectedSubjectId) q.set('subjectId', String(selectedSubjectId));
                            if (startDate) q.set('startDate', startDate);
                            if (endDate) q.set('endDate', endDate);
                            const s = q.toString();
                            navigate(`/superintendent/teachers/${r.teacherId}${s ? `?${s}` : ''}`);
                          }}
                        >
                          <td className="px-3 py-2 font-medium text-gray-900">{r.name}</td>
                          <td className="px-3 py-2 text-gray-700">{r.region}</td>
                          <td className="px-3 py-2 text-gray-700">{r.school}</td>
                          <td className="max-w-[200px] truncate px-3 py-2 text-gray-700" title={r.subject}>
                            {r.subject}
                          </td>
                          <td className="max-w-[180px] truncate px-3 py-2 text-gray-700" title={r.grade}>
                            {r.grade}
                          </td>
                          <td className="px-3 py-2 text-right">{r.assigned}</td>
                          <td className="px-3 py-2 text-right">{r.avgScorePct != null ? `${r.avgScorePct.toFixed(1)}%` : '—'}</td>
                          <td className="px-3 py-2 text-right">{r.completionPct.toFixed(1)}%</td>
                          <td className="px-3 py-2 text-right">{r.participationPct.toFixed(1)}%</td>
                        </tr>
                      ))
                    )}
                    {!teachersTableLoading && !(teacherMetrics?.tableRows?.length) && (
                      <tr>
                        <td colSpan={9} className="px-3 py-8 text-center text-gray-500">
                          No teachers match the current filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-gray-600">
                <span>
                  Page {teacherMetrics?.pagination?.page ?? page} of {teacherMetrics?.pagination?.totalPages ?? 1} ·{' '}
                  {teacherMetrics?.pagination?.total ?? 0} teachers
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1 || teachersTableLoading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" /> Prev
                  </button>
                  <button
                    type="button"
                    disabled={
                      teachersTableLoading ||
                      page >= (teacherMetrics?.pagination?.totalPages ?? 1)
                    }
                    onClick={() => setPage((p) => p + 1)}
                    className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 disabled:opacity-40"
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </SuperintendentLayout>
  );
};

export default SuperintendentTeachersPage;
