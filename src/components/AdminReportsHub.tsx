import React, { useState, useEffect } from 'react';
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
  Users,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { adminAPI, subjectsAPI, studentsAPI, competenciesAPI } from '../services/api';
import { School, Grade, Subject } from '../types';
import GrowthOverTimeChart from './GrowthOverTimeChart';
import MultiSelectDropdown from './MultiSelectDropdown';
import { GrowthOverTimeData } from '../types';
import { PieChart, Pie, Cell, ResponsiveContainer, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Legend, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';

// Stable config for DOK charts (avoids re-renders from new object refs → label flicker)
const DOK_CHART_MARGIN = { top: 12, right: 12, left: 0, bottom: 28 };
const DOK_TICK_STYLE = { fontSize: 11 };
const formatPct = (v: number) => `${v}%`;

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
    label: 'Reports',
    items: [
      { id: 'overview', icon: <BarChart2 className="h-4 w-4" />, label: 'Overview' },
      { id: 'competencies', icon: <Target className="h-4 w-4" />, label: 'Competencies' },
      { id: 'dok', icon: <Layers className="h-4 w-4" />, label: 'DOK Levels' },
      { id: 'lexile', icon: <BookMarked className="h-4 w-4" />, label: 'Lexile Level' },
      { id: 'growth', icon: <TrendingUp className="h-4 w-4" />, label: 'Growth Metric' },
    ],
  },
  {
    label: 'Students',
    items: [
      { id: 'student-analysis', icon: <Users className="h-4 w-4" />, label: 'Student Analysis' },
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
    lexile: { n: number; median: number | null; p25: number | null; p75: number | null; atBenchmarkPct: number | null; benchmarkMin?: number; benchmarkMax?: number; gradeLevel?: number } | null;
    lexileBySchool?: Array<{ schoolId: number; schoolName: string; n: number; median: number | null; p25: number | null; p75: number | null; atBenchmarkPct: number | null }>;
    gradeLevel?: number | null;
    benchmarkMin?: number | null;
    benchmarkMax?: number | null;
    message?: string;
  } | null>(null);
  const [lexileLoading, setLexileLoading] = useState(false);
  const [lexileSummaryText, setLexileSummaryText] = useState<string>('');
  const [lexileSummaryLoading, setLexileSummaryLoading] = useState(false);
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
      }
      const unique = Array.from(new Map(all.map((s) => [s.id, s])).values());
      setFilteredStudents(unique);
    };
    load();
  }, [selectedSchools, selectedGrades, schools, grades]);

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
      setCompetencyActionables([]);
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
  }, [reportSubSection, selectedFrameworkId, allCompetencies.length, selectedSchools.join(','), selectedGrades.join(','), selectedSubjects.join(','), schools, grades, subjectNames]);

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
                    <span className="flex-shrink-0 text-gray-500">{item.icon}</span>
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
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 w-full">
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
                filters={{}}
                schoolNamesMap={Object.fromEntries(schools.map((s) => [s.id, s.name]))}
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
          <p className="text-gray-600">Lexile Level — content will be wired here.</p>
        </>
      )}
      {/* {reportSubSection === 'growth' && (
        <>
          <button type="button" onClick={() => setReportSubSection('overview')} className="mb-4 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">← Overview</button>
          <p className="text-gray-600">Growth Metric — content will be wired here.</p>
        </>
      )}
      {reportSubSection === 'student-analysis' && (
        <>
          <button type="button" onClick={() => setReportSubSection('overview')} className="mb-4 text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">← Overview</button>
          <p className="text-gray-600">Student Analysis — content will be wired here.</p>
        </>
      )} */}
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
                filters={{}}
                schoolNamesMap={Object.fromEntries(schools.map((s) => [s.id, s.name]))}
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
              <GrowthOverTimeChart data={growthData} userRole="admin" filters={{}} schoolNamesMap={Object.fromEntries(schools.map((s) => [s.id, s.name]))} />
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
                {hasEnoughGrowthData && growthData && <GrowthOverTimeChart data={growthData} userRole="admin" filters={{}} schoolNamesMap={Object.fromEntries(schools.map((s) => [s.id, s.name]))} />}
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
              {hasEnoughGrowthData && growthData && <GrowthOverTimeChart data={growthData} userRole="admin" filters={{}} studentNamesMap={Object.fromEntries(filteredStudents.map((s) => [s.id, [s.firstName, s.lastName].filter(Boolean).join(' ') || s.username]))} />}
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
