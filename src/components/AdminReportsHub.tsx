import React, { useState, useEffect, useMemo, useRef, useLayoutEffect } from 'react';
import {
  Building,
  GraduationCap,
  BookOpen,
  Filter,
  AlertTriangle,
  CheckCircle,
  BarChart2,
  Target,
  Layers,
  BookMarked,
  TrendingUp,
  Activity,
  ChevronDown,
  ChevronRight,
  User,
} from 'lucide-react';
import { adminAPI, subjectsAPI, studentsAPI, competenciesAPI } from '../services/api';
import { School, Grade, Subject } from '../types';
import GrowthOverTimeChart from './GrowthOverTimeChart';
import MultiSelectDropdown from './MultiSelectDropdown';
import { GrowthOverTimeData } from '../types';
import { PieChart, Pie, Cell, ResponsiveContainer, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Legend, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, ReferenceArea, ReferenceLine, LineChart, Line, ScatterChart, Scatter, ZAxis } from 'recharts';

// Stable config for DOK charts (avoids re-renders from new object refs → label flicker)
const DOK_CHART_MARGIN = { top: 12, right: 12, left: 0, bottom: 28 };
/** Stable empty object for GrowthOverTimeChart filters (avoids label flicker from new ref every render) */
const EMPTY_FILTERS: Record<string, never> = {};
const DOK_TICK_STYLE = { fontSize: 11 };
const formatPct = (v: number) => `${v}%`;

/** Lexile report: distinct colors per school (blue, rose, green) */
const LEXILE_SCHOOL_COLORS = ['#4fc3f7', '#f06292', '#10b981'];

// Stable config for Lexile aggregate LineChart to prevent X-axis grade label flicker (same refs every render)
const LEXILE_CHART_MARGIN = { top: 8, right: 16, left: 8, bottom: 24 };
const LEXILE_X_TICK = { fontSize: 10, fill: '#374151' };
const LEXILE_Y_TICK = { fontSize: 11, fill: '#6b7280' };
const LEXILE_AXIS_LINE = { stroke: '#e5e7eb' };
const LEXILE_TOOLTIP_STYLE = { backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: 8 };
const formatLexileTick = (v: number) => `${v}L`;
const formatLexileTooltip = (v: number) => (v != null ? `${v}L` : '—');
const formatLexileTooltipLabel = (l: unknown) => String(l);
const LEXILE_DOT_SMALL = { r: 2 };
const LEXILE_DOT_MED = { r: 3 };
const LEXILE_GAP_CHART_MARGIN = { top: 8, right: 16, left: 8, bottom: 32 };
const LEXILE_GAP_X_TICK = { fontSize: 11, fill: '#374151' };
const LEXILE_GAP_Y_TICK = { fontSize: 11, fill: '#6b7280' };
const formatGapTick = (v: number) => (v >= 0 ? `+${v}` : `${v}`);
const formatGapTooltip = (v: number) => (v >= 0 ? `+${v}L` : `${v}L`);

// Stable config for Lexile distribution + Lexile growth mini chart (avoid flicker)
const LEXILE_DIST_MARGIN = { top: 16, right: 12, left: 12, bottom: 56 };
const LEXILE_DIST_X_TICK = { fontSize: 10 };
const LEXILE_DIST_Y_TICK = { fontSize: 11 };
const LEXILE_DIST_TOOLTIP_STYLE = { fontSize: 12 };
const LEXILE_GROWTH_MARGIN = { top: 8, right: 8, left: 8, bottom: 24 };
const LEXILE_GROWTH_X_TICK = { fontSize: 10 };
const LEXILE_GROWTH_Y_TICK = { fontSize: 10 };
const LEXILE_GROWTH_TOOLTIP_STYLE = { backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: 8 };

function parseLexileBandRangeLabel(label: string): [number, number] {
  const m = label.match(/^<(\d+)L$/);
  if (m) return [0, parseInt(m[1], 10)];
  const m2 = label.match(/^>(\d+)L$/);
  if (m2) return [parseInt(m2[1], 10), 10000];
  const m3 = label.match(/^(\d+)-(\d+)L$/);
  if (m3) return [parseInt(m3[1], 10), parseInt(m3[2], 10)];
  const m4 = label.match(/^(\d+)-(\d+)L?$/);
  if (m4) return [parseInt(m4[1], 10), parseInt(m4[2], 10)];
  return [0, 0];
}

/** Profile display bands (grade-adaptive from benchmark) */
const LEXILE_PROFILE_BAND_COLORS = ['#f06292', '#ffb74d', '#4fc3f7', '#81c784', '#ab47bc'] as const;

function buildLexileProfileBands(
  bandRows: Array<{ band: string; district: number; [k: string]: string | number | undefined }>,
  dataKey: string,
  bMin: number,
  bMax: number
): { label: string; pct: number; color: string; urgent?: boolean }[] {
  const range = bMax - bMin;
  const buckets = [
    { label: `Below ${bMin}L`, max: bMin, color: LEXILE_PROFILE_BAND_COLORS[0], urgent: true },
    { label: `${bMin}-${Math.round(bMin + range * 0.2)}L`, max: bMin + range * 0.2, color: LEXILE_PROFILE_BAND_COLORS[1] },
    { label: `${Math.round(bMin + range * 0.2)}-${bMax}L ✓ Benchmark`, max: bMax, color: LEXILE_PROFILE_BAND_COLORS[2] },
    { label: `${bMax}-${bMax + 100}L`, max: bMax + 100, color: LEXILE_PROFILE_BAND_COLORS[3] },
    { label: `>${bMax + 100}L`, max: 10000, color: LEXILE_PROFILE_BAND_COLORS[4] },
  ];
  const sums = [0, 0, 0, 0, 0];
  for (const row of bandRows) {
    const pct = Number(row[dataKey] ?? row.district ?? 0);
    const [lo, hi] = parseLexileBandRangeLabel(row.band);
    const mid = (lo + hi) / 2;
    for (let i = 0; i < buckets.length; i++) {
      if (mid < buckets[i].max) {
        sums[i] += pct;
        break;
      }
    }
  }
  return buckets.map((b, i) => ({
    label: b.label,
    pct: Math.round(sums[i]),
    color: b.color,
    urgent: i === 0 && sums[i] > 0,
  }));
}

// Memoized Lexile charts so parent re-renders don't cause chart redraws (stops flicker)
const LexileMedianChart = React.memo(function LexileMedianChart_(props: {
  width: number;
  height: number;
  chartData: Record<string, string | number | null>[];
  schoolList: { schoolId: number; schoolName: string; colorIndex: number }[];
}) {
  const { width, height, chartData, schoolList } = props;
  if (width <= 0) return null;
  return (
    <LineChart width={width} height={height} data={chartData} margin={LEXILE_CHART_MARGIN}>
      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
      <XAxis dataKey="name" ticks={chartData.map((d) => String(d.name ?? ''))} tick={LEXILE_X_TICK} interval={0} axisLine={LEXILE_AXIS_LINE} tickLine={LEXILE_AXIS_LINE} />
      <YAxis domain={['auto', 'auto']} tick={LEXILE_Y_TICK} width={36} tickFormatter={formatLexileTick} axisLine={LEXILE_AXIS_LINE} tickLine={LEXILE_AXIS_LINE} />
      <Tooltip formatter={formatLexileTooltip} labelFormatter={formatLexileTooltipLabel} contentStyle={LEXILE_TOOLTIP_STYLE} />
      <Line type="monotone" dataKey="benchmarkFloor" stroke="#f59e0b" strokeDasharray="5 5" name="Benchmark floor" dot={LEXILE_DOT_SMALL} connectNulls isAnimationActive={false} />
      <Line type="monotone" dataKey="benchmarkTarget" stroke="#22c55e" strokeDasharray="4 4" name="Target" dot={LEXILE_DOT_SMALL} connectNulls isAnimationActive={false} />
      <Line type="monotone" dataKey="districtMean" stroke="#6366f1" strokeWidth={2} name="District Mean" dot={LEXILE_DOT_MED} connectNulls isAnimationActive={false} />
      {schoolList.map(({ schoolId, schoolName, colorIndex }) => (
        <Line key={schoolId} type="monotone" dataKey={`school_${schoolId}`} name={schoolName} stroke={LEXILE_SCHOOL_COLORS[colorIndex % LEXILE_SCHOOL_COLORS.length]} dot={LEXILE_DOT_MED} connectNulls isAnimationActive={false} />
      ))}
    </LineChart>
  );
});

const LexileGapChart = React.memo(function LexileGapChart_(props: {
  width: number;
  height: number;
  gapChartData: Record<string, string | number | null>[];
  schoolList: { schoolId: number; schoolName: string; colorIndex: number }[];
}) {
  const { width, height, gapChartData, schoolList } = props;
  if (width <= 0) return null;
  return (
    <BarChart width={width} height={height} data={gapChartData} margin={LEXILE_GAP_CHART_MARGIN}>
      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
      <XAxis dataKey="name" ticks={gapChartData.map((d) => String(d.name ?? ''))} tick={LEXILE_GAP_X_TICK} interval={0} axisLine={LEXILE_AXIS_LINE} tickLine={LEXILE_AXIS_LINE} />
      <YAxis type="number" tick={LEXILE_GAP_Y_TICK} width={40} tickFormatter={formatGapTick} domain={['auto', 'auto']} axisLine={LEXILE_AXIS_LINE} tickLine={LEXILE_AXIS_LINE} />
      <Tooltip formatter={formatGapTooltip} contentStyle={LEXILE_TOOLTIP_STYLE} />
      <ReferenceLine y={0} stroke="#94a3b8" strokeWidth={1} />
      {schoolList.map(({ schoolId, schoolName, colorIndex }) => (
        <Bar key={schoolId} dataKey={schoolName} fill={LEXILE_SCHOOL_COLORS[colorIndex % LEXILE_SCHOOL_COLORS.length]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      ))}
    </BarChart>
  );
});

/** Memoized DOK bar chart — only re-renders when data/keys/colors change to prevent label flicker. Uses fixed width from container to avoid ResponsiveContainer resize thrashing. */
const DOKBarChartView = React.memo(function DOKBarChartView(props: {
  chartData: Array<Record<string, string | number>>;
  keys: string[];
  colors: string[];
  chartKey: string;
}) {
  const { chartData, keys, colors, chartKey } = props;
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let rafId = 0;
    let timeoutId = 0;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setWidth((prev) => (prev !== w ? w : prev));
    };
    update();
    const ro = new ResizeObserver(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (timeoutId) clearTimeout(timeoutId);
        timeoutId = window.setTimeout(update, 80);
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);
  return (
    <div ref={containerRef} className="w-full h-[200px] min-h-[200px]" style={{ minWidth: 280 }}>
      {width > 0 && (
        <BarChart key={chartKey} width={width} height={200} data={chartData} margin={DOK_CHART_MARGIN} barCategoryGap="16%" barGap={6} barSize={28}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis dataKey="name" tick={DOK_TICK_STYLE} interval={0} />
          <YAxis domain={[0, 100]} tick={DOK_TICK_STYLE} />
          <Tooltip formatter={formatPct} />
          {keys.map((key, i) => (
            <Bar key={key} dataKey={key} fill={colors[i % colors.length]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          ))}
        </BarChart>
      )}
    </div>
  );
});

// Band colors (align with HTML design) — RIT bands: 100-150 Beginning, 151-200 Developing, 201-250 Approaching, 251-300 Proficient, 301-350 Advanced
const BAND_COLORS: Record<string, string> = {
  Beginning: '#f06292',
  Developing: '#ffb74d',
  Approaching: '#4fc3f7',
  Proficient: '#81c784',
  Mastered: '#81c784',
  Advanced: '#ab47bc',
  struggling: '#f06292',
  developing: '#ffb74d',
  proficient: '#81c784',
};

function ritScoreToBand(rit: number): { band: string; color: string } {
  if (rit <= 0) return { band: '—', color: '#9ca3af' };
  if (rit <= 150) return { band: 'Beginning', color: BAND_COLORS.Beginning };
  if (rit <= 200) return { band: 'Developing', color: BAND_COLORS.Developing };
  if (rit <= 250) return { band: 'Approaching', color: BAND_COLORS.Approaching };
  if (rit <= 300) return { band: 'Proficient', color: BAND_COLORS.Proficient };
  return { band: 'Advanced', color: BAND_COLORS.Advanced };
}

// RIT difficulty band key → level color (Beginning, Developing, Approaching, Proficient, Advanced) for band-wise correctness report
const DIFFICULTY_BAND_COLORS: Record<string, string> = {
  '100-150': '#EC6A92',   // Beginning
  '151-200': '#F9A825',   // Developing
  '201-250': '#4FC3F7',   // Approaching
  '251-300': '#81C784',   // Proficient
  '301-351': '#9C27B0',   // Advanced
};
function difficultyBandColor(bandKey: string): string {
  return DIFFICULTY_BAND_COLORS[bandKey] ?? '#9ca3af';
}

type ReportSection =
  | 'hub'
  | 'overview'
  | 'competency'
  | 'growth'
  | 'comparisons'
  | 'actionables'
  | 'standards'
  | 'students';

/** Report sub-views from the admin Reports sidebar (HTML design): Overview, Competencies, DOK, Lexile, Growth, Student Analysis */
type ReportSubSection = 'overview' | 'competencies' | 'dok' | 'lexile' | 'growth' | 'student-analysis';

const REPORT_NAV_SECTIONS: { label: string; items: { id: ReportSubSection; icon: React.ReactNode; label: string }[] }[] = [
  {
    label: 'REPORTS',
    items: [
      { id: 'overview', icon: <BarChart2 className="h-4 w-4" />, label: 'Overview' },
      { id: 'competencies', icon: <Target className="h-4 w-4" />, label: 'Competencies' },
      { id: 'dok', icon: <Layers className="h-4 w-4" />, label: 'DOK Levels' },
      { id: 'lexile', icon: <BookMarked className="h-4 w-4" />, label: 'Lexile Level' },
      { id: 'growth', icon: <TrendingUp className="h-4 w-4" />, label: 'Growth Metric' },
    ],
  },
  {
    label: 'STUDENTS',
    items: [
      { id: 'student-analysis', icon: <Activity className="h-4 w-4" />, label: 'Student Analysis' },
    ],
  },
];

interface AdminReportsHubProps {
  schools: School[];
  grades: Grade[];
}

const AdminReportsHub: React.FC<AdminReportsHubProps> = ({ schools, grades }) => {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [filteredStudents, setFilteredStudents] = useState<
    Array<{ id: number; username: string; firstName?: string; lastName?: string; schoolName?: string; gradeName?: string }>
  >([]);
  const [selectedSchools, setSelectedSchools] = useState<number[]>([]);
  const [selectedGrades, setSelectedGrades] = useState<number[]>([]);
  const [selectedSubjects, setSelectedSubjects] = useState<number[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [reportSection, setReportSection] = useState<ReportSection>('hub');
  const [mainMode, setMainMode] = useState<'overall' | 'competencies'>('overall');
  /** Active item in the report inner sidebar (Overview, Competencies, DOK, Lexile, Growth, Student Analysis) */
  const [reportSubSection, setReportSubSection] = useState<ReportSubSection>('overview');
  const [showFilters, setShowFilters] = useState(true);
  const [comparisonTab, setComparisonTab] = useState<'overall' | 'competency' | 'lexile' | 'dok' | 'dist' | 'actionables'>('overall');

  // Data
  const [perfData, setPerfData] = useState<{
    subjectPerformance: any[];
    districtPerformance: any[];
    schoolBreakdown: any[];
    subjectBandDistribution?: any[];
    schoolProficientPlus?: Array<{ schoolId: number; schoolName: string; studentCount: number; proficientPlusPct: number }>;
    districtProficientPlus?: { studentCount: number; proficientPlusPct: number } | null;
    growthRates: any[];
    yearTrends: any[];
  } | null>(null);
  const [competencyData, setCompetencyData] = useState<{
    competencyMastery: any[];
    schoolCompetencyMastery: any[];
    gradeCompetencyMastery: any[];
    competencyMasteryBySchool?: Array<{ schoolId: number; schoolName: string; competencyMastery: any[] }>;
  } | null>(null);
  const [growthData, setGrowthData] = useState<GrowthOverTimeData | null>(null);
  /** When on Student Analysis: growth data for all filtered students (roster scatter/table) */
  const [studentRosterGrowthData, setStudentRosterGrowthData] = useState<GrowthOverTimeData | null>(null);
  const [completionByGrade, setCompletionByGrade] = useState<{
    grades: Array<{ grade: number; gradeName: string; completionRate: number; totalAssigned: number; totalCompleted: number }>;
    summary?: { overallCompletionRate: number };
  } | null>(null);
  const [completionByGradeLoading, setCompletionByGradeLoading] = useState(false);
  const [competencyLoading, setCompetencyLoading] = useState(false);
  const [allCompetencies, setAllCompetencies] = useState<Array<{ id: number; parent_id?: number | null; code: string; name: string }>>([]);
  const [selectedFrameworkId, setSelectedFrameworkId] = useState<number | null>(null);
  const [competencySummaryText, setCompetencySummaryText] = useState<string>('');
  const [competencySummaryLoading, setCompetencySummaryLoading] = useState(false);
  const [dokData, setDokData] = useState<{
    dokLevels: Array<{ dokLevel: number; total: number; correct: number; pct: number }>;
    dokBySchool?: Array<{ schoolId: number; schoolName: string; dokLevels: Array<{ dokLevel: number; total: number; correct: number; pct: number }> }>;
  } | null>(null);
  const [dokLoading, setDokLoading] = useState(false);
  const [dokSummaryText, setDokSummaryText] = useState<string>('');
  const [dokSummaryLoading, setDokSummaryLoading] = useState(false);
  const [dokBySubjectData, setDokBySubjectData] = useState<Array<{ subjectId: number; subjectName: string; dokLevels: Array<{ dokLevel: number; pct: number }> }>>([]);
  const [dokBySubjectLoading, setDokBySubjectLoading] = useState(false);
  const [lexileData, setLexileData] = useState<{
    lexile: { n: number; median: number | null; p25: number | null; p75: number | null; min?: number | null; max?: number | null; atBenchmarkPct: number | null; benchmarkMin?: number; benchmarkMax?: number; gradeLevel?: number } | null;
    lexileBySchool?: Array<{ schoolId: number; schoolName: string; n: number; median: number | null; p25: number | null; p75: number | null; min?: number | null; max?: number | null; atBenchmarkPct: number | null }>;
    lexileBandDistribution?: Array<{ band: string; bandOrder?: number; district: number; [schoolName: string]: string | number | undefined }>;
    gradeLevel?: number | null;
    benchmarkMin?: number | null;
    benchmarkMax?: number | null;
    message?: string;
  } | null>(null);
  const [lexileLoading, setLexileLoading] = useState(false);
  const [lexileSummaryText, setLexileSummaryText] = useState<string>('');
  const [lexileSummaryLoading, setLexileSummaryLoading] = useState(false);
  const [lexileAggregateData, setLexileAggregateData] = useState<{
    grades: Array<{
      gradeId: number | null;
      gradeLevel: number;
      displayName: string;
      benchmarkMin: number;
      benchmarkMax: number;
      benchmarkFloor: number;
      benchmarkTarget: number;
      district: { n: number; median: number | null; atBenchmarkPct: number | null };
      bySchool: Array<{ schoolId: number; schoolName: string; n: number; median: number | null; atBenchmarkPct: number }>;
    }>;
    totalStudentsEla: number;
    message?: string;
  } | null>(null);
  const [lexileAggregateLoading, setLexileAggregateLoading] = useState(false);
  const [lexileGrowthOverTimeData, setLexileGrowthOverTimeData] = useState<{
    gradeLevel: number | null;
    benchmarkFloor: number | null;
    benchmarkTarget: number | null;
    periods: Array<{
      year: number;
      assessmentPeriod: string;
      label: string;
      district: { n: number; median: number | null };
      bySchool?: Array<{ schoolId: number; schoolName: string; n: number; median: number | null }>;
    }>;
    message?: string;
  } | null>(null);
  const [lexileGrowthOverTimeLoading, setLexileGrowthOverTimeLoading] = useState(false);
  const [bandCorrectnessData, setBandCorrectnessData] = useState<{
    bands: Array<{ band: string; total: number; correct: number; pct: number }>;
    bandsBySchool?: Array<{ schoolId: number; schoolName: string; bands: Array<{ band: string; total: number; correct: number; pct: number }> }>;
    bandsByGrade?: Array<{ gradeId: number; gradeName: string; bands: Array<{ band: string; total: number; correct: number; pct: number }> }>;
  } | null>(null);
  const [bandCorrectnessLoading, setBandCorrectnessLoading] = useState(false);
  const [competencyOverviewInterpretations, setCompetencyOverviewInterpretations] = useState<Record<number, string>>({});
  const [competencyOverviewInterpretationsBySchool, setCompetencyOverviewInterpretationsBySchool] = useState<Record<number, Record<number, string>>>({});
  const [competencyOverviewInterpretationsLoading, setCompetencyOverviewInterpretationsLoading] = useState(false);
  const [competencyOverviewExpanded, setCompetencyOverviewExpanded] = useState<Set<number>>(new Set());
  const competencyOverviewRequestKeyRef = React.useRef<string | null>(null);
  const [competencyActionables, setCompetencyActionables] = useState<string[]>([]);
  const [competencyActionablesLoading, setCompetencyActionablesLoading] = useState(false);
  const competencyActionablesRequestKeyRef = React.useRef<string | null>(null);
  const dokBySubjectRequestKeyRef = React.useRef<string | null>(null);

  // Stable refs for GrowthOverTimeChart to prevent label flicker (Reports tab re-renders often)
  const schoolsKey = useMemo(() => schools.map((s) => `${s.id}\t${s.name ?? ''}`).join('\n'), [schools]);
  const schoolNamesMapStable = useMemo(
    () => Object.fromEntries(schools.map((s) => [s.id, s.name ?? ''] as [number, string])),
    [schoolsKey]
  );
  const studentsKey = useMemo(
    () =>
      filteredStudents.map((s) => `${s.id}\t${[s.firstName, s.lastName].filter(Boolean).join(' ') || s.username}`).join('\n'),
    [filteredStudents]
  );
  const studentNamesMapStable = useMemo(
    () =>
      Object.fromEntries(
        filteredStudents.map((s) => [s.id, [s.firstName, s.lastName].filter(Boolean).join(' ') || s.username] as [number, string])
      ),
    [studentsKey]
  );

  // Lexile aggregate charts: fixed width + ResizeObserver (debounce/tolerance/throttle) to prevent flicker like GrowthOverTimeChart
  const lexileLineChartContainerRef = useRef<HTMLDivElement>(null);
  const lexileGapChartContainerRef = useRef<HTMLDivElement>(null);
  const [lexileLineChartWidth, setLexileLineChartWidth] = useState(0);
  const [lexileGapChartWidth, setLexileGapChartWidth] = useState(0);
  const lexileLineChartLastWidthRef = useRef(0);
  const lexileGapChartLastWidthRef = useRef(0);
  const lexileDistChartContainerRef = useRef<HTMLDivElement>(null);
  const lexileGrowthChartContainerRef = useRef<HTMLDivElement>(null);
  const [lexileDistChartWidth, setLexileDistChartWidth] = useState(0);
  const [lexileGrowthChartWidth, setLexileGrowthChartWidth] = useState(0);
  const lexileDistChartLastWidthRef = useRef(0);
  const lexileGrowthChartLastWidthRef = useRef(0);
  const LEXILE_CHART_DEBOUNCE_MS = 500;
  const LEXILE_CHART_TOLERANCE_PX = 25;
  const LEXILE_CHART_THROTTLE_MS = 800;
  /** Delay first chart measurement so layout can settle after reload (stops first-few-seconds flicker) */
  const LEXILE_CHART_INITIAL_DELAY_MS = 280;

  useLayoutEffect(() => {
    const showingLexileAggregate = reportSubSection === 'lexile' && selectedGrades.length !== 1 && (lexileAggregateData?.grades?.length ?? 0) > 0;
    if (!showingLexileAggregate) return;
    const lineEl = lexileLineChartContainerRef.current;
    const gapEl = lexileGapChartContainerRef.current;
    if (!lineEl && !gapEl) return;
    let timeoutId = 0;
    const now = () => Date.now();
    const updateLine = () => {
      if (!lineEl) return;
      const rect = lineEl.getBoundingClientRect();
      const w = Math.floor(rect.width);
      if (w <= 0) return;
      setLexileLineChartWidth((prev) => {
        if (prev === w) return prev;
        if (prev === 0) {
          lexileLineChartLastWidthRef.current = now();
          return w;
        }
        if (Math.abs(prev - w) < LEXILE_CHART_TOLERANCE_PX) return prev;
        if (now() - lexileLineChartLastWidthRef.current < LEXILE_CHART_THROTTLE_MS) return prev;
        lexileLineChartLastWidthRef.current = now();
        return w;
      });
    };
    const updateGap = () => {
      if (!gapEl) return;
      const rect = gapEl.getBoundingClientRect();
      const w = Math.floor(rect.width);
      if (w <= 0) return;
      setLexileGapChartWidth((prev) => {
        if (prev === w) return prev;
        if (prev === 0) {
          lexileGapChartLastWidthRef.current = now();
          return w;
        }
        if (Math.abs(prev - w) < LEXILE_CHART_TOLERANCE_PX) return prev;
        if (now() - lexileGapChartLastWidthRef.current < LEXILE_CHART_THROTTLE_MS) return prev;
        lexileGapChartLastWidthRef.current = now();
        return w;
      });
    };
    const update = () => {
      updateLine();
      updateGap();
    };
    const scheduleUpdate = (delay = LEXILE_CHART_DEBOUNCE_MS) => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = window.setTimeout(update, delay);
    };
    scheduleUpdate(LEXILE_CHART_INITIAL_DELAY_MS);
    const ro = new ResizeObserver(() => scheduleUpdate());
    if (lineEl) ro.observe(lineEl);
    if (gapEl) ro.observe(gapEl);
    return () => {
      ro.disconnect();
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [reportSubSection, selectedGrades, lexileAggregateData?.grades?.length]);

  useLayoutEffect(() => {
    const showingLexileSingleGrade = reportSubSection === 'lexile' && selectedGrades.length === 1;
    if (!showingLexileSingleGrade) return;
    const distEl = lexileDistChartContainerRef.current;
    const growthEl = lexileGrowthChartContainerRef.current;
    if (!distEl && !growthEl) return;
    let timeoutId = 0;
    let rafId = 0;
    let attempts = 0;
    const MAX_ATTEMPTS = 10;
    const now = () => Date.now();
    const updateDist = () => {
      if (!distEl) return;
      const rectW = Math.floor(distEl.getBoundingClientRect().width);
      const w = rectW > 0 ? rectW : Math.floor(distEl.parentElement?.getBoundingClientRect().width ?? 0);
      if (w <= 0) return;
      setLexileDistChartWidth((prev) => {
        if (prev === w) return prev;
        if (prev === 0) {
          lexileDistChartLastWidthRef.current = now();
          return w;
        }
        if (Math.abs(prev - w) < LEXILE_CHART_TOLERANCE_PX) return prev;
        if (now() - lexileDistChartLastWidthRef.current < LEXILE_CHART_THROTTLE_MS) return prev;
        lexileDistChartLastWidthRef.current = now();
        return w;
      });
    };
    const updateGrowth = () => {
      if (!growthEl) return;
      const rectW = Math.floor(growthEl.getBoundingClientRect().width);
      const w = rectW > 0 ? rectW : Math.floor(growthEl.parentElement?.getBoundingClientRect().width ?? 0);
      if (w <= 0) return;
      setLexileGrowthChartWidth((prev) => {
        if (prev === w) return prev;
        if (prev === 0) {
          lexileGrowthChartLastWidthRef.current = now();
          return w;
        }
        if (Math.abs(prev - w) < LEXILE_CHART_TOLERANCE_PX) return prev;
        if (now() - lexileGrowthChartLastWidthRef.current < LEXILE_CHART_THROTTLE_MS) return prev;
        lexileGrowthChartLastWidthRef.current = now();
        return w;
      });
    };
    const update = () => {
      updateDist();
      updateGrowth();
    };
    const scheduleUpdate = (delay = LEXILE_CHART_DEBOUNCE_MS) => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = window.setTimeout(update, delay);
    };
    const measureWidth = (el: HTMLElement | null) => {
      if (!el) return 0;
      const rectW = Math.floor(el.getBoundingClientRect().width);
      if (rectW > 0) return rectW;
      return Math.floor(el.parentElement?.getBoundingClientRect().width ?? 0);
    };
    const ensureNonZero = () => {
      attempts += 1;
      update();
      if (attempts >= MAX_ATTEMPTS) return;
      const needDist = !!distEl && measureWidth(distEl) === 0;
      const needGrowth = !!growthEl && measureWidth(growthEl) === 0;
      if (needDist || needGrowth) {
        rafId = window.requestAnimationFrame(() => {
          scheduleUpdate(120);
          ensureNonZero();
        });
      }
    };
    scheduleUpdate(LEXILE_CHART_INITIAL_DELAY_MS);
    ensureNonZero();
    const ro = new ResizeObserver(() => scheduleUpdate());
    if (distEl) ro.observe(distEl);
    if (growthEl) ro.observe(growthEl);
    return () => {
      ro.disconnect();
      if (timeoutId) clearTimeout(timeoutId);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reportSubSection, selectedGrades, lexileData?.lexileBandDistribution?.length]);

  // Memoized Lexile aggregate chart data. When no school selected: district-only (no school names/lines). When school(s) selected: include those schools.
  const lexileAggregateChartStable = useMemo(() => {
    const grades = lexileAggregateData?.grades;
    if (!grades?.length) {
      return {
        chartData: [] as Record<string, string | number | null>[],
        schoolList: [] as { schoolId: number; schoolName: string; colorIndex: number }[],
        gapChartData: [] as Record<string, string | number>[],
        gapSchoolList: [] as { schoolId: number; schoolName: string; colorIndex: number }[],
      };
    }
    const districtOnly = selectedSchools.length === 0;
    const allSchoolIds = districtOnly
      ? []
      : [...new Set(grades.flatMap((g) => g.bySchool.map((s) => s.schoolId)))].filter((sid) => selectedSchools.includes(sid));
    const byId = new Map(grades.flatMap((g) => g.bySchool.map((s) => [s.schoolId, s] as const)));
    const schoolListStable = districtOnly
      ? []
      : allSchoolIds.map((sid, idx) => ({ schoolId: sid, schoolName: byId.get(sid)?.schoolName ?? `School ${sid}`, colorIndex: idx }));
    const chartData = grades.map((gr) => {
      const out: Record<string, string | number | null> = {
        name: gr.displayName,
        benchmarkFloor: gr.benchmarkFloor,
        benchmarkTarget: gr.benchmarkTarget,
        districtMean: gr.district.median,
      };
      allSchoolIds.forEach((sid) => {
        const s = gr.bySchool.find((x) => x.schoolId === sid);
        out[`school_${sid}`] = s?.median ?? null;
      });
      return out;
    });
    const gapChartData = grades.map((gr) => {
      const out: Record<string, string | number | null> = { name: gr.displayName };
      if (districtOnly) {
        // Only show a bar when the grade has actual district data (n > 0, median set)
        out['District'] = gr.district.n > 0 && gr.district.median != null ? gr.district.median - gr.benchmarkFloor : null;
      } else {
        gr.bySchool.forEach((s) => {
          if (selectedSchools.includes(s.schoolId)) {
            out[s.schoolName] = s.median != null ? s.median - gr.benchmarkFloor : null;
          }
        });
      }
      return out;
    });
    const gapSchoolList = districtOnly
      ? [{ schoolId: 0, schoolName: 'District', colorIndex: 0 }]
      : schoolListStable;
    return { chartData, schoolList: schoolListStable, gapChartData, gapSchoolList };
  }, [lexileAggregateData, selectedSchools]);

  const lexileGapSchoolList = lexileAggregateChartStable.gapSchoolList ?? lexileAggregateChartStable.schoolList;

  const lexileDistributionStable = useMemo(() => {
    if (!lexileData || selectedGrades.length !== 1) return null;
    const bands = lexileData.lexileBandDistribution ?? [];
    const bySchool = lexileData.lexileBySchool ?? [];
    const schoolNames = bySchool.map((s) => s.schoolName);
    const barKeys = schoolNames.length > 0 ? schoolNames : ['district'];
    const colors: Record<string, string> = { district: '#6b7280' };
    schoolNames.forEach((name, i) => {
      colors[name] = LEXILE_SCHOOL_COLORS[i % LEXILE_SCHOOL_COLORS.length];
    });

    const bandLabels = bands.map((b) => b.band);
    const bMin = lexileData.benchmarkMin ?? null;
    const bMax = lexileData.benchmarkMax ?? null;
    let benchmarkBandStart: string | null = null;
    let benchmarkBandEnd: string | null = null;
    if (bMin != null && bMax != null && bandLabels.length > 0) {
      for (let i = 0; i < bandLabels.length; i++) {
        const [bandLo, bandHi] = parseLexileBandRangeLabel(bandLabels[i]);
        if (bandHi > bMin && bandLo < bMax) {
          if (benchmarkBandStart == null) benchmarkBandStart = bandLabels[i];
          benchmarkBandEnd = bandLabels[i];
        }
      }
    }
    const showBenchmarkZone = !!(benchmarkBandStart && benchmarkBandEnd);

    const chartData = bands.map((row) => {
      const out: Record<string, string | number> = { name: row.band };
      out.district = Number(row.district);
      schoolNames.forEach((name) => {
        const v = row[name];
        if (v !== undefined && v !== 'district' && v !== 'band' && v !== 'bandOrder') out[name] = Number(v);
      });
      return out;
    });

    const maxPct = Math.max(30, ...chartData.flatMap((r) => barKeys.map((k) => Number(r[k] ?? 0))));
    const yDomainMax = Math.ceil(maxPct / 10) * 10 + 10;

    return {
      bandsCount: bands.length,
      barKeys,
      colors,
      chartData,
      yDomainMax,
      showBenchmarkZone,
      benchmarkBandStart,
      benchmarkBandEnd,
    };
  }, [lexileData, selectedGrades, selectedSchools]);

  // Lexile Profile cards: district first, then each school with data (real API data)
  const lexileProfiles = useMemo(() => {
    if (!lexileData || selectedGrades.length !== 1) return [];
    const bands = lexileData.lexileBandDistribution ?? [];
    const bMin = lexileData.benchmarkMin ?? 0;
    const bMax = lexileData.benchmarkMax ?? 1000;
    type ProfileItem = {
      name: string;
      median: number;
      lowest: number;
      p25: number;
      p75: number;
      highest: number;
      atBenchmarkPct: number;
      bands: { label: string; pct: number; color: string; urgent?: boolean }[];
      summary: string;
      status: 'on-track' | 'priority' | 'above-avg';
    };
    const list: ProfileItem[] = [];
    const district = lexileData.lexile;
    if (district && district.n > 0 && district.median != null && district.p25 != null && district.p75 != null) {
      const lowest = district.min ?? district.p25;
      const highest = district.max ?? district.p75;
      const atBenchmarkPct = district.atBenchmarkPct ?? 0;
      const status: ProfileItem['status'] =
        (district.median > (lexileData.benchmarkMax ?? 0)) || atBenchmarkPct >= 65
          ? 'above-avg'
          : (district.median >= (lexileData.benchmarkMin ?? 0) && district.median <= (lexileData.benchmarkMax ?? 9999)) || atBenchmarkPct >= 45
            ? 'on-track'
            : 'priority';
      const profileBands = buildLexileProfileBands(bands, 'district', bMin, bMax);
      const belowPct = profileBands[0]?.pct ?? 0;
      const summary =
        status === 'above-avg'
          ? `District median (${district.median}L) is above benchmark. ${atBenchmarkPct}% at benchmark.`
          : status === 'on-track'
            ? `District median in benchmark range. ${belowPct}% below ${bMin}L may need support. ${atBenchmarkPct}% at benchmark.`
            : `District median below benchmark. ${belowPct}% below ${bMin}L – consider targeted intervention. ${atBenchmarkPct}% at benchmark.`;
      list.push({
        name: 'District',
        median: district.median,
        lowest,
        p25: district.p25,
        p75: district.p75,
        highest,
        atBenchmarkPct,
        bands: profileBands,
        summary,
        status,
      });
    }
    (lexileData.lexileBySchool ?? []).forEach((s) => {
      if (s.n === 0 || s.median == null || s.p25 == null || s.p75 == null) return;
      const lowest = s.min ?? s.p25;
      const highest = s.max ?? s.p75;
      const atBenchmarkPct = s.atBenchmarkPct ?? 0;
      const status: ProfileItem['status'] =
        (s.median > (lexileData.benchmarkMax ?? 0)) || atBenchmarkPct >= 65
          ? 'above-avg'
          : (s.median >= (lexileData.benchmarkMin ?? 0) && s.median <= (lexileData.benchmarkMax ?? 9999)) || atBenchmarkPct >= 45
            ? 'on-track'
            : 'priority';
      const profileBands = buildLexileProfileBands(bands, s.schoolName, bMin, bMax);
      const belowPct = profileBands[0]?.pct ?? 0;
      const summary =
        status === 'above-avg'
          ? `${s.schoolName} median (${s.median}L) is above benchmark. ${atBenchmarkPct}% at benchmark.`
          : status === 'on-track'
            ? `Median in benchmark range. ${belowPct}% below ${bMin}L may need support. ${atBenchmarkPct}% at benchmark.`
            : `${belowPct}% of students below ${bMin}L – consider intervention. Median ${s.median}L; ${atBenchmarkPct}% at benchmark.`;
      list.push({
        name: s.schoolName,
        median: s.median,
        lowest,
        p25: s.p25,
        p75: s.p75,
        highest,
        atBenchmarkPct,
        bands: profileBands,
        summary,
        status,
      });
    });
    return list;
  }, [lexileData, selectedGrades, grades]);

  useEffect(() => {
    subjectsAPI.getAll().then(setSubjects).catch(() => setSubjects([]));
  }, []);

  // Load all competencies to derive frameworks (top-level = no parent)
  useEffect(() => {
    competenciesAPI
      .getAll(1, 1000)
      .then((res: { competencies?: any[] }) => {
        const list = res.competencies || [];
        setAllCompetencies(list);
        if (list.length > 0 && selectedFrameworkId === null) {
          const topLevel = list.find((c: any) => (c.parent_id ?? 0) === 0);
          if (topLevel) setSelectedFrameworkId(topLevel.id);
        }
      })
      .catch(() => setAllCompetencies([]));
  }, []);

  useEffect(() => {
    const load = async () => {
      const all: Array<{ id: number; username: string; firstName?: string; lastName?: string; schoolName?: string; gradeName?: string }> = [];
      if (selectedSchools.length > 0 && selectedGrades.length > 0) {
        for (const schoolId of selectedSchools) {
          for (const gradeId of selectedGrades) {
            try {
              const list = await studentsAPI.getBySchoolAndGrade(schoolId, gradeId);
              all.push(...list);
            } catch {
              // skip
            }
          }
        }
      } else if (selectedGrades.length > 0) {
        for (const school of schools) {
          for (const gradeId of selectedGrades) {
            try {
              const list = await studentsAPI.getBySchoolAndGrade(school.id, gradeId);
              all.push(...list);
            } catch {
              // skip
            }
          }
        }
      } else if (selectedSchools.length > 0) {
        for (const schoolId of selectedSchools) {
          for (const grade of grades) {
            try {
              const list = await studentsAPI.getBySchoolAndGrade(schoolId, grade.id);
              all.push(...list);
            } catch {
              // skip
            }
          }
        }
      } else if (schools.length > 0 && grades.length > 0) {
        // All schools & all grades: load students from every school×grade so dropdown has options (e.g. Student Analysis)
        for (const school of schools) {
          for (const grade of grades) {
            try {
              const list = await studentsAPI.getBySchoolAndGrade(school.id, grade.id);
              all.push(...list);
            } catch {
              // skip
            }
          }
        }
      }
      const unique = Array.from(new Map(all.map((s) => [s.id, s])).values()).map((s: any) => ({
        ...s,
        schoolName: s.schoolName ?? s.school_name ?? undefined,
        gradeName: s.gradeName ?? s.grade_name ?? undefined,
      }));
      setFilteredStudents(unique);
    };
    load();
  }, [selectedSchools, selectedGrades, schools, grades]);

  // When leaving Student Analysis, clear student selection; when filteredStudents change, keep only valid IDs
  useEffect(() => {
    if (reportSubSection !== 'student-analysis') {
      setSelectedStudents([]);
      return;
    }
    const idSet = new Set(filteredStudents.map((s) => s.id));
    setSelectedStudents((prev) => prev.filter((id) => idSet.has(id)));
  }, [reportSubSection, filteredStudents]);

  useEffect(() => {
    const filters: any = {};
    if (selectedSchools.length === 1) filters.schoolId = selectedSchools[0];
    else if (selectedSchools.length > 1) filters.schoolIds = selectedSchools;
    if (selectedGrades.length === 1) filters.gradeId = selectedGrades[0];
    else if (selectedGrades.length > 1) filters.gradeIds = selectedGrades;

    adminAPI
      .getSubjectPerformance(filters)
      .then((res: any) =>
        setPerfData({
          subjectPerformance: res.subjectPerformance || [],
          districtPerformance: res.districtPerformance || [],
          schoolBreakdown: res.schoolBreakdown || [],
          subjectBandDistribution: res.subjectBandDistribution || [],
          schoolProficientPlus: res.schoolProficientPlus || [],
          districtProficientPlus: res.districtProficientPlus ?? null,
          growthRates: res.growthRates || [],
          yearTrends: res.yearTrends || [],
        })
      )
      .catch(() => setPerfData(null));
  }, [selectedSchools, selectedGrades]);

  useEffect(() => {
    // Load competency (band distribution): all schools when none selected, one school, or multiple schools aggregated
    const gradeId =
      selectedGrades.length >= 1 ? selectedGrades[0] : undefined;
    const subjectId =
      selectedSubjects.length >= 1 ? selectedSubjects[0] : undefined;
    const filters: { schoolId?: number; schoolIds?: number[]; gradeId?: number; subjectId?: number; year?: number } = {};
    if (selectedSchools.length === 1) {
      filters.schoolId = selectedSchools[0];
    } else if (selectedSchools.length > 1) {
      filters.schoolIds = selectedSchools;
    }
    if (gradeId) filters.gradeId = gradeId;
    if (subjectId) filters.subjectId = subjectId;
    // Do not send year so backend returns all competency data; filtering by current year often excludes 2024–25 assessments
    setCompetencyLoading(true);
    adminAPI
      .getCompetencyMastery(filters)
      .then((res: any) =>
        setCompetencyData({
          competencyMastery: res.competencyMastery || [],
          schoolCompetencyMastery: res.schoolCompetencyMastery || [],
          gradeCompetencyMastery: res.gradeCompetencyMastery || [],
          competencyMasteryBySchool: res.competencyMasteryBySchool || [],
        })
      )
      .catch(() => setCompetencyData(null))
      .finally(() => setCompetencyLoading(false));
  }, [selectedSchools, selectedGrades, selectedSubjects]);

  // Fetch AI-generated 1-2 line summary for competency chart (below chart), using actual school/grade and competency names
  useEffect(() => {
    if (!competencyData || selectedFrameworkId == null || !allCompetencies.length) {
      setCompetencySummaryText('');
      return;
    }
    const getIdsUnderFramework = (fid: number) => {
      const ids = new Set<number>([fid]);
      let added = true;
      while (added) {
        added = false;
        allCompetencies.forEach((c) => {
          const pid = c.parent_id ?? 0;
          if (pid && ids.has(pid) && !ids.has(c.id)) {
            ids.add(c.id);
            added = true;
          }
        });
      }
      return ids;
    };
    const ids = getIdsUnderFramework(selectedFrameworkId);
    const getPctRow = (c: any) => {
      const total = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0);
      return total ? (Number(c.proficient_count || 0) / total) * 100 : 0;
    };

    const bySchool = competencyData.competencyMasteryBySchool;
    if (bySchool?.length === 2) {
      const [s1, s2] = bySchool;
      const list1 = (s1.competencyMastery || []).filter((c: any) => ids.has(Number(c.competency_id)));
      const list2 = (s2.competencyMastery || []).filter((c: any) => ids.has(Number(c.competency_id)));
      const byId1 = new Map(list1.map((c: any) => [Number(c.competency_id), c]));
      const byId2 = new Map(list2.map((c: any) => [Number(c.competency_id), c]));
      const allIds = new Set([...byId1.keys(), ...byId2.keys()]);
      const competencies = Array.from(allIds).map((cid) => {
        const c1 = byId1.get(cid);
        const c2 = byId2.get(cid);
        const code = c1?.competency_code || c2?.competency_code || '';
        const name = c1?.competency_name || c2?.competency_name || code;
        return {
          code,
          name,
          pctA: c1 ? getPctRow(c1) : 0,
          pctB: c2 ? getPctRow(c2) : 0
        };
      });
      if (competencies.length === 0) {
        setCompetencySummaryText('');
        return;
      }
      setCompetencySummaryLoading(true);
      adminAPI
        .postCompetencyChartSummary({
          mode: 'schools',
          entityAName: s1.schoolName,
          entityBName: s2.schoolName,
          competencies
        })
        .then((res) => setCompetencySummaryText(res.summary || ''))
        .catch(() => setCompetencySummaryText(''))
        .finally(() => setCompetencySummaryLoading(false));
      return;
    }

    const list = (competencyData.competencyMastery || []).filter((c: any) => ids.has(Number(c.competency_id)));
    if (list.length === 0) {
      setCompetencySummaryText('');
      return;
    }
    const entityAName = selectedSchools.length === 1 && schools.length
      ? (schools.find((s) => s.id === selectedSchools[0])?.name || 'School')
      : selectedGrades.length === 1 && grades.length
        ? (grades.find((g) => g.id === selectedGrades[0])?.display_name || 'Grade')
        : 'Overall';
    setCompetencySummaryLoading(true);
    adminAPI
      .postCompetencyChartSummary({
        mode: 'single',
        entityAName,
        competencies: list.map((c: any) => ({
          code: c.competency_code || '',
          name: c.competency_name || c.competency_code || '',
          pctA: getPctRow(c)
        }))
      })
      .then((res) => setCompetencySummaryText(res.summary || ''))
      .catch(() => setCompetencySummaryText(''))
      .finally(() => setCompetencySummaryLoading(false));
  }, [competencyData, selectedFrameworkId, allCompetencies, schools, grades, selectedSchools, selectedGrades]);

  useEffect(() => {
    if (!dokData?.dokLevels?.length) {
      setDokSummaryText('');
      return;
    }
    const bySchool = dokData.dokBySchool;
    if (bySchool?.length === 2) {
      const [s1, s2] = bySchool;
      const dokLevels = [1, 2, 3, 4].map((level) => {
        const d1 = s1.dokLevels.find((d) => d.dokLevel === level);
        const d2 = s2.dokLevels.find((d) => d.dokLevel === level);
        const names: Record<number, string> = { 1: 'Recall', 2: 'Skill/Concept', 3: 'Strategic Thinking', 4: 'Extended Thinking' };
        return {
          level,
          name: names[level],
          pctA: d1?.pct ?? 0,
          pctB: d2?.pct ?? 0,
        };
      });
      setDokSummaryLoading(true);
      adminAPI
        .postDokChartSummary({
          mode: 'schools',
          entityAName: s1.schoolName,
          entityBName: s2.schoolName,
          dokLevels,
        })
        .then((res) => setDokSummaryText(res.summary || ''))
        .catch(() => setDokSummaryText(''))
        .finally(() => setDokSummaryLoading(false));
      return;
    }
    const entityAName =
      selectedSchools.length === 1 && schools.length
        ? schools.find((s) => s.id === selectedSchools[0])?.name || 'School'
        : selectedGrades.length === 1 && grades.length
          ? grades.find((g) => g.id === selectedGrades[0])?.display_name || 'Grade'
          : 'Overall';
    const dokLevels = (dokData.dokLevels || []).map((d) => {
      const names: Record<number, string> = { 1: 'Recall', 2: 'Skill/Concept', 3: 'Strategic Thinking', 4: 'Extended Thinking' };
      return { level: d.dokLevel, name: names[d.dokLevel] || `DOK ${d.dokLevel}`, pctA: d.pct };
    });
    setDokSummaryLoading(true);
    adminAPI
      .postDokChartSummary({ mode: 'single', entityAName, dokLevels })
      .then((res) => setDokSummaryText(res.summary || ''))
      .catch(() => setDokSummaryText(''))
      .finally(() => setDokSummaryLoading(false));
  }, [dokData, schools, grades, selectedSchools, selectedGrades]);

  useEffect(() => {
    if (!lexileData) {
      setLexileSummaryText('');
      return;
    }
    const bySchool = lexileData.lexileBySchool;
    if (bySchool?.length === 2) {
      const [s1, s2] = bySchool;
      setLexileSummaryLoading(true);
      adminAPI
        .postLexileChartSummary({
          mode: 'schools',
          entityAName: s1.schoolName,
          entityBName: s2.schoolName,
          schools: [s1, s2],
          benchmarkMin: lexileData.benchmarkMin ?? undefined,
          benchmarkMax: lexileData.benchmarkMax ?? undefined,
        })
        .then((res) => setLexileSummaryText(res.summary || ''))
        .catch(() => setLexileSummaryText(''))
        .finally(() => setLexileSummaryLoading(false));
      return;
    }
    if (lexileData.lexile && lexileData.lexile.n > 0 && lexileData.lexile.median != null && lexileData.lexile.p25 != null && lexileData.lexile.p75 != null) {
      const entityAName =
        selectedSchools.length === 1 && schools.length
          ? schools.find((s) => s.id === selectedSchools[0])?.name || 'School'
          : selectedGrades.length === 1 && grades.length
            ? grades.find((g) => g.id === selectedGrades[0])?.display_name || 'Grade'
            : 'Overall';
      setLexileSummaryLoading(true);
      adminAPI
        .postLexileChartSummary({
          mode: 'single',
          entityAName,
          single: {
            median: lexileData.lexile.median,
            p25: lexileData.lexile.p25,
            p75: lexileData.lexile.p75,
            atBenchmarkPct: lexileData.lexile.atBenchmarkPct ?? undefined,
          },
          benchmarkMin: lexileData.benchmarkMin ?? undefined,
          benchmarkMax: lexileData.benchmarkMax ?? undefined,
        })
        .then((res) => setLexileSummaryText(res.summary || ''))
        .catch(() => setLexileSummaryText(''))
        .finally(() => setLexileSummaryLoading(false));
    } else {
      setLexileSummaryText('');
    }
  }, [lexileData, schools, grades, selectedSchools, selectedGrades]);

  useEffect(() => {
    adminAPI
      .getGrowthData({
        schoolIds: selectedSchools.length > 0 ? selectedSchools : undefined,
        gradeIds: selectedGrades.length > 0 ? selectedGrades : undefined,
        studentIds: selectedStudents.length > 0 ? selectedStudents : undefined,
        subjectIds: selectedSubjects.length > 0 ? selectedSubjects : undefined,
      })
      .then(setGrowthData)
      .catch(() => setGrowthData(null));
  }, [selectedSchools, selectedGrades, selectedStudents, selectedSubjects]);

  // Student Analysis roster: fetch growth for all filtered students (for scatter + table)
  useEffect(() => {
    if (reportSubSection !== 'student-analysis' || filteredStudents.length === 0) {
      setStudentRosterGrowthData(null);
      return;
    }
    const subjectIds = selectedSubjects.length > 0 ? selectedSubjects : (subjects[0] ? [subjects[0].id] : []);
    const rosterStudentIds = filteredStudents.slice(0, 150).map((s) => s.id);
    adminAPI
      .getGrowthData({
        schoolIds: selectedSchools.length > 0 ? selectedSchools : undefined,
        gradeIds: selectedGrades.length > 0 ? selectedGrades : undefined,
        studentIds: rosterStudentIds,
        subjectIds: subjectIds.length > 0 ? subjectIds : undefined,
      })
      .then(setStudentRosterGrowthData)
      .catch(() => setStudentRosterGrowthData(null));
  }, [reportSubSection, filteredStudents, selectedSchools, selectedGrades, selectedSubjects, subjects]);

  useEffect(() => {
    if (reportSubSection !== 'growth') {
      setCompletionByGrade((prev) => (prev ? null : prev));
      setCompletionByGradeLoading(false);
      return;
    }
    setCompletionByGradeLoading(true);
    const schoolId = selectedSchools.length === 1 ? selectedSchools[0] : undefined;
    adminAPI
      .getAssessmentCompletionByGrade(schoolId)
      .then((res: { grades?: Array<{ grade: number; gradeName: string; completionRate: number; totalAssigned: number; totalCompleted: number }>; summary?: { overallCompletionRate: number } }) => {
        setCompletionByGrade(res?.grades?.length ? { grades: res.grades, summary: res.summary } : null);
      })
      .catch(() => setCompletionByGrade(null))
      .finally(() => setCompletionByGradeLoading(false));
  }, [reportSubSection, selectedSchools]);

  useEffect(() => {
    setDokLoading(true);
    adminAPI
      .getDokReport({
        schoolIds: selectedSchools.length > 0 ? selectedSchools : undefined,
        gradeId: selectedGrades.length === 1 ? selectedGrades[0] : undefined,
        subjectId: selectedSubjects.length === 1 ? selectedSubjects[0] : undefined,
      })
      .then(setDokData)
      .catch(() => setDokData(null))
      .finally(() => setDokLoading(false));
  }, [selectedSchools, selectedGrades, selectedSubjects]);

  useEffect(() => {
    setLexileLoading(true);
    adminAPI
      .getLexileDistribution({
        schoolIds: selectedSchools.length > 0 ? selectedSchools : undefined,
        gradeId: selectedGrades.length === 1 ? selectedGrades[0] : undefined,
        subjectId: selectedSubjects.length === 1 ? selectedSubjects[0] : undefined,
      })
      .then(setLexileData)
      .catch(() => setLexileData(null))
      .finally(() => setLexileLoading(false));
  }, [selectedSchools, selectedGrades, selectedSubjects]);

  useEffect(() => {
    if (reportSubSection !== 'lexile') {
      // Avoid render loops from repeatedly setting the same null value
      setLexileAggregateData((prev) => (prev ? null : prev));
      setLexileAggregateLoading(false);
      return;
    }
    setLexileAggregateLoading(true);
    adminAPI
      .getLexileAggregate({
        schoolIds: selectedSchools.length > 0 ? selectedSchools : undefined,
        subjectId: selectedSubjects.length === 1 ? selectedSubjects[0] : undefined,
      })
      .then(setLexileAggregateData)
      .catch(() => setLexileAggregateData(null))
      .finally(() => setLexileAggregateLoading(false));
  }, [reportSubSection, selectedSchools, selectedGrades, selectedSubjects]);

  useEffect(() => {
    if (reportSubSection !== 'lexile' || selectedGrades.length !== 1) {
      setLexileGrowthOverTimeData((prev) => (prev ? null : prev));
      setLexileGrowthOverTimeLoading(false);
      return;
    }
    setLexileGrowthOverTimeLoading(true);
    adminAPI
      .getLexileGrowthOverTime({
        schoolIds: selectedSchools.length > 0 ? selectedSchools : undefined,
        gradeId: selectedGrades[0],
        subjectId: selectedSubjects.length === 1 ? selectedSubjects[0] : undefined,
      })
      .then(setLexileGrowthOverTimeData)
      .catch(() => setLexileGrowthOverTimeData(null))
      .finally(() => setLexileGrowthOverTimeLoading(false));
  }, [reportSubSection, selectedSchools, selectedGrades, selectedSubjects]);

  useEffect(() => {
    setBandCorrectnessLoading(true);
    adminAPI
      .getDifficultyBandReport({
        schoolIds: selectedSchools.length > 0 ? selectedSchools : undefined,
        gradeId: selectedGrades.length === 1 ? selectedGrades[0] : undefined,
        gradeIds: selectedGrades.length >= 2 ? selectedGrades : undefined,
        subjectId: selectedSubjects.length === 1 ? selectedSubjects[0] : undefined,
      })
      .then(setBandCorrectnessData)
      .catch(() => setBandCorrectnessData(null))
      .finally(() => setBandCorrectnessLoading(false));
  }, [selectedSchools, selectedGrades, selectedSubjects]);

  const hasEnoughGrowthData =
    growthData &&
    ((growthData.classAverages?.length ?? 0) >= 2 ||
      (growthData.schoolAverages?.length ?? 0) >= 2 ||
      (growthData.districtAverages?.length ?? 0) >= 2 ||
      (growthData.studentScores?.length ?? 0) >= 2);

  /** Student Analysis: roster rows from roster growth data (score, growth, band per student) */
  const studentAnalysisRosterRows = useMemo(() => {
    const data = studentRosterGrowthData?.studentScores;
    const students = filteredStudents;
    if (!data?.length || !students.length) return [];
    const byStudent = new Map<number, { ritScore: number; year: number; ap: string }[]>();
    for (const row of data) {
      const sid = row.studentId ?? (row as any).student_id;
      if (sid == null) continue;
      const list = byStudent.get(sid) ?? [];
      list.push({
        ritScore: Number(row.ritScore),
        year: Number(row.year),
        ap: String(row.assessmentPeriod || '').toUpperCase(),
      });
      byStudent.set(sid, list);
    }
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const out: Array<{
      studentId: number;
      name: string;
      schoolName: string;
      gradeName: string;
      score: number;
      growth: number;
      band: string;
      bandColor: string;
      series: number[];
    }> = [];
    for (const [sid, points] of byStudent.entries()) {
      const s = studentMap.get(sid);
      if (!s) continue;
      const sorted = [...points].sort((a, b) => a.year - b.year || (a.ap === 'BOY' ? 0 : 1) - (b.ap === 'BOY' ? 0 : 1));
      if (sorted.length === 0) continue;
      const first = sorted[0].ritScore;
      const last = sorted[sorted.length - 1].ritScore;
      const growth = last - first;
      const { band, color: bandColor } = ritScoreToBand(last);
      out.push({
        studentId: sid,
        name: [s.firstName, s.lastName].filter(Boolean).join(' ') || s.username || `Student ${sid}`,
        schoolName: s.schoolName ?? '—',
        gradeName: s.gradeName ?? '—',
        score: Math.round(last),
        growth,
        band,
        bandColor,
        series: sorted.map((p) => p.ritScore),
      });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [studentRosterGrowthData?.studentScores, filteredStudents]);

  const hubCards: { id: ReportSection; title: string; desc: string; cta: string; color: string }[] = [
    { id: 'overview', title: 'Overview', desc: 'School-wide performance at a glance — subject scores, band distribution, and one-line takeaway per subject.', cta: '→ How are we doing overall?', color: 'blue' },
    { id: 'competency', title: 'Competency Deep Dive', desc: 'Per-competency breakdown with proficient / developing / struggling counts, actionable wording, and heatmap.', cta: '→ Where are we strong or weak?', color: 'green' },
    { id: 'growth', title: 'Growth & Trends', desc: 'Growth over time, completion by grade, band distribution across periods, and Lexile summary for English.', cta: '→ How are scores changing over time?', color: 'amber' },
    { id: 'comparisons', title: 'Comparisons', desc: 'Compare 2+ schools, classes, or students. See who leads per competency with side-by-side data.', cta: '→ Compare schools, classes, students', color: 'rose' },
    { id: 'actionables', title: 'Actionables', desc: 'One place for "What to do next" — per school, per grade, per competency. Concrete next steps from your data.', cta: '→ What should we do next?', color: 'purple' },
    { id: 'standards', title: 'Standards Performance', desc: '% Proficient+ per standard by school. CCSS ELA / Math · Grade · Year.', cta: '→ Standards-level view', color: 'sky' },
    { id: 'students', title: 'Student vs Student', desc: 'Compare growth and latest scores for two or more students. Competency comparison and takeaway.', cta: '→ Compare students', color: 'teal' },
  ];

  const totalStudents =
    perfData?.subjectPerformance?.reduce((acc: number, s: any) => acc + Number(s.student_count || 0), 0) ?? 0;
  const subjectNames =
    perfData?.subjectPerformance?.map((s: any) => ({ id: s.subject_id, name: s.subject_name })) ?? [];
  const bandDistributionFromCompetency = () => {
    if (!competencyData?.competencyMastery?.length) return null;
    let proficient = 0,
      developing = 0,
      struggling = 0;
    competencyData.competencyMastery.forEach((c: any) => {
      proficient += Number(c.proficient_count || 0);
      developing += Number(c.developing_count || 0);
      struggling += Number(c.struggling_count || 0);
    });
    const total = proficient + developing + struggling;
    if (total === 0) return null;
    return [
      { band: 'Proficient+', pct: (proficient / total) * 100, color: BAND_COLORS.Proficient },
      { band: 'Developing', pct: (developing / total) * 100, color: BAND_COLORS.Developing },
      { band: 'Beginning', pct: (struggling / total) * 100, color: BAND_COLORS.Beginning },
    ];
  };

  // RIT-based band distribution per subject (from subjectBandDistribution API)
  const bandSegmentsFromRitRow = (row: any) => {
    const beg = Number(row.beginning_count || 0);
    const dev = Number(row.developing_count || 0);
    const app = Number(row.approaching_count || 0);
    const prof = Number(row.proficient_count || 0);
    const adv = Number(row.advanced_count || 0);
    const total = beg + dev + app + prof + adv;
    if (total === 0) return null;
    return [
      { band: 'Beginning', pct: (beg / total) * 100, color: BAND_COLORS.Beginning },
      { band: 'Developing', pct: (dev / total) * 100, color: BAND_COLORS.Developing },
      { band: 'Approaching', pct: (app / total) * 100, color: BAND_COLORS.Approaching },
      { band: 'Proficient', pct: (prof / total) * 100, color: BAND_COLORS.Proficient },
      { band: 'Advanced', pct: (adv / total) * 100, color: BAND_COLORS.Advanced },
    ];
  };

  const bandDist = bandDistributionFromCompetency();
  const hasRitBands = (perfData?.subjectBandDistribution?.length ?? 0) > 0;

  // Competency frameworks = top-level competencies (no parent)
  const frameworks = allCompetencies.filter((c) => (c.parent_id ?? 0) === 0);
  const getCompetencyIdsUnderFramework = (frameworkId: number): Set<number> => {
    const ids = new Set<number>([frameworkId]);
    let added = true;
    while (added) {
      added = false;
      allCompetencies.forEach((c) => {
        const pid = c.parent_id ?? 0;
        if (pid && ids.has(pid) && !ids.has(c.id)) {
          ids.add(c.id);
          added = true;
        }
      });
    }
    return ids;
  };
  const competencyIdsInSelectedFramework =
    selectedFrameworkId !== null ? getCompetencyIdsUnderFramework(selectedFrameworkId) : new Set<number>();
  const masteryForFramework =
    competencyData?.competencyMastery?.filter((c: any) => competencyIdsInSelectedFramework.has(Number(c.competency_id))) ?? [];
  const comparisonBySchool = competencyData?.competencyMasteryBySchool?.length === 2 ? competencyData.competencyMasteryBySchool : null;
  const masteryForFrameworkBySchool = comparisonBySchool
    ? comparisonBySchool.map((s) => ({
        schoolId: s.schoolId,
        schoolName: s.schoolName,
        mastery: (s.competencyMastery || []).filter((c: any) => competencyIdsInSelectedFramework.has(Number(c.competency_id))),
      }))
    : null;
  const pctProficientColor = (pct: number) =>
    pct >= 70 ? BAND_COLORS.Proficient : pct >= 50 ? BAND_COLORS.Developing : BAND_COLORS.Beginning;
  // Comparison view: blue = leading school or both 90+; red = trailing or both below 50%
  const comparisonBarColors = (pct1: number, pct2: number): { color1: string; color2: string } => {
    const blue = '#4fc3f7';
    const red = '#f06292';
    if (pct1 >= 90 && pct2 >= 90) return { color1: blue, color2: blue };
    if (pct1 < 50 && pct2 < 50) return { color1: red, color2: red };
    if (pct1 > pct2) return { color1: blue, color2: red };
    if (pct2 > pct1) return { color1: red, color2: blue };
    return { color1: red, color2: red };
  };
  const getPct = (c: any) => {
    const total = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0);
    return total ? (Number(c.proficient_count || 0) / total) * 100 : 0;
  };

  // Fetch AI-generated actionable interpretations — ONE request per framework (+ one per school when 2 schools)
  useEffect(() => {
    if (reportSubSection !== 'competencies' || selectedFrameworkId == null || !competencyData?.competencyMastery?.length || !allCompetencies.length) {
      return;
    }
    const framework = allCompetencies.find((c) => c.id === selectedFrameworkId);
    const masteryByChildId = new Map(masteryForFramework.map((c: any) => [Number(c.competency_id), c]));
    const getChildPctForOverview = (childId: number): number => {
      const m = masteryByChildId.get(childId);
      if (m) {
        const total = Number(m.proficient_count || 0) + Number(m.developing_count || 0) + Number(m.struggling_count || 0);
        return total ? Math.round((Number(m.proficient_count || 0) / total) * 100) : 0;
      }
      const descendantIds = getCompetencyIdsUnderFramework(childId);
      let prof = 0, total = 0;
      masteryForFramework.forEach((row: any) => {
        if (descendantIds.has(Number(row.competency_id))) {
          prof += Number(row.proficient_count || 0);
          total += Number(row.proficient_count || 0) + Number(row.developing_count || 0) + Number(row.struggling_count || 0);
        }
      });
      return total ? Math.round((prof / total) * 100) : 0;
    };
    const getChildPctFromMastery = (masteryList: any[], childId: number): number => {
      const byId = new Map((masteryList || []).map((m: any) => [Number(m.competency_id), m]));
      const m = byId.get(childId);
      if (m) {
        const total = Number(m.proficient_count || 0) + Number(m.developing_count || 0) + Number(m.struggling_count || 0);
        return total ? Math.round((Number(m.proficient_count || 0) / total) * 100) : 0;
      }
      const descendantIds = getCompetencyIdsUnderFramework(childId);
      let prof = 0, total = 0;
      (masteryList || []).forEach((row: any) => {
        if (descendantIds.has(Number(row.competency_id))) {
          prof += Number(row.proficient_count || 0);
          total += Number(row.proficient_count || 0) + Number(row.developing_count || 0) + Number(row.struggling_count || 0);
        }
      });
      return total ? Math.round((prof / total) * 100) : 0;
    };
    let sumProficient = 0, sumTotal = 0;
    masteryForFramework.forEach((c: any) => {
      const p = Number(c.proficient_count || 0), d = Number(c.developing_count || 0), s = Number(c.struggling_count || 0);
      sumProficient += p;
      sumTotal += p + d + s;
    });
    const overallPct = sumTotal > 0 ? Math.round((sumProficient / sumTotal) * 100) : 0;
    const allIdsInFramework = Array.from(competencyIdsInSelectedFramework);
    const gradeName = selectedGrades.length === 1 && grades.length ? (grades.find((g) => g.id === selectedGrades[0])?.display_name ?? '') : selectedGrades.length > 1 ? 'Multiple grades' : 'All grades';
    const subjectName = selectedSubjects.length === 1 && subjects.length ? (subjects.find((s) => s.id === selectedSubjects[0])?.name ?? '') : selectedSubjects.length > 1 ? 'Multiple subjects' : 'All subjects';

    const twoSchools = masteryForFrameworkBySchool?.length === 2;
    const requestKey = twoSchools
      ? `${selectedFrameworkId}-2schools-${masteryForFrameworkBySchool!.map((s) => s.schoolId).join(',')}-${selectedGrades.join(',')}-${selectedSubjects.join(',')}`
      : `${selectedFrameworkId}-${selectedSchools.join(',')}-${selectedGrades.join(',')}-${selectedSubjects.join(',')}-${overallPct}`;
    if (competencyOverviewRequestKeyRef.current === requestKey) return;
    competencyOverviewRequestKeyRef.current = requestKey;
    setCompetencyOverviewExpanded((prev) => new Set([...prev, selectedFrameworkId]));
    setCompetencyOverviewInterpretationsLoading(true);

    if (twoSchools) {
      const [schoolA, schoolB] = masteryForFrameworkBySchool!;
      const buildItemsForSchool = (masteryList: any[]) => [
        { competencyId: selectedFrameworkId, competencyCode: framework?.code ?? '', competencyName: framework?.name ?? 'Framework', scorePct: (() => { let p = 0, t = 0; masteryList.forEach((r: any) => { p += Number(r.proficient_count || 0); t += Number(r.proficient_count || 0) + Number(r.developing_count || 0) + Number(r.struggling_count || 0); }); return t ? Math.round((p / t) * 100) : 0; })() },
        ...allIdsInFramework.filter((id) => id !== selectedFrameworkId).map((id) => {
          const comp = allCompetencies.find((c) => c.id === id);
          return { competencyId: id, competencyCode: comp?.code ?? '', competencyName: comp?.name ?? '', scorePct: getChildPctFromMastery(masteryList, id) };
        }),
      ];
      const itemsA = buildItemsForSchool(schoolA.mastery || []);
      const itemsB = buildItemsForSchool(schoolB.mastery || []);
      Promise.all([
        adminAPI.postCompetencyOverviewInterpretations({ items: itemsA, context: { schoolNames: [schoolA.schoolName], gradeName, subjectName } }),
        adminAPI.postCompetencyOverviewInterpretations({ items: itemsB, context: { schoolNames: [schoolB.schoolName], gradeName, subjectName } }),
      ])
        .then(([resA, resB]) => {
          setCompetencyOverviewInterpretationsBySchool((prev) => ({
            ...prev,
            [schoolA.schoolId]: resA.interpretations ?? {},
            [schoolB.schoolId]: resB.interpretations ?? {},
          }));
          setCompetencyOverviewInterpretations({});
        })
        .catch(() => { competencyOverviewRequestKeyRef.current = null; })
        .finally(() => setCompetencyOverviewInterpretationsLoading(false));
    } else {
      const items = [
        { competencyId: selectedFrameworkId, competencyCode: framework?.code ?? '', competencyName: framework?.name ?? 'Framework', scorePct: overallPct },
        ...allIdsInFramework.filter((id) => id !== selectedFrameworkId).map((id) => {
          const comp = allCompetencies.find((c) => c.id === id);
          return { competencyId: id, competencyCode: comp?.code ?? '', competencyName: comp?.name ?? '', scorePct: getChildPctForOverview(id) };
        }),
      ];
      const schoolNames = selectedSchools.map((id) => schools.find((s) => s.id === id)?.name).filter(Boolean) as string[];
      adminAPI
        .postCompetencyOverviewInterpretations({
          items: items.map((i) => ({ competencyId: i.competencyId, competencyCode: i.competencyCode, competencyName: i.competencyName, scorePct: i.scorePct })),
          context: { schoolNames, gradeName, subjectName },
        })
        .then((res) => {
          setCompetencyOverviewInterpretations(res.interpretations ?? {});
          setCompetencyOverviewInterpretationsBySchool({});
        })
        .catch(() => { competencyOverviewRequestKeyRef.current = null; })
        .finally(() => setCompetencyOverviewInterpretationsLoading(false));
    }
  }, [reportSubSection, selectedFrameworkId, competencyData?.competencyMastery?.length, allCompetencies.length, selectedSchools.join(','), selectedGrades.join(','), selectedSubjects.join(','), masteryForFrameworkBySchool?.length]);

  // Fetch competency actionables (one call per framework + filters)
  React.useEffect(() => {
    if (reportSubSection !== 'competencies' || selectedFrameworkId == null) {
      // Avoid infinite render loops: only update state if it actually changes
      setCompetencyActionables((prev) => (prev.length ? [] : prev));
      setCompetencyActionablesLoading(false);
      competencyActionablesRequestKeyRef.current = null;
      return;
    }
    const framework = allCompetencies.find((c) => c.id === selectedFrameworkId);
    const schoolNames = selectedSchools.map((id) => schools.find((s) => s.id === id)?.name).filter(Boolean) as string[];
    const gradeName = selectedGrades.length === 1 ? grades.find((g) => g.id === selectedGrades[0])?.name : selectedGrades.length > 1 ? 'Multiple grades' : undefined;
    const subjectName = selectedSubjects.length === 1 ? subjectNames.find((s) => s.id === selectedSubjects[0])?.name : selectedSubjects.length > 1 ? 'Multiple subjects' : undefined;
    const requestKey = [selectedFrameworkId, schoolNames.join(','), gradeName ?? '', subjectName ?? ''].join('|');
    if (competencyActionablesRequestKeyRef.current === requestKey) return;
    competencyActionablesRequestKeyRef.current = requestKey;
    setCompetencyActionablesLoading(true);
    adminAPI
      .postCompetencyActionables({
        context: { schoolNames, gradeName, subjectName },
        frameworkName: framework?.name,
        frameworkCode: framework?.code,
      })
      .then((res) => setCompetencyActionables(res.actionables ?? []))
      .catch(() => { competencyActionablesRequestKeyRef.current = null; })
      .finally(() => setCompetencyActionablesLoading(false));
  }, [
    reportSubSection,
    selectedFrameworkId,
    allCompetencies.length,
    selectedSchools.join(','),
    selectedGrades.join(','),
    selectedSubjects.join(','),
    schoolsKey,
    grades.length,
    subjectNames.length,
  ]);

  // Stable key for "which subject IDs to fetch" (avoids effect loop from subjectNames/subjects array refs)
  const dokSubjectIdsKey = React.useMemo(() => {
    if (reportSubSection !== 'dok') return '';
    if (selectedSubjects.length > 0) return selectedSubjects.slice().sort((a, b) => a - b).join(',');
    const list = subjectNames.length ? subjectNames : subjects;
    return list.map((s: { id: number }) => s.id).sort((a, b) => a - b).join(',');
  }, [reportSubSection, selectedSubjects.join(','), subjectNames.length, subjects.length, subjectNames.map((s) => s.id).sort((a, b) => a - b).join(','), subjects.map((s) => s.id).sort((a, b) => a - b).join(',')]);

  // Memoized DOK chart data (stable references → prevents Recharts label/bar flicker)
  const dokComparisonChart = React.useMemo(() => {
    if (!dokData?.dokLevels?.length && dokData?.dokBySchool?.length !== 2) return null;
    const twoSchools = dokData.dokBySchool?.length === 2;
    const [s1, s2] = dokData.dokBySchool ?? [];
    const chartData = [1, 2, 3, 4].map((level) => {
      const out: Record<string, string | number> = { name: `DOK ${level}` };
      if (twoSchools && s1 && s2) {
        out[s1.schoolName] = s1.dokLevels.find((d) => d.dokLevel === level)?.pct ?? 0;
        out[s2.schoolName] = s2.dokLevels.find((d) => d.dokLevel === level)?.pct ?? 0;
      } else {
        out['Score %'] = dokData.dokLevels?.find((d) => d.dokLevel === level)?.pct ?? 0;
      }
      return out;
    });
    const keys = twoSchools && s1 && s2 ? [s1.schoolName, s2.schoolName] : ['Score %'];
    const colors = twoSchools ? ['#4fc3f7', '#f06292'] : ['#4fc3f7'];
    return { chartData, keys, colors, twoSchools };
  }, [dokData?.dokLevels?.length, dokData?.dokBySchool?.length, dokData?.dokLevels, dokData?.dokBySchool]);

  const dokBySubjectChart = React.useMemo(() => {
    if (!dokBySubjectData?.length) return null;
    const subjectColors = ['#4fc3f7', '#81c784', '#ffb74d'];
    const chartData = [1, 2, 3, 4].map((level) => {
      const out: Record<string, string | number> = { name: `DOK ${level}` };
      dokBySubjectData.forEach((sub) => {
        const pct = sub.dokLevels.find((d) => d.dokLevel === level)?.pct ?? 0;
        out[sub.subjectName] = pct;
      });
      return out;
    });
    const keys = dokBySubjectData.map((s) => s.subjectName);
    return { chartData, keys, subjectColors };
  }, [dokBySubjectData]);

  // Fetch DOK by subject when on DOK subsection. Single batch per (schools, grades, subject-ids); ref guard prevents request loop.
  useEffect(() => {
    if (reportSubSection !== 'dok') {
      setDokBySubjectData([]);
      dokBySubjectRequestKeyRef.current = null;
      return;
    }
    if (!dokSubjectIdsKey) return;
    const requestKey = [reportSubSection, selectedSchools.join(','), selectedGrades.join(','), dokSubjectIdsKey].join('|');
    if (dokBySubjectRequestKeyRef.current === requestKey) return;
    dokBySubjectRequestKeyRef.current = requestKey;

    const subjectIdsToFetch = dokSubjectIdsKey.split(',').map((id) => parseInt(id, 10)).filter((n) => !Number.isNaN(n));
    const allSubjectOptions = subjectNames.length > 0 ? subjectNames : subjects.map((s) => ({ id: s.id, name: s.name }));
    const subjectList = allSubjectOptions.length ? allSubjectOptions : subjectIdsToFetch.map((id) => ({ id, name: `Subject ${id}` }));

    setDokBySubjectLoading(true);
    Promise.all(
      subjectIdsToFetch.map((subjectId) =>
        adminAPI.getDokReport({
          schoolIds: selectedSchools.length > 0 ? selectedSchools : undefined,
          gradeId: selectedGrades.length === 1 ? selectedGrades[0] : undefined,
          subjectId,
        }).then((res) => ({
          subjectId,
          subjectName: subjectList.find((s) => s.id === subjectId)?.name ?? `Subject ${subjectId}`,
          dokLevels: (res.dokLevels ?? []).map((d) => ({ dokLevel: d.dokLevel, pct: d.pct })),
        }))
      )
    )
      .then(setDokBySubjectData)
      .catch(() => { dokBySubjectRequestKeyRef.current = null; setDokBySubjectData([]); })
      .finally(() => setDokBySubjectLoading(false));
  }, [reportSubSection, selectedSchools.join(','), selectedGrades.join(','), dokSubjectIdsKey]);

  // Dynamic key takeaway from band distribution and school breakdown
  const getKeyTakeaway = (): string => {
    const bands = perfData?.subjectBandDistribution ?? [];
    const breakdown = perfData?.schoolBreakdown ?? [];

    const getSubjectBandPcts = (row: any) => {
      const beg = Number(row.beginning_count || 0);
      const dev = Number(row.developing_count || 0);
      const app = Number(row.approaching_count || 0);
      const prof = Number(row.proficient_count || 0);
      const adv = Number(row.advanced_count || 0);
      const total = beg + dev + app + prof + adv;
      if (total === 0) return null;
      return {
        beginning: (beg / total) * 100,
        developing: (dev / total) * 100,
        approaching: (app / total) * 100,
        proficient: (prof / total) * 100,
        advanced: (adv / total) * 100,
        proficientPlus: ((prof + adv) / total) * 100,
        total,
      };
    };

    const findSubject = (name: string) => bands.find((r: any) => (r.subject_name || '').toLowerCase().includes(name));

    // No schools selected — overall takeaway from band distribution
    if (selectedSchools.length === 0 && bands.length > 0) {
      const maths = findSubject('math');
      const science = findSubject('science');
      const english = findSubject('english');
      const parts: string[] = [];
      let maxBeg = 0, maxBegSub = '';
      let maxProf = 0, maxProfSub = '';
      [english, maths, science].filter(Boolean).forEach((row: any) => {
        const p = getSubjectBandPcts(row);
        if (!p) return;
        const subName = (row as any).subject_name || '';
        if (p.beginning > maxBeg) { maxBeg = p.beginning; maxBegSub = subName; }
        if (p.proficientPlus > maxProf) { maxProf = p.proficientPlus; maxProfSub = subName; }
      });
      if (maxBegSub) parts.push(`${maxBegSub} has the highest share in Beginning (${Math.round(maxBeg)}%)`);
      if (maxProfSub && maxProfSub !== maxBegSub) parts.push(`${maxProfSub} leads in Proficient/Advanced (${Math.round(maxProf)}%)`);
      if (parts.length === 0) return 'Band distribution reflects current performance. Use filters to drill down by school or grade.';
      return `Across all schools, ${parts.join('. ')}.`;
    }

    // One school selected — e.g. "40% of students are in Beginning for Maths"
    if (selectedSchools.length === 1 && bands.length > 0) {
      const schoolName = schools.find(s => s.id === selectedSchools[0])?.name ?? 'This school';
      const maths = findSubject('math');
      const english = findSubject('english');
      const science = findSubject('science');
      const highlights: string[] = [];
      [maths, english, science].filter(Boolean).forEach((row: any) => {
        const p = getSubjectBandPcts(row);
        if (!p) return;
        const subName = (row as any).subject_name || '';
        if (p.beginning >= 25) highlights.push(`${Math.round(p.beginning)}% of students are in Beginning for ${subName}`);
        else if (p.proficientPlus >= 50) highlights.push(`${subName} has a strong Proficient+ share (${Math.round(p.proficientPlus)}%)`);
      });
      if (highlights.length === 0) {
        return `${schoolName}: band distribution is spread across subjects. Focus on the areas with the highest Beginning or Developing share.`;
      }
      return `${schoolName}: ${highlights.join('. ')}.`;
    }

    // Two+ schools — compare by subject averages from schoolBreakdown
    if (selectedSchools.length >= 2 && breakdown.length > 0) {
      const bySchool = new Map<number, { name: string; avgEnglish: number; avgMath: number; avgScience: number; subjectRows: any[] }>();
      breakdown.forEach((r: any) => {
        const sid = r.school_id != null ? Number(r.school_id) : null;
        if (sid == null) return;
        if (!bySchool.has(sid)) bySchool.set(sid, { name: r.school_name || `School ${sid}`, avgEnglish: 0, avgMath: 0, avgScience: 0, subjectRows: [] });
        bySchool.get(sid)!.subjectRows.push(r);
      });
      bySchool.forEach((rec) => {
        const eng = rec.subjectRows.find((r: any) => (r.subject_name || '').toLowerCase().includes('english'));
        const math = rec.subjectRows.find((r: any) => (r.subject_name || '').toLowerCase().includes('math'));
        const sci = rec.subjectRows.find((r: any) => (r.subject_name || '').toLowerCase().includes('science'));
        rec.avgEnglish = eng ? Number(eng.average_rit_score) || 0 : 0;
        rec.avgMath = math ? Number(math.average_rit_score) || 0 : 0;
        rec.avgScience = sci ? Number(sci.average_rit_score) || 0 : 0;
      });
      const rows = Array.from(bySchool.entries()).map(([id, rec]) => ({ id, ...rec }));
      const subs = [
        { key: 'avgEnglish' as const, label: 'English' },
        { key: 'avgMath' as const, label: 'Maths' },
        { key: 'avgScience' as const, label: 'Science' },
      ];
      const leaderBySub: { subject: string; schoolName: string }[] = [];
      subs.forEach(({ key, label }) => {
        let best = -1, bestName = '';
        rows.forEach(({ name, ...r }) => {
          const v = r[key];
          if (v != null && v > best) { best = v; bestName = name; }
        });
        if (bestName) leaderBySub.push({ subject: label, schoolName: bestName });
      });
      const byLeader = new Map<string, string[]>();
      leaderBySub.forEach(({ schoolName, subject }) => {
        if (!byLeader.has(schoolName)) byLeader.set(schoolName, []);
        byLeader.get(schoolName)!.push(subject);
      });
      const parts = Array.from(byLeader.entries()).map(([school, subjects]) => `${school} leads in ${subjects.join(' and ')}`);
      if (parts.length === 0) return 'Compare school-level stats in the table below.';
      return parts.join('. ') + '.';
    }

    if (bands.length > 0) return 'Band distribution reflects current performance. Use the table below for school-level comparison.';
    return 'Select schools and optionally a grade to see band distribution and key takeaways.';
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)]">
      {/* Structure: Sidebar B (full height) | gap | Detailed Reports (Filterbar + Main content) */}
      <div className="flex flex-1 min-h-0 gap-6">
        {/* Sidebar B — report nav, full height; visually part of main sidebar (A) */}
        <aside className="w-56 flex-shrink-0 flex flex-col bg-white border border-gray-200 rounded-r-xl overflow-y-auto shadow-sm min-h-0">
          <nav className="py-3">
            {REPORT_NAV_SECTIONS.map((group) => (
              <div key={group.label} className="mb-4">
                <p className="px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                  {group.label}
                </p>
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setReportSubSection(item.id)}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors ${
                      reportSubSection === item.id
                        ? 'bg-sky-50 text-sky-700 font-medium border-l-4 border-sky-600'
                        : 'text-gray-700 hover:bg-gray-50 border-l-4 border-transparent'
                    }`}
                  >
                    <span className={`flex-shrink-0 ${reportSubSection === item.id ? 'text-sky-600' : 'text-gray-500'}`}>{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        {/* Detailed Reports section — Filterbar (top) + Main content (below) */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-gray-50 rounded-xl border border-gray-200 shadow-sm">
          {/* Filterbar — title on first row, filters on second row (full width) */}
          <div className="flex-shrink-0 bg-white border-b border-gray-200 px-6 py-4">
            <div className="flex items-center justify-between mb-4">
              <h1 className="text-xl font-bold text-gray-900">Detailed Reports</h1>
              <button
                type="button"
                onClick={() => setShowFilters(!showFilters)}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 text-sm"
              >
                <Filter className="h-4 w-4" />
                {showFilters ? 'Hide filters' : 'Show filters'}
              </button>
            </div>
            {showFilters && (
              <div className={`grid grid-cols-1 gap-6 w-full ${reportSubSection === 'student-analysis' ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                <div className="min-w-0 w-full">
                  <MultiSelectDropdown
                    label="Schools"
                    icon={<Building className="h-4 w-4" />}
                    options={schools}
                    selectedIds={selectedSchools}
                    onChange={setSelectedSchools}
                    placeholder="All schools"
                    getLabel={(o) => o.name ?? ''}
                  />
                </div>
                <div className="min-w-0 w-full">
                  <MultiSelectDropdown
                    label="Grades"
                    icon={<GraduationCap className="h-4 w-4" />}
                    options={grades}
                    selectedIds={selectedGrades}
                    onChange={setSelectedGrades}
                    placeholder="All grades"
                    getLabel={(o) => (o.display_name ?? o.name ?? String(o.id))}
                  />
                </div>
                <div className="min-w-0 w-full">
                  <MultiSelectDropdown
                    label="Subjects"
                    icon={<BookOpen className="h-4 w-4" />}
                    options={subjects}
                    selectedIds={selectedSubjects}
                    onChange={setSelectedSubjects}
                    placeholder="All subjects"
                    getLabel={(o) => (o.name ?? '')}
                  />
                </div>
                {reportSubSection === 'student-analysis' && (
                  <div className="min-w-0 w-full">
                    <MultiSelectDropdown
                      label="Student"
                      icon={<User className="h-4 w-4" />}
                      options={filteredStudents}
                      selectedIds={selectedStudents.slice(0, 4)}
                      onChange={(ids) => setSelectedStudents(ids.slice(0, 4))}
                      placeholder="All Students"
                      getLabel={(o) => [(o as { firstName?: string; lastName?: string }).firstName, (o as { firstName?: string; lastName?: string }).lastName].filter(Boolean).join(' ') || (o as { username?: string }).username || `Student ${o.id}`}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Main content — scrollable below filterbar */}
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-6">
      {/* Overview: dashboard (stats, band dist, school table, DOK, Lexile, band correctness) */}
      {reportSubSection === 'overview' && (
        <>
          {/* Key takeaway — dynamic from band distribution and school comparison */}
          {(hasRitBands || bandDist || (perfData?.subjectPerformance?.length ?? 0) > 0) && (
            <div className="bg-sky-50 border border-sky-200 rounded-lg p-4 mb-6 text-sm text-gray-700">
              <strong className="text-sky-700">Key takeaway:</strong>{' '}
              {getKeyTakeaway()}
            </div>
          )}
          {/* Stat chips: Total students, Total schools, Avg English, Avg Math, Avg Science */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <p className="text-2xl font-bold text-gray-900">{totalStudents}</p>
              <p className="text-xs font-medium text-gray-500 uppercase tracking">Total students</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <p className="text-2xl font-bold text-gray-900">
                {selectedSchools.length > 0 ? selectedSchools.length : schools.length}
              </p>
              <p className="text-xs font-medium text-gray-500 uppercase tracking">
                {selectedSchools.length > 0 ? 'Schools selected' : 'Total schools'}
              </p>
            </div>
            {subjectNames.slice(0, 3).map((sub) => {
              const row = perfData?.subjectPerformance?.find((s: any) => s.subject_id === sub.id);
              const avg = row ? Number(row.average_rit_score) || 0 : 0;
              const { band, color } = ritScoreToBand(avg);
              return (
                <div key={sub.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                  <p className="text-2xl font-bold" style={{ color: avg > 0 ? color : undefined }}>{avg > 0 ? avg.toFixed(0) : '—'}</p>
                  <p className="text-xs font-medium text-gray-500 uppercase tracking">
                    Avg {sub.name}{avg > 0 ? ` · ${band}` : ''}
                  </p>
                </div>
              );
            })}
          </div>
          {/* Band distribution + School-level statistics side by side */}
          <div className="grid grid-cols-1 lg:grid-cols-[7fr_3fr] gap-6 mb-6">
            {/* Band distribution by subject */}
            <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
                <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
                  Band distribution by subject
                </p>
                <div className="flex flex-wrap gap-3 text-sm text-gray-500">
                  {['Beginning', 'Developing', 'Approaching', 'Proficient', 'Advanced'].map((b) => (
                    <span key={b} className="flex items-center gap-1">
                      <span className="w-2 h-2 rounded" style={{ backgroundColor: BAND_COLORS[b] || '#e5e7eb' }} />
                      {b}
                    </span>
                  ))}
                </div>
              </div>
              {(hasRitBands || (bandDist && bandDist.length > 0 && subjectNames.length > 0)) ? (
                <div className="space-y-5">
                  {(hasRitBands ? perfData!.subjectBandDistribution! : subjectNames.map((sub) => ({ subject_id: sub.id, subject_name: sub.name }))).map((subOrRow: any) => {
                    const sub = hasRitBands ? { id: subOrRow.subject_id, name: subOrRow.subject_name } : subOrRow;
                    const ritRow = hasRitBands ? subOrRow : null;
                    const row = perfData?.subjectPerformance?.find((s: any) => s.subject_id === sub.id);
                    const studentCount = ritRow ? Number(ritRow.student_count || 0) : (row ? Number(row.student_count || 0) : 0);
                    const segments = hasRitBands ? bandSegmentsFromRitRow(ritRow) : bandDist;
                    if (!segments || segments.length === 0) return null;
                    return (
                      <div key={sub.id}>
                        <p className="text-sm text-gray-500 mb-2">{sub.name} · {studentCount} students · Avg {row ? Number(row.average_rit_score || 0).toFixed(0) : '—'}</p>
                        <div className="flex h-5 rounded-md overflow-hidden bg-gray-100 gap-0.5">
                          {segments.map((seg) => (
                            <div
                              key={seg.band}
                              className="transition-all min-w-[2px]"
                              style={{ width: `${seg.pct}%`, backgroundColor: seg.color }}
                              title={`${seg.band} ${seg.pct.toFixed(0)}%`}
                            />
                          ))}
                        </div>
                        <div className="flex gap-2 mt-1 text-[13px] text-gray-500">
                          {segments.map((seg) => (
                            <span key={seg.band}>{seg.pct.toFixed(0)}% {seg.band.replace('+', '')}</span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-gray-500">
                  {competencyLoading ? 'Loading band distribution…' : 'No band distribution data available.'}
                </p>
              )}
            </div>

            {/* School-level statistics */}
            {(perfData?.schoolBreakdown?.length ?? 0) > 0 ? (() => {
              const bySchool = new Map<number, { name: string; students: number; avgEnglish: number; avgMath: number; avgScience: number; subjectRows: any[] }>();
              perfData!.schoolBreakdown!.forEach((r: any) => {
                const sid = r.school_id != null ? Number(r.school_id) : null;
                if (sid == null) return;
                if (!bySchool.has(sid)) bySchool.set(sid, { name: r.school_name || `School ${sid}`, students: 0, avgEnglish: 0, avgMath: 0, avgScience: 0, subjectRows: [] });
                const rec = bySchool.get(sid)!;
                rec.subjectRows.push(r);
              });
              bySchool.forEach((rec) => {
                const subName = (r: any) => (r.subject_name || '').toLowerCase();
                const eng = rec.subjectRows.find((r: any) => subName(r).includes('english') || subName(r).includes('reading'));
                const math = rec.subjectRows.find((r: any) => subName(r).includes('math'));
                const sci = rec.subjectRows.find((r: any) => subName(r).includes('science'));
                rec.students = Math.max(eng?.student_count ?? 0, math?.student_count ?? 0, sci?.student_count ?? 0, ...rec.subjectRows.map((r: any) => r.student_count ?? 0));
                rec.avgEnglish = eng ? Number(eng.average_rit_score) || 0 : 0;
                rec.avgMath = math ? Number(math.average_rit_score) || 0 : 0;
                rec.avgScience = sci ? Number(sci.average_rit_score) || 0 : 0;
              });
              const schoolProficientPlus = perfData?.schoolProficientPlus ?? [];
              const districtProficientPlus = perfData?.districtProficientPlus;
              const districtPerf = perfData?.districtPerformance ?? [];
              const engSub = subjectNames.find(s => (s.name || '').toLowerCase().includes('english'));
              const mathSub = subjectNames.find(s => (s.name || '').toLowerCase().includes('math'));
              const sciSub = subjectNames.find(s => (s.name || '').toLowerCase().includes('science'));
              const districtEng = engSub ? districtPerf.find((d: any) => d.subject_id === engSub.id) : null;
              const districtMath = mathSub ? districtPerf.find((d: any) => d.subject_id === mathSub.id) : null;
              const districtSci = sciSub ? districtPerf.find((d: any) => d.subject_id === sciSub.id) : null;
              const districtStudents = districtProficientPlus?.studentCount ?? (districtPerf.reduce((acc: number, d: any) => acc + Number(d.student_count || 0), 0) || 0);
              const profPlusBySchool: Record<string, { proficientPlusPct: number }> = {};
              (schoolProficientPlus || []).forEach((p: any) => {
                const key = String(Number(p.schoolId));
                profPlusBySchool[key] = p;
              });
              const profPlusBlue = '#4fc3f7';
              const rows = Array.from(bySchool.entries()).map(([id, rec]) => ({
                id,
                ...rec,
                proficientPlusPct: profPlusBySchool[String(Number(id))]?.proficientPlusPct ?? null
              }));
              if (rows.length === 0) return null;
              return (
                <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
                  <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">
                    School-level statistics
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-200">
                          <th className="text-left py-2 font-semibold text-gray-500 uppercase text-xs">School</th>
                          <th className="text-right py-2 font-semibold text-gray-500 uppercase text-xs">Students</th>
                          <th className="text-right py-2 font-semibold text-gray-500 uppercase text-xs">Eng</th>
                          <th className="text-right py-2 font-semibold text-gray-500 uppercase text-xs">Math</th>
                          <th className="text-right py-2 font-semibold text-gray-500 uppercase text-xs">Sci</th>
                          <th className="text-right py-2 font-semibold text-gray-500 uppercase text-xs" title="% of students whose average RIT (across their assessments) is Proficient or above (≥ 251); aligns with band distribution">Prof+</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(({ id, name, students, avgEnglish, avgMath, avgScience, proficientPlusPct }) => {
                          const engColor = ritScoreToBand(avgEnglish).color;
                          const mathColor = ritScoreToBand(avgMath).color;
                          const sciColor = ritScoreToBand(avgScience).color;
                          return (
                            <tr key={id} className="border-b border-gray-100">
                              <td className="py-2 font-medium text-gray-900">{name}</td>
                              <td className="text-right py-2 text-gray-600">{students}</td>
                              <td className="text-right py-2 font-medium" style={{ color: avgEnglish ? engColor : undefined }}>{avgEnglish ? Math.round(avgEnglish) : '—'}</td>
                              <td className="text-right py-2 font-medium" style={{ color: avgMath ? mathColor : undefined }}>{avgMath ? Math.round(avgMath) : '—'}</td>
                              <td className="text-right py-2 font-medium" style={{ color: avgScience ? sciColor : undefined }}>{avgScience ? Math.round(avgScience) : '—'}</td>
                              <td className="text-right py-2 font-medium" style={{ color: proficientPlusPct != null ? profPlusBlue : undefined }}>{proficientPlusPct != null ? `${proficientPlusPct}%` : '—'}</td>
                            </tr>
                          );
                        })}
                        {(districtStudents > 0 || districtEng || districtMath || districtSci) && (
                          <tr className="border-b border-gray-100 bg-gray-50/80">
                            <td className="py-2 font-semibold text-sky-700">District Avg</td>
                            <td className="text-right py-2 text-gray-600">{districtStudents}</td>
                            <td className="text-right py-2 font-medium text-sky-700">{districtEng ? Math.round(Number(districtEng.average_rit_score)) : '—'}</td>
                            <td className="text-right py-2 font-medium text-sky-700">{districtMath ? Math.round(Number(districtMath.average_rit_score)) : '—'}</td>
                            <td className="text-right py-2 font-medium text-sky-700">{districtSci ? Math.round(Number(districtSci.average_rit_score)) : '—'}</td>
                            <td className="text-right py-2 font-medium" style={{ color: districtProficientPlus?.proficientPlusPct != null ? profPlusBlue : undefined }}>{districtProficientPlus?.proficientPlusPct != null ? `${districtProficientPlus.proficientPlusPct}%` : '—'}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {/* Proficient+ Rate by School — horizontal bar chart */}
                  {rows.some((r) => r.proficientPlusPct != null) && (
                    <div className="mt-5">
                      <p className="text-sm font-semibold text-gray-700 mb-3">Proficient+ rate by school</p>
                      <div className="space-y-2">
                        {rows.map(({ id, name, proficientPlusPct }) => {
                          if (proficientPlusPct == null) return null;
                          return (
                            <div key={id} className="flex items-center gap-2">
                              <span className="w-28 text-sm text-gray-700 truncate flex-shrink-0">{name}</span>
                              <div className="flex-1 h-6 rounded overflow-hidden bg-gray-100 min-w-0">
                                <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, proficientPlusPct)}%`, backgroundColor: profPlusBlue }} />
                              </div>
                              <span className="text-sm font-medium flex-shrink-0 w-10 text-right" style={{ color: profPlusBlue }}>{proficientPlusPct}%</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })() : (
              <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
                <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">School-level statistics</p>
                <p className="text-sm text-gray-500 py-8 text-center">No school breakdown for the selected filters. Select one or more schools to see per-school stats and Proficient+ rate.</p>
              </div>
            )}
          </div>
          {/* Growth over time — always show below school-level statistics */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm mb-6">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
              Growth over time — score progression across assessment periods
            </p>
            {hasEnoughGrowthData && growthData ? (
              <GrowthOverTimeChart
                data={growthData}
                userRole="admin"
                filters={EMPTY_FILTERS}
                schoolNamesMap={schoolNamesMapStable}
              />
            ) : (
              <p className="text-sm text-gray-500 py-4">
                {growthData === null
                  ? 'Loading growth data…'
                  : 'Growth chart will appear here when you have at least two assessment periods (e.g. BOY and EOY) of data.'}
              </p>
            )}
          </div>
          {/* Competency by framework — one framework at a time, dynamic with school/grade filters */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm mb-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
                Competency bar chart by framework
              </p>
              <div className="flex items-center gap-2">
                <label htmlFor="framework-select" className="text-sm text-gray-600">Framework</label>
                <select
                  id="framework-select"
                  value={selectedFrameworkId ?? ''}
                  onChange={(e) => setSelectedFrameworkId(e.target.value ? Number(e.target.value) : null)}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white text-gray-900 focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                >
                  {frameworks.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.code || f.name}
                    </option>
                  ))}
                  {frameworks.length === 0 && <option value="">No frameworks</option>}
                </select>
              </div>
            </div>
            {competencyLoading ? (
              <p className="text-sm text-gray-500 py-8 text-center">Loading competency data…</p>
            ) : masteryForFrameworkBySchool ? (
              (() => {
                const [s1, s2] = masteryForFrameworkBySchool;
                const byId1 = new Map((s1.mastery as any[]).map((c) => [Number(c.competency_id), c]));
                const byId2 = new Map((s2.mastery as any[]).map((c) => [Number(c.competency_id), c]));
                const allIds = new Set([...byId1.keys(), ...byId2.keys()]);
                const sorted = Array.from(allIds).sort((a, b) => {
                  const c1 = byId1.get(a) || byId2.get(a);
                  const c2 = byId1.get(b) || byId2.get(b);
                  return (c1?.competency_code || '').localeCompare(c2?.competency_code || '');
                });
                if (sorted.length === 0) {
                  return <p className="text-sm text-gray-500 py-8 text-center">No competency data for the selected framework and schools.</p>;
                }
                return (
                  <div className="overflow-x-auto">
                    <div className="min-w-[1000px]">
                      <div className="flex items-center gap-2 mb-3 text-xs text-gray-500">
                        <span className="w-10 flex-shrink-0 text-right">%</span>
                        <div className="flex-1 min-w-0">{s1.schoolName}</div>
                        <div className="w-48 min-w-[11rem] flex-shrink-0 text-center">Competency</div>
                        <div className="flex-1 min-w-0">{s2.schoolName}</div>
                        <span className="w-10 flex-shrink-0 text-left">%</span>
                      </div>
                      <div className="flex flex-col gap-3">
                        {sorted.map((cid) => {
                          const c1 = byId1.get(cid);
                          const c2 = byId2.get(cid);
                          const pct1 = c1 ? getPct(c1) : 0;
                          const pct2 = c2 ? getPct(c2) : 0;
                          const { color1, color2 } = comparisonBarColors(pct1, pct2);
                          const code = c1?.competency_code || c2?.competency_code || '';
                          const name = c1?.competency_name || c2?.competency_name || '';
                          return (
                            <div key={cid} className="flex items-center gap-2">
                              <span className="text-sm font-medium w-10 flex-shrink-0 text-right" style={{ color: color1 }}>{pct1.toFixed(0)}%</span>
                              <div className="flex-1 min-w-0 h-8 rounded overflow-hidden bg-gray-100 flex justify-end">
                                <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, pct1)}%`, backgroundColor: color1 }} />
                              </div>
                              <div className="w-48 min-w-[11rem] flex-shrink-0 flex flex-col items-center justify-center text-xs text-gray-600 px-1" title={name}>
                                <span className="text-center font-medium text-gray-800">{code || name}</span>
                                {name && code && name !== code && (
                                  <span className="text-center text-[11px] text-gray-500 line-clamp-2 mt-0.5">{name}</span>
                                )}
                              </div>
                              <div className="flex-1 min-w-0 h-8 rounded overflow-hidden bg-gray-100 flex justify-start">
                                <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, pct2)}%`, backgroundColor: color2 }} />
                              </div>
                              <span className="text-sm font-medium w-10 flex-shrink-0 text-left" style={{ color: color2 }}>{pct2.toFixed(0)}%</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : masteryForFramework.length > 0 ? (
              <div className="overflow-x-auto">
                <div className="min-w-[520px] flex flex-col gap-4">
                  {masteryForFramework
                    .sort((a: any, b: any) => (a.competency_code || '').localeCompare(b.competency_code || ''))
                    .map((c: any) => {
                      const pct = getPct(c);
                      const color = pctProficientColor(pct);
                      return (
                        <div key={c.competency_id} className="flex items-center gap-3">
                          <div className="w-40 flex-shrink-0 text-xs text-gray-600 truncate" title={c.competency_name}>
                            {c.competency_code || c.competency_name}
                          </div>
                          <div className="flex-1 flex items-center gap-2">
                            <div className="flex-1 h-6 rounded overflow-hidden bg-gray-100">
                              <div
                                className="h-full rounded transition-all min-w-[2px]"
                                style={{ width: `${Math.min(100, pct)}%`, backgroundColor: color }}
                              />
                            </div>
                            <span className="text-sm font-medium w-10 text-right" style={{ color }}>
                              {pct.toFixed(0)}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            ) : (
              <p className="text-sm text-gray-500 py-8 text-center">
                {selectedFrameworkId === null
                  ? 'Select a framework to see competency breakdown.'
                  : 'No competency data for the selected framework and filters. Change school/grade or select another framework.'}
              </p>
            )}
            {/* AI-generated summary below the chart — dynamic by school/grade and competency names */}
            {!competencyLoading && (masteryForFrameworkBySchool || masteryForFramework.length > 0) && (
              <div className="mt-6 rounded-lg border border-sky-200 bg-sky-50/80 px-4 py-3 text-sm text-gray-700">
                <strong className="text-sky-700">Summary:</strong>{' '}
                {competencySummaryLoading ? (
                  <span className="text-gray-500">Generating summary…</span>
                ) : competencySummaryText ? (
                  competencySummaryText.includes('\n') ? (
                    <ul className="list-disc list-inside space-y-1 mt-0">
                      {competencySummaryText.split(/\n/).filter(Boolean).map((line, i) => (
                        <li key={i}>{line.trim().replace(/^[•\-]\s*/, '')}</li>
                      ))}
                    </ul>
                  ) : (
                    competencySummaryText
                  )
                ) : (
                  <span className="text-gray-500">Summary will appear here based on the chart data.</span>
                )}
              </div>
            )}
          </div>

          {/* DOK level report — single view or 2-school comparison */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm mb-6">
            <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4">
              DOK level report
            </p>
            {dokLoading ? (
              <p className="text-sm text-gray-500 py-8 text-center">Loading DOK data…</p>
            ) : dokData?.dokBySchool?.length === 2 ? (
              (() => {
                const [s1, s2] = dokData.dokBySchool;
                const labels: Record<number, string> = {
                  1: 'DOK 1 — Recall',
                  2: 'DOK 2 — Skill/Concept',
                  3: 'DOK 3 — Strategic Thinking',
                  4: 'DOK 4 — Extended Thinking',
                };
                return (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                      DOK comparison — {s1.schoolName} vs {s2.schoolName}
                    </p>
                    <div className="space-y-6">
                      {[1, 2, 3, 4].map((level) => {
                        const d1 = s1.dokLevels.find((d) => d.dokLevel === level);
                        const d2 = s2.dokLevels.find((d) => d.dokLevel === level);
                        const pct1 = d1?.pct ?? 0;
                        const pct2 = d2?.pct ?? 0;
                        const { color1, color2 } = comparisonBarColors(pct1, pct2);
                        return (
                          <div key={level}>
                            <p className="text-sm font-medium text-gray-800 mb-2">{labels[level]}</p>
                            <div className="flex items-center gap-3 mb-1">
                              <span className="w-32 text-xs text-gray-600 truncate">{s1.schoolName}</span>
                              <div className="flex-1 h-5 rounded overflow-hidden bg-gray-100">
                                <div
                                  className="h-full rounded transition-all min-w-[2px]"
                                  style={{ width: `${Math.min(100, pct1)}%`, backgroundColor: color1 }}
                                />
                              </div>
                              <span className="text-sm font-medium w-10 text-right" style={{ color: color1 }}>
                                {pct1}%
                              </span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="w-32 text-xs text-gray-600 truncate">{s2.schoolName}</span>
                              <div className="flex-1 h-5 rounded overflow-hidden bg-gray-100">
                                <div
                                  className="h-full rounded transition-all min-w-[2px]"
                                  style={{ width: `${Math.min(100, pct2)}%`, backgroundColor: color2 }}
                                />
                              </div>
                              <span className="text-sm font-medium w-10 text-right" style={{ color: color2 }}>
                                {pct2}%
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {(dokSummaryText || dokSummaryLoading) && (
                      <div className="mt-6 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
                        <strong className="text-gray-800">Summary:</strong>{' '}
                        {dokSummaryLoading ? (
                          <span className="text-gray-500">Generating summary…</span>
                        ) : dokSummaryText.includes('\n') ? (
                          <ul className="list-disc list-inside space-y-1 mt-0">
                            {dokSummaryText.split(/\n/).filter(Boolean).map((line, i) => (
                              <li key={i}>{line.trim().replace(/^[•\-]\s*/, '')}</li>
                            ))}
                          </ul>
                        ) : (
                          dokSummaryText
                        )}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : dokData?.dokLevels?.length ? (
              (() => {
                const labels: Record<number, string> = {
                  1: 'DOK 1 — Recall',
                  2: 'DOK 2 — Skill/Concept',
                  3: 'DOK 3 — Strategic Thinking',
                  4: 'DOK 4 — Extended Thinking',
                };
                const dokColor = (pct: number) =>
                  pct >= 70 ? '#4fc3f7' : pct >= 50 ? '#f06292' : '#ffb74d';
                return (
                  <div>
                    <div className="space-y-4">
                      {dokData.dokLevels.map((d) => (
                        <div key={d.dokLevel} className="flex items-center gap-3">
                          <div className="w-44 flex-shrink-0 text-sm text-gray-700">
                            {labels[d.dokLevel] || `DOK ${d.dokLevel}`}
                          </div>
                          <div className="flex-1 flex items-center gap-2">
                            <div className="flex-1 h-5 rounded overflow-hidden bg-gray-100">
                              <div
                                className="h-full rounded transition-all min-w-[2px]"
                                style={{
                                  width: `${Math.min(100, d.pct)}%`,
                                  backgroundColor: dokColor(d.pct),
                                }}
                              />
                            </div>
                            <span
                              className="text-sm font-medium w-10 text-right"
                              style={{ color: dokColor(d.pct) }}
                            >
                              {d.pct}%
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                    {(dokSummaryText || dokSummaryLoading) && (
                      <div className="mt-6 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
                        <strong className="text-gray-800">Summary:</strong>{' '}
                        {dokSummaryLoading ? (
                          <span className="text-gray-500">Generating summary…</span>
                        ) : (
                          dokSummaryText
                        )}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <p className="text-sm text-gray-500 py-8 text-center">
                No DOK data for the selected filters. Ensure assessments have questions with DOK levels 1–4.
              </p>
            )}
          </div>

          {/* Lexile distribution — English only; most meaningful when 1 grade selected (benchmarks are grade-specific) */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm mb-6">
            <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-1">
              Lexile distribution
            </p>
            <p className="text-xs text-gray-500 mb-4">English only · Select one grade for grade-specific benchmarks</p>
            {lexileData?.message && (
              <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-4">
                {lexileData.message}
              </p>
            )}
            {lexileLoading ? (
              <p className="text-sm text-gray-500 py-8 text-center">Loading Lexile data…</p>
            ) : !lexileData?.lexile && !lexileData?.lexileBySchool?.length ? (
              <p className="text-sm text-gray-500 py-8 text-center">
                No Lexile data for the selected filters. Ensure English assessments have been completed (Lexile is estimated from English only).
              </p>
            ) : selectedGrades.length !== 1 ? (
              <>
                <p className="text-sm text-gray-600 mb-4">
                  Select <strong>one grade</strong> to see grade-specific Lexile benchmarks and at-benchmark %. Until then, here is the distribution across all selected grades:
                </p>
                {lexileData?.lexile && lexileData.lexile.n > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                    <div className="rounded-lg border border-gray-200 bg-sky-50/50 p-4">
                      <p className="text-2xl font-bold text-sky-700">{lexileData.lexile.median}L</p>
                      <p className="text-sm text-gray-600">Median Lexile</p>
                      <p className="text-xs text-gray-500 mt-1">n={lexileData.lexile.n}</p>
                    </div>
                    <div className="rounded-lg border border-gray-200 bg-amber-50/50 p-4">
                      <p className="text-2xl font-bold text-amber-700">{lexileData.lexile.p25}L</p>
                      <p className="text-sm text-gray-600">25th percentile</p>
                    </div>
                    <div className="rounded-lg border border-gray-200 bg-emerald-50/50 p-4">
                      <p className="text-2xl font-bold text-emerald-700">{lexileData.lexile.p75}L</p>
                      <p className="text-sm text-gray-600">75th percentile</p>
                    </div>
                  </div>
                )}
              </>
            ) : lexileData?.lexileBySchool?.length === 2 ? (
              (() => {
                const [s1, s2] = lexileData.lexileBySchool;
                const bench = lexileData.benchmarkMin != null && lexileData.benchmarkMax != null
                  ? `${lexileData.benchmarkMin}–${lexileData.benchmarkMax}L`
                  : null;
                const gradeLabel = selectedGrades.length === 1 && grades.length
                  ? grades.find((g) => g.id === selectedGrades[0])?.display_name || 'Grade'
                  : 'Grade';
                return (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                      Lexile distribution comparison — {gradeLabel} English
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-xl border-2 border-sky-200 bg-sky-50/80 p-5">
                        <p className="text-sm font-semibold text-sky-800 mb-3">{s1.schoolName} (n={s1.n})</p>
                        <div className="space-y-2 text-sm">
                          <p><span className="text-gray-600">Median:</span> <span className="font-semibold text-sky-700">{s1.median}L</span></p>
                          <p><span className="text-gray-600">25th pctile:</span> {s1.p25}L</p>
                          <p><span className="text-gray-600">75th pctile:</span> <span className="text-emerald-700">{s1.p75}L</span></p>
                          <p><span className="text-gray-600">At benchmark:</span> <span className="font-medium text-gray-900">{s1.atBenchmarkPct}%</span></p>
                        </div>
                      </div>
                      <div className="rounded-xl border-2 border-rose-200 bg-rose-50/80 p-5">
                        <p className="text-sm font-semibold text-rose-800 mb-3">{s2.schoolName} (n={s2.n})</p>
                        <div className="space-y-2 text-sm">
                          <p><span className="text-gray-600">Median:</span> <span className="font-semibold text-amber-700">{s2.median}L</span></p>
                          <p><span className="text-gray-600">25th pctile:</span> {s2.p25}L</p>
                          <p><span className="text-gray-600">75th pctile:</span> <span className="text-sky-600">{s2.p75}L</span></p>
                          <p><span className="text-gray-600">At benchmark:</span> <span className="font-medium text-gray-900">{s2.atBenchmarkPct}%</span></p>
                        </div>
                      </div>
                    </div>
                    {bench && <p className="text-xs text-gray-500 mt-2">Grade benchmark: {bench}</p>}
                    {(lexileSummaryText || lexileSummaryLoading) && (
                      <div className="mt-6 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
                        <strong className="text-gray-800">Summary:</strong>{' '}
                        {lexileSummaryLoading ? <span className="text-gray-500">Generating…</span> : lexileSummaryText}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : lexileData?.lexile && lexileData.lexile.n > 0 ? (
              (() => {
                const L = lexileData.lexile;
                const gradeLabel = selectedGrades.length === 1 && grades.length
                  ? grades.find((g) => g.id === selectedGrades[0])?.display_name || 'Grade'
                  : 'Grade';
                const benchStr = L.benchmarkMin != null && L.benchmarkMax != null
                  ? `${L.benchmarkMin}–${L.benchmarkMax}L`
                  : null;
                const medianAtBench = benchStr && L.median != null
                  ? (L.median >= (L.benchmarkMin ?? 0) && L.median <= (L.benchmarkMax ?? 9999))
                  : null;
                const p25AtBench = benchStr && L.p25 != null
                  ? (L.p25 >= (L.benchmarkMin ?? 0) && L.p25 <= (L.benchmarkMax ?? 9999))
                  : null;
                const p75AtBench = benchStr && L.p75 != null
                  ? (L.p75 >= (L.benchmarkMin ?? 0) && L.p75 <= (L.benchmarkMax ?? 9999))
                  : null;
                return (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                      Lexile distribution — English only — {gradeLabel}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="rounded-lg border border-gray-200 bg-sky-50/50 p-4">
                        <p className="text-2xl font-bold text-sky-700">{L.median}L</p>
                        <p className="text-sm text-gray-600">Median Lexile</p>
                        <p className="text-xs text-gray-500 mt-1">
                          {benchStr ? (medianAtBench ? `${gradeLabel} benchmark: ${benchStr}` : `Below benchmark (${benchStr})`) : `n=${L.n}`}
                        </p>
                      </div>
                      <div className="rounded-lg border border-gray-200 bg-amber-50/50 p-4">
                        <p className="text-2xl font-bold text-amber-700">{L.p25}L</p>
                        <p className="text-sm text-gray-600">25th percentile</p>
                        <p className="text-xs text-gray-500 mt-1">{p25AtBench === false ? 'Below benchmark' : p25AtBench === true ? 'At/above benchmark' : ''}</p>
                      </div>
                      <div className="rounded-lg border border-gray-200 bg-emerald-50/50 p-4">
                        <p className="text-2xl font-bold text-emerald-700">{L.p75}L</p>
                        <p className="text-sm text-gray-600">75th percentile</p>
                        <p className="text-xs text-gray-500 mt-1">{p75AtBench === false ? 'Below benchmark' : p75AtBench === true ? 'At/above benchmark' : ''}</p>
                      </div>
                    </div>
                    {L.atBenchmarkPct != null && <p className="text-sm text-gray-600 mt-2">At benchmark: <strong>{L.atBenchmarkPct}%</strong> of students</p>}
                    {(lexileSummaryText || lexileSummaryLoading) && (
                      <div className="mt-6 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
                        <strong className="text-gray-800">Summary:</strong>{' '}
                        {lexileSummaryLoading ? <span className="text-gray-500">Generating…</span> : lexileSummaryText}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : null}
          </div>

          {/* Band-wise question correctness — by difficulty band (100-150 … 301-351), table + chart; comparative when 2 schools or 2 grades */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm mb-6">
            <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-1">
              Band-wise question correctness
            </p>
            <p className="text-xs text-gray-500 mb-4">% of questions answered correctly by difficulty (RIT) band · Select 2 schools or 2 grades for comparison</p>
            {bandCorrectnessLoading ? (
              <p className="text-sm text-gray-500 py-8 text-center">Loading band correctness data…</p>
            ) : bandCorrectnessData?.bandsBySchool?.length === 2 ? (
              (() => {
                const [s1, s2] = bandCorrectnessData.bandsBySchool!;
                const bandOrder = ['100-150', '151-200', '201-250', '251-300', '301-351'];
                return (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                      By difficulty band — {s1.schoolName} vs {s2.schoolName}
                    </p>
                    <div className="space-y-4">
                      {bandOrder.map((bandKey) => {
                        const b1 = s1.bands.find((b) => b.band === bandKey);
                        const b2 = s2.bands.find((b) => b.band === bandKey);
                        const pct1 = b1?.pct ?? 0;
                        const pct2 = b2?.pct ?? 0;
                        const bandColor = difficultyBandColor(bandKey);
                        return (
                          <div key={bandKey}>
                            <p className="text-sm font-medium text-gray-800 mb-2">{bandKey}</p>
                            <div className="flex items-center gap-3 mb-1">
                              <span className="w-32 text-xs text-gray-600 truncate">{s1.schoolName}</span>
                              <div className="flex-1 h-5 rounded overflow-hidden bg-gray-100">
                                <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, pct1)}%`, backgroundColor: bandColor }} />
                              </div>
                              <span className="text-sm font-medium w-10 text-right" style={{ color: bandColor }}>{pct1}%</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="w-32 text-xs text-gray-600 truncate">{s2.schoolName}</span>
                              <div className="flex-1 h-5 rounded overflow-hidden bg-gray-100">
                                <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, pct2)}%`, backgroundColor: bandColor }} />
                              </div>
                              <span className="text-sm font-medium w-10 text-right" style={{ color: bandColor }}>{pct2}%</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()
            ) : bandCorrectnessData?.bandsByGrade?.length === 2 ? (
              (() => {
                const [g1, g2] = bandCorrectnessData.bandsByGrade!;
                const bandOrder = ['100-150', '151-200', '201-250', '251-300', '301-351'];
                return (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                      By difficulty band — {g1.gradeName} vs {g2.gradeName}
                    </p>
                    <div className="space-y-4">
                      {bandOrder.map((bandKey) => {
                        const b1 = g1.bands.find((b) => b.band === bandKey);
                        const b2 = g2.bands.find((b) => b.band === bandKey);
                        const pct1 = b1?.pct ?? 0;
                        const pct2 = b2?.pct ?? 0;
                        const bandColor = difficultyBandColor(bandKey);
                        return (
                          <div key={bandKey}>
                            <p className="text-sm font-medium text-gray-800 mb-2">{bandKey}</p>
                            <div className="flex items-center gap-3 mb-1">
                              <span className="w-32 text-xs text-gray-600 truncate">{g1.gradeName}</span>
                              <div className="flex-1 h-5 rounded overflow-hidden bg-gray-100">
                                <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, pct1)}%`, backgroundColor: bandColor }} />
                              </div>
                              <span className="text-sm font-medium w-10 text-right" style={{ color: bandColor }}>{pct1}%</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="w-32 text-xs text-gray-600 truncate">{g2.gradeName}</span>
                              <div className="flex-1 h-5 rounded overflow-hidden bg-gray-100">
                                <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, pct2)}%`, backgroundColor: bandColor }} />
                              </div>
                              <span className="text-sm font-medium w-10 text-right" style={{ color: bandColor }}>{pct2}%</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()
            ) : bandCorrectnessData?.bands?.length ? (
              (() => {
                return (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">% correct by band</p>
                    <div className="space-y-4">
                      {bandCorrectnessData.bands.map((b) => {
                        const bandColor = difficultyBandColor(b.band);
                        return (
                          <div key={b.band} className="flex items-center gap-3">
                            <span className="w-24 flex-shrink-0 text-sm text-gray-700">{b.band}</span>
                            <div className="flex-1 h-6 rounded overflow-hidden bg-gray-100">
                              <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, b.pct)}%`, backgroundColor: bandColor }} />
                            </div>
                            <span className="text-sm font-medium w-10 text-right" style={{ color: bandColor }}>{b.pct}%</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()
            ) : (
              <p className="text-sm text-gray-500 py-8 text-center">
                No band correctness data for the selected filters. Ensure assessments have been completed with questions in difficulty bands 100–351.
              </p>
            )}
          </div>
        </>
      )}

      {/* Other report sub-views (Competencies, DOK, Lexile, Growth, Student Analysis) */}
      {reportSubSection === 'competencies' && (
        <>
          <button type="button" onClick={() => setReportSubSection('overview')} className="mb-4 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">← Overview</button>

          {/* Framework dropdown: top-level competencies = frameworks */}
          <div className="mb-6 flex justify-end">
            <div className="min-w-[16rem] max-w-md">
              <label className="block text-sm font-medium text-gray-700 mb-2">Competency framework</label>
              <select
                value={selectedFrameworkId ?? ''}
                onChange={(e) => setSelectedFrameworkId(e.target.value ? Number(e.target.value) : null)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
              >
              <option value="">Select a framework</option>
              {frameworks.map((f) => (
                <option key={f.id} value={f.id}>{f.name || f.code || `Framework ${f.id}`}</option>
              ))}
            </select>
            </div>
          </div>

          {selectedFrameworkId != null && (() => {
            // First-level competencies = direct children of the selected framework (same for ELA, Math, NGSS, etc.)
            const directChildren = allCompetencies.filter((c) => (c.parent_id ?? 0) === selectedFrameworkId);
            const masteryByChildId = new Map(masteryForFramework.map((c: any) => [Number(c.competency_id), c]));
            // For each first-level category: use its own mastery row if present, else aggregate all descendants' proficiency
            const getChildPct = (childId: number): number => {
              const m = masteryByChildId.get(childId);
              if (m) {
                const total = Number(m.proficient_count || 0) + Number(m.developing_count || 0) + Number(m.struggling_count || 0);
                return total ? Math.round((Number(m.proficient_count || 0) / total) * 100) : 0;
              }
              const descendantIds = getCompetencyIdsUnderFramework(childId);
              let prof = 0, total = 0;
              masteryForFramework.forEach((row: any) => {
                if (descendantIds.has(Number(row.competency_id))) {
                  prof += Number(row.proficient_count || 0);
                  total += Number(row.proficient_count || 0) + Number(row.developing_count || 0) + Number(row.struggling_count || 0);
                }
              });
              return total ? Math.round((prof / total) * 100) : 0;
            };
            const donutData = directChildren.map((c, i) => {
              const pct = getChildPct(c.id);
              const colors = [BAND_COLORS.Approaching, BAND_COLORS.Proficient, BAND_COLORS.Beginning, BAND_COLORS.Developing, BAND_COLORS.Advanced];
              return { name: c.name || c.code, value: pct, color: colors[i % colors.length] };
            });
            // Overall = framework-wide proficient % (all competencies under this framework), not average of slices
            let overallPct = 0;
            let sumProficient = 0, sumTotal = 0;
            masteryForFramework.forEach((c: any) => {
              const p = Number(c.proficient_count || 0), d = Number(c.developing_count || 0), s = Number(c.struggling_count || 0);
              sumProficient += p;
              sumTotal += p + d + s;
            });
            if (sumTotal > 0) overallPct = Math.round((sumProficient / sumTotal) * 100);

            const radarData = directChildren.map((c) => {
              const out: Record<string, string | number> = { subject: (c.name || c.code).slice(0, 12), fullMark: 100, schoolA: 0, schoolB: 0 };
              if (masteryForFrameworkBySchool?.length === 2) {
                const [s1, s2] = masteryForFrameworkBySchool;
                const m1 = (s1.mastery || []).find((m: any) => Number(m.competency_id) === c.id);
                const m2 = (s2.mastery || []).find((m: any) => Number(m.competency_id) === c.id);
                const t1 = m1 ? Number(m1.proficient_count || 0) + Number(m1.developing_count || 0) + Number(m1.struggling_count || 0) : 0;
                const t2 = m2 ? Number(m2.proficient_count || 0) + Number(m2.developing_count || 0) + Number(m2.struggling_count || 0) : 0;
                out.schoolA = t1 ? Math.round((Number(m1?.proficient_count || 0) / t1) * 100) : 0;
                out.schoolB = t2 ? Math.round((Number(m2?.proficient_count || 0) / t2) * 100) : 0;
              }
              return out;
            });

            const sortedByPct = [...masteryForFramework].sort((a, b) => getPct(b) - getPct(a));
            const top3 = sortedByPct.slice(0, 3);
            const bottom3 = sortedByPct.slice(-3).reverse();

            const truncateBar = (str: string, max: number) => (str.length > max ? str.slice(0, max) + '...' : str);
            const twoSchools = masteryForFrameworkBySchool?.length === 2;
            const schoolAName = twoSchools ? masteryForFrameworkBySchool[0].schoolName : '';
            const schoolBName = twoSchools ? masteryForFrameworkBySchool[1].schoolName : '';
            // % for a first-level child from a given mastery list (own row or aggregate descendants)
            const getChildPctFromMastery = (masteryList: any[], childId: number): number => {
              const byId = new Map((masteryList || []).map((m: any) => [Number(m.competency_id), m]));
              const m = byId.get(childId);
              if (m) {
                const total = Number(m.proficient_count || 0) + Number(m.developing_count || 0) + Number(m.struggling_count || 0);
                return total ? Math.round((Number(m.proficient_count || 0) / total) * 100) : 0;
              }
              const descendantIds = getCompetencyIdsUnderFramework(childId);
              let prof = 0, total = 0;
              (masteryList || []).forEach((row: any) => {
                if (descendantIds.has(Number(row.competency_id))) {
                  prof += Number(row.proficient_count || 0);
                  total += Number(row.proficient_count || 0) + Number(row.developing_count || 0) + Number(row.struggling_count || 0);
                }
              });
              return total ? Math.round((prof / total) * 100) : 0;
            };
            // Bar chart: first-level competencies only (same as donut/radar) for a clean, tidy chart
            const competencyBarData = [...directChildren]
              .sort((a, b) => (a.code || a.name || '').localeCompare(b.code || b.name || ''))
              .map((c, i) => {
                const fullName = c.name || c.code || `Competency ${i + 1}`;
                const name = truncateBar(fullName, 15);
                if (twoSchools) {
                  return {
                    code: c.code,
                    name,
                    fullName,
                    schoolA: getChildPctFromMastery(masteryForFrameworkBySchool![0].mastery || [], c.id),
                    schoolB: getChildPctFromMastery(masteryForFrameworkBySchool![1].mastery || [], c.id),
                  };
                }
                const pct = getChildPct(c.id);
                const fill = pct >= 75 ? '#5DADE2' : pct >= 50 ? '#E6B800' : '#FF6B81';
                return { code: c.code, name, fullName, pct, fill };
              });

            if (directChildren.length === 0) {
              return (
                <div className="py-8 text-center text-gray-500">
                  <p className="text-sm">This framework has no competency categories. Choose another framework or add child competencies.</p>
                </div>
              );
            }

            return (
              <div className="space-y-6">
                {competencyLoading ? (
                  <p className="text-sm text-gray-500 py-8 text-center">Loading competency data…</p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                      {/* Competency Health donut */}
                      <div className="bg-white rounded-xl border border-gray-200 p-6 flex flex-col items-center">
                        <p className="text-sm font-semibold text-gray-800 mb-4 text-center">Competency Health</p>
                        <div className="relative w-40 h-40">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={donutData}
                                cx="50%"
                                cy="50%"
                                innerRadius={36}
                                outerRadius={64}
                                paddingAngle={2}
                                dataKey="value"
                                startAngle={90}
                                endAngle={-270}
                              >
                                {donutData.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={entry.color} stroke="#fff" strokeWidth={2} />
                                ))}
                              </Pie>
                              <Tooltip formatter={(value: number) => `${value}%`} />
                            </PieChart>
                          </ResponsiveContainer>
                          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                            <span className="text-2xl font-bold text-gray-900">{overallPct}%</span>
                            <span className="text-xs text-gray-500">Overall</span>
                          </div>
                        </div>
                        <div className="w-full mt-4 space-y-2">
                          {donutData.map((d) => (
                            <div key={d.name} className="flex justify-between items-center text-sm">
                              <span className="text-gray-700 truncate flex-1">{d.name}</span>
                              <span className="font-medium ml-2" style={{ color: d.color }}>{d.value}%</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Radar: School A vs School B */}
                      <div className="bg-white rounded-xl border border-gray-200 p-6">
                        <p className="text-sm font-semibold text-gray-800 mb-2">
                          {masteryForFrameworkBySchool?.length === 2
                            ? `${masteryForFrameworkBySchool[0].schoolName} vs ${masteryForFrameworkBySchool[1].schoolName} — Competency Radar`
                            : 'Competency Radar'}
                        </p>
                        {masteryForFrameworkBySchool?.length === 2 && radarData.length > 0 ? (
                          <div className="h-64">
                            <ResponsiveContainer width="100%" height="100%">
                              <RadarChart data={radarData} margin={{ top: 20, right: 30, left: 20, bottom: 10 }}>
                                <PolarGrid />
                                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11 }} />
                                <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 10 }} />
                                <Radar name={masteryForFrameworkBySchool[0].schoolName} dataKey="schoolA" stroke="#4fc3f7" fill="#4fc3f7" fillOpacity={0.3} strokeWidth={2} />
                                <Radar name={masteryForFrameworkBySchool[1].schoolName} dataKey="schoolB" stroke="#f06292" fill="#f06292" fillOpacity={0.3} strokeWidth={2} />
                                <Legend />
                                <Tooltip />
                              </RadarChart>
                            </ResponsiveContainer>
                          </div>
                        ) : (
                          <p className="text-sm text-gray-500 py-8 text-center">
                            {masteryForFrameworkBySchool?.length === 2 ? 'No competency data for this framework.' : 'Select 2 schools in the filters to compare in the radar chart.'}
                          </p>
                        )}
                      </div>

                      {/* Top 3 / Bottom 3 — all 6 on same row: grid-cols-3 per panel, smaller size */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:col-span-2">
                        <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                          <h4 className="text-base font-bold text-gray-900 mb-4">Top 3 Competencies</h4>
                          <div className="grid grid-cols-3 gap-4 items-start">
                            {top3.length === 0 && <p className="text-sm text-gray-500 col-span-3">No data</p>}
                            {top3.map((c: any) => {
                              const pct = getPct(c);
                              return (
                                <div key={c.competency_id} className="flex flex-col items-center text-center min-w-0">
                                  <div className="w-16 h-16 flex-shrink-0 mb-1">
                                    <ResponsiveContainer width="100%" height="100%">
                                      <PieChart>
                                        <Pie data={[{ value: pct, fill: '#81C784' }, { value: 100 - pct, fill: '#e5e7eb' }]} cx="50%" cy="50%" innerRadius={18} outerRadius={30} dataKey="value" startAngle={90} endAngle={-360} stroke="none" />
                                      </PieChart>
                                    </ResponsiveContainer>
                                  </div>
                                  <span className="text-xs font-bold text-gray-800 mb-1">{pct.toFixed(2)}%</span>
                                  <span className="text-xs text-gray-600 leading-tight mb-0.5">{c.competency_name || c.competency_code}</span>
                                  <span className="text-[10px] font-semibold text-gray-700">{c.competency_code}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                        <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                          <h4 className="text-base font-bold text-gray-900 mb-4">Bottom 3 Competencies</h4>
                          <div className="grid grid-cols-3 gap-4 items-start">
                            {bottom3.length === 0 && <p className="text-sm text-gray-500 col-span-3">No data</p>}
                            {bottom3.map((c: any) => {
                              const pct = getPct(c);
                              return (
                                <div key={c.competency_id} className="flex flex-col items-center text-center min-w-0">
                                  <div className="w-16 h-16 flex-shrink-0 mb-1">
                                    <ResponsiveContainer width="100%" height="100%">
                                      <PieChart>
                                        <Pie data={[{ value: pct, fill: '#e57373' }, { value: 100 - pct, fill: '#e5e7eb' }]} cx="50%" cy="50%" innerRadius={18} outerRadius={30} dataKey="value" startAngle={90} endAngle={-360} stroke="none" />
                                      </PieChart>
                                    </ResponsiveContainer>
                                  </div>
                                  <span className="text-xs font-bold text-gray-800 mb-1">{pct.toFixed(2)}%</span>
                                  <span className="text-xs text-gray-600 leading-tight mb-0.5">{c.competency_name || c.competency_code}</span>
                                  <span className="text-[10px] font-semibold text-gray-700">{c.competency_code}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Competency Bar Chart — 2 bars per competency when 2 schools (blue / pink), else single bar */}
                    {competencyBarData.length > 0 && (
                      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mt-6">
                        <h4 className="text-base font-semibold text-gray-900 mb-3">Competency Bar Chart</h4>
                        {twoSchools && (
                          <p className="text-sm text-gray-600 mb-2">
                            <span className="inline-block w-3 h-3 rounded-full align-middle mr-1" style={{ backgroundColor: '#4fc3f7' }} /> {schoolAName}
                            <span className="mx-2">|</span>
                            <span className="inline-block w-3 h-3 rounded-full align-middle mr-1" style={{ backgroundColor: '#f06292' }} /> {schoolBName}
                          </p>
                        )}
                        <div className="h-[520px]" style={{ contain: 'layout paint' }}>
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={competencyBarData} margin={{ top: 20, right: 12, left: 12, bottom: 64 }} barCategoryGap="8%" barGap={twoSchools ? 8 : 0}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={true} vertical={false} />
                              <XAxis dataKey="name" height={72} interval={0} tick={{ fontSize: 9 }} angle={-90} textAnchor="end" tickMargin={4} />
                              <YAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} width={32} />
                              {twoSchools ? (
                                <>
                                  <Bar dataKey="schoolA" name={schoolAName} radius={[4, 4, 0, 0]} barSize={48} isAnimationActive={false} fill="#4fc3f7" label={{ position: 'top', fontSize: 10, fontWeight: 'bold', fill: '#374151', formatter: (v: unknown) => (v != null && v !== 0 ? `${v}%` : '') }} />
                                  <Bar dataKey="schoolB" name={schoolBName} radius={[4, 4, 0, 0]} barSize={48} isAnimationActive={false} fill="#f06292" label={{ position: 'top', fontSize: 10, fontWeight: 'bold', fill: '#374151', formatter: (v: unknown) => (v != null && v !== 0 ? `${v}%` : '') }} />
                                  <Tooltip contentStyle={{ borderRadius: 8 }} formatter={(v: number) => [`${v}%`, 'Score']} labelFormatter={(_: string, payload: readonly any[]) => (payload?.[0]?.payload?.fullName ?? _)} />
                                  <Legend />
                                </>
                              ) : (
                                <>
                                  <Bar dataKey="pct" radius={[4, 4, 0, 0]} barSize={56} isAnimationActive={false} label={{ position: 'top', fontSize: 11, fontWeight: 'bold', fill: '#374151', formatter: (v: unknown) => `${v != null ? v : 0}%` }}>
                                    {competencyBarData.map((d, i) => (
                                      <Cell key={i} fill={(d as any).fill} />
                                    ))}
                                  </Bar>
                                  <Tooltip formatter={(v: number) => [`${v}%`, 'Score']} contentStyle={{ borderRadius: 8 }} labelFormatter={(_: string, payload: readonly any[]) => (payload?.[0]?.payload?.fullName ?? _)} />
                                </>
                              )}
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}

                    {/* Competency Overview table — full hierarchy; when 2 schools: 5 cols (Score A, Interp A, Score B, Interp B) */}
                    {(() => {
                      type TreeNode = { competency: { id: number; name?: string; code?: string }; children: TreeNode[] };
                      const buildTree = (parentId: number): TreeNode[] => {
                        return allCompetencies
                          .filter((c) => (c.parent_id ?? 0) === parentId && competencyIdsInSelectedFramework.has(c.id))
                          .sort((a, b) => (a.code || '').localeCompare(b.code || ''))
                          .map((c) => ({ competency: { id: c.id, name: c.name, code: c.code }, children: buildTree(c.id) }));
                      };
                      const getChildPctFromMastery = (masteryList: any[], childId: number): number => {
                        const byId = new Map((masteryList || []).map((m: any) => [Number(m.competency_id), m]));
                        const m = byId.get(childId);
                        if (m) {
                          const total = Number(m.proficient_count || 0) + Number(m.developing_count || 0) + Number(m.struggling_count || 0);
                          return total ? Math.round((Number(m.proficient_count || 0) / total) * 100) : 0;
                        }
                        const descendantIds = getCompetencyIdsUnderFramework(childId);
                        let prof = 0, total = 0;
                        (masteryList || []).forEach((row: any) => {
                          if (descendantIds.has(Number(row.competency_id))) {
                            prof += Number(row.proficient_count || 0);
                            total += Number(row.proficient_count || 0) + Number(row.developing_count || 0) + Number(row.struggling_count || 0);
                          }
                        });
                        return total ? Math.round((prof / total) * 100) : 0;
                      };
                      const framework = allCompetencies.find((c) => c.id === selectedFrameworkId);
                      const rootChildren = buildTree(selectedFrameworkId!);
                      const twoSchools = masteryForFrameworkBySchool?.length === 2;
                      const schoolA = twoSchools ? masteryForFrameworkBySchool![0] : null;
                      const schoolB = twoSchools ? masteryForFrameworkBySchool![1] : null;
                      const overallPctA = twoSchools && schoolA?.mastery?.length ? (() => { let p = 0, t = 0; (schoolA.mastery || []).forEach((r: any) => { p += Number(r.proficient_count || 0); t += Number(r.proficient_count || 0) + Number(r.developing_count || 0) + Number(r.struggling_count || 0); }); return t ? Math.round((p / t) * 100) : 0; })() : 0;
                      const overallPctB = twoSchools && schoolB?.mastery?.length ? (() => { let p = 0, t = 0; (schoolB.mastery || []).forEach((r: any) => { p += Number(r.proficient_count || 0); t += Number(r.proficient_count || 0) + Number(r.developing_count || 0) + Number(r.struggling_count || 0); }); return t ? Math.round((p / t) * 100) : 0; })() : 0;
                      const toggleOverview = (id: number) => {
                        setCompetencyOverviewExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        });
                      };
                      const scoreBg = (pct: number) => pct >= 75 ? 'bg-green-600 text-white' : pct >= 50 ? 'bg-amber-500 text-white' : 'bg-rose-400 text-white';
                      const renderRow = (node: TreeNode | { competency: { id: number; name?: string; code?: string }; children: TreeNode[] }, depth: number, rowIndex: { current: number }): React.ReactNode => {
                        const c = node.competency;
                        const pct = c.id === selectedFrameworkId ? overallPct : getChildPct(c.id);
                        const pctA = twoSchools && schoolA ? (c.id === selectedFrameworkId ? overallPctA : getChildPctFromMastery(schoolA.mastery || [], c.id)) : pct;
                        const pctB = twoSchools && schoolB ? (c.id === selectedFrameworkId ? overallPctB : getChildPctFromMastery(schoolB.mastery || [], c.id)) : pct;
                        const hasChildren = node.children.length > 0;
                        const isExpanded = competencyOverviewExpanded.has(c.id);
                        const isEven = rowIndex.current++ % 2 === 0;
                        const interpA = schoolA ? (competencyOverviewInterpretationsBySchool[schoolA.schoolId] ?? {})[c.id] : null;
                        const interpB = schoolB ? (competencyOverviewInterpretationsBySchool[schoolB.schoolId] ?? {})[c.id] : null;
                        return (
                          <React.Fragment key={c.id}>
                            <tr className={isEven ? 'bg-white' : 'bg-gray-50/50'} style={{ borderBottom: '1px solid #f3f4f6' }}>
                              <td className="py-3 px-4 text-gray-800 align-middle">
                                <div className="flex items-center gap-1" style={{ paddingLeft: depth * 20 }}>
                                  {hasChildren ? (
                                    <button type="button" onClick={() => toggleOverview(c.id)} className="p-0.5 rounded hover:bg-gray-200 text-gray-600" aria-label={isExpanded ? 'Collapse' : 'Expand'}>
                                      {isExpanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                                    </button>
                                  ) : (
                                    <span className="w-5 inline-block" />
                                  )}
                                  <span className="font-medium text-gray-900">{c.name || c.code || '—'}</span>
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-200 text-gray-700">{c.code ?? ''}</span>
                                </div>
                              </td>
                              {twoSchools ? (
                                <>
                                  <td className="py-3 px-4 text-center align-middle">
                                    <span className={`inline-block px-3 py-1 rounded-full font-medium ${scoreBg(pctA)}`}>{pctA}%</span>
                                  </td>
                                  <td className="py-3 px-4 text-gray-700 align-middle text-xs">
                                    {competencyOverviewInterpretationsLoading ? 'Generating…' : (interpA ?? '—')}
                                  </td>
                                  <td className="py-3 px-4 text-center align-middle">
                                    <span className={`inline-block px-3 py-1 rounded-full font-medium ${scoreBg(pctB)}`}>{pctB}%</span>
                                  </td>
                                  <td className="py-3 px-4 text-gray-700 align-middle text-xs">
                                    {competencyOverviewInterpretationsLoading ? 'Generating…' : (interpB ?? '—')}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="py-3 px-4 text-center align-middle">
                                    <span className={`inline-block px-3 py-1 rounded-full font-medium ${scoreBg(pct)}`}>{pct}%</span>
                                  </td>
                                  <td className="py-3 px-4 text-gray-700 align-middle">
                                    {competencyOverviewInterpretationsLoading ? 'Generating…' : (competencyOverviewInterpretations[c.id] ?? '—')}
                                  </td>
                                </>
                              )}
                            </tr>
                            {hasChildren && isExpanded && node.children.map((child) => renderRow(child, depth + 1, rowIndex))}
                          </React.Fragment>
                        );
                      };
                      const rowIndex = { current: 0 };
                      return (
                        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mt-6">
                          <h3 className="text-lg font-bold text-gray-900 p-4 pb-2">Competency Overview</h3>
                          <p className="text-sm text-gray-500 px-4 pb-2">
                            {twoSchools && schoolA && schoolB
                              ? `Comparing ${schoolA.schoolName} and ${schoolB.schoolName}. Interpretations are AI-generated and actionable.`
                              : 'Interpretations are AI-generated and actionable for schools and grades. Expand rows to see child competencies.'}
                          </p>
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="bg-gray-600 text-white">
                                  <th className="text-left py-3 px-4 font-semibold">Competency</th>
                                  {twoSchools && schoolA && schoolB ? (
                                    <>
                                      <th className="text-center py-3 px-4 font-semibold w-24">{schoolA.schoolName} Score</th>
                                      <th className="text-left py-3 px-4 font-semibold min-w-[180px]">{schoolA.schoolName} Interpretation</th>
                                      <th className="text-center py-3 px-4 font-semibold w-24">{schoolB.schoolName} Score</th>
                                      <th className="text-left py-3 px-4 font-semibold min-w-[180px]">{schoolB.schoolName} Interpretation</th>
                                    </>
                                  ) : (
                                    <>
                                      <th className="text-center py-3 px-4 font-semibold w-28">Score %</th>
                                      <th className="text-left py-3 px-4 font-semibold">Interpretation</th>
                                    </>
                                  )}
                                </tr>
                              </thead>
                              <tbody>
                                <tr className="bg-white border-b border-gray-100">
                                  <td className="py-3 px-4 text-gray-800 align-middle">
                                    <div className="flex items-center gap-1">
                                      <button type="button" onClick={() => toggleOverview(selectedFrameworkId!)} className="p-0.5 rounded hover:bg-gray-200 text-gray-600" aria-label={competencyOverviewExpanded.has(selectedFrameworkId!) ? 'Collapse' : 'Expand'}>
                                        {competencyOverviewExpanded.has(selectedFrameworkId!) ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                                      </button>
                                      <span className="font-medium text-gray-900">{framework?.name ?? 'Framework'}</span>
                                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-200 text-gray-700">{framework?.code ?? ''}</span>
                                    </div>
                                  </td>
                                  {twoSchools && schoolA && schoolB ? (
                                    <>
                                      <td className="py-3 px-4 text-center align-middle">
                                        <span className={`inline-block px-3 py-1 rounded-full font-medium ${scoreBg(overallPctA)}`}>{overallPctA}%</span>
                                      </td>
                                      <td className="py-3 px-4 text-gray-700 align-middle text-xs">
                                        {competencyOverviewInterpretationsLoading ? 'Generating…' : ((competencyOverviewInterpretationsBySchool[schoolA.schoolId] ?? {})[selectedFrameworkId!] ?? '—')}
                                      </td>
                                      <td className="py-3 px-4 text-center align-middle">
                                        <span className={`inline-block px-3 py-1 rounded-full font-medium ${scoreBg(overallPctB)}`}>{overallPctB}%</span>
                                      </td>
                                      <td className="py-3 px-4 text-gray-700 align-middle text-xs">
                                        {competencyOverviewInterpretationsLoading ? 'Generating…' : ((competencyOverviewInterpretationsBySchool[schoolB.schoolId] ?? {})[selectedFrameworkId!] ?? '—')}
                                      </td>
                                    </>
                                  ) : (
                                    <>
                                      <td className="py-3 px-4 text-center align-middle">
                                        <span className={`inline-block px-3 py-1 rounded-full font-medium ${scoreBg(overallPct)}`}>{overallPct}%</span>
                                      </td>
                                      <td className="py-3 px-4 text-gray-700 align-middle">
                                        {competencyOverviewInterpretationsLoading ? 'Generating…' : (competencyOverviewInterpretations[selectedFrameworkId!] ?? '—')}
                                      </td>
                                    </>
                                  )}
                                </tr>
                                {competencyOverviewExpanded.has(selectedFrameworkId!) && rootChildren.map((node) => renderRow(node, 1, rowIndex))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Actionables — AI suggestions based on filters and framework */}
                    {selectedFrameworkId != null && (
                      <div className="bg-blue-50 rounded-xl shadow-sm border border-blue-200 overflow-hidden mt-6 p-4">
                        <h3 className="text-lg font-bold text-gray-900 pb-1">Actionables</h3>
                        <p className="text-sm text-gray-500 pb-4">
                          AI-generated suggestions on where to improve and what to do, based on the selected schools, grades, subjects, and competency framework.
                        </p>
                        {competencyActionablesLoading ? (
                          <p className="text-sm text-gray-500 py-4">Generating actionables…</p>
                        ) : competencyActionables.length > 0 ? (
                          <ul className="list-disc list-inside space-y-2 text-sm text-gray-700">
                            {competencyActionables.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-sm text-gray-500 py-4">No actionables generated. Adjust filters or try again.</p>
                        )}
                      </div>
                    )}

                    {!competencyData?.competencyMastery?.length && !competencyLoading && (
                      <p className="text-sm text-gray-500 py-6 text-center">No competency mastery data for the selected filters. Complete assessments with competency scores to see data here.</p>
                    )}
                  </>
                )}
              </div>
            );
          })()}
        </>
      )}
      {reportSubSection === 'dok' && (
        <>
          <button type="button" onClick={() => setReportSubSection('overview')} className="mb-4 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">← Overview</button>

          {/* DOK Levels — match design: header, takeaway, KPIs, comparison + by-subject charts, detail report */}
          <div className="mb-6">
            <h2 className="font-serif text-[22px] font-normal text-gray-900 mb-1">DOK Levels</h2>
            <div className="flex items-center gap-1.5 text-[11px] text-gray-500 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
              Depth of Knowledge (Webb&apos;s DOK 1–4) · CCSS ELA / Math / NGSS
            </div>
          </div>

          {/* Key takeaway */}
          <div className="bg-sky-50/70 border border-sky-200/60 rounded-lg py-2.5 px-4 mb-4 flex gap-2.5 items-start text-[13px] text-gray-800 leading-relaxed">
            <span className="text-sky-600 mt-0.5 shrink-0">◈</span>
            <span>
              {dokSummaryLoading ? (
                <span className="text-gray-500">Generating key takeaway…</span>
              ) : dokSummaryText ? (
                <>
                  <strong>Key takeaway:</strong> {dokSummaryText}
                </>
              ) : dokLoading ? (
                <span className="text-gray-500">Loading DOK data…</span>
              ) : dokData?.dokLevels?.length ? (
                <>
                  <strong>Key takeaway:</strong> View DOK performance below. Select schools and filters for a tailored takeaway.
                </>
              ) : (
                <>
                  <strong>Key takeaway:</strong> No DOK data for the selected filters. Ensure assessments have questions with DOK levels 1–4.
                </>
              )}
            </span>
          </div>

          {dokLoading ? (
            <p className="text-sm text-gray-500 py-8 text-center">Loading DOK data…</p>
          ) : (
            <>
              {/* DOK KPIs — 4 cards */}
              {dokData?.dokLevels?.length ? (
                <div className="flex flex-wrap gap-3 mb-4">
                  {[1, 2, 3, 4].map((level) => {
                    const row = dokData.dokLevels.find((d) => d.dokLevel === level);
                    const pct = row?.pct ?? 0;
                    const labels: Record<number, string> = {
                      1: 'DOK 1 — Recall',
                      2: 'DOK 2 — Skill/Concept',
                      3: 'DOK 3 — Strategic',
                      4: 'DOK 4 — Extended',
                    };
                    const colorClass =
                      pct >= 70 ? 'text-emerald-600' : pct >= 50 ? 'text-sky-500' : pct >= 35 ? 'text-amber-500' : 'text-rose-500';
                    return (
                      <div key={level} className="flex-1 min-w-[120px] bg-white border border-gray-200 rounded-lg px-4 py-3.5 shadow-sm">
                        <div className={`text-[26px] font-bold font-mono leading-none mb-1.5 ${colorClass}`}>{pct}%</div>
                        <div className="text-[11px] text-gray-500">{labels[level]}</div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {/* Two charts: DOK Comparison (or Overview) + DOK by Subject */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
                {/* DOK Level Comparison — 2 schools or single overview */}
                <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
                  <h3 className="text-[13px] font-semibold text-gray-900 mb-3">
                    {dokData?.dokBySchool?.length === 2
                      ? `DOK Level Comparison — ${dokData.dokBySchool[0].schoolName} vs ${dokData.dokBySchool[1].schoolName}`
                      : 'DOK Level Overview'}
                  </h3>
                  {dokComparisonChart ? (
                    <>
                      <DOKBarChartView
                        chartKey="dok-comparison"
                        chartData={dokComparisonChart.chartData}
                        keys={dokComparisonChart.keys}
                        colors={dokComparisonChart.colors}
                      />
                      <div className="flex gap-3 mt-2">
                        {dokComparisonChart.keys.map((key, i) => (
                          <span key={key} className="flex items-center gap-1.5 text-xs text-gray-500">
                            <span className="w-3.5 h-0.5 rounded shrink-0" style={{ backgroundColor: dokComparisonChart.colors[i % dokComparisonChart.colors.length] }} />
                            {key}
                          </span>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-gray-500 py-8 text-center">No DOK data for the selected filters.</p>
                  )}
                </div>

                {/* DOK Distribution by Subject */}
                <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
                  <h3 className="text-[13px] font-semibold text-gray-900 mb-3">DOK Distribution by Subject</h3>
                  {dokBySubjectLoading ? (
                    <p className="text-sm text-gray-500 py-8 text-center">Loading…</p>
                  ) : dokBySubjectChart ? (
                    <>
                      <DOKBarChartView
                        chartKey="dok-by-subject"
                        chartData={dokBySubjectChart.chartData}
                        keys={dokBySubjectChart.keys}
                        colors={dokBySubjectChart.subjectColors}
                      />
                      <div className="flex gap-3 mt-2">
                        {dokBySubjectChart.keys.map((key, i) => (
                          <span key={key} className="flex items-center gap-1.5 text-xs text-gray-500">
                            <span className="w-3.5 h-0.5 rounded shrink-0" style={{ backgroundColor: dokBySubjectChart.subjectColors[i % dokBySubjectChart.subjectColors.length] }} />
                            {key}
                          </span>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-gray-500 py-8 text-center">
                      {subjectNames.length === 0 ? 'No subject data available. Complete assessments to see DOK by subject.' : 'Loading DOK by subject…'}
                    </p>
                  )}
                </div>
              </div>

              {/* DOK Level Report — detail table with inline bars + summary */}
              <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
                <h3 className="text-[13px] font-semibold text-gray-900 mb-3">
                  {dokData?.dokBySchool?.length === 2
                    ? `DOK Level Report — ${dokData.dokBySchool[0].schoolName} vs ${dokData.dokBySchool[1].schoolName}`
                    : 'DOK Level Report'}
                </h3>
                {dokData?.dokBySchool?.length === 2 ? (
                  (() => {
                    const [s1, s2] = dokData.dokBySchool;
                    const levelLabels: Record<number, string> = {
                      1: 'DOK 1 — Recall & Reproduction',
                      2: 'DOK 2 — Skills & Concepts',
                      3: 'DOK 3 — Strategic Thinking',
                      4: 'DOK 4 — Extended Thinking',
                    };
                    const colorForPct = (pct: number) => (pct >= 70 ? 'text-emerald-600' : pct >= 50 ? 'text-sky-500' : pct >= 35 ? 'text-amber-500' : 'text-rose-500');
                    const barColor = (pct: number) => (pct >= 70 ? '#81c784' : pct >= 50 ? '#4fc3f7' : pct >= 35 ? '#ffb74d' : '#f06292');
                    return (
                      <div className="flex flex-col gap-5">
                        {[1, 2, 3, 4].map((level) => {
                          const d1 = s1.dokLevels.find((d) => d.dokLevel === level);
                          const d2 = s2.dokLevels.find((d) => d.dokLevel === level);
                          const pct1 = d1?.pct ?? 0;
                          const pct2 = d2?.pct ?? 0;
                          return (
                            <div key={level}>
                              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{levelLabels[level]}</div>
                              <div className="flex items-center gap-2 mb-1.5">
                                <span className="w-[70px] text-xs text-gray-600 shrink-0">{s1.schoolName}</span>
                                <div className="flex-1 h-2 bg-gray-200 rounded overflow-hidden">
                                  <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, pct1)}%`, backgroundColor: barColor(pct1) }} />
                                </div>
                                <span className={`text-xs font-mono w-9 text-right shrink-0 ${colorForPct(pct1)}`}>{pct1}%</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="w-[70px] text-xs text-gray-600 shrink-0">{s2.schoolName}</span>
                                <div className="flex-1 h-2 bg-gray-200 rounded overflow-hidden">
                                  <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, pct2)}%`, backgroundColor: barColor(pct2) }} />
                                </div>
                                <span className={`text-xs font-mono w-9 text-right shrink-0 ${pct2 === 0 ? 'text-gray-400' : colorForPct(pct2)}`}>{pct2}%</span>
                              </div>
                            </div>
                          );
                        })}
                        {(dokSummaryText || dokSummaryLoading) && (
                          <div className="bg-gray-100 rounded-lg p-4 mt-4">
                            <div className="text-xs font-semibold text-gray-900 mb-2">Summary</div>
                            <ul className="list-none flex flex-col gap-1.5 text-xs text-gray-700 leading-relaxed">
                              {dokSummaryLoading ? (
                                <li>Generating summary…</li>
                              ) : (
                                dokSummaryText
                                  .split(/\n/)
                                  .filter(Boolean)
                                  .map((line, i) => (
                                    <li key={i} className="pl-3 relative before:content-['→'] before:absolute before:left-0 before:text-sky-500">
                                      {line.trim().replace(/^[•\-]\s*/, '')}
                                    </li>
                                  ))
                              )}
                            </ul>
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : dokData?.dokLevels?.length ? (
                  <div className="flex flex-col gap-5">
                    {dokData.dokLevels.map((d) => {
                      const labels: Record<number, string> = {
                        1: 'DOK 1 — Recall & Reproduction',
                        2: 'DOK 2 — Skills & Concepts',
                        3: 'DOK 3 — Strategic Thinking',
                        4: 'DOK 4 — Extended Thinking',
                      };
                      const colorClass = d.pct >= 70 ? 'text-emerald-600' : d.pct >= 50 ? 'text-sky-500' : d.pct >= 35 ? 'text-amber-500' : 'text-rose-500';
                      const barColor = d.pct >= 70 ? '#81c784' : d.pct >= 50 ? '#4fc3f7' : d.pct >= 35 ? '#ffb74d' : '#f06292';
                      return (
                        <div key={d.dokLevel}>
                          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{labels[d.dokLevel]}</div>
                          <div className="flex items-center gap-2">
                            <span className="w-[70px] text-xs text-gray-600 shrink-0">Overall</span>
                            <div className="flex-1 h-2 bg-gray-200 rounded overflow-hidden">
                              <div className="h-full rounded transition-all min-w-[2px]" style={{ width: `${Math.min(100, d.pct)}%`, backgroundColor: barColor }} />
                            </div>
                            <span className={`text-xs font-mono w-9 text-right shrink-0 ${colorClass}`}>{d.pct}%</span>
                          </div>
                        </div>
                      );
                    })}
                    {(dokSummaryText || dokSummaryLoading) && (
                      <div className="bg-gray-100 rounded-lg p-4 mt-4">
                        <div className="text-xs font-semibold text-gray-900 mb-2">Summary</div>
                        {dokSummaryLoading ? <p className="text-xs text-gray-500">Generating summary…</p> : <p className="text-xs text-gray-700 leading-relaxed">{dokSummaryText}</p>}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 py-6 text-center">No DOK data for the selected filters. Ensure assessments have questions with DOK levels 1–4.</p>
                )}
              </div>
            </>
          )}
        </>
      )}
      {reportSubSection === 'lexile' && (
        <>
          <button type="button" onClick={() => setReportSubSection('overview')} className="mb-4 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">← Overview</button>

          <div className="mb-4">
            <h2 className="ar-title">Lexile Level</h2>
            <p className="ar-subtitle">• Lexile® Framework for Reading • English only • Grade benchmarks from MetaMetrics</p>
          </div>

          {(lexileData?.message || lexileAggregateData?.message) && (
            <div className="mb-4 p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-800">
              {lexileData?.message || lexileAggregateData?.message}
            </div>
          )}

          {/* AGGREGATE MODE: no grade selected — show cross-grade stats, Median vs Benchmark Floor, Benchmark Gap, School Summary table */}
          {selectedGrades.length !== 1 && (
            <>
              {lexileAggregateLoading ? (
                <p className="text-sm text-gray-500 py-8 text-center">Loading Lexile aggregate…</p>
              ) : !lexileAggregateData?.grades?.length ? (
                <p className="text-sm text-gray-500 py-8 text-center">
                  {lexileAggregateData?.message || 'No Lexile data for the selected filters. Complete English assessments to see Lexile estimates.'}
                </p>
              ) : (
                <>
                 <div className="ar-kpi-row mb-4">
                    <div className="ar-card">
                      <div className="ar-kpi-val">{lexileAggregateData.totalStudentsEla.toLocaleString()}</div>
                      <div className="ar-kpi-lbl">Total Students (ELA)</div>
                    </div>
                    {lexileAggregateData.grades
                      .filter((g) => g.district.n > 0 && g.district.atBenchmarkPct != null)
                      .map((g) => (
                      <div key={g.gradeLevel} className="ar-card" style={{ ['--kc' as string]: g.district.atBenchmarkPct != null ? (g.district.atBenchmarkPct >= 55 ? 'var(--proficient)' : g.district.atBenchmarkPct >= 45 ? 'var(--approaching)' : g.district.atBenchmarkPct >= 35 ? 'var(--developing)' : 'var(--beginning)') : undefined }}>
                        <div className="ar-kpi-val" style={{ color: g.district.atBenchmarkPct != null ? (g.district.atBenchmarkPct >= 55 ? '#22c55e' : g.district.atBenchmarkPct >= 45 ? '#0ea5e9' : g.district.atBenchmarkPct >= 35 ? '#f59e0b' : '#ef4444') : undefined }}>{g.district.atBenchmarkPct != null ? `${g.district.atBenchmarkPct}%` : '—'}</div>
                        <div className="ar-kpi-lbl">{g.displayName} At-Benchmark</div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
                    <div className="lg:col-span-2 ar-card">
                      <div className="ar-card-title mb-1">{selectedSchools.length > 0 ? 'Median Lexile vs Grade Benchmark Floor — All Schools' : 'Median Lexile vs Grade Benchmark Floor — District'}</div>
                      <p className="text-[11px] text-gray-500 mb-3">{selectedSchools.length > 0 ? 'Benchmark floor and target per grade (Grade 1: 250L / 400L). District mean and school medians; lines connect across grades with no data.' : 'Benchmark floor and target per grade (Grade 1: 250L / 400L). District mean only; lines connect across grades with no data.'}</p>
                      <div ref={lexileLineChartContainerRef} className="h-[260px] w-full" style={{ minWidth: 280 }}>
                        <LexileMedianChart
                          width={lexileLineChartWidth}
                          height={260}
                          chartData={lexileAggregateChartStable.chartData}
                          schoolList={lexileAggregateChartStable.schoolList}
                        />
                      </div>
                      <div className="flex flex-wrap gap-3 mt-2 text-[11px]">
                        <span className="flex items-center gap-1.5 text-amber-600">
                          <span className="w-3 h-3 rounded-sm shrink-0 border border-amber-500 border-dashed" />
                          Benchmark floor
                        </span>
                        <span className="flex items-center gap-1.5 text-emerald-600">
                          <span className="w-3 h-3 rounded-sm shrink-0 border border-emerald-500 border-dashed" />
                          Target
                        </span>
                        <span className="flex items-center gap-1.5 text-indigo-600">
                          <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: '#6366f1' }} />
                          District Mean
                        </span>
                        {selectedSchools.length > 0 && (() => {
                          const schoolList = lexileAggregateData.grades.flatMap((g) => g.bySchool);
                          const byId = new Map(schoolList.map((s) => [s.schoolId, s]));
                          return [...byId.entries()].filter(([sid]) => selectedSchools.includes(sid)).map(([sid, s], idx) => (
                            <span key={sid} className="flex items-center gap-1.5">
                              <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: LEXILE_SCHOOL_COLORS[idx % LEXILE_SCHOOL_COLORS.length] }} />
                              {s.schoolName}
                            </span>
                          ));
                        })()}
                      </div>
                    </div>
                    <div className="ar-card">
                      <div className="ar-card-title mb-3">At-Benchmark % by Grade (District)</div>
                      <div className="flex flex-col gap-2 max-h-[280px] overflow-y-auto">
                        {lexileAggregateData.grades.map((g) => {
                          const pct = g.district.atBenchmarkPct;
                          const hasData = g.district.n > 0;
                          const color = pct != null ? (pct >= 55 ? '#22c55e' : pct >= 45 ? '#0ea5e9' : pct >= 35 ? '#f59e0b' : '#ef4444') : '#e5e7eb';
                          return (
                            <div key={g.gradeLevel}>
                              <div className="flex justify-between items-center mb-0.5">
                                <span className="text-xs text-gray-600">{g.displayName}</span>
                                <span className="font-mono text-xs font-bold" style={{ color: hasData ? color : undefined }}>{hasData && pct != null ? `${pct}%` : '—'}</span>
                              </div>
                              <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                <div className="h-full rounded-full transition-all" style={{ width: hasData && pct != null ? `${pct}%` : '0%', backgroundColor: hasData ? color : '#e5e7eb' }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
                    <div className="ar-card">
                      <div className="ar-card-title mb-2">{selectedSchools.length > 0 ? 'Benchmark Gap by School & Grade — Median Lexile vs Benchmark Floor' : 'Benchmark Gap by Grade (District) — Median Lexile vs Benchmark Floor'}</div>
                      <div ref={lexileGapChartContainerRef} className="h-[220px] w-full" style={{ minWidth: 280 }}>
                        <LexileGapChart
                          width={lexileGapChartWidth}
                          height={220}
                          gapChartData={lexileAggregateChartStable.gapChartData}
                          schoolList={lexileGapSchoolList}
                        />
                      </div>
                      <p className="text-[11px] text-gray-500 mt-2">Bars above zero = above benchmark floor · below zero = deficit</p>
                    </div>
                    <div className="ar-card">
                      <div className="ar-card-title mb-3">{selectedSchools.length > 0 ? 'School Summary — At-Benchmark Rate Across All Grades' : 'At-Benchmark Rate by Grade (District)'}</div>
                      <div className="overflow-x-auto">
                        <table className="ar-table w-full">
                          <thead>
                            <tr>
                              <th>{selectedSchools.length > 0 ? 'School' : 'District'}</th>
                              {lexileAggregateData.grades.map((g) => (
                                <th key={g.gradeLevel}>{g.displayName}</th>
                              ))}
                              <th>Avg</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedSchools.length > 0 && (() => {
                              const schoolIds = [...new Set(lexileAggregateData.grades.flatMap((g) => g.bySchool.map((s) => s.schoolId)))].filter((sid) => selectedSchools.includes(sid));
                              const schoolNames = Object.fromEntries(lexileAggregateData.grades.flatMap((g) => g.bySchool.map((s) => [s.schoolId, s.schoolName])));
                              return schoolIds.map((sid) => {
                                const name = schoolNames[sid] || `School ${sid}`;
                                const rowPcts = lexileAggregateData.grades.map((g) => g.bySchool.find((s) => s.schoolId === sid)?.atBenchmarkPct ?? null);
                                const avg = rowPcts.filter((p): p is number => p != null).length ? Math.round(rowPcts.filter((p): p is number => p != null).reduce((a, b) => a + b, 0) / rowPcts.filter((p): p is number => p != null).length) : null;
                                return (
                                  <tr key={sid}>
                                    <td className="font-semibold text-sky-700">{name}</td>
                                    {rowPcts.map((pct, i) => (
                                      <td key={i}>
                                        {pct != null ? (
                                          <span className={pct >= 60 ? 'text-emerald-600' : pct >= 50 ? 'text-sky-600' : pct >= 40 ? 'text-amber-600' : 'text-rose-600'}>{pct}%</span>
                                        ) : '—'}
                                      </td>
                                    ))}
                                    <td className="font-bold">{avg != null ? `${avg}%` : '—'}</td>
                                  </tr>
                                );
                              });
                            })()}
                            <tr className="bg-sky-50/50 font-semibold">
                              <td className="text-gray-500">District</td>
                              {lexileAggregateData.grades.map((g) => (
                                <td key={g.gradeLevel}>{g.district.atBenchmarkPct != null ? `${g.district.atBenchmarkPct}%` : '—'}</td>
                              ))}
                              <td>
                                {(() => {
                                  const vals = lexileAggregateData.grades.map((g) => g.district.atBenchmarkPct).filter((p): p is number => p != null);
                                  return vals.length ? `${Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)}%` : '—';
                                })()}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-sky-200 bg-sky-50/30 p-4 mb-4 flex flex-wrap items-center gap-4">
                    <div className="text-2xl">📊</div>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-gray-900">Select a grade above for detailed analysis</div>
                      <p className="text-sm text-gray-500 mt-1">When a grade is selected you&apos;ll see: distribution histogram, box-and-whisker spread, school-by-school at-benchmark gauges, percentile breakdowns, Lexile growth over time, and intervention groups with recommended text ranges.</p>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      {lexileAggregateData.grades.filter((g) => g.gradeId != null).map((g) => (
                        <button
                          key={g.gradeLevel}
                          type="button"
                          onClick={() => setSelectedGrades([g.gradeId!])}
                          className="ar-pill"
                        >
                          {g.displayName}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {/* GRADE-SPECIFIC MODE: one grade selected — distribution, bands, by-school gauges, profile cards */}
          {selectedGrades.length === 1 && (
            <>
          <div className="ar-takeaway">
            {lexileSummaryLoading ? (
              <span className="text-gray-500">Generating summary…</span>
            ) : lexileSummaryText ? (
              <><strong>{grades.find((g) => g.id === selectedGrades[0])?.display_name || '—'} · </strong>{lexileSummaryText}</>
            ) : lexileLoading ? (
              <span className="text-gray-500">Loading Lexile data…</span>
            ) : (lexileData?.lexile || lexileData?.lexileBySchool?.length) ? (
              <>Benchmark range and school medians below. Select one grade and two or more schools for full comparison.</>
            ) : (
              <>No Lexile data for the selected filters. Complete English assessments to see Lexile estimates.</>
            )}
          </div>

          {lexileLoading ? (
            <p className="text-sm text-gray-500 py-8 text-center">Loading Lexile data…</p>
          ) : lexileData && (lexileData.lexile || lexileData.lexileBySchool?.length || (selectedGrades.length === 1 && (lexileData.lexileBandDistribution?.length ?? 0) > 0)) ? (
            <>
              {/* KPI row — ar-kpi-row, ar-card */}
              <div className="ar-kpi-row">
                {lexileData.benchmarkMin != null && lexileData.benchmarkMax != null && (
                  <div className="ar-card">
                    <div className="ar-card-value text-[18px]">{lexileData.benchmarkMin}–{lexileData.benchmarkMax}L</div>
                    <div className="ar-card-label">{grades.find((g) => g.id === selectedGrades[0])?.display_name || '—'} Benchmark Range</div>
                  </div>
                )}
                {lexileData.lexile && lexileData.lexile.n > 0 && (
                  <div className="ar-card">
                    <div className="ar-card-value text-[22px]">{lexileData.lexile.median}L</div>
                    <div className="ar-card-label">District Median Lexile</div>
                  </div>
                )}
                {lexileData.lexileBySchool?.map((s) => {
                  const status = s.median != null && lexileData.benchmarkMin != null && lexileData.benchmarkMax != null
                    ? s.median >= lexileData.benchmarkMin && s.median <= lexileData.benchmarkMax
                      ? 'Within range'
                      : s.median < lexileData.benchmarkMin
                        ? `${lexileData.benchmarkMin - s.median}L below`
                        : 'Above range'
                    : '';
                  const statusColor = status === 'Within range' ? 'text-emerald-400' : status.includes('below') ? 'text-rose-400' : 'text-emerald-400';
                  return (
                    <div key={s.schoolId} className="ar-card">
                      <div className="ar-card-value text-[22px]">{s.median}L</div>
                      <div className={`ar-card-label ${statusColor}`}>{s.schoolName} {status ? (status.includes('below') ? '• ' + status : status) : ''}</div>
                    </div>
                  );
                })}
                {lexileData.lexile?.atBenchmarkPct != null && (
                  <div className="ar-card">
                    <div className="ar-card-value text-[22px]">{lexileData.lexile.atBenchmarkPct}%</div>
                    <div className="ar-card-label">District At-Benchmark %</div>
                  </div>
                )}
              </div>

              {/* Row: Lexile distribution by band + At-Benchmark rate */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
                {/* Left: Lexile Distribution — ar-lexile-chart-card */}
                <div className="lg:col-span-2 ar-lexile-chart-card">
                  <h3 className="ar-lexile-chart-title">
                    Lexile Distribution – {selectedSchools.length === 0 ? 'All Schools' : selectedSchools.length === 1 ? schools.find((s) => s.id === selectedSchools[0])?.name ?? 'School' : 'All Selected Schools'} · {selectedGrades.length === 1 && grades.length ? (grades.find((g) => g.id === selectedGrades[0])?.display_name || '—') : 'All grades'}
                  </h3>
                  <p className="ar-lexile-chart-subtitle">% of students per Lexile band · shaded region = {grades.find((g) => g.id === selectedGrades[0])?.display_name || '—'} benchmark ({lexileData.benchmarkMin != null && lexileData.benchmarkMax != null ? `${lexileData.benchmarkMin}–${lexileData.benchmarkMax}L` : '—'})</p>
                  {(() => {
                    const stable = lexileDistributionStable;
                    const gradeLabel = selectedGrades.length === 1 && grades.length ? (grades.find((g) => g.id === selectedGrades[0])?.display_name || '—') : '—';
                    if (!stable || stable.bandsCount === 0) {
                      return <p className="text-sm text-gray-500 py-6 text-center">No band data for this grade. Complete English assessments to see Lexile distribution.</p>;
                    }
                    return (
                      <div className="relative w-full">
                        {stable.showBenchmarkZone && (
                          <p className="text-[11px] font-medium text-emerald-600 mb-1 text-center">◄ {gradeLabel} Benchmark Zone ►</p>
                        )}
                        <div ref={lexileDistChartContainerRef} className="h-[260px] w-full" style={{ minWidth: 320 }}>
                          {lexileDistChartWidth > 0 && (
                            <BarChart
                              width={lexileDistChartWidth}
                              height={260}
                              data={stable.chartData}
                              margin={LEXILE_DIST_MARGIN}
                              barCategoryGap="8%"
                              barGap={4}
                              barSize={stable.barKeys.length > 1 ? 24 : 32}
                            >
                              {stable.showBenchmarkZone && (
                                <ReferenceArea x1={stable.benchmarkBandStart!} x2={stable.benchmarkBandEnd!} y1={0} y2={stable.yDomainMax} fill="rgba(134,239,172,0.35)" stroke="none" />
                              )}
                              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                              <XAxis dataKey="name" tick={LEXILE_DIST_X_TICK} interval={0} axisLine={LEXILE_AXIS_LINE} tickLine={LEXILE_AXIS_LINE} />
                              <YAxis type="number" domain={[0, stable.yDomainMax]} tick={LEXILE_DIST_Y_TICK} width={32} tickFormatter={(v) => `${v}%`} axisLine={LEXILE_AXIS_LINE} tickLine={LEXILE_AXIS_LINE} />
                              <Tooltip formatter={(v: number) => `${v}%`} contentStyle={LEXILE_DIST_TOOLTIP_STYLE} />
                              {stable.barKeys.map((key) => (
                                <Bar key={key} dataKey={key} fill={stable.colors[key] ?? '#6b7280'} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                              ))}
                            </BarChart>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-4 mt-2 text-[11px] text-gray-700">
                          {stable.barKeys.map((key) => (
                            <span key={key} className="flex items-center gap-1.5">
                              <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: stable.colors[key] ?? '#6b7280' }} />
                              {key}
                            </span>
                          ))}
                          {stable.showBenchmarkZone && (
                            <span className="flex items-center gap-1.5">
                              <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: 'rgba(134,239,172,0.9)' }} />
                              Benchmark zone
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Right: At-Benchmark rate — ar-lexile-chart-card */}
                <div className="ar-lexile-chart-card">
                  <h3 className="text-[13px] font-semibold text-gray-900 mb-4">At-Benchmark Rate · {selectedGrades.length === 1 && grades.length ? (grades.find((g) => g.id === selectedGrades[0])?.display_name || '—') : '—'}</h3>
                  <div className="flex flex-col gap-5">
                    {lexileData.lexileBySchool?.map((s, idx) => {
                      const pct = s.atBenchmarkPct ?? 0;
                      const color = idx === 0 ? '#2563eb' : idx === 1 ? '#f06292' : '#10b981';
                      return (
                        <div key={s.schoolId}>
                          <div className="flex justify-between items-center mb-1.5">
                            <span className="text-xs font-semibold" style={{ color }}>{s.schoolName}</span>
                            <span className="text-sm font-bold font-mono text-gray-900">{pct}%</span>
                          </div>
                          <div className="h-2 bg-gray-200 rounded-full overflow-hidden flex">
                            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
                          </div>
                          <div className="flex justify-between mt-1 text-[10px] text-gray-500">
                            <span>Below benchmark: {100 - pct}%</span>
                            <span>At/Above: {pct}%</span>
                          </div>
                        </div>
                      );
                    })}
                    {lexileData.lexile?.atBenchmarkPct != null && (
                      <div className="pt-3 border-t border-gray-200">
                        <div className="flex justify-between items-center mb-1.5">
                          <span className="text-xs font-semibold text-gray-500">District Avg</span>
                          <span className="text-sm font-bold font-mono text-gray-900">{lexileData.lexile.atBenchmarkPct}%</span>
                        </div>
                        <div className="h-2 bg-gray-200 rounded-full overflow-hidden flex">
                          <div className="h-full rounded-full bg-gray-500" style={{ width: `${lexileData.lexile.atBenchmarkPct}%` }} />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Lexile Profile — district first, then each school with data (real API data) */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
                {lexileProfiles.length === 0 ? (
                  <p className="text-sm text-gray-500 col-span-full py-4">No Lexile profile data for this grade. Complete English assessments to see district and school profiles.</p>
                ) : (() => {
                  const bMin = lexileData?.benchmarkMin ?? 0;
                  const bMax = lexileData?.benchmarkMax ?? 1000;
                  const LEX_MIN = Math.max(0, Math.floor((bMin - 100) / 100) * 100);
                  const LEX_MAX = Math.ceil((bMax + 200) / 100) * 100;
                  const range = Math.max(400, LEX_MAX - LEX_MIN);
                  const step = Math.round(range / 3 / 100) * 100 || 100;
                  const lexileTicks = [LEX_MIN, LEX_MIN + step, LEX_MIN + 2 * step, LEX_MIN + 3 * step].filter((t, i, a) => i === 0 || t !== a[i - 1]);
                  if (lexileTicks[lexileTicks.length - 1] !== LEX_MAX) lexileTicks.push(LEX_MAX);
                  const lexileScaleMax = lexileTicks[lexileTicks.length - 1];
                  return lexileProfiles.map((profile) => {
                    const xScale = (v: number) => ((Math.max(LEX_MIN, Math.min(lexileScaleMax, v)) - LEX_MIN) / (lexileScaleMax - LEX_MIN)) * 400;
                    const statusBadge = profile.status === 'on-track' ? { text: '✔ On Track', className: 'bg-emerald-100 text-emerald-700' } : profile.status === 'priority' ? { text: 'Priority', className: 'bg-rose-100 text-rose-700' } : { text: 'Above Avg', className: 'bg-violet-100 text-violet-700' };
                    const boxLeft = xScale(profile.p25);
                    const boxWidth = xScale(profile.p75) - boxLeft;
                    const gradeLabel = selectedGrades.length === 1 && grades.length ? (grades.find((g) => g.id === selectedGrades[0])?.display_name || 'Grade') : 'Grade';
                    return (
                      <div key={profile.name} className="rounded-xl border border-gray-200 bg-white overflow-hidden shadow-sm">
                        <div className="p-4 pb-3 border-b border-gray-200">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="font-semibold text-gray-900 text-[15px]">{profile.name} – Lexile Profile</h3>
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 mt-0.5">Score Distribution ({gradeLabel})</p>
                            </div>
                            <span className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-semibold ${statusBadge.className}`}>{statusBadge.text}</span>
                          </div>
                        </div>
                        <div className="p-4 pt-3">
                          {/* Box plot — horizontal, grade-based scale (e.g. Grade 3: 400–1000L; Grade 1: 0–600L) */}
                          <div className="relative h-16 mb-1">
                            <svg width="100%" height="64" viewBox="0 0 400 64" preserveAspectRatio="none" className="overflow-visible">
                              <line x1="0" y1="32" x2="400" y2="32" stroke="#d1d5db" strokeWidth="1" strokeDasharray="4 2" />
                              {lexileTicks.map((tick) => {
                                const x = ((tick - LEX_MIN) / (lexileScaleMax - LEX_MIN)) * 400;
                                return <g key={tick}><line x1={x} y1="28" x2={x} y2="36" stroke="#9ca3af" strokeWidth="1" /><text x={x} y="54" fill="#6b7280" fontSize="10" textAnchor="middle">{tick}L</text></g>;
                              })}
                              <line x1={xScale(profile.lowest)} y1="32" x2={boxLeft} y2="32" stroke="#4fc3f7" strokeWidth="1.5" />
                              <rect x={boxLeft} y="14" width={boxWidth} height="36" fill="rgba(79,195,247,0.35)" stroke="#4fc3f7" strokeWidth="1.5" rx="2" />
                              <line x1={xScale(profile.median)} y1="14" x2={xScale(profile.median)} y2="50" stroke="#1e40af" strokeWidth="2" />
                              <line x1={boxLeft + boxWidth} y1="32" x2={xScale(profile.highest)} y2="32" stroke="#4fc3f7" strokeWidth="1.5" />
                              <circle cx={xScale(profile.median)} cy="32" r="4" fill="#1e40af" />
                            </svg>
                            <div className="absolute top-0 -translate-y-1 -translate-x-1/2 text-center" style={{ left: `${(xScale(profile.median) / 400) * 100}%` }}>
                              <span className="text-sm font-bold font-mono text-sky-600">{profile.median}L</span>
                            </div>
                          </div>
                          {/* Stats */}
                          <div className="grid grid-cols-3 gap-2 text-[11px] mb-4">
                            <div><div className="text-gray-500">Median</div><div className="font-mono font-semibold text-gray-900">{profile.median}L</div><div className="text-gray-500">Lowest</div><div className="font-mono text-gray-700">{profile.lowest}L</div></div>
                            <div><div className="text-gray-500">25th %</div><div className="font-mono font-semibold text-gray-900">{profile.p25}L</div><div className="text-gray-500">Highest</div><div className="font-mono text-gray-700">{profile.highest}L</div></div>
                            <div><div className="text-gray-500">75th %</div><div className="font-mono font-semibold text-gray-900">{profile.p75}L</div><div className="text-gray-500">% At benchmark</div><div className="font-mono text-sky-600 font-semibold">{profile.atBenchmarkPct}%</div></div>
                          </div>
                          {/* Range breakdown bars */}
                          <div className="space-y-2 mb-4">
                            {profile.bands.map((b) => (
                              <div key={b.label} className="flex items-center gap-2">
                                <div className="flex-1 h-5 rounded overflow-hidden bg-gray-200 flex">
                                  <div style={{ width: `${b.pct}%`, backgroundColor: b.color, minWidth: b.pct > 0 ? 4 : 0 }} />
                                </div>
                                <span className="text-[10px] text-gray-600 w-28 shrink-0">{b.label}{b.urgent ? ' – Urgent' : ''}</span>
                                <span className="text-[10px] font-mono text-gray-500 w-6 text-right">{b.pct}%</span>
                              </div>
                            ))}
                          </div>
                          {/* Summary */}
                          <div className="rounded-lg bg-gray-100 border border-gray-200 p-2.5 text-[11px] text-gray-700 leading-relaxed">
                            {profile.summary}
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>

              {/* Lexile Growth Over Time + Benchmark Status by Grade — white background */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-6">
                {/* Left: Lexile Growth Over Time line chart */}
                <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                  <h3 className="text-[13px] font-semibold text-gray-900 mb-0.5">
                    Lexile Growth Over Time{selectedGrades.length === 1 && grades.length ? ` – ${(grades.find((g) => g.id === selectedGrades[0])?.display_name || 'Selected Grade')}` : ''}
                  </h3>
                  <p className="text-[11px] text-gray-500 mb-3">Median Lexile score across assessment periods</p>
                  {(() => {
                    if (selectedGrades.length !== 1) {
                      return <p className="text-xs text-gray-500 py-6">Select exactly one grade to see growth over time.</p>;
                    }
                    if (lexileGrowthOverTimeLoading) {
                      return <p className="text-xs text-gray-500 py-6">Loading growth trend…</p>;
                    }
                    const periods = lexileGrowthOverTimeData?.periods ?? [];
                    if (!periods.length) {
                      return <p className="text-xs text-gray-500 py-6">No growth-over-time data available for this grade yet.</p>;
                    }

                    const benchmarkFloor = lexileGrowthOverTimeData?.benchmarkFloor ?? null;
                    const selectedSchoolIds = selectedSchools.length ? selectedSchools : [];
                    const schoolSeries =
                      selectedSchoolIds.length > 0
                        ? selectedSchoolIds.map((sid, idx) => ({
                            key: `s_${sid}`,
                            id: sid,
                            name: schoolNamesMapStable[sid] || `School ${sid}`,
                            color: LEXILE_SCHOOL_COLORS[idx % LEXILE_SCHOOL_COLORS.length]
                          }))
                        : [];

                    const growthChartData = periods.map((p) => {
                      const row: Record<string, string | number | null> = {
                        period: p.label,
                        district: p.district?.median ?? null,
                      };
                      if (benchmarkFloor != null) row.benchmark = benchmarkFloor;
                      for (const s of schoolSeries) {
                        const med = p.bySchool?.find((x) => x.schoolId === s.id)?.median ?? null;
                        row[s.key] = med;
                      }
                      return row;
                    });

                    const allVals: number[] = [];
                    for (const r of growthChartData) {
                      for (const k of Object.keys(r)) {
                        const v = r[k];
                        if (typeof v === 'number' && !isNaN(v)) allVals.push(v);
                      }
                    }
                    const minV = allVals.length ? Math.min(...allVals) : 0;
                    const maxV = allVals.length ? Math.max(...allVals) : 1000;
                    const yMin = Math.max(0, Math.floor((minV - 50) / 50) * 50);
                    const yMax = Math.ceil((maxV + 50) / 50) * 50;

                    const first = growthChartData[0] || null;
                    const last = growthChartData[growthChartData.length - 1] || null;
                    const delta = (k: string) => {
                      const a = first && typeof first[k] === 'number' ? Number(first[k]) : null;
                      const b = last && typeof last[k] === 'number' ? Number(last[k]) : null;
                      if (a == null || b == null) return null;
                      return b - a;
                    };
                    const districtDelta = delta('district');
                    const bestSchool = schoolSeries
                      .map((s) => ({ ...s, d: delta(s.key) }))
                      .filter((x) => x.d != null)
                      .sort((a, b) => Number(b.d) - Number(a.d))[0];

                    return (
                      <>
                        <div ref={lexileGrowthChartContainerRef} className="h-[220px] w-full" style={{ minWidth: 320 }}>
                          {lexileGrowthChartWidth > 0 && (
                            <LineChart width={lexileGrowthChartWidth} height={220} data={growthChartData} margin={LEXILE_GROWTH_MARGIN}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                              <XAxis dataKey="period" tick={LEXILE_GROWTH_X_TICK} axisLine={LEXILE_AXIS_LINE} tickLine={LEXILE_AXIS_LINE} />
                              <YAxis domain={[yMin, yMax]} tick={LEXILE_GROWTH_Y_TICK} width={38} axisLine={LEXILE_AXIS_LINE} tickLine={LEXILE_AXIS_LINE} />
                              <Tooltip formatter={(v: number) => `${v}L`} contentStyle={LEXILE_GROWTH_TOOLTIP_STYLE} />
                              <Legend wrapperStyle={{ fontSize: 11 }} />
                              <Line type="monotone" dataKey="district" name="District" stroke="#2563eb" strokeWidth={2} dot={LEXILE_DOT_MED} connectNulls isAnimationActive={false} />
                              {schoolSeries.map((s) => (
                                <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={LEXILE_DOT_MED} connectNulls isAnimationActive={false} />
                              ))}
                              {benchmarkFloor != null && (
                                <Line type="monotone" dataKey="benchmark" name="Benchmark floor" stroke="#f59e0b" strokeWidth={2} strokeDasharray="6 4" dot={LEXILE_DOT_SMALL} connectNulls isAnimationActive={false} />
                              )}
                            </LineChart>
                          )}
                        </div>
                        <div className="mt-3 rounded-lg bg-gray-50 border border-gray-200 p-3">
                          <p className="text-[11px] font-semibold text-gray-700 mb-2">Growth Insights</p>
                          <ul className="space-y-1.5 text-[11px] text-gray-600">
                            <li className="flex gap-2">
                              <span className="text-amber-500 shrink-0">→</span>
                              District change: <span className="font-mono font-semibold">{districtDelta == null ? '—' : `${districtDelta >= 0 ? '+' : ''}${districtDelta}L`}</span> from {first?.period ?? 'start'} to {last?.period ?? 'end'}.
                            </li>
                            {bestSchool ? (
                              <li className="flex gap-2">
                                <span className="text-amber-500 shrink-0">→</span>
                                Biggest change: <span className="font-semibold">{bestSchool.name}</span> ({bestSchool.d != null ? `${bestSchool.d >= 0 ? '+' : ''}${bestSchool.d}L` : '—'}).
                              </li>
                            ) : (
                              <li className="flex gap-2"><span className="text-amber-500 shrink-0">→</span>Select schools to compare growth lines.</li>
                            )}
                            {benchmarkFloor != null ? (
                              <li className="flex gap-2"><span className="text-amber-500 shrink-0">→</span>Dashed line shows the grade’s benchmark floor ({benchmarkFloor}L).</li>
                            ) : null}
                          </ul>
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Right: Benchmark Status by Grade table */}
                <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                  <h3 className="text-[13px] font-semibold text-gray-900 mb-3">
                    Benchmark Status by Grade{selectedSchools.length ? ' – Selected Schools' : ' – District'}
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="border-b border-gray-200">
                          <th className="text-left py-2 px-2 font-semibold text-gray-600">Grade</th>
                          <th className="text-left py-2 px-2 font-semibold text-gray-600">Benchmark</th>
                          <th className="text-left py-2 px-2 font-semibold text-gray-600">District</th>
                          {selectedSchools.map((sid) => (
                            <th key={sid} className="text-left py-2 px-2 font-semibold text-gray-600">{schoolNamesMapStable[sid] || `School ${sid}`}</th>
                          ))}
                          <th className="text-left py-2 px-2 font-semibold text-gray-600">At Bench.</th>
                          <th className="text-left py-2 px-2 font-semibold text-gray-600">Gap</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          if (lexileAggregateLoading) {
                            return (
                              <tr><td colSpan={6 + selectedSchools.length} className="py-6 text-center text-xs text-gray-500">Loading benchmark status…</td></tr>
                            );
                          }
                          const rows = (lexileAggregateData?.grades ?? []).filter((g) => (g.district?.n ?? 0) > 0 && g.district.median != null);
                          if (!rows.length) {
                            return (
                              <tr><td colSpan={6 + selectedSchools.length} className="py-6 text-center text-xs text-gray-500">No benchmark status data available yet.</td></tr>
                            );
                          }
                          const statusClassForMedian = (median: number | null, bMin: number, bMax: number) => {
                            if (median == null) return 'bg-gray-100 text-gray-500';
                            if (median >= bMin && median <= bMax) return 'bg-sky-100 text-sky-700';
                            if (median > bMax) return 'bg-violet-100 text-violet-700';
                            const diff = bMin - median;
                            return diff < 50 ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700';
                          };
                          const gapBadge = (median: number | null, floor: number) => {
                            if (median == null) return { text: '—', cls: 'bg-gray-100 text-gray-600' };
                            const diff = floor - median;
                            if (diff <= 0) return { text: '✔ On track', cls: 'bg-emerald-100 text-emerald-700' };
                            if (diff <= 50) return { text: '↗ Monitor', cls: 'bg-sky-100 text-sky-700' };
                            if (diff <= 100) return { text: '↗ Reinforce', cls: 'bg-sky-100 text-sky-700' };
                            return { text: '↗ Priority', cls: 'bg-rose-100 text-rose-700' };
                          };
                          return rows.map((g) => {
                            const isSelectedGrade = selectedGrades.length === 1 && g.gradeId === selectedGrades[0];
                            const districtMed = g.district?.median ?? null;
                            const gap = gapBadge(districtMed, g.benchmarkFloor);
                            return (
                              <tr key={g.gradeLevel} className={`border-b border-gray-100 ${isSelectedGrade ? 'bg-sky-50/60' : ''}`}>
                                <td className="py-2 px-2 font-medium text-gray-900">{`Gr ${g.gradeLevel}`}</td>
                                <td className="py-2 px-2 text-gray-600">{`${g.benchmarkMin}-${g.benchmarkMax}L`}</td>
                                <td className="py-2 px-2">
                                  <span className={`inline-block px-1.5 py-0.5 rounded font-mono ${statusClassForMedian(districtMed, g.benchmarkMin, g.benchmarkMax)}`}>{districtMed == null ? '—' : `${districtMed}L`}</span>
                                </td>
                                {selectedSchools.map((sid) => {
                                  const s = g.bySchool?.find((x) => x.schoolId === sid);
                                  const med = s?.median ?? null;
                                  return (
                                    <td key={sid} className="py-2 px-2">
                                      <span className={`inline-block px-1.5 py-0.5 rounded font-mono ${statusClassForMedian(med, g.benchmarkMin, g.benchmarkMax)}`}>{med == null ? '—' : `${med}L`}</span>
                                    </td>
                                  );
                                })}
                                <td className="py-2 px-2 font-mono text-gray-700">{g.district?.atBenchmarkPct != null ? `${g.district.atBenchmarkPct}%` : '—'}</td>
                                <td className="py-2 px-2"><span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${gap.cls}`}>{gap.text}</span></td>
                              </tr>
                            );
                          });
                        })()}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap gap-3 mt-3 pt-3 border-t border-gray-200 text-[10px] text-gray-600">
                    <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-sky-200" /> Within benchmark</span>
                    <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-200" /> &lt;50L below</span>
                    <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-rose-200" /> 50L+ below</span>
                    <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-violet-200" /> Above benchmark</span>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-500 py-8 text-center">No Lexile data for the selected filters. Ensure English assessments are completed (Lexile is estimated for English only). Select one grade and two or more schools for full reports.</p>
          )}
            </>
          )}
        </>
      )}
      {reportSubSection === 'growth' && (() => {
        const ns = selectedSchools.length;
        const ng = selectedGrades.length;
        const growthMode: 'district' | 'focus' | 'compare' =
          ns === 0 && ng === 0 ? 'district' : ns + ng === 1 ? 'focus' : 'compare';
        const growthModeLabel = growthMode === 'district' ? 'District Overview' : growthMode === 'focus' ? 'Single Focus' : 'Comparative';
        const focusSchoolName = ns === 1 && schools.length ? (schools.find((s) => s.id === selectedSchools[0])?.name ?? `School ${selectedSchools[0]}`) : '';
        const focusGradeName = ng === 1 && grades.length ? (grades.find((g) => g.id === selectedGrades[0])?.display_name ?? `Grade`) : '';
        return (
        <>
          <button type="button" onClick={() => setReportSubSection('overview')} className="mb-4 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">← Overview</button>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div>
              <h2 className="ar-title">Growth Metric</h2>
              <p className="ar-subtitle flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" /> 100–350 Growth Metric · BOY = Beginning of Year · EOY = End of Year · 5 performance bands</p>
            </div>
            <span className={`ml-auto shrink-0 px-2.5 py-1 rounded-md text-xs font-semibold ${growthMode === 'district' ? 'bg-sky-100 text-sky-700' : growthMode === 'focus' ? 'bg-emerald-100 text-emerald-700' : 'bg-violet-100 text-violet-700'}`}>
              {growthModeLabel}
            </span>
          </div>
          <div className="ar-takeaway">
            <span className="mr-2 text-sky-600">◈</span>
            <span>
              <strong>Key takeaway:</strong>{' '}
              {growthMode === 'district' && (
                growthData?.classAverages?.length || growthData?.schoolAverages?.length
                  ? 'District overview: growth data loaded. Select one school to focus or multiple schools to compare.'
                  : 'Select schools and a subject to see growth over time. All schools show positive growth in English when data is available.'
              )}
              {growthMode === 'focus' && (
                growthData?.schoolAverages?.length
                  ? `Single focus: viewing growth for ${focusSchoolName}. Select more schools to compare, or clear to see district.`
                  : `Viewing ${focusSchoolName}. Load data by selecting subject and period.`
              )}
              {growthMode === 'compare' && (
                growthData?.schoolAverages?.length
                  ? `Comparing ${selectedSchools.length} schools. Growth Over Time chart and grade table reflect selected schools.`
                  : 'Comparing multiple schools. Select subject and period to load comparison data.'
              )}
            </span>
          </div>
          <div className="ar-kpi-row mb-4">
            {(() => {
              const yoy = growthData?.comparisons?.yoyGrowthBySchool ?? [];
              const districtGrowth = growthData?.comparisons?.districtGrowth ?? null;
              const formatGrowth = (v: number | null) => v == null ? '—' : (v >= 0 ? `+${v}` : `${v}`);
              const districtCard = (
                <div key="district" className="ar-card">
                  <div className="ar-card-value text-[18px]" style={{ color: '#6b7280' }}>{formatGrowth(districtGrowth)}</div>
                  <div className="ar-card-label">District Avg Growth</div>
                </div>
              );
              if (growthMode === 'district') {
                const schoolCards = yoy.slice(0, 3).map((s, idx) => (
                  <div key={s.schoolId} className="ar-card">
                    <div className="ar-card-value text-[18px]" style={{ color: LEXILE_SCHOOL_COLORS[idx % LEXILE_SCHOOL_COLORS.length] }}>{formatGrowth(s.growth)}</div>
                    <div className="ar-card-label">{s.schoolName} YoY Growth</div>
                  </div>
                ));
                return <>{schoolCards}{districtCard}</>;
              }
              if (growthMode === 'focus' && (focusSchoolName || focusGradeName)) {
                const focusSchoolId = selectedSchools.length === 1 ? selectedSchools[0] : null;
                const focusRow = focusSchoolId ? yoy.find(s => s.schoolId === focusSchoolId) : null;
                const growth = focusRow?.growth ?? districtGrowth;
                return (
                  <>
                    <div className="ar-card">
                      <div className="ar-card-value text-[18px]" style={{ color: '#4fc3f7' }}>{formatGrowth(growth)}</div>
                      <div className="ar-card-label">{focusSchoolName || focusGradeName} YoY Growth</div>
                    </div>
                    {districtCard}
                  </>
                );
              }
              if (growthMode === 'compare') {
                const schoolCards = selectedSchools.slice(0, 4).map((sid, idx) => {
                  const s = yoy.find(x => x.schoolId === sid);
                  const name = schoolNamesMapStable[sid] || s?.schoolName || `School ${sid}`;
                  return (
                    <div key={sid} className="ar-card">
                      <div className="ar-card-value text-[18px]" style={{ color: LEXILE_SCHOOL_COLORS[idx % LEXILE_SCHOOL_COLORS.length] }}>{formatGrowth(s?.growth ?? null)}</div>
                      <div className="ar-card-label">{name} YoY</div>
                    </div>
                  );
                });
                return <>{schoolCards}{districtCard}</>;
              }
              return null;
            })()}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
            <div className="lg:col-span-2 ar-lexile-chart-card">
              <h3 className="ar-lexile-chart-title">
                {growthMode === 'district' && 'Growth Over Time — All Schools · District'}
                {growthMode === 'focus' && `Growth Over Time — ${focusSchoolName || focusGradeName}`}
                {growthMode === 'compare' && `Growth Over Time — Comparing ${Math.max(2, ns + ng)} Selections`}
              </h3>
              <p className="ar-lexile-chart-subtitle">English · Growth Metric Score progression across assessment periods</p>
              {hasEnoughGrowthData && growthData ? (
                <GrowthOverTimeChart data={growthData} schoolNamesMap={schoolNamesMapStable} />
              ) : (
                <div className="h-[240px] flex items-center justify-center text-gray-500 text-sm">
                  {selectedSubjects.length === 0 ? 'Select a subject to load the growth chart.' : 'No growth data available for the selected filters yet.'}
                </div>
              )}
            </div>
            <div className="flex flex-col gap-3">
              {growthMode === 'compare' ? (
                <>
                  <div className="ar-lexile-chart-card">
                    <h3 className="ar-lexile-chart-title mb-3">EOY Score Comparison by Grade</h3>
                    {(() => {
                      const gc = growthData?.comparisons?.gradeComparisons ?? [];
                      if (!gc.length || selectedSchools.length < 2) {
                        return <p className="text-xs text-gray-500 py-2">Select 2+ schools to compare EOY scores by grade.</p>;
                      }
                      const data = gc.map((g) => {
                        const row: Record<string, string | number | null> = { grade: g.gradeLevel != null ? `Gr ${g.gradeLevel}` : g.gradeName };
                        for (const s of g.bySchool) row[s.schoolName] = s.eoyAvg ?? null;
                        return row;
                      });
                      const schoolKeys = [...new Set(gc.flatMap((g) => g.bySchool.map((s) => s.schoolName)))];
                      return (
                        <div className="h-[200px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 24 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                              <XAxis dataKey="grade" tick={{ fontSize: 10 }} />
                              <YAxis tick={{ fontSize: 10 }} />
                              <Tooltip />
                              <Legend wrapperStyle={{ fontSize: 10 }} />
                              {schoolKeys.slice(0, 4).map((k, idx) => (
                                <Bar key={k} dataKey={k} fill={LEXILE_SCHOOL_COLORS[idx % LEXILE_SCHOOL_COLORS.length]} isAnimationActive={false} />
                              ))}
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="ar-lexile-chart-card">
                    <h3 className="ar-lexile-chart-title mb-3">YoY Growth Rate Comparison</h3>
                    {(() => {
                      const ys = growthData?.comparisons?.yoyGrowthBySchool ?? [];
                      if (!ys.length) return <p className="text-xs text-gray-500 py-2">No per-school YoY growth available yet.</p>;
                      const data = ys.map((s) => ({ name: s.schoolName, growth: s.growth ?? null }));
                      return (
                        <div className="h-[180px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 24 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                              <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-25} height={50} textAnchor="end" />
                              <YAxis tick={{ fontSize: 10 }} />
                              <Tooltip formatter={(v: number) => (v != null ? `${v}` : '—')} />
                              <Bar dataKey="growth" fill="#ab47bc" isAnimationActive={false} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="ar-lexile-chart-card">
                    <h3 className="ar-lexile-chart-title mb-2">BOY → EOY Band Shift Comparison</h3>
                    {(() => {
                      const bs = growthData?.comparisons?.bandShiftBySchool ?? [];
                      if (!bs.length) return <p className="text-xs text-gray-500 py-2">No band shift data available.</p>;
                      return (
                        <div className="flex flex-col gap-3">
                          {bs.slice(0, 4).map((s, idx) => {
                            const boy = s.boy ?? { red: 0, orange: 0, yellow: 0, green: 0, blue: 0 };
                            const eoy = s.eoy ?? { red: 0, orange: 0, yellow: 0, green: 0, blue: 0 };
                            const totalBoy = boy.red + boy.orange + boy.yellow + boy.green + boy.blue || 1;
                            const totalEoy = eoy.red + eoy.orange + eoy.yellow + eoy.green + eoy.blue || 1;
                            return (
                              <div key={s.schoolId} className="rounded-lg border border-gray-200 bg-white p-3">
                                <div className="text-xs font-semibold text-gray-800 mb-2" style={{ color: LEXILE_SCHOOL_COLORS[idx % LEXILE_SCHOOL_COLORS.length] }}>{s.schoolName}</div>
                                <div className="text-[11px] text-gray-500 mb-1">BOY</div>
                                <div className="flex h-3 rounded overflow-hidden mb-2">
                                  <div className="h-full bg-rose-400" style={{ width: `${(boy.red / totalBoy) * 100}%` }} />
                                  <div className="h-full bg-amber-400" style={{ width: `${(boy.orange / totalBoy) * 100}%` }} />
                                  <div className="h-full bg-sky-400" style={{ width: `${(boy.yellow / totalBoy) * 100}%` }} />
                                  <div className="h-full bg-emerald-400" style={{ width: `${(boy.green / totalBoy) * 100}%` }} />
                                  <div className="h-full bg-violet-400" style={{ width: `${(boy.blue / totalBoy) * 100}%` }} />
                                </div>
                                <div className="text-[11px] text-gray-500 mb-1">EOY</div>
                                <div className="flex h-3 rounded overflow-hidden">
                                  <div className="h-full bg-rose-400" style={{ width: `${(eoy.red / totalEoy) * 100}%` }} />
                                  <div className="h-full bg-amber-400" style={{ width: `${(eoy.orange / totalEoy) * 100}%` }} />
                                  <div className="h-full bg-sky-400" style={{ width: `${(eoy.yellow / totalEoy) * 100}%` }} />
                                  <div className="h-full bg-emerald-400" style={{ width: `${(eoy.green / totalEoy) * 100}%` }} />
                                  <div className="h-full bg-violet-400" style={{ width: `${(eoy.blue / totalEoy) * 100}%` }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </>
              ) : (
                <>
              <div className="ar-lexile-chart-card">
                <h3 className="ar-lexile-chart-title mb-3">Assessment Completion</h3>
                {completionByGradeLoading ? (
                  <p className="text-xs text-gray-500 py-2">Loading…</p>
                ) : completionByGrade?.grades?.length ? (
                  <div className="flex flex-col gap-2">
                    {[...completionByGrade.grades]
                      .sort((a, b) => (a.grade ?? 0) - (b.grade ?? 0))
                      .map((row) => {
                        const pct = row.completionRate ?? 0;
                        const barColor = pct >= 70 ? 'bg-emerald-500' : pct >= 50 ? 'bg-sky-500' : pct >= 40 ? 'bg-amber-500' : 'bg-rose-500';
                        const label = row.gradeName?.replace(/^Grade\s+/i, 'Gr ') || (row.grade != null ? `Gr ${row.grade}` : '—');
                        return (
                          <div key={row.grade ?? row.gradeName ?? label} className="flex items-center gap-2">
                            <span className="text-xs w-12 shrink-0">{label}</span>
                            <div className="flex-1 h-2.5 bg-gray-200 rounded-full overflow-hidden">
                              <div className={`h-full ${barColor} rounded-full transition-all`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
                            </div>
                            <span className="text-xs font-mono w-10 text-right font-medium">{pct}%</span>
                          </div>
                        );
                      })}
                  </div>
                ) : (
                  <p className="text-xs text-gray-500 py-2">No completion data. Complete assessments to see rates by grade.</p>
                )}
              </div>
              <div className="ar-lexile-chart-card">
                <h3 className="ar-lexile-chart-title mb-2">BOY → EOY Band Shift</h3>
                {(() => {
                  const dist = growthData?.periodDistributions ?? [];
                  const avgs = growthData?.districtAverages ?? growthData?.classAverages ?? [];
                  const periods = dist.length >= 2 ? [dist[0], dist[dist.length - 1]] : dist.length === 1 ? [dist[0]] : [];
                  const getAvg = (year: number, ap: string) => {
                    const a = avgs.find((x: { year: number; assessmentPeriod: string }) => x.year === year && String(x.assessmentPeriod).toUpperCase() === String(ap).toUpperCase());
                    return a?.averageRITScore ?? null;
                  };
                  if (periods.length === 0) {
                    return <p className="text-xs text-gray-500 py-2">No band distribution data yet. Growth data will show BOY vs EOY once available.</p>;
                  }
                  const [first, second] = periods;
                  const d1 = first.distributions || { red: 0, orange: 0, yellow: 0, green: 0, blue: 0 };
                  const d2 = second?.distributions || { red: 0, orange: 0, yellow: 0, green: 0, blue: 0 };
                  const avg1 = getAvg(first.year, first.assessmentPeriod) ?? '—';
                  const avg2 = second ? getAvg(second.year, second.assessmentPeriod) ?? '—' : '—';
                  const beg1 = d1.red ?? 0; const beg2 = d2.red ?? 0;
                  const prof1 = (d1.green ?? 0) + (d1.blue ?? 0); const prof2 = (d2.green ?? 0) + (d2.blue ?? 0);
                  const begChange = beg2 - beg1;
                  const profChange = prof2 - prof1;
                  const scoreGain = typeof avg2 === 'number' && typeof avg1 === 'number' ? (avg2 as number) - (avg1 as number) : null;
                  const total1 = (d1.red ?? 0) + (d1.orange ?? 0) + (d1.yellow ?? 0) + (d1.green ?? 0) + (d1.blue ?? 0) || 1;
                  const total2 = (d2.red ?? 0) + (d2.orange ?? 0) + (d2.yellow ?? 0) + (d2.green ?? 0) + (d2.blue ?? 0) || 1;
                  return (
                    <>
                      <div className="text-[11px] text-gray-500 mb-1">{first.assessmentPeriod} {first.year} · Avg {avg1}</div>
                      <div className="flex h-3 rounded overflow-hidden mb-2">
                        <div className="h-full bg-rose-400" style={{ width: `${((d1.red ?? 0) / total1) * 100}%` }} />
                        <div className="h-full bg-amber-400" style={{ width: `${((d1.orange ?? 0) / total1) * 100}%` }} />
                        <div className="h-full bg-sky-400" style={{ width: `${((d1.yellow ?? 0) / total1) * 100}%` }} />
                        <div className="h-full bg-emerald-400" style={{ width: `${((d1.green ?? 0) / total1) * 100}%` }} />
                        <div className="h-full bg-violet-400" style={{ width: `${((d1.blue ?? 0) / total1) * 100}%` }} />
                      </div>
                      {second && (
                        <>
                          <div className="text-[11px] text-gray-500 mb-1">{second.assessmentPeriod} {second.year} · Avg {avg2}</div>
                          <div className="flex h-3 rounded overflow-hidden mb-2">
                            <div className="h-full bg-rose-400" style={{ width: `${((d2.red ?? 0) / total2) * 100}%` }} />
                            <div className="h-full bg-amber-400" style={{ width: `${((d2.orange ?? 0) / total2) * 100}%` }} />
                            <div className="h-full bg-sky-400" style={{ width: `${((d2.yellow ?? 0) / total2) * 100}%` }} />
                            <div className="h-full bg-emerald-400" style={{ width: `${((d2.green ?? 0) / total2) * 100}%` }} />
                            <div className="h-full bg-violet-400" style={{ width: `${((d2.blue ?? 0) / total2) * 100}%` }} />
                          </div>
                        </>
                      )}
                      {second && (
                        <div className="mt-2 px-2.5 py-1.5 rounded border border-sky-200 bg-sky-50/50 text-xs text-gray-700">
                          Beginning {begChange <= 0 ? '↓' : '↑'} {begChange <= 0 ? Math.abs(begChange) : begChange}%
                          {' · '}Proficient+ {profChange >= 0 ? '↑' : '↓'} {profChange >= 0 ? '+' : ''}{profChange}%
                          {typeof scoreGain === 'number' && <> · avg score gain {scoreGain >= 0 ? '+' : ''}{scoreGain}</>}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
                </>
              )}
            </div>
          </div>
          <div className="ar-lexile-chart-card">
            <h3 className="ar-lexile-chart-title mb-3">
              Grade-Wise Performance — English · 2024–25
              {growthMode === 'district' && ' · All Schools'}
              {growthMode === 'focus' && focusSchoolName && ` · ${focusSchoolName}`}
              {growthMode === 'compare' && ` · Comparative`}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  {growthMode === 'compare' ? (
                    <tr className="border-b border-gray-200">
                      <th className="text-left py-2 px-2 font-semibold text-gray-700">Grade</th>
                      {selectedSchools.slice(0, 6).map((sid) => (
                        <th key={sid} className="text-left py-2 px-2 font-semibold text-gray-700">{schoolNamesMapStable[sid] || `School ${sid}`}</th>
                      ))}
                      <th className="text-left py-2 px-2 font-semibold text-gray-700">District</th>
                    </tr>
                  ) : (
                    <tr className="border-b border-gray-200"><th className="text-left py-2 px-2 font-semibold text-gray-700">Grade</th><th className="text-left py-2 px-2 font-semibold text-gray-700">Students</th><th className="text-left py-2 px-2 font-semibold text-gray-700">BOY Avg</th><th className="text-left py-2 px-2 font-semibold text-gray-700">EOY Avg</th><th className="text-left py-2 px-2 font-semibold text-gray-700">Growth</th><th className="text-left py-2 px-2 font-semibold text-gray-700">Band</th><th className="text-left py-2 px-2 font-semibold text-gray-700">Proficient+</th><th className="text-left py-2 px-2 font-semibold text-gray-700">Action</th></tr>
                  )}
                </thead>
                <tbody>
                  {(() => {
                    if (growthMode === 'compare') {
                      const gc = growthData?.comparisons?.gradeComparisons ?? [];
                      if (!gc.length) {
                        return <tr><td colSpan={2 + Math.min(6, selectedSchools.length)} className="py-6 text-center text-xs text-gray-500">No comparative grade data available for the selected filters.</td></tr>;
                      }
                      // District fallback: use classAverages/districtAverages deltas if present (overall, not per-grade)
                      return gc.map((g) => {
                        const label = g.gradeLevel != null ? `Gr ${g.gradeLevel}` : g.gradeName;
                        return (
                          <tr key={g.gradeId} className="border-b border-gray-100">
                            <td className="py-2 px-2 font-medium text-gray-900">{label}</td>
                            {selectedSchools.slice(0, 6).map((sid) => {
                              const s = g.bySchool.find((x) => x.schoolId === sid);
                              const eoy = s?.eoyAvg;
                              const boy = s?.boyAvg;
                              const growth = s?.growth;
                              return (
                                <td key={sid} className="py-2 px-2">
                                  <div className="font-mono text-gray-800">{eoy == null ? '—' : `${eoy}`}</div>
                                  <div className="text-[10px] text-gray-500">
                                    {boy == null || growth == null ? '—' : `BOY ${boy} → +${growth}`}
                                  </div>
                                </td>
                              );
                            })}
                            <td className="py-2 px-2 text-gray-500 text-xs">—</td>
                          </tr>
                        );
                      });
                    }
                    return [{ grade: 'Grade 3', n: 267, boy: 188, eoy: 208, growth: '+20', band: 'Developing', pct: '24%', action: 'Priority' }, { grade: 'Grade 4', n: 274, boy: 214, eoy: 231, growth: '+17', band: 'Approaching', pct: '38%', action: 'Reinforce' }, { grade: 'Grade 5', n: 256, boy: 233, eoy: 247, growth: '+14', band: 'Approaching', pct: '46%', action: 'Monitor' }, { grade: 'Grade 6', n: 241, boy: 248, eoy: 263, growth: '+15', band: 'Proficient', pct: '52%', action: 'Maintain' }, { grade: 'Grade 7', n: 246, boy: 261, eoy: 278, growth: '+17', band: 'Proficient', pct: '57%', action: 'Maintain' }].map((r) => (
                      <tr key={r.grade} className="border-b border-gray-100"><td className="py-2 px-2">{r.grade}</td><td className="py-2 px-2">{r.n}</td><td className="py-2 px-2">{r.boy}</td><td className="py-2 px-2">{r.eoy}</td><td className="py-2 px-2"><span className="text-emerald-600 font-medium">{r.growth}</span></td><td className="py-2 px-2"><span className="px-1.5 py-0.5 rounded text-xs bg-sky-100 text-sky-700">{r.band}</span></td><td className="py-2 px-2">{r.pct}</td><td className="py-2 px-2"><span className="text-xs text-gray-600">{r.action}</span></td></tr>
                    ));
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </>
        );
      })()}
      {reportSubSection === 'student-analysis' && (() => {
        const saMode = selectedStudents.length === 0 ? 'roster' : selectedStudents.length === 1 ? 'profile' : 'compare';
        const rosterRows = studentAnalysisRosterRows;
        const bandCounts = rosterRows.reduce((acc, r) => {
          acc[r.band] = (acc[r.band] || 0) + 1;
          return acc;
        }, {} as Record<string, number>);
        const interventionUrgent = rosterRows.filter((r) => r.band === 'Beginning' || r.growth < 0).sort((a, b) => a.score - b.score);
        const interventionAtRisk = rosterRows.filter((r) => r.band === 'Developing' && r.growth < 10).slice(0, 3);
        const scatterData = rosterRows.map((r) => ({ ...r, x: r.score, y: r.growth, fill: r.bandColor }));
        const selectedRows = selectedStudents
          .map((id) => rosterRows.find((row) => row.studentId === id))
          .filter(Boolean) as typeof rosterRows;
        const subjectLabel = selectedSubjects.length === 1 && subjects.length
          ? subjects.find((s) => s.id === selectedSubjects[0])?.name ?? 'Score'
          : studentRosterGrowthData?.subjectName ?? 'Score';

        return (
          <>
            <button type="button" onClick={() => setReportSubSection('overview')} className="mb-4 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">← Overview</button>
            <div className="mb-2">
              <h2 className="text-xl font-semibold text-gray-900">Student Analysis</h2>
              <p className="text-sm text-gray-500 flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                Individual student performance · Select students from the dropdown to compare or view profile
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <span className={`text-xs font-semibold px-2 py-1 rounded-lg ${saMode === 'roster' ? 'bg-sky-100 text-sky-700' : saMode === 'profile' ? 'bg-emerald-100 text-emerald-700' : 'bg-violet-100 text-violet-700'}`}>
                {saMode === 'roster' ? 'Roster View' : saMode === 'profile' ? 'Student Profile' : `Comparing ${selectedStudents.length} Students`}
              </span>
              {selectedStudents.length > 0 && (
                <button type="button" onClick={() => setSelectedStudents([])} className="text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-2 py-1">
                  ✕ Deselect all
                </button>
              )}
            </div>
            <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 mb-4 text-sm text-gray-700">
              <strong className="text-sky-700">Key takeaway:</strong>{' '}
              {saMode === 'roster' && (
                <>Roster · {rosterRows.length} students shown. {Object.entries(bandCounts).map(([b, n]) => `${n} ${b}`).join(', ')}. Select 1 student for profile or 2–4 to compare.</>
              )}
              {saMode === 'profile' && selectedRows[0] && (
                <>{selectedRows[0].name} · {selectedRows[0].band} · {selectedRows[0].gradeName}: {subjectLabel} {selectedRows[0].score}, YoY growth {selectedRows[0].growth >= 0 ? '+' : ''}{selectedRows[0].growth}. Select another student in the filter to compare.</>
              )}
              {saMode === 'compare' && (
                <>Comparing {selectedRows.map((r) => r.name).join(' · ')} — side-by-side scores, growth, and competency below.</>
              )}
            </div>

            {/* ROSTER MODE */}
            {saMode === 'roster' && (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
                  <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                    <h3 className="text-sm font-semibold text-gray-800 mb-1">Student Scatter — Score vs YoY Growth</h3>
                    <p className="text-[11px] text-gray-500 mb-2">Each dot = one student · colour = band</p>
                    {scatterData.length > 0 ? (
                      <ResponsiveContainer width="100%" height={220}>
                        <ScatterChart margin={{ top: 12, right: 12, left: 12, bottom: 28 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis type="number" dataKey="x" name="Score" domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
                          <YAxis type="number" dataKey="y" name="Growth" domain={['auto', 'auto']} tick={{ fontSize: 11 }} />
                          <ZAxis type="number" dataKey="score" range={[50, 400]} />
                          <Tooltip
                            cursor={{ strokeDasharray: '3 3' }}
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const p = payload[0].payload as { name: string; x: number; y: number; band: string };
                              return (
                                <div className="bg-white border border-gray-200 rounded-lg shadow-lg px-3 py-2 text-sm">
                                  <div className="font-semibold text-gray-900 border-b border-gray-100 pb-1 mb-1">{p.name}</div>
                                  <div className="text-gray-600">Score: <span className="font-mono font-semibold">{p.x}</span></div>
                                  <div className="text-gray-600">YoY Growth: <span className="font-mono font-semibold">{p.y >= 0 ? '+' : ''}{p.y}</span></div>
                                  <div className="text-gray-500 text-xs mt-0.5">{p.band}</div>
                                </div>
                              );
                            }}
                          />
                          <Scatter data={scatterData} fill="#4fc3f7" name="Students" />
                        </ScatterChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-[220px] flex items-center justify-center text-gray-500 text-sm">Select school(s) and grade(s) to load students. No score data yet.</div>
                    )}
                    <div className="flex gap-3 mt-2 flex-wrap text-[11px] text-gray-500">
                      {['Beginning', 'Developing', 'Approaching', 'Proficient', 'Advanced'].map((b) => (
                        <span key={b} className="flex items-center gap-1"><span className="w-2 h-2 rounded" style={{ backgroundColor: BAND_COLORS[b] || '#9ca3af' }} />{b}</span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-3">
                    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                      <h3 className="text-sm font-semibold text-gray-800 mb-2">Band Distribution</h3>
                      <div className="space-y-2">
                        {['Beginning', 'Developing', 'Approaching', 'Proficient', 'Advanced'].map((b) => {
                          const n = bandCounts[b] || 0;
                          const pct = rosterRows.length > 0 ? Math.round((n / rosterRows.length) * 100) : 0;
                          return (
                            <div key={b} className="flex items-center gap-2">
                              <span className="text-xs w-20 shrink-0" style={{ color: BAND_COLORS[b] }}>{b}</span>
                              <div className="flex-1 h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full rounded" style={{ width: `${pct}%`, backgroundColor: BAND_COLORS[b] }} /></div>
                              <span className="text-xs font-mono w-8" style={{ color: BAND_COLORS[b] }}>{n}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm border-l-4 border-l-rose-300">
                      <h3 className="text-sm font-semibold text-rose-700 mb-2">Intervention Priority</h3>
                      <div className="flex flex-col gap-2">
                        {[...interventionUrgent.map((s) => ({ ...s, tag: 'Urgent' as const })), ...interventionAtRisk.map((s) => ({ ...s, tag: 'Monitor' as const }))].slice(0, 5).map((s) => (
                          <div key={s.studentId} className="flex items-center justify-between p-2 rounded-lg border border-gray-100 bg-gray-50/50">
                            <div>
                              <div className="text-xs font-semibold">{s.name} — {s.gradeName}, {s.schoolName}</div>
                              <div className="text-[11px] text-gray-500">Score: {s.score} · Growth: {s.growth >= 0 ? '+' : ''}{s.growth}</div>
                            </div>
                            <button type="button" onClick={() => setSelectedStudents((prev) => prev.includes(s.studentId) ? prev : prev.length < 4 ? [...prev, s.studentId] : prev)} className="text-[10px] font-semibold text-sky-600 hover:underline">Profile</button>
                          </div>
                        ))}
                        {interventionUrgent.length === 0 && interventionAtRisk.length === 0 && (
                          <p className="text-xs text-gray-500">No urgent cases in current filter.</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm mb-4">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-semibold text-gray-800">Student Roster <span className="text-xs font-normal text-gray-500">({rosterRows.length} students · {selectedStudents.length} selected)</span></h3>
                    <p className="text-[11px] text-gray-500">Select students from the filter dropdown for profile or compare.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead><tr className="border-b border-gray-200"><th className="text-left py-2 px-2 font-semibold text-gray-600 text-xs">Student</th><th className="text-left py-2 px-2 font-semibold text-gray-600 text-xs">School</th><th className="text-left py-2 px-2 font-semibold text-gray-600 text-xs">Grade</th><th className="text-left py-2 px-2 font-semibold text-gray-600 text-xs">{subjectLabel}</th><th className="text-left py-2 px-2 font-semibold text-gray-600 text-xs">Band</th><th className="text-left py-2 px-2 font-semibold text-gray-600 text-xs">Growth</th><th className="text-left py-2 px-2 font-semibold text-gray-600 text-xs">Lexile</th><th className="text-left py-2 px-2 font-semibold text-gray-600 text-xs">Weak Area</th></tr></thead>
                      <tbody>
                        {rosterRows.map((row) => {
                          const isSelected = selectedStudents.includes(row.studentId);
                          return (
                          <tr
                            key={row.studentId}
                            className={`border-b border-gray-100 cursor-pointer transition-colors ${isSelected ? 'bg-sky-100/70' : 'hover:bg-sky-50/50'}`}
                            onClick={() => setSelectedStudents((prev) => isSelected ? prev.filter((id) => id !== row.studentId) : prev.length < 4 ? [...prev, row.studentId] : prev)}
                          >
                            <td className="py-2 px-2 font-medium">{row.name}</td>
                            <td className="py-2 px-2">{row.schoolName}</td>
                            <td className="py-2 px-2">{row.gradeName}</td>
                            <td className="py-2 px-2 font-mono font-semibold" style={{ color: row.bandColor }}>{row.score}</td>
                            <td className="py-2 px-2"><span className="px-1.5 py-0.5 rounded text-xs" style={{ backgroundColor: `${row.bandColor}20`, color: row.bandColor }}>{row.band}</span></td>
                            <td className="py-2 px-2"><span className={row.growth >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{row.growth >= 0 ? '+' : ''}{row.growth}</span></td>
                            <td className="py-2 px-2 text-gray-500">—</td>
                            <td className="py-2 px-2 text-xs text-gray-500">—</td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {/* PROFILE MODE (1 student) */}
            {saMode === 'profile' && selectedRows[0] && (() => {
              const st = selectedRows[0];
              const initials = st.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
              const peerAvgScore = rosterRows.filter((r) => r.gradeName === st.gradeName && r.studentId !== st.studentId);
              const avgScore = peerAvgScore.length ? Math.round(peerAvgScore.reduce((a, r) => a + r.score, 0) / peerAvgScore.length) : st.score;
              const avgGrowth = peerAvgScore.length ? Math.round(peerAvgScore.reduce((a, r) => a + r.growth, 0) / peerAvgScore.length) : st.growth;
              const periodLabels: { period: string; ritScore: number }[] = growthData?.studentScores?.length
                ? (() => {
                    const bySt = new Map<number, { period: string; ritScore: number }[]>();
                    for (const p of growthData.studentScores as any[]) {
                      const sid = p.studentId ?? p.student_id;
                      if (sid == null) continue;
                      const list = bySt.get(sid) ?? [];
                      list.push({ period: p.period || `${p.assessmentPeriod} ${p.year}`, ritScore: Number(p.ritScore) });
                      bySt.set(sid, list);
                    }
                    return bySt.get(st.studentId) ?? [];
                  })()
                : st.series.map((v, i) => ({ period: `P${i + 1}`, ritScore: v }));
              const chartData = periodLabels.map((p) => ({ name: p.period, value: p.ritScore }));

              return (
                <>
                  <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 mb-4">
                    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-14 h-14 rounded-full flex items-center justify-center text-xl font-bold shrink-0" style={{ backgroundColor: `${st.bandColor}22`, color: st.bandColor, border: `2px solid ${st.bandColor}` }}>{initials}</div>
                        <div>
                          <div className="font-semibold text-gray-900">{st.name}</div>
                          <div className="text-xs text-gray-500">{st.schoolName} · {st.gradeName}</div>
                          <span className="inline-block mt-1 px-2 py-0.5 rounded text-xs" style={{ backgroundColor: `${st.bandColor}20`, color: st.bandColor }}>{st.band}</span>
                        </div>
                      </div>
                      <div className="space-y-1.5 border-t border-gray-100 pt-2">
                        <div className="flex justify-between text-xs"><span className="text-gray-500">Score</span><span className="font-mono font-semibold" style={{ color: st.bandColor }}>{st.score}</span></div>
                        <div className="flex justify-between text-xs"><span className="text-gray-500">YoY Growth</span><span className={st.growth >= 0 ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>{st.growth >= 0 ? '+' : ''}{st.growth}</span></div>
                        <div className="flex justify-between text-xs"><span className="text-gray-500">Lexile</span><span>—</span></div>
                        <div className="flex justify-between text-xs"><span className="text-gray-500">Weak area</span><span className="text-gray-600">—</span></div>
                      </div>
                      <div className="text-xs text-gray-600 border border-sky-100 bg-sky-50/50 rounded-lg p-2 mt-1">
                        {st.growth < 0 ? 'Declining — requires urgent review.' : st.growth < 10 ? 'Slow growth — monitor and increase support.' : st.growth < 20 ? 'Steady growth — maintain approach.' : 'Exceptional growth — consider enrichment.'}
                      </div>
                    </div>
                    <div className="space-y-4">
                      <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                        <h3 className="text-sm font-semibold text-gray-800 mb-2">{st.name} — Score History</h3>
                        <p className="text-[11px] text-gray-500 mb-2">Growth metric across assessment periods</p>
                        {chartData.length >= 2 ? (
                          <ResponsiveContainer width="100%" height={160}>
                            <LineChart data={chartData} margin={{ top: 8, right: 8, left: 8, bottom: 24 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                              <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                              <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} />
                              <Tooltip />
                              <Line type="monotone" dataKey="value" stroke={st.bandColor} strokeWidth={2} dot={{ r: 4 }} name="Score" />
                            </LineChart>
                          </ResponsiveContainer>
                        ) : (
                          <div className="h-[160px] flex items-center justify-center text-gray-500 text-sm">Not enough periods for chart.</div>
                        )}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                          <h3 className="text-sm font-semibold text-gray-800 mb-2">Competency Breakdown</h3>
                          <p className="text-xs text-gray-500">Per-competency data available when competency report is loaded for this cohort.</p>
                        </div>
                        <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                          <h3 className="text-sm font-semibold text-gray-800 mb-2">Peer Comparison</h3>
                          <div className="space-y-1.5 text-xs">
                            <div className="flex justify-between"><span className="text-gray-500">Score vs grade avg</span><span className={st.score - avgScore > 5 ? 'text-emerald-600 font-semibold' : st.score - avgScore < -5 ? 'text-rose-600 font-semibold' : 'text-gray-600'}>{st.score - avgScore > 0 ? '+' : ''}{st.score - avgScore}</span></div>
                            <div className="flex justify-between"><span className="text-gray-500">Growth vs grade avg</span><span className={st.growth - avgGrowth > 5 ? 'text-emerald-600' : st.growth - avgGrowth < -5 ? 'text-rose-600' : 'text-gray-600'}>{st.growth - avgGrowth > 0 ? '+' : ''}{st.growth - avgGrowth}</span></div>
                          </div>
                          <p className="text-xs text-gray-600 mt-2">{st.score > avgScore + 10 ? `${st.name} is above grade average.` : st.score < avgScore - 10 ? `${st.name} is below grade average — prioritise support.` : `${st.name} is close to grade average.`}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                    <h3 className="text-sm font-semibold text-gray-800 mb-2">Personalised Recommendations</h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      <div className="border border-sky-100 rounded-lg p-3 bg-sky-50/30"><span className="font-semibold text-sky-700">Priority focus</span><p className="text-gray-600 mt-1">{st.band === 'Beginning' || st.growth < 0 ? 'Targeted intervention and review of core skills.' : 'Maintain current approach.'}</p></div>
                      <div className="border border-amber-100 rounded-lg p-3 bg-amber-50/30"><span className="font-semibold text-amber-700">Growth strategy</span><p className="text-gray-600 mt-1">{st.growth < 10 ? 'Increase check-ins and set incremental targets.' : 'Continue current programme.'}</p></div>
                      <div className="border border-emerald-100 rounded-lg p-3 bg-emerald-50/30"><span className="font-semibold text-emerald-700">Enrichment</span><p className="text-gray-600 mt-1">{st.band === 'Advanced' ? 'Consider peer-tutoring or advanced material.' : 'Use grade-level materials.'}</p></div>
                    </div>
                  </div>
                </>
              );
            })()}

            {/* COMPARE MODE (2–4 students) */}
            {saMode === 'compare' && selectedRows.length >= 2 && (() => {
              const colors = ['#4fc3f7', '#f06292', '#81c784', '#ab47bc'];
              const seriesByStudent = selectedRows.map((r) => ({ name: r.name, data: r.series, color: colors[selectedRows.indexOf(r) % colors.length] }));
              const allPeriods = seriesByStudent[0]?.data?.length ?? 0;
              const compareChartData = Array.from({ length: allPeriods }, (_, i) => {
                const point: Record<string, string | number> = { name: `P${i + 1}` };
                seriesByStudent.forEach((s) => { point[s.name] = s.data[i] ?? 0; });
                return point;
              });

              return (
                <>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">
                    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                      <h3 className="text-sm font-semibold text-gray-800 mb-2">Score Progression Comparison</h3>
                      {compareChartData.length >= 2 ? (
                        <ResponsiveContainer width="100%" height={200}>
                          <LineChart data={compareChartData} margin={{ top: 8, right: 8, left: 8, bottom: 24 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                            <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} />
                            <Tooltip />
                            {seriesByStudent.map((s) => (
                              <Line key={s.name} type="monotone" dataKey={s.name} stroke={s.color} strokeWidth={2} dot={{ r: 3 }} name={s.name} />
                            ))}
                          </LineChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-[200px] flex items-center justify-center text-gray-500 text-sm">Not enough data for chart.</div>
                      )}
                      <div className="flex gap-3 mt-2 flex-wrap text-[11px]">
                        {selectedRows.map((r, i) => (
                          <span key={r.studentId} className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: colors[i % colors.length] }} />{r.name}</span>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {selectedRows.map((r, i) => (
                        <div key={r.studentId} className="bg-white rounded-xl border p-3 shadow-sm" style={{ borderColor: `${colors[i % colors.length]}44` }}>
                          <div className="text-xs font-semibold" style={{ color: colors[i % colors.length] }}>{r.name}</div>
                          <div className="text-[10px] text-gray-500">{r.schoolName} · {r.gradeName}</div>
                          <div className="text-2xl font-bold font-mono mt-1" style={{ color: r.bandColor }}>{r.score}</div>
                          <div className="text-[10px] text-gray-500">{subjectLabel} · <span className={r.growth >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{r.growth >= 0 ? '+' : ''}{r.growth}</span></div>
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-[10px]" style={{ backgroundColor: `${r.bandColor}20`, color: r.bandColor }}>{r.band}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm mb-4">
                    <h3 className="text-sm font-semibold text-gray-800 mb-2">Side-by-Side Comparison</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm border-collapse">
                        <thead>
                          <tr className="border-b border-gray-200">
                            <th className="text-left py-2 px-2 font-semibold text-gray-600 text-xs">Metric</th>
                            {selectedRows.map((r, i) => (
                              <th key={r.studentId} className="py-2 px-2 font-semibold text-xs" style={{ color: colors[i % colors.length] }}>{r.name}</th>
                            ))}
                            <th className="text-left py-2 px-2 font-semibold text-gray-600 text-xs">Leader</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[
                            { label: 'School', vals: selectedRows.map((r) => r.schoolName) },
                            { label: 'Grade', vals: selectedRows.map((r) => r.gradeName) },
                            { label: 'Score', vals: selectedRows.map((r) => r.score), numeric: true },
                            { label: 'Growth', vals: selectedRows.map((r) => r.growth), numeric: true, signed: true },
                            { label: 'Band', vals: selectedRows.map((r) => r.band) },
                          ].map((row) => {
                            const maxVal = row.numeric ? Math.max(...(row.vals as number[])) : null;
                            return (
                              <tr key={row.label} className="border-b border-gray-100">
                                <td className="py-2 px-2 font-medium text-gray-600">{row.label}</td>
                                {(row.vals as (string | number)[]).map((v, i) => (
                                  <td key={i} className="py-2 px-2" style={row.numeric && v === maxVal ? { fontWeight: 700, color: colors[i % colors.length] } : undefined}>
                                    {row.signed && typeof v === 'number' ? (v >= 0 ? `+${v}` : `${v}`) : String(v)}
                                  </td>
                                ))}
                                <td className="py-2 px-2 text-gray-500 text-xs">
                                  {row.numeric && maxVal != null ? `★ ${selectedRows[(row.vals as number[]).indexOf(maxVal)].name}` : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="mt-3 p-3 bg-gray-50 rounded-lg border border-gray-100">
                      <div className="text-xs font-semibold text-gray-800 mb-1">Comparison insights</div>
                      <ul className="text-xs text-gray-600 list-disc list-inside space-y-0.5">
                        <li>{selectedRows.reduce((a, b) => (a.score >= b.score ? a : b)).name} leads on score.</li>
                        <li>{selectedRows.reduce((a, b) => (a.growth >= b.growth ? a : b)).name} shows highest growth.</li>
                      </ul>
                    </div>
                  </div>
                </>
              );
            })()}
          </>
        );
      })()}
          </div>
        </div>
      </div>

      {reportSection !== 'hub' && (
        <button
          type="button"
          onClick={() => setReportSection('hub')}
          className="mb-4 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1"
        >
          {mainMode === 'overall' ? '← Overall Reports' : '← Competencies Reports'}
        </button>
      )}

      {/* OVERVIEW (School Overview) */}
      {reportSection === 'overview' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">School Overview</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">2024–25 · All Grades</span>
          </div>
          {/* Stat chips */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <p className="text-2xl font-bold text-gray-900">{totalStudents}</p>
              <p className="text-xs font-medium text-gray-500 uppercase tracking">Total students</p>
            </div>
            {subjectNames.slice(0, 3).map((sub) => {
              const row = perfData?.subjectPerformance?.find((s: any) => s.subject_id === sub.id);
              const avg = row ? Number(row.average_rit_score) || 0 : 0;
              const { band, color } = ritScoreToBand(avg);
              return (
                <div key={sub.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
                  <p className="text-2xl font-bold" style={{ color: avg > 0 ? color : undefined }}>{avg > 0 ? avg.toFixed(0) : '—'}</p>
                  <p className="text-xs font-medium text-gray-500 uppercase tracking">
                    Avg {sub.name}{avg > 0 ? ` · ${band}` : ''}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Key takeaway — same data-driven logic as hub */}
          {(hasRitBands || (bandDist && bandDist.length > 0) || (perfData?.schoolBreakdown?.length ?? 0) > 0 || subjectNames.length > 0) ? (
            <div className="bg-sky-50 border border-sky-200 rounded-lg p-4 text-sm text-gray-700">
              <strong className="text-sky-700">Key takeaway:</strong>{' '}
              {getKeyTakeaway() || (selectedSchools.length > 0 || selectedGrades.length > 0 ? 'No key takeaway for the selected filters.' : 'Select one or more schools or grades to see key takeaways.')}
            </div>
          ) : (
            <div className="bg-sky-50 border border-sky-200 rounded-lg p-4 text-sm text-gray-700">
              <strong className="text-sky-700">Key takeaway:</strong>{' '}
              {selectedSchools.length > 0 || selectedGrades.length > 0 ? 'No key takeaway data for the selected filters.' : 'Select one or more schools or grades to see key takeaways from your data.'}
            </div>
          )}

          {/* Band Distribution BY SUBJECT — use RIT-based when available (same as hub) */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
              <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
                Band distribution by subject
              </p>
              <div className="flex flex-wrap gap-3 text-sm text-gray-500">
                {['Beginning', 'Developing', 'Approaching', 'Proficient', 'Advanced'].map((b) => (
                  <span key={b} className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded" style={{ backgroundColor: BAND_COLORS[b] || '#e5e7eb' }} />
                    {b}
                  </span>
                ))}
              </div>
            </div>
            {(hasRitBands || (bandDist && bandDist.length > 0 && subjectNames.length > 0)) ? (
              <div className="space-y-5">
                {(hasRitBands ? perfData!.subjectBandDistribution! : subjectNames.map((sub) => ({ subject_id: sub.id, subject_name: sub.name }))).map((subOrRow: any) => {
                  const sub = { id: subOrRow.subject_id, name: subOrRow.subject_name };
                  const ritRow = hasRitBands ? subOrRow : null;
                  const row = perfData?.subjectPerformance?.find((s: any) => s.subject_id === sub.id);
                  const studentCount = ritRow ? Number(ritRow.student_count || 0) : (row ? Number(row.student_count || 0) : 0);
                  const segments = hasRitBands ? bandSegmentsFromRitRow(ritRow) : bandDist;
                  if (!segments || segments.length === 0) return null;
                  return (
                    <div key={sub.id}>
                      <p className="text-sm text-gray-500 mb-2">{sub.name} · {studentCount} students{row ? ` · Avg ${Number(row.average_rit_score || 0).toFixed(0)}` : ''}</p>
                      <div className="flex h-5 rounded-md overflow-hidden bg-gray-100 gap-0.5">
                        {segments.map((seg) => (
                          <div
                            key={seg.band}
                            className="transition-all min-w-[2px]"
                            style={{ width: `${seg.pct}%`, backgroundColor: seg.color }}
                            title={`${seg.band} ${seg.pct.toFixed(0)}%`}
                          />
                        ))}
                      </div>
                      <div className="flex gap-2 mt-1 text-[13px] text-gray-500">
                        {segments.map((seg) => (
                          <span key={seg.band}>{seg.pct.toFixed(0)}% {seg.band.replace('+', '')}</span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                {competencyLoading ? 'Loading…' : selectedSchools.length > 0 || selectedGrades.length > 0
                  ? 'No band distribution data for the selected filters.'
                  : 'Select one or more schools or grades to see band distribution by subject.'}
              </p>
            )}
          </div>

          {/* Competency heatmap / table */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
              Competency mastery — % Proficient+
            </p>
            {competencyLoading ? (
              <div className="h-32 flex items-center justify-center text-gray-500">Loading…</div>
            ) : competencyData?.competencyMastery?.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200">
                      <th className="text-left py-2 font-semibold text-gray-600 uppercase text-xs">
                        Competency
                      </th>
                      <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">
                        Avg score
                      </th>
                      <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">
                        Proficient+
                      </th>
                      <th className="text-right py-2 font-semibold text-gray-600 uppercase text-xs">
                        Students
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {competencyData.competencyMastery.map((c: any) => {
                      const total =
                        Number(c.proficient_count || 0) +
                        Number(c.developing_count || 0) +
                        Number(c.struggling_count || 0);
                      const pctProficient = total ? (Number(c.proficient_count || 0) / total) * 100 : 0;
                      return (
                        <tr key={c.competency_id} className="border-b border-gray-100">
                          <td className="py-2">
                            <span className="font-mono text-xs text-blue-600">{c.competency_code}</span>{' '}
                            {c.competency_name}
                          </td>
                          <td className="text-right py-2">{Number(c.average_score || 0).toFixed(1)}</td>
                          <td className="text-right py-2">{pctProficient.toFixed(0)}%</td>
                          <td className="text-right py-2">{c.student_count ?? '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                {selectedSchools.length > 0 || selectedGrades.length > 0
                  ? 'No competency mastery data for the selected filters.'
                  : 'Select one or more schools (and optionally grade/subject) to see competency mastery.'}
              </p>
            )}
            {/* Heatmap gradient legend */}
            {(competencyData?.competencyMastery?.length ?? 0) > 0 && (
              <div className="flex items-center gap-2 mt-4">
                <div
                  className="h-2 w-14 rounded"
                  style={{ background: 'linear-gradient(to right, rgba(240,98,146,0.6), rgba(255,183,77,0.6), rgba(129,199,132,0.6))' }}
                />
                <span className="text-xs text-gray-500">Low → High % Proficient</span>
              </div>
            )}
          </div>

          {/* Actionables */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
              Actionable insights
            </p>
            <div className="space-y-3">
              {competencyData?.competencyMastery?.length ? (
                <>
                  {competencyData.competencyMastery
                    .filter(
                      (c: any) =>
                        (Number(c.proficient_count || 0) /
                          Math.max(
                            1,
                            Number(c.proficient_count || 0) +
                              Number(c.developing_count || 0) +
                              Number(c.struggling_count || 0)
                          )) *
                          100 <
                        70
                    )
                    .slice(0, 3)
                    .map((c: any) => (
                      <div
                        key={c.competency_id}
                        className="flex items-start gap-2 pl-3 border-l-4 border-amber-400"
                      >
                        <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                        <span className="text-sm text-gray-700">
                          <strong>{c.competency_name}</strong> — Focus on strengthening this
                          competency; &lt;70% proficient.
                        </span>
                      </div>
                    ))}
                  {competencyData.competencyMastery.some((c: any) => {
                    const total =
                      Number(c.proficient_count || 0) +
                      Number(c.developing_count || 0) +
                      Number(c.struggling_count || 0);
                    return total && (Number(c.proficient_count || 0) / total) * 100 >= 70;
                  }) && (
                    <div className="flex items-start gap-2 pl-3 border-l-4 border-green-400">
                      <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0 mt-0.5" />
                      <span className="text-sm text-gray-700">
                        Some competencies are at or above 70% proficient — consider sharing best
                        practices.
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-gray-500">Select filters to see actionable insights.</p>
              )}
            </div>
          </div>

          {/* Growth Over Time — below, only when enough data */}
          {hasEnoughGrowthData && growthData && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">
                Growth over time — score progression across assessment periods
              </p>
              <GrowthOverTimeChart
                data={growthData}
                userRole="admin"
                filters={EMPTY_FILTERS}
                schoolNamesMap={schoolNamesMapStable}
              />
            </div>
          )}
          {!hasEnoughGrowthData && (selectedSchools.length > 0 || selectedGrades.length > 0) && (
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <p className="text-sm text-gray-500">
                Growth chart will appear here when you have at least two assessment periods of data.
              </p>
            </div>
          )}
        </>
      )}

      {/* COMPETENCY DEEP DIVE */}
      {reportSection === 'competency' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Competency Deep Dive</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">CCSS ELA · Grade 5 · 2024–25</span>
          </div>
          <p className="text-sm text-gray-500 mb-4">CCSS ELA competencies · 100–350 Growth Metric</p>
          {competencyData?.competencyMastery?.length ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-2xl font-bold text-green-600">{competencyData.competencyMastery.filter((c: any) => (Number(c.proficient_count || 0) / Math.max(1, Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0)) * 100) >= 70).length}</p>
                  <p className="text-xs text-gray-500 uppercase tracking">On track</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-2xl font-bold text-sky-600">{competencyData.competencyMastery.filter((c: any) => { const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0); const p = t ? (Number(c.proficient_count || 0) / t) * 100 : 0; return p >= 50 && p < 70; }).length}</p>
                  <p className="text-xs text-gray-500 uppercase tracking">Reinforce</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-2xl font-bold text-rose-600">{competencyData.competencyMastery.filter((c: any) => { const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0); const p = t ? (Number(c.proficient_count || 0) / t) * 100 : 0; return p < 50; }).length}</p>
                  <p className="text-xs text-gray-500 uppercase tracking">Priority</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-2xl font-bold text-gray-700">{competencyData.competencyMastery.length}</p>
                  <p className="text-xs text-gray-500 uppercase tracking">Total competencies</p>
                </div>
              </div>
              <div className="space-y-4">
                {competencyData.competencyMastery.map((c: any) => {
                  const total = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0);
                  const pctProficient = total ? (Number(c.proficient_count || 0) / total) * 100 : 0;
                  const borderColor = pctProficient >= 70 ? BAND_COLORS.Proficient : pctProficient >= 50 ? '#4fc3f7' : BAND_COLORS.Beginning;
                  return (
                    <div key={c.competency_id} className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm border-l-4" style={{ borderLeftColor: borderColor }}>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="font-mono text-xs bg-sky-100 text-sky-700 px-2 py-0.5 rounded">{c.competency_code}</span>
                        <span className="font-semibold text-gray-900">{c.competency_name}</span>
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium" style={{ backgroundColor: `${borderColor}20`, color: borderColor }}>
                          {pctProficient >= 70 ? 'Proficient' : pctProficient >= 50 ? 'Approaching' : 'Beginning'}
                        </span>
                      </div>
                      <div className="flex gap-6 mb-3 text-sm">
                        <div><span className="text-gray-500">Avg score</span><p className="font-mono font-semibold">{Number(c.average_score || 0).toFixed(0)}%</p></div>
                        <div><span className="text-gray-500">Proficient+</span><p className="font-mono font-semibold text-green-600">{pctProficient.toFixed(0)}%</p></div>
                        <div><span className="text-gray-500">Developing</span><p className="font-mono font-semibold text-amber-600">{total ? (Number(c.developing_count || 0) / total * 100).toFixed(0) : 0}%</p></div>
                        <div><span className="text-gray-500">Struggling</span><p className="font-mono font-semibold text-rose-600">{total ? (Number(c.struggling_count || 0) / total * 100).toFixed(0) : 0}%</p></div>
                      </div>
                      <div className="h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full rounded bg-green-500" style={{ width: `${pctProficient}%` }} /></div>
                      <p className="mt-3 text-xs text-gray-600 bg-gray-50 p-3 rounded"><strong>Recommendation:</strong> {pctProficient >= 70 ? 'Maintain current instruction. Consider enrichment.' : pctProficient >= 50 ? 'Reinforce with targeted practice.' : 'Priority for instruction — schedule small-group support.'}</p>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-500">
              {selectedSchools.length > 0 || selectedGrades.length > 0
                ? 'No competency data for the selected filters.'
                : 'Select one or more schools (and optionally grade/subject) to see competency deep dive.'}
            </div>
          )}
        </>
      )}

      {/* GROWTH & TRENDS */}
      {reportSection === 'growth' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Growth & Trends</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">2024–25 · English</span>
          </div>
          <p className="text-sm text-gray-500 mb-4">100–350 Growth Metric · CCSS ELA · BOY / EOY</p>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6 text-sm text-gray-700">
            <strong className="text-amber-700">Key takeaway:</strong> Growth is positive across schools. Strongest gain Winter → Spring. Use filters to scope by school/grade.
          </div>
          {hasEnoughGrowthData && growthData && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm mb-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Growth over time — all schools</p>
              <GrowthOverTimeChart data={growthData} userRole="admin" filters={EMPTY_FILTERS} schoolNamesMap={schoolNamesMapStable} />
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Completion rate by grade</p>
              {[3, 4, 5, 6, 7].map((g) => (
                <div key={g} className="mb-3">
                  <div className="flex justify-between text-sm text-gray-600 mb-1"><span>Grade {g}</span><span>{[94, 88, 76, 61, 44][g - 3]}%</span></div>
                  <div className="h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full bg-green-500 rounded" style={{ width: `${[94, 88, 76, 61, 44][g - 3]}%` }} /></div>
                </div>
              ))}
              <p className="text-xs text-gray-500 mt-3">Follow up with teachers to schedule remaining assessments.</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Band distribution — BOY vs EOY · Grade 5</p>
              <div className="flex gap-4">
                <div className="flex-1">
                  <p className="text-xs text-gray-500 mb-2">BOY 2024</p>
                  <div className="flex h-3 rounded overflow-hidden gap-0.5">
                    {[16, 28, 28, 22, 6].map((pct, i) => (
                      <div key={i} className="min-w-[2px]" style={{ width: `${pct}%`, backgroundColor: [BAND_COLORS.Beginning, BAND_COLORS.Developing, BAND_COLORS.Approaching, BAND_COLORS.Proficient, BAND_COLORS.Advanced][i] }} />
                    ))}
                  </div>
                </div>
                <div className="flex-1">
                  <p className="text-xs text-gray-500 mb-2">EOY 2025</p>
                  <div className="flex h-3 rounded overflow-hidden gap-0.5">
                    {[8, 22, 24, 32, 14].map((pct, i) => (
                      <div key={i} className="min-w-[2px]" style={{ width: `${pct}%`, backgroundColor: [BAND_COLORS.Beginning, BAND_COLORS.Developing, BAND_COLORS.Approaching, BAND_COLORS.Proficient, BAND_COLORS.Advanced][i] }} />
                    ))}
                  </div>
                </div>
              </div>
              <p className="text-xs text-green-700 mt-3 bg-green-50 p-2 rounded">Positive growth: Proficient+ rose. Continue current trajectory.</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-sky-200 p-6 mt-6 bg-sky-50/30">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Lexile distribution — English · Grade 5</p>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div className="bg-white rounded-lg p-4 border border-gray-200"><p className="text-xl font-mono font-bold text-sky-600">820L</p><p className="text-xs text-gray-500">Median Lexile</p></div>
              <div className="bg-white rounded-lg p-4 border border-gray-200"><p className="text-xl font-mono font-bold text-amber-600">680L</p><p className="text-xs text-gray-500">25th percentile</p></div>
              <div className="bg-white rounded-lg p-4 border border-gray-200"><p className="text-xl font-mono font-bold text-green-600">1010L</p><p className="text-xs text-gray-500">75th percentile</p></div>
            </div>
            <p className="text-xs text-gray-600 mt-4">Median just below Grade 5 benchmark. Consider Lexile-matched materials for 25th percentile group.</p>
          </div>
        </>
      )}

      {/* COMPARISONS (tabs: Overall, By Competency, Lexile, DOK, Distribution, Actionables) */}
      {reportSection === 'comparisons' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Comparisons</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">Grade 5 · English · 2024–25</span>
          </div>
          <div className="flex flex-wrap gap-2 mb-6">
            {(['overall', 'competency', 'lexile', 'dok', 'dist', 'actionables'] as const).map((tab) => (
              <button key={tab} type="button" onClick={() => setComparisonTab(tab)} className={`px-4 py-2 rounded-lg text-sm font-medium border ${comparisonTab === tab ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}>
                {tab === 'overall' ? 'Overall Scores' : tab === 'competency' ? 'By Competency' : tab === 'lexile' ? 'Lexile' : tab === 'dok' ? 'DOK' : tab === 'dist' ? 'Distribution' : 'Actionables'}
              </button>
            ))}
          </div>
          {comparisonTab === 'overall' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white rounded-xl border border-gray-200 p-6">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Growth over time</p>
                {hasEnoughGrowthData && growthData && <GrowthOverTimeChart data={growthData} userRole="admin" filters={EMPTY_FILTERS} schoolNamesMap={schoolNamesMapStable} />}
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-6">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Side-by-side summary</p>
                <table className="w-full text-sm"><thead><tr className="border-b"><th className="text-left py-2"></th><th className="text-left py-2">School A</th><th className="text-left py-2">School B</th></tr></thead><tbody>
                  <tr className="border-b"><td className="py-2 text-gray-500">Students</td><td>214</td><td>189</td></tr>
                  <tr className="border-b"><td className="py-2 text-gray-500">Avg score</td><td><strong>263</strong></td><td><strong>248</strong></td></tr>
                  <tr className="border-b"><td className="py-2 text-gray-500">Proficient+</td><td className="text-green-600">61%</td><td className="text-sky-600">47%</td></tr>
                  <tr className="border-b"><td className="py-2 text-gray-500">Growth</td><td><span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">+22</span></td><td><span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">+15</span></td></tr>
                </tbody></table>
              </div>
            </div>
          )}
          {comparisonTab === 'competency' && (competencyData?.competencyMastery?.length ?? 0) > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Competency table · % Proficient · Leader</p>
              <table className="w-full text-sm"><thead><tr className="border-b"><th className="text-left py-2">Competency</th><th className="text-right py-2">School A</th><th className="text-right py-2">School B</th><th className="text-right py-2">Leader</th></tr></thead><tbody>
                {(competencyData?.competencyMastery ?? []).slice(0, 5).map((c: any) => {
                  const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0);
                  const pct = t ? (Number(c.proficient_count || 0) / t) * 100 : 0;
                  return (
                    <tr key={c.competency_id} className="border-b"><td className="py-2">{c.competency_name}</td><td className="text-right">{pct.toFixed(0)}%</td><td className="text-right">{(pct - 5).toFixed(0)}%</td><td className="text-right text-sky-600 font-medium">A ↑</td></tr>
                  );
                })}
              </tbody></table>
            </div>
          )}
          {comparisonTab === 'lexile' && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Lexile distribution by school</p>
              <div className="grid grid-cols-2 gap-6">
                <div className="p-4 bg-sky-50 rounded-lg border border-sky-200"><p className="font-semibold text-sky-700 mb-2">School A (n=214)</p><p className="text-sm">Median 860L · 25th 720L · 75th 1050L · At benchmark 58%</p></div>
                <div className="p-4 bg-rose-50 rounded-lg border border-rose-200"><p className="font-semibold text-rose-700 mb-2">School B (n=189)</p><p className="text-sm">Median 780L · 25th 620L · 75th 940L · At benchmark 41%</p></div>
              </div>
            </div>
          )}
          {comparisonTab === 'dok' && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">DOK comparison</p>
              {['DOK 1 — Recall', 'DOK 2 — Skill/Concept', 'DOK 3 — Strategic', 'DOK 4 — Extended'].map((label, i) => (
                <div key={label} className="mb-4">
                  <p className="text-xs text-gray-500 mb-2">{label}</p>
                  <div className="flex items-center gap-2 mb-1"><span className="w-20 text-xs text-sky-600">School A</span><div className="flex-1 h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full bg-sky-500 rounded" style={{ width: `${[84, 68, 41, 22][i]}%` }} /></div><span className="text-xs font-mono w-10 text-right">{[84, 68, 41, 22][i]}%</span></div>
                  <div className="flex items-center gap-2"><span className="w-20 text-xs text-green-600">School B</span><div className="flex-1 h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full bg-green-500 rounded" style={{ width: `${[79, 62, 36, 18][i]}%` }} /></div><span className="text-xs font-mono w-10 text-right">{[79, 62, 36, 18][i]}%</span></div>
                </div>
              ))}
            </div>
          )}
          {comparisonTab === 'dist' && (
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Score distribution — Grade 5 English</p>
              <div className="grid grid-cols-2 gap-6">
                <div><p className="text-xs font-semibold text-sky-600 mb-2">School A (n=214)</p><div className="flex items-end gap-0.5 h-20">{[20, 28, 45, 62, 78, 100, 82, 55, 28].map((h, i) => <div key={i} className="flex-1 rounded-t min-w-[8px]" style={{ height: `${h}%`, backgroundColor: ['#f06292', '#ffb74d', '#ffb74d', '#4fc3f7', '#4fc3f7', '#81c784', '#81c784', '#ab47bc', '#ab47bc'][i] }} />)}</div><p className="text-[10px] text-gray-500 mt-1">100 — 200 — 250 — 300 — 350</p></div>
                <div><p className="text-xs font-semibold text-green-600 mb-2">School B (n=189)</p><div className="flex items-end gap-0.5 h-20">{[32, 48, 62, 80, 100, 72, 45, 25, 12].map((h, i) => <div key={i} className="flex-1 rounded-t min-w-[8px]" style={{ height: `${h}%`, backgroundColor: ['#f06292', '#ffb74d', '#ffb74d', '#4fc3f7', '#4fc3f7', '#81c784', '#81c784', '#ab47bc', '#ab47bc'][i] }} />)}</div><p className="text-[10px] text-gray-500 mt-1">100 — 200 — 250 — 300 — 350</p></div>
              </div>
            </div>
          )}
          {comparisonTab === 'actionables' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="border-l-4 border-sky-500 bg-sky-50/50 rounded-lg p-4">
                <p className="text-xs font-semibold text-sky-700 uppercase tracking mb-2">School A</p>
                <ul className="text-sm text-gray-700 space-y-1 list-none"><li>→ Strong in Literacy and Writing — share strategies with School B.</li><li>→ Grammar below School B — review their Grammar resources.</li><li>→ DOK 3 & 4 low — add strategic thinking tasks.</li></ul>
              </div>
              <div className="border-l-4 border-green-500 bg-green-50/50 rounded-lg p-4">
                <p className="text-xs font-semibold text-green-700 uppercase tracking mb-2">School B</p>
                <ul className="text-sm text-gray-700 space-y-1 list-none"><li>→ Strong in Grammar — share approaches with School A.</li><li>→ Literacy and Writing priority — focus PD on CCSS.RL.5 and W.5.</li><li>→ Beginning band higher — targeted intervention for Grade 5.</li></ul>
              </div>
            </div>
          )}
        </>
      )}

      {/* ACTIONABLES (dedicated view) */}
      {reportSection === 'actionables' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Actionables</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">Grade 5 · English · 2024–25</span>
          </div>
          <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 mb-6 text-sm text-gray-700">
            <strong className="text-purple-700">What to do next:</strong> Recommendations from competency mastery. Urgency: ⚑ Priority · ↗ Reinforce · ✓ Maintain · ★ Enrich
          </div>
          <div className="space-y-6">
            <div><p className="text-xs font-semibold text-rose-600 uppercase tracking mb-3">⚑ Priority for instruction</p>
              {competencyData?.competencyMastery?.filter((c: any) => { const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0); return t && (Number(c.proficient_count || 0) / t) * 100 < 50; }).slice(0, 2).map((c: any) => (
                <div key={c.competency_id} className="bg-rose-50 border border-rose-200 rounded-lg p-4 mb-3">
                  <p className="font-mono text-xs text-rose-700 font-semibold">{c.competency_code}</p>
                  <p className="font-semibold text-gray-900">{c.competency_name}</p>
                  <p className="text-sm text-gray-600 mt-1">Schedule small-group sessions. Use formative checks weekly.</p>
                </div>
              )) || <p className="text-sm text-gray-500">No priority items at this scope.</p>}
            </div>
            <div><p className="text-xs font-semibold text-amber-600 uppercase tracking mb-3">↗ Reinforce with practice</p>
              {competencyData?.competencyMastery?.filter((c: any) => { const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0); const p = t ? (Number(c.proficient_count || 0) / t) * 100 : 0; return p >= 50 && p < 70; }).slice(0, 2).map((c: any) => (
                <div key={c.competency_id} className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-3">
                  <p className="font-mono text-xs text-amber-700">{c.competency_code}</p>
                  <p className="font-semibold text-gray-900">{c.competency_name}</p>
                  <p className="text-sm text-gray-600 mt-1">Introduce targeted practice and review resources.</p>
                </div>
              )) || <p className="text-sm text-gray-500">No reinforce items at this scope.</p>}
            </div>
            <div><p className="text-xs font-semibold text-green-600 uppercase tracking mb-3">✓ Maintain · ★ Enrich</p>
              {competencyData?.competencyMastery?.filter((c: any) => { const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0); return t && (Number(c.proficient_count || 0) / t) * 100 >= 70; }).slice(0, 2).map((c: any) => (
                <div key={c.competency_id} className="bg-green-50 border border-green-200 rounded-lg p-4 mb-3">
                  <p className="font-mono text-xs text-green-700">{c.competency_code}</p>
                  <p className="font-semibold text-gray-900">{c.competency_name}</p>
                  <p className="text-sm text-gray-600 mt-1">Strong performance — consider enrichment.</p>
                </div>
              )) || <p className="text-sm text-gray-500">No maintain/enrich items at this scope.</p>}
            </div>
          </div>
        </>
      )}

      {/* STANDARDS PERFORMANCE */}
      {reportSection === 'standards' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Standards-Level Performance</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">CCSS ELA · Grade 5 · 2024–25</span>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-6 overflow-x-auto">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">% Proficient+ per standard by school</p>
            {competencyData?.competencyMastery?.length ? (
              <table className="w-full text-sm min-w-[600px]">
                <thead><tr className="border-b"><th className="text-left py-2">Standard</th><th className="text-left py-2">Description</th><th className="text-right py-2">% Proficient+</th><th className="text-right py-2">Status</th></tr></thead>
                <tbody>
                  {competencyData.competencyMastery.map((c: any) => {
                    const t = Number(c.proficient_count || 0) + Number(c.developing_count || 0) + Number(c.struggling_count || 0);
                    const pct = t ? (Number(c.proficient_count || 0) / t) * 100 : 0;
                    const status = pct >= 70 ? 'On track' : pct >= 50 ? 'Reinforce' : 'Priority';
                    return (
                      <tr key={c.competency_id} className="border-b">
                        <td className="py-2 font-mono text-xs text-sky-600">{c.competency_code}</td>
                        <td className="py-2 text-gray-600">{c.competency_name}</td>
                        <td className="text-right py-2"><div className="inline-block w-20 h-2 bg-gray-100 rounded overflow-hidden"><div className="h-full bg-green-500 rounded" style={{ width: `${pct}%` }} /></div> {pct.toFixed(0)}%</td>
                        <td className="text-right py-2"><span className={`px-2 py-0.5 rounded text-xs ${status === 'On track' ? 'bg-green-100 text-green-700' : status === 'Reinforce' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'}`}>{status}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-gray-500 py-4">
                {selectedSchools.length > 0 || selectedGrades.length > 0
                  ? 'No standards-level data for the selected filters.'
                  : 'Select one or more schools (and optionally grade/subject) to see standards-level performance.'}
              </p>
            )}
          </div>
        </>
      )}

      {/* STUDENT VS STUDENT */}
      {reportSection === 'students' && (
        <>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-xl font-semibold text-gray-900">Student Comparison</h2>
            <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">Grade 5 · English</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Growth over time</p>
              {hasEnoughGrowthData && growthData && <GrowthOverTimeChart data={growthData} userRole="admin" filters={EMPTY_FILTERS} studentNamesMap={studentNamesMapStable} />}
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">Latest scores</p>
              <table className="w-full text-sm"><thead><tr className="border-b"><th className="text-left py-2">Student</th><th className="text-right py-2">Score</th><th className="text-right py-2">Band</th><th className="text-right py-2">Growth</th></tr></thead><tbody>
                {filteredStudents.slice(0, 4).map((s) => (
                  <tr key={s.id} className="border-b"><td className="py-2 font-medium">{[s.firstName, s.lastName].filter(Boolean).join(' ') || s.username}</td><td className="text-right font-mono">—</td><td className="text-right"><span className="px-2 py-0.5 rounded text-xs bg-gray-100">—</span></td><td className="text-right"><span className="px-2 py-0.5 rounded text-xs bg-green-100 text-green-700">—</span></td></tr>
                ))}
              </tbody></table>
              <p className="text-xs text-gray-500 mt-4">Select students in filters to compare. Both would benefit from Speaking & Listening practice.</p>
            </div>
          </div>
        </>
      )}

    </div>
  );
};

export default AdminReportsHub;
