import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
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
  Cell,
  Legend
} from 'recharts';
import {
  Download,
  FileSpreadsheet,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  TrendingUp,
  Loader2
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

function formatMetricsRelativeTime(ts: number) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.max(1, Math.floor(s / 3600))}h ago`;
  return `${Math.max(1, Math.floor(s / 86400))}d ago`;
}

const PERFORMANCE_SNAPSHOT_TOP_N = 10;
const PARTICIPATION_CHART_TOP_N = 8;

function formatAssessmentLabelShort(name: string): string {
  return name
    .replace(/Maths Standard Assessment/gi, 'Maths')
    .replace(/English Standard Assessment/gi, 'Eng')
    .replace(/Science Standard Assessment/gi, 'Sci')
    .replace(/Grade\s*(\d+)/gi, 'G$1')
    .trim();
}

function formatParticipationDisplayLabel(name: string): string {
  return name
    .replace(/Maths Standard Assessment/gi, 'Maths')
    .replace(/English Standard Assessment/gi, 'Eng')
    .replace(/Science Standard Assessment/gi, 'Sci')
    .replace(/Sample Standard Assessment/gi, 'Sample')
    .replace(/\bAssessment\b/gi, '')
    .replace(/\bGrade\b/gi, 'G')
    .replace(/\s+/g, ' ')
    .trim();
}

type ParticipationCategoryKey = 'maths' | 'english' | 'science' | 'general';

function participationCategoryKey(name: string): ParticipationCategoryKey {
  const n = name.toLowerCase();
  if (n.includes('math')) return 'maths';
  if (n.includes('english')) return 'english';
  if (n.includes('science')) return 'science';
  return 'general';
}

type ParticipationBarRow = {
  assignmentId: number;
  name: string;
  participationPct: number;
  shortName: string;
};

function disambiguateParticipationShortNames(rows: ParticipationBarRow[]): ParticipationBarRow[] {
  const byShort = new Map<string, ParticipationBarRow[]>();
  for (const row of rows) {
    const k = row.shortName;
    if (!byShort.has(k)) byShort.set(k, []);
    byShort.get(k)!.push(row);
  }
  for (const group of byShort.values()) {
    group.sort((a, b) => a.assignmentId - b.assignmentId);
  }
  return rows.map((row) => {
    const group = byShort.get(row.shortName)!;
    if (group.length <= 1) return row;
    const idx = group.findIndex((x) => x.assignmentId === row.assignmentId);
    return { ...row, shortName: `${row.shortName} (${idx + 1})` };
  });
}

/** Horizontal bar chart height; `pdfMode` uses taller bars so PDF capture stays readable. */
function participationCategoryChartHeightPx(barCount: number, pdfMode?: boolean): number {
  if (!barCount) return pdfMode ? 168 : 140;
  if (pdfMode) {
    return Math.min(400, Math.max(220, barCount * 40 + 88));
  }
  return Math.min(380, Math.max(168, barCount * 30 + 64));
}

const PARTICIPATION_CATEGORY_SECTIONS: { key: ParticipationCategoryKey; title: string }[] = [
  { key: 'maths', title: 'Maths' },
  { key: 'english', title: 'English' },
  { key: 'science', title: 'Science' },
  { key: 'general', title: 'General' }
];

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
      {/* top-full + pt-1 keeps pointer inside this root while moving from button to panel (mt-1 gap was outside the hit target and closed the menu). */}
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

const STEP_MUTED = '#64748b';
const STEP_ACCENT = '#059669';

const RegionTeachersStepChart: React.FC<{
  data: Array<{ name: string; label: string; count: number }>;
  /** Solid colors / no SVG gradients — better html2canvas PDF capture */
  pdfMode?: boolean;
}> = ({ data, pdfMode }) => {
  const uid = useId().replace(/:/g, '');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const total = useMemo(() => data.reduce((s, d) => s + Number(d.count ?? 0), 0), [data]);
  const max = useMemo(() => Math.max(1, ...data.map((d) => Number(d.count ?? 0))), [data]);

  const topPair = useMemo(() => {
    const rows = data.map((d) => ({ ...d, count: Number(d.count ?? 0) }));
    const sorted = [...rows].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const a = sorted[0];
    const b = sorted[1];
    if (!a) return [];
    if (!b) {
      const pct = total > 0 ? Math.round((a.count / total) * 100) : 0;
      return [{ row: a, pct, tone: 'accent' as const }];
    }
    const pa = Math.round((a.count / total) * 100);
    const pb = Math.round((b.count / total) * 100);
    const lo = pa <= pb ? { row: a, pct: pa } : { row: b, pct: pb };
    const hi = pa <= pb ? { row: b, pct: pb } : { row: a, pct: pa };
    return [
      { row: lo.row, pct: lo.pct, tone: 'muted' as const },
      { row: hi.row, pct: hi.pct, tone: 'accent' as const }
    ];
  }, [data, total]);

  const vbW = 440;
  const vbH = 158;
  const pad = { t: 22, r: 20, b: 36, l: 20 };
  const innerW = vbW - pad.l - pad.r;
  const innerH = vbH - pad.t - pad.b;
  const yBase = vbH - pad.b;
  const n = data.length;

  const xs = useMemo(() => {
    if (n <= 0) return [];
    if (n === 1) return [pad.l + innerW / 2];
    return data.map((_, i) => pad.l + (i / (n - 1)) * innerW);
  }, [n, data, innerW, pad.l]);

  const ys = useMemo(
    () => data.map((d) => yBase - (Number(d.count ?? 0) / max) * innerH * 0.9),
    [data, max, innerH, yBase]
  );

  const { lineD, fillD } = useMemo(() => {
    if (n === 0) return { lineD: '', fillD: '' };
    if (n === 1) {
      const x = xs[0];
      const y = ys[0];
      const span = Math.min(72, innerW * 0.35);
      const lineD = `M ${x - span} ${y} L ${x + span} ${y}`;
      const fillD = `M ${x - span} ${yBase} L ${x - span} ${y} L ${x + span} ${y} L ${x + span} ${yBase} Z`;
      return { lineD, fillD };
    }
    let lineD = `M ${xs[0]} ${ys[0]}`;
    for (let i = 0; i < n - 1; i++) {
      lineD += ` L ${xs[i + 1]} ${ys[i]} L ${xs[i + 1]} ${ys[i + 1]}`;
    }
    let fillD = `M ${xs[0]} ${yBase} L ${xs[0]} ${ys[0]}`;
    for (let i = 0; i < n - 1; i++) {
      fillD += ` L ${xs[i + 1]} ${ys[i]} L ${xs[i + 1]} ${ys[i + 1]}`;
    }
    fillD += ` L ${xs[n - 1]} ${yBase} Z`;
    return { lineD, fillD };
  }, [n, xs, ys, innerW, yBase]);

  const hoverRow = hoverIdx != null && data[hoverIdx] ? data[hoverIdx] : null;
  const hoverPct = hoverRow && total > 0 ? Math.round((Number(hoverRow.count ?? 0) / total) * 100) : null;

  const onLeave = () => setHoverIdx(null);

  const tipPos = useMemo(() => {
    if (hoverIdx == null || !xs[hoverIdx]) return null;
    const xPct = (xs[hoverIdx] / vbW) * 100;
    return { left: `${Math.min(88, Math.max(12, xPct))}%` };
  }, [hoverIdx, xs]);

  return (
    <div className="su-light-step-chart px-4 pb-3 pt-4" onMouseLeave={onLeave}>
      <div
        className={`mb-3 grid gap-3 ${hoverRow || topPair.length <= 1 ? 'grid-cols-1' : 'grid-cols-2'}`}
      >
        {(hoverRow && hoverPct != null
          ? [
              {
                row: hoverRow,
                pct: hoverPct,
                tone: 'accent' as const,
                sub: 'of teachers in this region (hover)'
              }
            ]
          : topPair.map((p, i) => ({
              row: p.row,
              pct: p.pct,
              tone: p.tone,
              sub:
                topPair.length > 1
                  ? i === 0
                    ? 'share in smaller of top two regions'
                    : 'share in larger of top two regions'
                  : 'of all teachers in filtered scope'
            }))
        ).map((slot, idx) => (
          <div key={`${slot.row.name}-${idx}`} className="min-w-0 text-left">
            <div
              className={[
                'su-light-step-chart__metric',
                slot.tone === 'accent' ? 'su-light-step-chart__metric--accent' : '',
                hoverRow ? 'su-light-step-chart__metric--hover' : ''
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {slot.pct}%
            </div>
            <div className="su-light-step-chart__sub mt-1">
              <span className="block font-medium text-slate-600">{slot.row.name}</span>
              <span className="text-slate-500">{slot.sub}</span>
            </div>
          </div>
        ))}
      </div>

      <svg
        className="su-light-step-chart__svg"
        viewBox={`0 0 ${vbW} ${vbH}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Teachers per region step chart"
      >
        {!pdfMode ? (
          <defs>
            <linearGradient id={`${uid}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={STEP_ACCENT} stopOpacity={0.2} />
              <stop offset="55%" stopColor={STEP_ACCENT} stopOpacity={0.06} />
              <stop offset="100%" stopColor={STEP_ACCENT} stopOpacity={0} />
            </linearGradient>
            <linearGradient id={`${uid}-stroke`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={STEP_MUTED} stopOpacity={0.85} />
              <stop offset="100%" stopColor={STEP_ACCENT} stopOpacity={1} />
            </linearGradient>
          </defs>
        ) : null}

        {xs.map((x, i) => (
          <line
            key={`g-${i}`}
            x1={x}
            y1={pad.t}
            x2={x}
            y2={yBase}
            stroke="#cbd5e1"
            strokeWidth={1}
            strokeDasharray="4 6"
            opacity={hoverIdx === i ? 0.55 : 0.28}
          />
        ))}

        {fillD ? (
          <path
            d={fillD}
            fill={pdfMode ? 'rgba(5, 150, 105, 0.14)' : `url(#${uid}-fill)`}
            className={pdfMode ? '' : 'transition-opacity duration-200'}
            opacity={pdfMode ? 1 : 0.95}
          />
        ) : null}

        {lineD ? (
          <path
            d={lineD}
            fill="none"
            stroke={pdfMode ? STEP_ACCENT : `url(#${uid}-stroke)`}
            strokeWidth={pdfMode ? 3 : 3.25}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={
              pdfMode ? '' : ['transition-[filter] duration-200', hoverIdx != null ? 'su-step-line--glow' : ''].join(' ')
            }
          />
        ) : null}

        {n === 1 ? (
          <g className="su-step-point-wrap">
            <circle
              cx={xs[0]}
              cy={ys[0]}
              r={5}
              className="su-step-dot"
              fill="#ffffff"
              stroke={STEP_ACCENT}
              strokeWidth={2.5}
            />
            <rect
              x={pad.l}
              y={pad.t - 4}
              width={innerW}
              height={yBase - pad.t + 8}
              className="su-light-step-chart__hit"
              onMouseEnter={() => setHoverIdx(0)}
            />
          </g>
        ) : (
          xs.map((x, i) => {
            const left = i === 0 ? pad.l : (xs[i - 1] + x) / 2;
            const right = i === n - 1 ? vbW - pad.r : (x + xs[i + 1]) / 2;
            return (
              <g key={`pt-${i}`} className="su-step-point-wrap">
                {i === n - 1 ? (
                  <line
                    x1={x}
                    y1={yBase}
                    x2={x}
                    y2={ys[i]}
                    stroke={STEP_ACCENT}
                    strokeWidth={1.5}
                    strokeDasharray="3 5"
                    opacity={0.45}
                  />
                ) : null}
                <circle
                  cx={x}
                  cy={ys[i]}
                  r={hoverIdx === i ? 6.5 : 5}
                  className="su-step-dot transition-all duration-200"
                  fill={i === 0 ? '#f8fafc' : '#ffffff'}
                  stroke={i === 0 ? STEP_MUTED : STEP_ACCENT}
                  strokeWidth={hoverIdx === i ? 2.75 : 2.25}
                />
                <rect
                  x={left}
                  y={pad.t - 4}
                  width={Math.max(8, right - left)}
                  height={yBase - pad.t + 8}
                  className="su-light-step-chart__hit"
                  onMouseEnter={() => setHoverIdx(i)}
                />
              </g>
            );
          })
        )}
      </svg>

      {hoverRow && tipPos ? (
        <div
          className="su-light-step-tooltip"
          style={{ left: tipPos.left, top: 6, transform: 'translateX(-50%)' }}
        >
          <div className="font-semibold text-slate-800">{hoverRow.name}</div>
          <div className="tabular-nums text-slate-600">
            {Number(hoverRow.count ?? 0)} teachers
            {hoverPct != null ? ` · ${hoverPct}% of total` : ''}
          </div>
        </div>
      ) : null}

      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
        {data.map((d) => (
          <span key={`${d.name}-lg`} className="tabular-nums">
            <span className="font-medium text-slate-600">{d.label}</span>: {d.count}
          </span>
        ))}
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
  const [schoolDistOrder, setSchoolDistOrder] = useState<'by_count' | 'alphabetical'>('by_count');
  const [teacherMetricsUpdatedAt, setTeacherMetricsUpdatedAt] = useState<number | null>(null);
  const schoolLineGlowUid = useId().replace(/:/g, '');
  const teachersPdfRef = useRef<HTMLDivElement>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfMode, setPdfMode] = useState(false);
  /** Full teacher list for PDF/html2canvas (table UI is paginated at TEACHERS_TABLE_PAGE_SIZE). */
  const [pdfExportTableRows, setPdfExportTableRows] = useState<
    NonNullable<NonNullable<typeof teacherMetrics>['tableRows']> | null
  >(null);

  const CHART_FIXED_PX = 300;
  /** Stacked bar chart height for html2pdf capture (fixed Recharts box). */
  const PDF_REGION_GRADE_CHART_PX = 320;
  /** Fixed Recharts outer box for html2canvas (avoids ResponsiveContainer measurement races). */
  const PDF_RECHARTS_WIDTH = 650;
  /** Fits two Participation Analysis columns inside 780px PDF capture width (root padding + grid + card padding). */
  const PDF_PARTICIPATION_CHART_WIDTH = 344;
  const PDF_LINE_CHART_HEIGHT = 300;
  const PDF_PERFORMANCE_SNAPSHOT_HEIGHT = 320;
  const TEACHERS_TABLE_PAGE_SIZE = 10;
  /** Matches backend cap in superintendentTeachersMetricsController (max 100 per request). */
  const TEACHERS_METRICS_API_MAX_LIMIT = 100;

  type TeacherMetricsTableRow = NonNullable<NonNullable<typeof teacherMetrics>['tableRows']>[number];

  const tableRowsForDisplay = useMemo(() => {
    if (pdfMode && pdfExportTableRows != null) return pdfExportTableRows;
    return teacherMetrics?.tableRows ?? [];
  }, [pdfMode, pdfExportTableRows, teacherMetrics?.tableRows]);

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

  const fetchAllTeacherTableRowsForExport = useCallback(async (): Promise<TeacherMetricsTableRow[]> => {
    const total = teacherMetrics?.pagination?.total ?? 0;
    if (total <= 0) return [];
    const limit = TEACHERS_METRICS_API_MAX_LIMIT;
    const totalPages = Math.ceil(total / limit);
    const all: TeacherMetricsTableRow[] = [];
    for (let p = 1; p <= totalPages; p++) {
      const res = await regionsAPI.getMyRegionTeachersMetrics({
        regionIds: filters.regionIds,
        schoolIds: filters.schoolIds,
        gradeIds: filters.gradeIds,
        subjectId: selectedSubjectId,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page: p,
        limit,
        sortKey,
        sortDir,
        search: debouncedSearch || undefined
      });
      all.push(...(res.tableRows ?? []));
    }
    return all;
  }, [
    teacherMetrics?.pagination?.total,
    filters.regionIds,
    filters.schoolIds,
    filters.gradeIds,
    selectedSubjectId,
    startDate,
    endDate,
    sortKey,
    sortDir,
    debouncedSearch
  ]);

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
          limit: TEACHERS_TABLE_PAGE_SIZE,
          sortKey,
          sortDir,
          search: debouncedSearch || undefined
        });
        setTeacherMetrics(res);
        setTeacherMetricsUpdatedAt(Date.now());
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

  const performanceSnapshotChartRows = useMemo(() => {
    const pc = dashData?.performanceComparison || [];
    const withScore = pc.filter((x) => x.avgScorePct != null) as Array<{
      assignmentId: number;
      name: string;
      avgScorePct: number;
    }>;
    const formatted = withScore.map((d) => ({
      ...d,
      shortName: formatAssessmentLabelShort(d.name)
    }));
    const sorted = [...formatted].sort((a, b) => b.avgScorePct - a.avgScorePct);
    const top = sorted.slice(0, PERFORMANCE_SNAPSHOT_TOP_N);
    // Recharts lists the first row at the bottom of the Y-axis; reverse so highest score is at the top.
    return top.reverse();
  }, [dashData]);

  const performanceSnapshotChartHeight = useMemo(() => {
    const n = performanceSnapshotChartRows.length;
    if (!n) return CHART_FIXED_PX;
    return Math.min(520, Math.max(280, n * 36 + 72));
  }, [performanceSnapshotChartRows]);

  const performanceSnapshotTotalCount = useMemo(() => {
    const pc = dashData?.performanceComparison || [];
    return pc.filter((x) => x.avgScorePct != null).length;
  }, [dashData]);

  const participationByCategoryCharts = useMemo(() => {
    const raw = dashData?.participationByAssessment || [];
    const buckets: Record<ParticipationCategoryKey, typeof raw> = {
      maths: [],
      english: [],
      science: [],
      general: []
    };
    for (const d of raw) {
      buckets[participationCategoryKey(d.name)].push(d);
    }

    const buildCategory = (
      items: typeof raw
    ): { rows: ParticipationBarRow[]; totalInCategory: number } => {
      const totalInCategory = items.length;
      const base: ParticipationBarRow[] = items.map((d) => ({
        assignmentId: d.assignmentId,
        name: d.name,
        participationPct: d.participationPct,
        shortName: formatParticipationDisplayLabel(d.name)
      }));
      const unique = disambiguateParticipationShortNames(base);
      const sorted = [...unique].sort((a, b) => b.participationPct - a.participationPct);
      const top = sorted.slice(0, PARTICIPATION_CHART_TOP_N);
      return { rows: top.reverse(), totalInCategory };
    };

    return {
      maths: buildCategory(buckets.maths),
      english: buildCategory(buckets.english),
      science: buildCategory(buckets.science),
      general: buildCategory(buckets.general)
    };
  }, [dashData]);

  const participationInsights = useMemo(() => {
    const raw = dashData?.participationByAssessment || [];
    if (!raw.length) return null;
    const sorted = [...raw].sort((a, b) => b.participationPct - a.participationPct);
    return {
      highest: sorted[0],
      lowest: sorted[sorted.length - 1],
      total: raw.length
    };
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

  const teacherLineChartData = useMemo(() => {
    if (!teacherBarData.length) return [];
    const sorted =
      schoolDistOrder === 'by_count'
        ? [...teacherBarData].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
        : [...teacherBarData].sort((a, b) => a.name.localeCompare(b.name));
    const max = Math.max(...sorted.map((r) => r.count));
    let peakMarked = false;
    return sorted.map((r) => {
      const isPeak = !peakMarked && r.count === max;
      if (isPeak) peakMarked = true;
      return { ...r, isPeak };
    });
  }, [teacherBarData, schoolDistOrder]);

  const teacherSchoolDistSpread = useMemo(() => {
    if (teacherBarData.length < 2) return { showTrendArrow: false };
    const counts = teacherBarData.map((r) => r.count);
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    return { showTrendArrow: max > min };
  }, [teacherBarData]);

  const teacherLargestSchool = useMemo(() => {
    if (!teacherBarData.length) return null;
    const max = Math.max(...teacherBarData.map((r) => r.count));
    const row = teacherBarData.find((r) => r.count === max);
    return row ? { name: row.name, count: row.count } : null;
  }, [teacherBarData]);

  const lineGlowFilterId = `sut-lg-${schoolLineGlowUid}`;
  const dotGlowFilterId = `sut-dg-${schoolLineGlowUid}`;

  const exportCsv = async () => {
    const rowsData = await fetchAllTeacherTableRowsForExport();
    if (!rowsData.length) return;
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

  const downloadTeachersPdf = async () => {
    const el = teachersPdfRef.current;
    if (!dashData || !el) return;
    setPdfExporting(true);
    try {
      const allRows = await fetchAllTeacherTableRowsForExport();
      if (!allRows.length) return;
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
      const filename = `teachers-analytics-${new Date().toISOString().slice(0, 10)}.pdf`;
      const captureW = Math.max(el.scrollWidth, 780);
      await html2pdf()
        .set({
          margin: [8, 8, 8, 8],
          filename,
          /* html2pdf.js supports pagebreak; typings omit it */
          pagebreak: {
            mode: ['css', 'legacy'],
            avoid: [
              '.teachers-pdf-root .su-chart-card',
              '.teachers-pdf-root .pdf-neon-chart',
              '.teachers-pdf-root .pdf-participation-analysis-root',
              '.teachers-pdf-root .pdf-participation-category-chart',
              '.teachers-pdf-root .pdf-all-teachers-block',
            ],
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
              const root = doc.querySelector('.teachers-pdf-root');
              if (root) {
                const r = root as HTMLElement;
                r.style.width = '780px';
                r.style.maxWidth = '780px';
                r.style.minWidth = '780px';
                r.classList.add('teachers-pdf-capture-active');
              }
            }
          },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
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
            onClick={() => void downloadTeachersPdf()}
            disabled={!dashData || pdfExporting}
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
        <div
          ref={teachersPdfRef}
          className={['teachers-pdf-root w-full min-w-0 space-y-4', pdfMode ? 'teachers-pdf-capture-active' : ''].join(' ')}
        >
          <div className="su-surface p-4">
            <div className="text-sm font-semibold text-gray-900">Teachers — analytics export</div>
            <p className="mt-1 text-xs text-gray-600">
              {startDate && endDate ? `Date range: ${startDate} to ${endDate}` : 'All dates in filter scope'}
              {' · '}
              Generated {new Date().toLocaleString()}
            </p>
          </div>
          <div className="pdf-kpi-row cards-container mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {kpiCard(
              'Total Teachers',
              teacherMetrics ? teacherMetrics.totalTeachers : '0'
            )}
            {kpiCard('Teacher Assessment', `${data.kpis.averageScorePct.toFixed(1)}%`, 'Avg score across assignments in scope')}
            {kpiCard('Active Assignment', data.kpis.activeAssessments, 'Currently active assignment windows')}
            {kpiCard('Students', totalStudents, 'Students in filtered scope')}
          </div>

          <div className="space-y-4">
            <div className="pdf-neon-chart su-neon-chart-card--light h-[450px]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-gray-600">
                  Data updated{' '}
                  {teacherMetricsUpdatedAt != null ? formatMetricsRelativeTime(teacherMetricsUpdatedAt) : '—'}
                </p>
                <div className="relative" data-pdf-hide>
                  <select
                    aria-label="Order schools on chart"
                    value={schoolDistOrder}
                    onChange={(e) =>
                      setSchoolDistOrder(e.target.value as 'by_count' | 'alphabetical')
                    }
                    className="appearance-none rounded-full border border-slate-200 bg-white py-2 pl-3.5 pr-9 text-xs font-medium text-slate-800 shadow-sm outline-none transition-colors hover:border-slate-300 focus:border-cyan-500"
                  >
                    <option value="by_count">By count</option>
                    <option value="alphabetical">A–Z</option>
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                    aria-hidden
                  />
                </div>
              </div>
              <div className="mb-1 text-sm font-semibold tracking-tight text-gray-900">
                Teacher distribution by school
              </div>
              <p className="mb-4 text-xs leading-relaxed text-gray-600">
                Teachers per school for the current filters (same scope as Total Teachers). Curve follows the order
                you select above.
              </p>
              <div
                className="pdf-school-chart-inner relative min-h-[300px] w-full min-w-0 overflow-x-auto overflow-y-visible rounded-xl border border-slate-200 bg-[linear-gradient(rgba(148,163,184,0.28)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.28)_1px,transparent_1px)] bg-[length:22px_22px] bg-center"
              >
                {teacherLineChartData.length ? (
                  pdfMode ? (
                    <div
                      className="mx-auto w-full max-w-full"
                      style={{ width: PDF_RECHARTS_WIDTH, height: PDF_LINE_CHART_HEIGHT }}
                    >
                      <LineChart
                        width={PDF_RECHARTS_WIDTH}
                        height={PDF_LINE_CHART_HEIGHT}
                        data={teacherLineChartData}
                        margin={{ top: 15, right: 16, left: 36, bottom: 28 }}
                      >
                        <CartesianGrid stroke="rgba(56, 189, 248, 0.12)" vertical horizontal />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 10, fill: '#94a3b8' }}
                          interval={0}
                          angle={-32}
                          textAnchor="end"
                          dy={6}
                          height={88}
                          tickMargin={14}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#94a3b8' }}
                          width={44}
                          tickMargin={8}
                        />
                        <Tooltip
                          cursor={{ stroke: 'rgba(56, 189, 248, 0.35)', strokeWidth: 1 }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0]?.payload as { name?: string; count?: number } | undefined;
                            const school = row?.name != null ? String(row.name) : '';
                            const n = Number(row?.count ?? 0);
                            return (
                              <div
                                className="rounded-lg border  px-3 py-2 text-xs shadow-lg"
                                style={{
                                  background: 'rgba(255, 255, 255, 0.98)',
                                  borderColor: 'rgba(148, 163, 184, 0.55)',
                                  boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)'
                                }}
                              >
                                <div className="font-medium text-slate-900">{school}</div>
                                <div className="mt-1 tabular-nums text-cyan-700">
                                  Teachers: <span className="font-semibold text-slate-900">{n}</span>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="count"
                          stroke="#22d3ee"
                          strokeWidth={2}
                          dot={(props) => {
                            const { cx, cy, payload } = props;
                            if (!payload?.isPeak || cx == null || cy == null) return null;
                            return <circle cx={cx} cy={cy} r={5} fill="#f0f9ff" stroke="#22d3ee" strokeWidth={2} />;
                          }}
                          activeDot={{ r: 5, fill: '#fff', stroke: '#22d3ee', strokeWidth: 2 }}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height={CHART_FIXED_PX} minWidth={0}>
                      <LineChart
                        data={teacherLineChartData}
                        margin={{ top: 15, right: 16, left: 36, bottom: 28 }}
                      >
                        <defs>
                          <filter
                            id={lineGlowFilterId}
                            x="-80%"
                            y="-80%"
                            width="260%"
                            height="260%"
                          >
                            <feGaussianBlur stdDeviation="3" result="b" />
                            <feMerge>
                              <feMergeNode in="b" />
                              <feMergeNode in="SourceGraphic" />
                            </feMerge>
                          </filter>
                          <filter
                            id={dotGlowFilterId}
                            x="-100%"
                            y="-100%"
                            width="300%"
                            height="300%"
                          >
                            <feGaussianBlur stdDeviation="5" result="db" />
                            <feMerge>
                              <feMergeNode in="db" />
                              <feMergeNode in="SourceGraphic" />
                            </feMerge>
                          </filter>
                        </defs>
                        <CartesianGrid stroke="rgba(56, 189, 248, 0.12)" vertical horizontal />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 10, fill: '#94a3b8' }}
                          interval={0}
                          angle={-32}
                          textAnchor="end"
                          dy={6}
                          height={88}
                          tickMargin={14}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#94a3b8' }}
                          width={44}
                          tickMargin={8}
                        />
                        <Tooltip
                          cursor={{ stroke: 'rgba(56, 189, 248, 0.35)', strokeWidth: 1 }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0]?.payload as { name?: string; count?: number } | undefined;
                            const school = row?.name != null ? String(row.name) : '';
                            const n = Number(row?.count ?? 0);
                            return (
                              <div
                                className="rounded-lg border  px-3 py-2 text-xs shadow-lg"
                                style={{
                                  background: 'rgba(255, 255, 255, 0.98)',
                                  borderColor: 'rgba(148, 163, 184, 0.55)',
                                  boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)'
                                }}
                              >
                                <div className="font-medium text-slate-900">{school}</div>
                                <div className="mt-1 tabular-nums text-cyan-700">
                                  Teachers: <span className="font-semibold text-slate-900">{n}</span>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="count"
                          stroke="#22d3ee"
                          strokeWidth={5}
                          strokeOpacity={0.22}
                          dot={false}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="count"
                          stroke="#7dd3fc"
                          strokeWidth={2}
                          filter={`url(#${lineGlowFilterId})`}
                          dot={(props) => {
                            const { cx, cy, payload } = props;
                            if (!payload?.isPeak || cx == null || cy == null) return null;
                            return (
                              <g>
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r={12}
                                  fill="#22d3ee"
                                  fillOpacity={0.35}
                                  filter={`url(#${dotGlowFilterId})`}
                                />
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r={5}
                                  fill="#f0f9ff"
                                  stroke="#22d3ee"
                                  strokeWidth={2}
                                />
                              </g>
                            );
                          }}
                          activeDot={{ r: 5, fill: '#fff', stroke: '#22d3ee', strokeWidth: 2 }}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )
                ) : (
                  <div className="flex min-h-[300px] items-center justify-center text-sm text-slate-500">
                    No teacher breakdown for the selected filters.
                  </div>
                )}
              </div>
            </div>

            <div className="pdf-chart-grid-split grid gap-4 md:grid-cols-2">
              <div className="su-chart-card overflow-hidden p-4">
                <div className="mb-2 text-sm font-semibold text-gray-900">Teachers by region</div>
                <p className="mb-3 text-xs text-gray-500">
                  Number of teachers in each region for the current filters (same scope as Total Teachers). Hover a
                  point for counts and share of total.
                </p>
                <div className="pdf-region-chart-host min-h-[17rem] w-full min-w-0">
                  {teachersByRegionData.length ? (
                    <RegionTeachersStepChart data={teachersByRegionData} pdfMode={pdfMode} />
                  ) : (
                    <div className="flex min-h-[14rem] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/80 text-sm text-gray-500">
                      No regional teacher breakdown for the selected filters.
                    </div>
                  )}
                </div>
              </div>

              <div className="su-chart-card overflow-hidden p-4">
                <div className="mb-2 text-sm font-semibold text-gray-900">Teachers by region and grade</div>
                <p className="mb-3 text-xs text-gray-500">
                  Teacher counts per region, stacked by assigned grade (same scope as Total Teachers). Teachers with
                  multiple grades appear in each relevant grade.
                </p>
                <div
                  className={[
                    'pdf-grade-stack-host su-light-stack-chart w-full min-w-0 px-1 pb-1 pt-2',
                    pdfMode ? 'min-h-0' : 'min-h-[17rem]',
                  ].join(' ')}
                >
                  {teachersByRegionGradeChart.stackedRows.length && teachersByRegionGradeChart.gradeStackKeys.length ? (
                    pdfMode ? (
                      <div
                        className="mx-auto w-full max-w-full"
                        style={{ width: PDF_RECHARTS_WIDTH, height: PDF_REGION_GRADE_CHART_PX }}
                      >
                        <BarChart
                          width={PDF_RECHARTS_WIDTH}
                          height={PDF_REGION_GRADE_CHART_PX}
                          data={teachersByRegionGradeChart.stackedRows}
                          margin={{ top: 10, right: 12, left: 2, bottom: 40 }}
                          barCategoryGap="18%"
                        >
                          <CartesianGrid stroke="#e8ecf1" vertical={false} />
                          <XAxis
                            dataKey="label"
                            tick={{ fontSize: 10, fill: '#64748b' }}
                            interval={0}
                            angle={-18}
                            textAnchor="end"
                            height={48}
                            axisLine={{ stroke: '#e2e8f0' }}
                            tickLine={{ stroke: '#e2e8f0' }}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fontSize: 11, fill: '#64748b' }}
                            width={38}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                            content={({ active, payload, label }) => {
                              if (!active || !payload?.length) return null;
                              const row = payload[0]?.payload as Record<string, unknown> | undefined;
                              const region = row?.name != null ? String(row.name) : String(label ?? '');
                              return (
                                <div className="rounded-[10px] border border-slate-200/90 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm">
                                  <div className="font-semibold text-slate-800">{region}</div>
                                  <ul className="mt-1.5 space-y-0.5">
                                    {payload
                                      .filter((p) => p.name && Number(p.value ?? 0) > 0)
                                      .map((p) => (
                                        <li key={String(p.dataKey)} className="flex justify-between gap-4 tabular-nums">
                                          <span className="text-slate-500">{p.name}</span>
                                          <span className="font-medium text-slate-800">{Number(p.value ?? 0)}</span>
                                        </li>
                                      ))}
                                  </ul>
                                </div>
                              );
                            }}
                          />
                          <Legend
                            wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                            formatter={(value) => <span className="text-slate-600">{value}</span>}
                          />
                          {teachersByRegionGradeChart.gradeStackKeys.map((gk, idx) => {
                            const c = BAR_PALETTE[idx % BAR_PALETTE.length];
                            return (
                              <Bar
                                key={gk}
                                dataKey={gk}
                                stackId="rg"
                                name={teachersByRegionGradeChart.gradeLabels.get(gk) ?? gk}
                                fill={c}
                                stroke={c}
                                strokeWidth={0.5}
                                maxBarSize={56}
                                isAnimationActive={false}
                              />
                            );
                          })}
                        </BarChart>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={CHART_FIXED_PX} minWidth={0}>
                        <BarChart
                          data={teachersByRegionGradeChart.stackedRows}
                          margin={{ top: 10, right: 12, left: 2, bottom: 40 }}
                          barCategoryGap="18%"
                        >
                          <CartesianGrid stroke="#e8ecf1" vertical={false} />
                          <XAxis
                            dataKey="label"
                            tick={{ fontSize: 10, fill: '#64748b' }}
                            interval={0}
                            angle={-18}
                            textAnchor="end"
                            height={48}
                            axisLine={{ stroke: '#e2e8f0' }}
                            tickLine={{ stroke: '#e2e8f0' }}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fontSize: 11, fill: '#64748b' }}
                            width={38}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                            content={({ active, payload, label }) => {
                              if (!active || !payload?.length) return null;
                              const row = payload[0]?.payload as Record<string, unknown> | undefined;
                              const region = row?.name != null ? String(row.name) : String(label ?? '');
                              return (
                                <div className="rounded-[10px] border border-slate-200/90 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm">
                                  <div className="font-semibold text-slate-800">{region}</div>
                                  <ul className="mt-1.5 space-y-0.5">
                                    {payload
                                      .filter((p) => p.name && Number(p.value ?? 0) > 0)
                                      .map((p) => (
                                        <li key={String(p.dataKey)} className="flex justify-between gap-4 tabular-nums">
                                          <span className="text-slate-500">{p.name}</span>
                                          <span className="font-medium text-slate-800">{Number(p.value ?? 0)}</span>
                                        </li>
                                      ))}
                                  </ul>
                                </div>
                              );
                            }}
                          />
                          <Legend
                            wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                            formatter={(value) => <span className="text-slate-600">{value}</span>}
                          />
                          {teachersByRegionGradeChart.gradeStackKeys.map((gk, idx) => {
                            const c = BAR_PALETTE[idx % BAR_PALETTE.length];
                            return (
                              <Bar
                                key={gk}
                                dataKey={gk}
                                stackId="rg"
                                name={teachersByRegionGradeChart.gradeLabels.get(gk) ?? gk}
                                fill={c}
                                stroke={c}
                                strokeWidth={0.5}
                                maxBarSize={56}
                                isAnimationActive={false}
                              />
                            );
                          })}
                        </BarChart>
                      </ResponsiveContainer>
                    )
                  ) : (
                    <div className="flex min-h-[14rem] items-center justify-center text-sm text-gray-500">
                      No grade-by-region teacher data for the selected filters.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="pdf-chart-grid-split grid gap-4 md:grid-cols-2">
              <div className="su-chart-card p-4">
                <h3 className="mb-0 text-sm font-semibold text-gray-900">Assessment performance snapshot</h3>
                {performanceSnapshotTotalCount > PERFORMANCE_SNAPSHOT_TOP_N && (
                  <p className="chart-subtitle mt-1 text-xs text-gray-500">
                    Showing top {PERFORMANCE_SNAPSHOT_TOP_N} by average score ({performanceSnapshotTotalCount} in scope).
                  </p>
                )}
                {performanceSnapshotChartRows.length === 0 ? (
                  <div className="flex min-h-[14rem] items-center justify-center rounded-lg border border-dashed border-gray-200 bg-gray-50/50 text-sm text-gray-500">
                    No assessment average scores in scope.
                  </div>
                ) : (
                  <div
                    className="pdf-bar-chart-host w-full min-w-0 overflow-visible"
                    style={
                      pdfMode
                        ? { minHeight: PDF_PERFORMANCE_SNAPSHOT_HEIGHT, height: PDF_PERFORMANCE_SNAPSHOT_HEIGHT }
                        : { minHeight: performanceSnapshotChartHeight, height: performanceSnapshotChartHeight }
                    }
                  >
                    {pdfMode ? (
                      <div
                        className="mx-auto w-full max-w-full"
                        style={{ width: PDF_RECHARTS_WIDTH, height: PDF_PERFORMANCE_SNAPSHOT_HEIGHT }}
                      >
                        <BarChart
                          width={PDF_RECHARTS_WIDTH}
                          height={PDF_PERFORMANCE_SNAPSHOT_HEIGHT}
                          layout="vertical"
                          data={performanceSnapshotChartRows}
                          margin={{ top: 30, right: 30, left: 20, bottom: 40 }}
                        >
                          <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" horizontal={false} />
                          <XAxis
                            type="number"
                            domain={[0, 100]}
                            tick={{ fontSize: 11 }}
                            tickFormatter={(v) => `${v}%`}
                          />
                          <YAxis
                            type="category"
                            dataKey="shortName"
                            width={230}
                            tick={{ fontSize: 10 }}
                            interval={0}
                          />
                          <Tooltip
                            formatter={(value, _name, item) => {
                              const row = item?.payload as { name?: string } | undefined;
                              return [`${Number(value ?? 0).toFixed(1)}%`, row?.name ?? 'Assessment'];
                            }}
                          />
                          <Bar
                            dataKey="avgScorePct"
                            radius={[0, 6, 6, 0]}
                            maxBarSize={28}
                            isAnimationActive={false}
                          >
                            {performanceSnapshotChartRows.map((entry, idx) => (
                              <Cell
                                key={entry.assignmentId}
                                fill={
                                  weakestAssessment?.assignmentId === entry.assignmentId
                                    ? COLORS.rose
                                    : BAR_PALETTE[idx % BAR_PALETTE.length]
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={performanceSnapshotChartHeight} minWidth={0}>
                        <BarChart
                          layout="vertical"
                          data={performanceSnapshotChartRows}
                          margin={{ top: 30, right: 30, left: 20, bottom: 40 }}
                        >
                          <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" horizontal={false} />
                          <XAxis
                            type="number"
                            domain={[0, 100]}
                            tick={{ fontSize: 11 }}
                            tickFormatter={(v) => `${v}%`}
                          />
                          <YAxis
                            type="category"
                            dataKey="shortName"
                            width={200}
                            tick={{ fontSize: 10 }}
                            interval={0}
                          />
                          <Tooltip
                            formatter={(value, _name, item) => {
                              const row = item?.payload as { name?: string } | undefined;
                              return [`${Number(value ?? 0).toFixed(1)}%`, row?.name ?? 'Assessment'];
                            }}
                          />
                          <Bar
                            dataKey="avgScorePct"
                            radius={[0, 6, 6, 0]}
                            maxBarSize={28}
                            isAnimationActive={false}
                          >
                            {performanceSnapshotChartRows.map((entry, idx) => (
                              <Cell
                                key={entry.assignmentId}
                                fill={
                                  weakestAssessment?.assignmentId === entry.assignmentId
                                    ? COLORS.rose
                                    : BAR_PALETTE[idx % BAR_PALETTE.length]
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                )}
                {weakestAssessment && (
                  <p className="mt-2 text-xs text-rose-600">
                    Lowest: {weakestAssessment.name} ({weakestAssessment.avgScorePct.toFixed(1)}%)
                  </p>
                )}
              </div>

              <div className="su-chart-card p-4">
                <div className="mb-2 text-sm font-semibold text-gray-900">Participation overview</div>
                <p className="mb-3 text-xs leading-relaxed text-gray-600">
                  Category charts below separate Maths, English, Science, and General (e.g. unit checks, concept checks).
                  Tooltips show the full assessment title. Top {PARTICIPATION_CHART_TOP_N} per category by participation
                  rate (listed here and graphed below).
                </p>
                {!participationInsights ? (
                  <p className="text-xs text-gray-500">No participation data for the current filters.</p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {PARTICIPATION_CATEGORY_SECTIONS.map(({ key, title }) => {
                      const { rows, totalInCategory } = participationByCategoryCharts[key];
                      const ordered = [...rows].reverse();
                      return (
                        <div key={key} className="min-w-0 rounded-lg border border-gray-100 bg-gray-50/50 p-3">
                          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
                            <span className="text-xs font-semibold text-gray-800">{title}</span>
                            {totalInCategory > PARTICIPATION_CHART_TOP_N ? (
                              <span className="text-[10px] text-gray-500">
                                Top {PARTICIPATION_CHART_TOP_N} of {totalInCategory}
                              </span>
                            ) : totalInCategory > 0 ? (
                              <span className="text-[10px] text-gray-500">
                                {totalInCategory} assessment{totalInCategory !== 1 ? 's' : ''}
                              </span>
                            ) : null}
                          </div>
                          {ordered.length === 0 ? (
                            <p className="text-xs text-gray-500">No assessments in this category.</p>
                          ) : (
                            <ol className="list-decimal space-y-1 pl-4 text-xs text-gray-700 marker:text-gray-400">
                              {ordered.map((r) => (
                                <li key={r.assignmentId} className="pl-0.5" title={r.name}>
                                  <span className="font-medium text-gray-800">{r.participationPct.toFixed(1)}%</span>
                                  <span className="text-gray-600"> — {r.shortName}</span>
                                </li>
                              ))}
                            </ol>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div
              className="pdf-participation-analysis-root su-chart-card w-full min-w-0 max-w-full overflow-visible p-4"
            >
              <div className="mb-2 text-sm font-semibold text-gray-900">Participation Analysis</div>
              {participationInsights ? (
                <p className="mb-3 text-xs leading-relaxed text-gray-600">
                  <span className="font-medium text-gray-800">Highest:</span>{' '}
                  {participationInsights.highest.participationPct.toFixed(1)}% — {participationInsights.highest.name}.{' '}
                  <span className="font-medium text-gray-800">Lowest:</span>{' '}
                  {participationInsights.lowest.participationPct.toFixed(1)}% — {participationInsights.lowest.name}.{' '}
                  {participationInsights.total} assessment{participationInsights.total !== 1 ? 's' : ''} in scope.
                </p>
              ) : (
                <p className="mb-3 text-xs text-gray-500">No participation data for the current filters.</p>
              )}
              <div
                className={[
                  'pdf-participation-category-grid grid md:grid-cols-2',
                  pdfMode ? 'grid-cols-2 gap-3' : 'gap-4',
                ].join(' ')}
              >
                {PARTICIPATION_CATEGORY_SECTIONS.map(({ key, title }) => {
                  const { rows, totalInCategory } = participationByCategoryCharts[key];
                  const h = participationCategoryChartHeightPx(rows.length, pdfMode);
                  const yAxisW = pdfMode ? 158 : 200;
                  return (
                    <div
                      key={key}
                      className="pdf-participation-category-chart rounded-lg border border-gray-100 bg-gray-50/40 p-3"
                    >
                      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                        <div className="text-xs font-semibold text-gray-800">{title}</div>
                        {totalInCategory > PARTICIPATION_CHART_TOP_N && (
                          <span className="text-[10px] text-gray-500">
                            Top {PARTICIPATION_CHART_TOP_N} of {totalInCategory}
                          </span>
                        )}
                      </div>
                      {rows.length === 0 ? (
                        <div className="flex min-h-[8rem] items-center justify-center text-xs text-gray-500">
                          No assessments in this category.
                        </div>
                      ) : (
                        <div
                          className="pdf-participation-chart-host w-full min-w-0 overflow-visible"
                          style={{ minHeight: h, height: h }}
                        >
                          {pdfMode ? (
                            <div
                              className="pdf-participation-chart-fixed mx-auto w-full max-w-full"
                              style={{ width: PDF_PARTICIPATION_CHART_WIDTH, height: h }}
                            >
                              <BarChart
                                width={PDF_PARTICIPATION_CHART_WIDTH}
                                height={h}
                                layout="vertical"
                                data={rows}
                                margin={{ top: 10, right: 10, left: 4, bottom: 10 }}
                              >
                                <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" horizontal={false} />
                                <XAxis
                                  type="number"
                                  domain={[0, 100]}
                                  tick={{ fontSize: 11 }}
                                  tickFormatter={(v) => `${v}%`}
                                />
                                <YAxis
                                  type="category"
                                  dataKey="shortName"
                                  width={yAxisW}
                                  tick={{ fontSize: 10 }}
                                  interval={0}
                                />
                                <Tooltip
                                  formatter={(value, _name, item) => {
                                    const row = item?.payload as ParticipationBarRow | undefined;
                                    return [`${Number(value ?? 0).toFixed(1)}%`, row?.name ?? 'Participation'];
                                  }}
                                />
                                <Bar
                                  dataKey="participationPct"
                                  fill={COLORS.emerald}
                                  radius={[0, 4, 4, 0]}
                                  maxBarSize={32}
                                  isAnimationActive={false}
                                />
                              </BarChart>
                            </div>
                          ) : (
                            <ResponsiveContainer width="100%" height={h} minWidth={0}>
                              <BarChart
                                layout="vertical"
                                data={rows}
                                margin={{ top: 8, right: 12, left: 4, bottom: 8 }}
                              >
                                <CartesianGrid stroke={COLORS.grid} strokeDasharray="3 3" horizontal={false} />
                                <XAxis
                                  type="number"
                                  domain={[0, 100]}
                                  tick={{ fontSize: 10 }}
                                  tickFormatter={(v) => `${v}%`}
                                />
                                <YAxis
                                  type="category"
                                  dataKey="shortName"
                                  width={yAxisW}
                                  tick={{ fontSize: 9 }}
                                  interval={0}
                                />
                                <Tooltip
                                  formatter={(value, _name, item) => {
                                    const row = item?.payload as ParticipationBarRow | undefined;
                                    return [`${Number(value ?? 0).toFixed(1)}%`, row?.name ?? 'Participation'];
                                  }}
                                />
                                <Bar
                                  dataKey="participationPct"
                                  fill={COLORS.emerald}
                                  radius={[0, 4, 4, 0]}
                                  maxBarSize={22}
                                  isAnimationActive={false}
                                />
                              </BarChart>
                            </ResponsiveContainer>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pdf-all-teachers-block su-surface overflow-hidden p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-semibold text-gray-900">All teachers</div>
                <div className="relative" data-pdf-hide>
                  <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search teacher name…"
                    className="w-56 rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm"
                  />
                </div>
              </div>
              <div className="pdf-teachers-table-scroll overflow-x-auto">
                <table className="pdf-teachers-table w-full min-w-[900px] text-sm">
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
                      tableRowsForDisplay.map((r) => (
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
                    {!teachersTableLoading && !tableRowsForDisplay.length && (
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
                  {pdfMode && pdfExportTableRows != null ? (
                    <>
                      {pdfExportTableRows.length} teacher{pdfExportTableRows.length === 1 ? '' : 's'} (all)
                    </>
                  ) : (
                    <>
                      Page {teacherMetrics?.pagination?.page ?? page} of {teacherMetrics?.pagination?.totalPages ?? 1} ·{' '}
                      {teacherMetrics?.pagination?.total ?? 0} teachers
                    </>
                  )}
                </span>
                <div className="flex gap-2" data-pdf-hide>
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
        </div>
      )}
    </SuperintendentLayout>
  );
};

export default SuperintendentTeachersPage;
