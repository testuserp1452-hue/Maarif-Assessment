import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { teacherDashboardAPI, subjectsAPI, gradesAPI } from '../services/api';
import { Subject } from '../types';
import Navigation from '../components/Navigation';
import TeacherSidebar from '../components/TeacherSidebar';
import { getScoreInterpretation } from '../utils/scoreInterpretation';
import { 
  User, BookOpen, TrendingUp, FileText,
  CheckCircle, XCircle, Loader2,
  Users, Target, X, Search, ChevronLeft, ChevronRight,
  Brain, BarChart as BarChartIcon, Timer, Eye
} from 'lucide-react';
import { 
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, 
  Tooltip, ResponsiveContainer, Legend,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  PieChart, Pie, Cell
} from 'recharts';
import MultiSelectDropdown from '../components/MultiSelectDropdown';

interface Student {
  id: number;
  firstName: string;
  lastName: string;
  username: string;
  grade: { id: number; name: string };
  assessmentCount: number;
  averageGrowthMetricScore: number | null;
  maxGrowthMetricScore: number | null;
  minGrowthMetricScore: number | null;
}

interface ComparisonData {
  student: {
    id: number;
    firstName: string;
    lastName: string;
    username: string;
  };
  grade: { id: number; name: string };
  subject: { id: number; name: string };
  averageGrowthMetric: number;
  assessmentCount: number;
  maxGrowthMetric: number;
  minGrowthMetric: number;
}

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#06B6D4'];
const BAND_LABELS = ['Beginning', 'Developing', 'Approaching', 'Proficient', 'Advanced'] as const;
const BAND_COLORS: Record<(typeof BAND_LABELS)[number], string> = {
  Beginning: '#f06292',
  Developing: '#ffb74d',
  Approaching: '#4fc3f7',
  Proficient: '#81c784',
  Advanced: '#ab47bc',
};

const TeacherDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedSection, setSelectedSection] = useState<number | null>(null);
  const [sections, setSections] = useState<Array<{ id: number; name: string; display_name: string }>>([]);
  const [selectedSubject, setSelectedSubject] = useState<number | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);
  
  // New states for analytical dashboard
  const [students, setStudents] = useState<Student[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [comparisonData, setComparisonData] = useState<ComparisonData[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [studentReports, setStudentReports] = useState<Record<number, any[]>>({});
  const initialTab = (searchParams.get('tab') as 'overview' | 'comparison' | 'reports' | 'competencies' | 'detailed-reports' | null) || 'overview';
  const [activeView, setActiveView] = useState<'overview' | 'comparison' | 'reports' | 'competencies' | 'detailed-reports'>(initialTab);
  const [searchTerm, setSearchTerm] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  
  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const studentsPerPage = 10;
  
  // Reports pagination states
  const [reportsCurrentPage, setReportsCurrentPage] = useState(1);
  const reportsPerPage = 10;

  // Detailed reports states
  const [selectedAssessment, setSelectedAssessment] = useState<number | null>(null);
  const [selectedStudentForReport, setSelectedStudentForReport] = useState<number | null>(null);
  const [detailedReport, setDetailedReport] = useState<any>(null);
  const [loadingDetailedReport, setLoadingDetailedReport] = useState(false);
  const [detailedReportTab, setDetailedReportTab] = useState<'overview' | 'questions' | 'lexile' | 'dok' | 'growth' | 'competency' | 'timing'>('overview');
  const [upcomingAssignments, setUpcomingAssignments] = useState<any[]>([]);
  const [bandDistributionBySection, setBandDistributionBySection] = useState<any[]>([]);
  const [competencyHeatmap, setCompetencyHeatmap] = useState<{ rows: any[]; columns: { id: number; name: string }[] }>({ rows: [], columns: [] });

  // Teacher-level analytics (mirroring Admin overview reports)
  const [dokOverview, setDokOverview] = useState<{ dokLevels: Array<{ dokLevel: number; total: number; correct: number; pct: number }> } | null>(null);
  const [dokOverviewLoading, setDokOverviewLoading] = useState(false);
  const [lexileOverview, setLexileOverview] = useState<any | null>(null);
  const [lexileOverviewLoading, setLexileOverviewLoading] = useState(false);
  const [bandCorrectness, setBandCorrectness] = useState<{
    bands: Array<{ band: string; total: number; correct: number; pct: number }>;
  } | null>(null);
  const [bandCorrectnessLoading, setBandCorrectnessLoading] = useState(false);
  const [competencyMasteryData, setCompetencyMasteryData] = useState<{
    competencyMastery: any[];
  } | null>(null);
  const [competencyMasteryLoading, setCompetencyMasteryLoading] = useState(false);
  const [allCompetencies, setAllCompetencies] = useState<Array<{ id: number; parent_id?: number | null; code: string; name: string }>>([]);
  const [selectedFrameworkId, setSelectedFrameworkId] = useState<number | null>(null);
  const [competencyCompareSections, setCompetencyCompareSections] = useState<number[]>([]);

  // Keep activeView in sync with ?tab= URL parameter
  useEffect(() => {
    const tab = searchParams.get('tab') as 'overview' | 'comparison' | 'reports' | 'competencies' | 'detailed-reports' | null;
    if (tab && tab !== activeView) {
      setActiveView(tab);
    }
  }, [searchParams, activeView]);

  const handleViewChange = (view: 'overview' | 'comparison' | 'reports' | 'competencies' | 'detailed-reports') => {
    setActiveView(view);
    const next = new URLSearchParams(searchParams);
    next.set('tab', view);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (user?.role !== 'teacher') {
      navigate('/login');
      return;
    }
    loadDashboard();
    loadSubjects();
  }, [user, navigate]);

  // Load competencies for framework dropdown (used in competency bar chart)
  useEffect(() => {
    teacherDashboardAPI
      .getCompetencyFrameworks()
      .then((res) => {
        const list = res.competencies || [];
        setAllCompetencies(list);
        if (list.length > 0 && selectedFrameworkId === null) {
          const topLevel = list.find((c: any) => (c.parent_id ?? 0) === 0);
          if (topLevel) setSelectedFrameworkId(topLevel.id);
        }
      })
      .catch(() => setAllCompetencies([]));
  }, []);

  // Load sections: for selected grade only, or for all assigned grades when "All Grades" is selected
  useEffect(() => {
    const grades = dashboardData?.assigned_grades || [];
    if (grades.length === 0) {
      setSections([]);
      setSelectedSection(null);
      return;
    }
    let cancelled = false;
    if (selectedGrade) {
      gradesAPI.getSections(selectedGrade).then((data: any) => {
        if (!cancelled && Array.isArray(data)) {
          setSections(data);
          setSelectedSection(null);
        }
      }).catch(() => {
        if (!cancelled) setSections([]);
      });
    } else {
      // All Grades: load sections from every assigned grade and combine with grade name
      const gradeIds = grades.map((g: any) => g.id);
      Promise.all(gradeIds.map((gid: number) => gradesAPI.getSections(gid))).then((results) => {
        if (cancelled) return;
        const combined: Array<{ id: number; name: string; display_name: string }> = [];
        results.forEach((arr: any[], idx) => {
          const grade = grades[idx];
          const gradeName = grade?.name || `Grade ${gradeIds[idx]}`;
          if (Array.isArray(arr)) {
            arr.forEach((sec: any) => {
              combined.push({
                id: sec.id,
                name: sec.name,
                display_name: sec.display_name ? `${gradeName} – ${sec.display_name}` : `${gradeName} – ${sec.name || sec.id}`
              });
            });
          }
        });
        setSections(combined);
        setSelectedSection(null);
      }).catch(() => {
        if (!cancelled) setSections([]);
      });
    }
    return () => { cancelled = true; };
  }, [selectedGrade, dashboardData]);

  useEffect(() => {
    const grades = dashboardData?.assigned_grades || [];
    if (grades.length > 0) {
      loadStudents();
      loadReports();
      loadComparisons();
    }
  }, [selectedGrade, selectedSection, selectedSubject, dashboardData]);

  useEffect(() => {
    if (!dashboardData?.assigned_grades?.length) return;
    teacherDashboardAPI.getUpcomingAssignments(selectedGrade ?? undefined).then((data: any) => {
      setUpcomingAssignments(data.assignments || []);
    }).catch(() => setUpcomingAssignments([]));
  }, [dashboardData, selectedGrade]);

  useEffect(() => {
    if (!dashboardData?.assigned_grades?.length) return;
    teacherDashboardAPI
      .getBandDistributionBySection(selectedGrade ?? undefined, selectedSubject || undefined)
      .then((data: any) => {
        setBandDistributionBySection(data.distribution || []);
      })
      .catch(() => setBandDistributionBySection([]));
  }, [dashboardData, selectedGrade, selectedSubject]);

  useEffect(() => {
    if (!dashboardData?.assigned_grades?.length) return;
    teacherDashboardAPI
      .getCompetencyHeatmap({
        gradeId: selectedGrade ?? undefined,
        sectionId: selectedSection ?? undefined,
        subjectId: selectedSubject || undefined
      })
      .then((data: any) => {
        const rows = data.rows || [];
        if (!rows.length) {
          setCompetencyHeatmap({ rows: [], columns: [] });
          return;
        }
        const byComp = new Map<number, { id: number; name: string; count: number }>();
        rows.forEach((r: any) => {
          const key = r.competencyId;
          const existing = byComp.get(key) || { id: key, name: r.competencyName, count: 0 };
          existing.count += 1;
          byComp.set(key, existing);
        });
        const columns = Array.from(byComp.values())
          .sort((a, b) => b.count - a.count)
          .slice(0, 5)
          .map(({ id, name }) => ({ id, name }));
        setCompetencyHeatmap({ rows, columns });
      })
      .catch(() => setCompetencyHeatmap({ rows: [], columns: [] }));
  }, [dashboardData, selectedGrade, selectedSection, selectedSubject]);

  // Load teacher-level analytics (DOK, Lexile, band-wise correctness, competency mastery) when core filters change
  useEffect(() => {
    const gradeId = selectedGrade ?? undefined;
    const subjectId = selectedSubject ?? undefined;

    setDokOverviewLoading(true);
    teacherDashboardAPI
      .getDokOverview({ gradeId, subjectId })
      .then((data) => setDokOverview(data || null))
      .catch(() => setDokOverview(null))
      .finally(() => setDokOverviewLoading(false));

    setLexileOverviewLoading(true);
    teacherDashboardAPI
      .getLexileDistribution({ gradeId, subjectId })
      .then((data) => setLexileOverview(data || null))
      .catch(() => setLexileOverview(null))
      .finally(() => setLexileOverviewLoading(false));

    setBandCorrectnessLoading(true);
    teacherDashboardAPI
      .getDifficultyBandReport({ gradeId, subjectId })
      .then((data) => setBandCorrectness(data || null))
      .catch(() => setBandCorrectness(null))
      .finally(() => setBandCorrectnessLoading(false));

    setCompetencyMasteryLoading(true);
    teacherDashboardAPI
      .getCompetencyMastery({ gradeId, subjectId })
      .then((data) => setCompetencyMasteryData({ competencyMastery: data.competencyMastery || [] }))
      .catch(() => setCompetencyMasteryData(null))
      .finally(() => setCompetencyMasteryLoading(false));
  }, [selectedGrade, selectedSubject]);

  const masteryForFramework = useMemo(() => {
    if (!competencyMasteryData || selectedFrameworkId == null || !allCompetencies.length) return [] as any[];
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
    return (competencyMasteryData.competencyMastery || []).filter((c: any) =>
      ids.has(Number(c.competency_id))
    );
  }, [competencyMasteryData, selectedFrameworkId, allCompetencies]);

  const getCompetencyPct = (c: any) => {
    const total =
      Number(c.proficient_count || 0) +
      Number(c.developing_count || 0) +
      Number(c.struggling_count || 0);
    return total ? (Number(c.proficient_count || 0) / total) * 100 : 0;
  };

  // Section comparison is now controlled via MultiSelectDropdown; helper removed.

  const competencyHealthSummary = useMemo(() => {
    if (!masteryForFramework.length) return null;
    let strong = 0;
    let developing = 0;
    let needsSupport = 0;
    let sumPct = 0;
    masteryForFramework.forEach((c: any) => {
      const pct = getCompetencyPct(c);
      sumPct += pct;
      if (pct >= 75) strong += 1;
      else if (pct >= 50) developing += 1;
      else needsSupport += 1;
    });
    const total = strong + developing + needsSupport;
    if (!total) return null;
    const toPct = (v: number) => Math.round((v / total) * 100);
    const overallPct = Math.round(sumPct / masteryForFramework.length);
    return {
      overallPct,
      donutData: [
        { name: 'Strong (≥75%)', value: toPct(strong), color: '#22c55e' },
        { name: 'Developing (50–74%)', value: toPct(developing), color: '#f97316' },
        { name: 'Needs Support (<50%)', value: toPct(needsSupport), color: '#ef4444' },
      ],
    };
  }, [masteryForFramework]);

  const competencyRadarData = useMemo(() => {
    if (
      !competencyHeatmap.rows.length ||
      competencyCompareSections.length !== 2 ||
      !selectedFrameworkId ||
      !allCompetencies.length
    ) {
      return { data: [] as any[], sectionAName: '', sectionBName: '' };
    }
    const [sectionAId, sectionBId] = competencyCompareSections;

    // Only use top-level children of the selected framework (same as admin radar)
    const directChildren = allCompetencies.filter(
      (c) => (c.parent_id ?? 0) === selectedFrameworkId
    );
    if (!directChildren.length) {
      return { data: [] as any[], sectionAName: '', sectionBName: '' };
    }

    const rowsA = competencyHeatmap.rows.filter((r: any) => r.sectionId === sectionAId);
    const rowsB = competencyHeatmap.rows.filter((r: any) => r.sectionId === sectionBId);

    const getSectionChildPct = (sectionRows: any[], competencyId: number) => {
      const matches = sectionRows.filter(
        (r) => Number(r.competencyId) === Number(competencyId)
      );
      if (!matches.length) return 0;
      const sum = matches.reduce(
        (acc, r) => acc + Number(r.proficientPct ?? 0),
        0
      );
      return Math.round(sum / matches.length);
    };

    const data: any[] = directChildren.map((c) => {
      const label = (c.name || c.code || `C${c.id}`) as string;
      const shortLabel = label.length > 18 ? `${label.slice(0, 18)}…` : label;
      return {
        competency: shortLabel,
        sectionA: getSectionChildPct(rowsA, c.id),
        sectionB: getSectionChildPct(rowsB, c.id),
      };
    });

    const sectionAName =
      sections.find((s: any) => s.id === sectionAId)?.display_name ||
      sections.find((s: any) => s.id === sectionAId)?.name ||
      'Section A';
    const sectionBName =
      sections.find((s: any) => s.id === sectionBId)?.display_name ||
      sections.find((s: any) => s.id === sectionBId)?.name ||
      'Section B';
    return { data, sectionAName, sectionBName };
  }, [
    competencyHeatmap,
    competencyCompareSections,
    selectedFrameworkId,
    allCompetencies,
    sections,
  ]);

  const loadDashboard = async () => {
    try {
      const data = await teacherDashboardAPI.getDashboard();
      setDashboardData(data);
      // Default to "All Grades" (null) so user is not forced to select a grade
    } catch (error) {
      console.error('Error loading dashboard:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadSubjects = async () => {
    try {
      const data = await subjectsAPI.getAll();
      setSubjects(data);
    } catch (error) {
      console.error('Error loading subjects:', error);
    }
  };

  const loadStudents = async () => {
    setLoadingStudents(true);
    try {
      const response = await teacherDashboardAPI.getStudents(
        selectedGrade ?? undefined,
        selectedSection ?? undefined,
        selectedSubject || undefined
      );
      // Map the response to use Growth Metric Score naming
      const mappedStudents = (response.students || []).map((s: any) => ({
        ...s,
        averageGrowthMetricScore: s.averageRitScore,
        maxGrowthMetricScore: s.maxRitScore,
        minGrowthMetricScore: s.minRitScore
      }));
      setStudents(mappedStudents);
    } catch (error) {
      console.error('Error loading students:', error);
      setStudents([]);
    } finally {
      setLoadingStudents(false);
    }
  };

  const loadReports = async () => {
    setLoadingReports(true);
    try {
      const response = await teacherDashboardAPI.getReports({
        gradeId: selectedGrade ?? undefined,
        subjectId: selectedSubject || undefined,
        period: selectedPeriod || undefined,
        year: selectedYear || undefined,
        sectionId: selectedSection ?? undefined
      });
      setReports(response.assessments || []);
    } catch (error) {
      console.error('Error loading reports:', error);
      setReports([]);
    } finally {
      setLoadingReports(false);
    }
  };

  const loadComparisons = async () => {
    try {
      const response = await teacherDashboardAPI.getComparisons({
        gradeId: selectedGrade ?? undefined,
        subjectId: selectedSubject || undefined,
        sectionId: selectedSection ?? undefined
      });
      // Map comparison data to use Growth Metric naming
      const mappedComparisons = (response.comparisons || []).map((c: any) => ({
        ...c,
        averageGrowthMetric: c.averageRit,
        maxGrowthMetric: c.maxRit,
        minGrowthMetric: c.minRit
      }));
      setComparisonData(mappedComparisons);
    } catch (error) {
      console.error('Error loading comparisons:', error);
      setComparisonData([]);
    }
  };

  useEffect(() => {
    loadReports();
  }, [selectedSubject, selectedPeriod, selectedYear]);

  // Load reports for selected students
  useEffect(() => {
    if (selectedStudents.length > 0) {
      loadStudentReports();
    } else {
      setStudentReports({});
    }
  }, [selectedStudents, selectedGrade, selectedSubject]);

  // ---------------------------------------------------------------------------
  // Dashboard computations (used for design-integrated "My Dashboard" blocks)
  // ---------------------------------------------------------------------------
  const dashboardTakeaway = useMemo(() => {
    if (!students.length) return '';
    const scoreRows = students
      .map((s) => (s.averageGrowthMetricScore != null ? { id: s.id, score: Number(s.averageGrowthMetricScore) } : null))
      .filter(Boolean) as Array<{ id: number; score: number }>;
    const beginningCount = scoreRows.filter((r) => getScoreInterpretation(r.score).label === 'Beginning').length;
    const profPlusCount = scoreRows.filter((r) => getScoreInterpretation(r.score).isProficientOrAbove).length;
    const pct = scoreRows.length ? Math.round((profPlusCount / scoreRows.length) * 100) : 0;
    return `This week's snapshot: ${beginningCount} student${beginningCount === 1 ? '' : 's'} in Beginning band · ${pct}% Proficient+ across your current filters.`;
  }, [students]);

  const avgYoYGrowth = useMemo(() => {
    // Compute average per-student BOY→EOY growth for latest available year, from reports.
    if (!reports?.length) return null;
    const byStudent = new Map<number, Array<{ year: number; period: string; score: number }>>();
    for (const r of reports) {
      const sid = r?.student?.id;
      const year = Number(r?.year);
      const period = String(r?.assessmentPeriod || r?.assessment_period || '').toUpperCase();
      const score = r?.ritScore != null ? Number(r.ritScore) : r?.rit_score != null ? Number(r.rit_score) : null;
      if (!sid || !year || !period || score == null || Number.isNaN(score)) continue;
      if (period !== 'BOY' && period !== 'EOY') continue;
      const list = byStudent.get(sid) ?? [];
      list.push({ year, period, score });
      byStudent.set(sid, list);
    }
    const growths: number[] = [];
    for (const list of byStudent.values()) {
      const years = [...new Set(list.map((x) => x.year))];
      const latestYear = years.length ? Math.max(...years) : null;
      if (!latestYear) continue;
      const boy = list.filter((x) => x.year === latestYear && x.period === 'BOY').sort((a, b) => b.score - a.score)[0]?.score;
      const eoy = list.filter((x) => x.year === latestYear && x.period === 'EOY').sort((a, b) => b.score - a.score)[0]?.score;
      if (boy == null || eoy == null) continue;
      growths.push(eoy - boy);
    }
    if (!growths.length) return null;
    const avg = growths.reduce((a, v) => a + v, 0) / growths.length;
    return Math.round(avg);
  }, [reports]);

  const bandKpis = useMemo(() => {
    const scoreRows = students
      .map((s) => (s.averageGrowthMetricScore != null ? { student: s, score: Number(s.averageGrowthMetricScore) } : null))
      .filter(Boolean) as Array<{ student: Student; score: number }>;
    let beginning = 0;
    let advanced = 0;
    let proficientPlus = 0;
    for (const r of scoreRows) {
      const interp = getScoreInterpretation(r.score);
      if (interp.label === 'Beginning') beginning++;
      if (interp.label === 'Advanced') advanced++;
      if (interp.isProficientOrAbove) proficientPlus++;
    }
    const profPlusPct = scoreRows.length ? Math.round((proficientPlus / scoreRows.length) * 100) : 0;
    return { beginning, advanced, profPlusPct, withScores: scoreRows.length };
  }, [students]);

  const bandShift = useMemo(() => {
    if (!reports?.length) return null;

    type CohortKey = `${'BOY' | 'EOY'}-${number}`;
    type Cohort = {
      period: 'BOY' | 'EOY';
      year: number;
      sum: number;
      count: number;
      bandCounts: Record<(typeof BAND_LABELS)[number], number>;
    };

    const cohorts = new Map<CohortKey, Cohort>();

    for (const r of reports as any[]) {
      const rawPeriod = String(r.assessmentPeriod || r.assessment_period || '').toUpperCase();
      if (rawPeriod !== 'BOY' && rawPeriod !== 'EOY') continue;
      const period = rawPeriod as 'BOY' | 'EOY';
      const year = Number(r.year);
      if (!year || Number.isNaN(year)) continue;
      const scoreRaw = r.ritScore ?? r.rit_score;
      const score = scoreRaw != null ? Number(scoreRaw) : null;
      if (score == null || Number.isNaN(score)) continue;

      const key = `${period}-${year}` as CohortKey;
      let cohort = cohorts.get(key);
      if (!cohort) {
        const bandCounts: Record<(typeof BAND_LABELS)[number], number> = {
          Beginning: 0,
          Developing: 0,
          Approaching: 0,
          Proficient: 0,
          Advanced: 0
        };
        cohort = { period, year, sum: 0, count: 0, bandCounts };
        cohorts.set(key, cohort);
      }
      cohort.sum += score;
      cohort.count += 1;
      const band = getScoreInterpretation(score).label as (typeof BAND_LABELS)[number];
      cohort.bandCounts[band] += 1;
    }

    const boyCohorts = Array.from(cohorts.values()).filter(c => c.period === 'BOY');
    const eoyCohorts = Array.from(cohorts.values()).filter(c => c.period === 'EOY');
    if (!boyCohorts.length || !eoyCohorts.length) return null;

    const latestBoy = boyCohorts.reduce((a, b) => (b.year > a.year ? b : a));
    const latestEoy = eoyCohorts.reduce((a, b) => (b.year > a.year ? b : a));

    const buildBandsPct = (c: Cohort) => {
      const total = Math.max(1, c.count);
      return BAND_LABELS.map(label =>
        Math.round(((c.bandCounts[label] || 0) / total) * 100)
      );
    };

    const boyBands = buildBandsPct(latestBoy);
    const eoyBands = buildBandsPct(latestEoy);

    const avgFromBands = (bands: number[]) => {
      // approximate avg using midpoints of bands 100–150, 151–200, 201–250, 251–300, 301–350
      const mids = [125, 175, 228, 278, 325];
      const totalPct = bands.reduce((a, v) => a + v, 0) || 1;
      const weighted =
        bands.reduce((acc, v, i) => acc + v * mids[i], 0) / totalPct;
      return Math.round(weighted);
    };

    return {
      boy: {
        label: `BOY ${latestBoy.year}`,
        avg: avgFromBands(boyBands),
        bands: boyBands
      },
      eoy: {
        label: `EOY ${latestEoy.year}`,
        avg: avgFromBands(eoyBands),
        bands: eoyBands
      }
    };
  }, [reports]);

  const bandShiftSeries = useMemo(() => {
    if (!reports?.length) return null;

    type Label = string;
    type SectionName = string;

    const sectionSet = new Set<SectionName>();
    const labelMap = new Map<
      Label,
      { label: Label; year: number; periodOrder: number; values: Map<SectionName, { sum: number; count: number }> }
    >();

    const periodToOrder = (p: string) => (p === 'BOY' ? 1 : p === 'EOY' ? 2 : 99);

    for (const r of reports as any[]) {
      const rawPeriod = String(r.assessmentPeriod || r.assessment_period || '').toUpperCase();
      if (rawPeriod !== 'BOY' && rawPeriod !== 'EOY') continue;
      const year = Number(r.year);
      if (!year || Number.isNaN(year)) continue;
      const scoreRaw = r.ritScore ?? r.rit_score;
      const score = scoreRaw != null ? Number(scoreRaw) : null;
      if (score == null || Number.isNaN(score)) continue;

      const sectionName: SectionName =
        r.gradeSection?.name ||
        (r.grade?.name ? `${r.grade.name} – No section` : 'No section');

      const label = `${rawPeriod} ${year}`;
      const periodOrder = periodToOrder(rawPeriod);

      let entry = labelMap.get(label);
      if (!entry) {
        entry = {
          label,
          year,
          periodOrder,
          values: new Map()
        };
        labelMap.set(label, entry);
      }

      const current = entry.values.get(sectionName) || { sum: 0, count: 0 };
      current.sum += score;
      current.count += 1;
      entry.values.set(sectionName, current);
      sectionSet.add(sectionName);
    }

    if (!labelMap.size || !sectionSet.size) return null;

    const labelsSorted = Array.from(labelMap.values())
      .sort((a, b) => (a.year - b.year) || (a.periodOrder - b.periodOrder));

    const sections = Array.from(sectionSet).sort();
    const data = labelsSorted.map(entry => {
      const row: any = { name: entry.label };
      sections.forEach(sectionName => {
        const v = entry.values.get(sectionName);
        if (v && v.count > 0) {
          row[sectionName] = Math.round(v.sum / v.count);
        } else {
          row[sectionName] = null;
        }
      });
      return row;
    });

    return { sections, data };
  }, [reports]);

  const sectionPerformanceSummary = useMemo(() => {
    type SectionAccum = {
      sectionName: string;
      students: number;
      scoreSum: number;
      scoreCount: number;
      beginningCount: number;
      profPlusCount: number;
      boySum: number;
      boyCount: number;
      eoySum: number;
      eoyCount: number;
    };

    const bySection = new Map<string, SectionAccum>();

    const sectionKeyFromStudent = (s: any) =>
      (s.gradeSectionName as string) ||
      (s.grade?.name ? `${s.grade.name} – No section` : 'No section');

    // From students: counts, avg score, band buckets
    for (const s of students as any[]) {
      const key = sectionKeyFromStudent(s);
      const rec: SectionAccum =
        bySection.get(key) ??
        {
          sectionName: key,
          students: 0,
          scoreSum: 0,
          scoreCount: 0,
          beginningCount: 0,
          profPlusCount: 0,
          boySum: 0,
          boyCount: 0,
          eoySum: 0,
          eoyCount: 0
        };
      rec.students += 1;
      const scoreRaw = s.averageGrowthMetricScore;
      const score = scoreRaw != null ? Number(scoreRaw) : null;
      if (score != null && !Number.isNaN(score)) {
        rec.scoreSum += score;
        rec.scoreCount += 1;
        const interp = getScoreInterpretation(score);
        if (interp.label === 'Beginning') rec.beginningCount += 1;
        if (interp.isProficientOrAbove) rec.profPlusCount += 1;
      }
      bySection.set(key, rec);
    }

    // From reports: BOY / EOY averages per section
    for (const r of reports as any[]) {
      const secName =
        r.gradeSection?.name ||
        (r.grade?.name ? `${r.grade.name} – No section` : 'No section');
      const key = secName;
      if (!bySection.has(key)) {
        bySection.set(key, {
          sectionName: key,
          students: 0,
          scoreSum: 0,
          scoreCount: 0,
          beginningCount: 0,
          profPlusCount: 0,
          boySum: 0,
          boyCount: 0,
          eoySum: 0,
          eoyCount: 0
        });
      }
      const rec = bySection.get(key)!;
      const period = String(r.assessmentPeriod || r.assessment_period || '').toUpperCase();
      const scoreRaw = r.ritScore ?? r.rit_score;
      const score = scoreRaw != null ? Number(scoreRaw) : null;
      if (!score || Number.isNaN(score)) continue;
      if (period === 'BOY') {
        rec.boySum += score;
        rec.boyCount += 1;
      } else if (period === 'EOY') {
        rec.eoySum += score;
        rec.eoyCount += 1;
      }
      bySection.set(key, rec);
    }

    const rows = Array.from(bySection.values())
      .filter(r => r.students > 0 || (r.boyCount > 0 || r.eoyCount > 0))
      .map(r => {
        const avgScore = r.scoreCount ? Math.round(r.scoreSum / r.scoreCount) : null;
        const profPlusPct =
          r.scoreCount && r.profPlusCount >= 0
            ? Math.round((r.profPlusCount / r.scoreCount) * 100)
            : null;
        const boyAvg = r.boyCount ? Math.round(r.boySum / r.boyCount) : null;
        const eoyAvg = r.eoyCount ? Math.round(r.eoySum / r.eoyCount) : null;
        const growth =
          boyAvg != null && eoyAvg != null ? Math.round(eoyAvg - boyAvg) : null;

        let action: 'Maintain' | 'Monitor' | 'Priority' | 'Urgent' = 'Monitor';
        if (profPlusPct != null) {
          if (profPlusPct >= 60 && (growth ?? 0) >= 10) action = 'Maintain';
          else if (profPlusPct < 30) action = 'Urgent';
          else if (profPlusPct < 45) action = 'Priority';
        }

        return {
          sectionName: r.sectionName,
          students: r.students,
          avgScore,
          boyAvg,
          eoyAvg,
          growth,
          beginning: r.beginningCount,
          profPlusPct,
          action
        };
      })
      .sort((a, b) => a.sectionName.localeCompare(b.sectionName));

    if (!rows.length) return { rows: [], summary: null as any };

    const summary = rows.reduce(
      (acc, r) => {
        acc.students += r.students;
        if (r.avgScore != null) {
          acc.scoreSum += r.avgScore;
          acc.scoreCount += 1;
        }
        acc.beginning += r.beginning;
        if (r.profPlusPct != null) {
          acc.profPlusPctSum += r.profPlusPct;
          acc.profPlusPctCount += 1;
        }
        if (r.boyAvg != null) {
          acc.boySum += r.boyAvg;
          acc.boyCount += 1;
        }
        if (r.eoyAvg != null) {
          acc.eoySum += r.eoyAvg;
          acc.eoyCount += 1;
        }
        return acc;
      },
      {
        students: 0,
        scoreSum: 0,
        scoreCount: 0,
        beginning: 0,
        profPlusPctSum: 0,
        profPlusPctCount: 0,
        boySum: 0,
        boyCount: 0,
        eoySum: 0,
        eoyCount: 0
      }
    );

    const allAvgScore = summary.scoreCount
      ? Math.round(summary.scoreSum / summary.scoreCount)
      : null;
    const allProfPlusPct = summary.profPlusPctCount
      ? Math.round(summary.profPlusPctSum / summary.profPlusPctCount)
      : null;
    const allBoyAvg = summary.boyCount ? Math.round(summary.boySum / summary.boyCount) : null;
    const allEoyAvg = summary.eoyCount ? Math.round(summary.eoySum / summary.eoyCount) : null;
    const allGrowth =
      allBoyAvg != null && allEoyAvg != null ? Math.round(allEoyAvg - allBoyAvg) : null;

    const summaryRow = {
      sectionName: 'All Sections',
      students: summary.students,
      avgScore: allAvgScore,
      boyAvg: allBoyAvg,
      eoyAvg: allEoyAvg,
      growth: allGrowth,
      beginning: summary.beginning,
      profPlusPct: allProfPlusPct,
      action: null as string | null
    };

    return { rows, summary: summaryRow };
  }, [students, reports]);

  const topAndBottomStudents = useMemo(() => {
    const withScores = students
      .map(s => ({
        ...s,
        score: s.averageGrowthMetricScore != null ? Number(s.averageGrowthMetricScore) : null
      }))
      .filter(s => s.score != null && !Number.isNaN(s.score)) as Array<Student & { score: number }>;

    if (!withScores.length) return { top: [] as Array<Student & { score: number }>, bottom: [] as Array<Student & { score: number }> };

    const sorted = [...withScores].sort((a, b) => b.score - a.score);
    const top = sorted.slice(0, 3);
    let bottomSource = sorted.slice(-3);
    // Avoid duplicating students if there are fewer than 6 with scores
    const topIds = new Set(top.map(s => s.id));
    bottomSource = bottomSource.filter(s => !topIds.has(s.id));
    const bottom = bottomSource.reverse();
    return { top, bottom };
  }, [students]);

  const growthOverTime = useMemo(() => {
    // Aggregate average RIT by period/year, for current filters.
    if (!reports?.length) return [];
    const map = new Map<string, { key: string; year: number; period: string; n: number; sum: number }>();
    for (const r of reports) {
      const year = Number(r?.year);
      const period = String(r?.assessmentPeriod || r?.assessment_period || '').toUpperCase();
      const score = r?.ritScore != null ? Number(r.ritScore) : r?.rit_score != null ? Number(r.rit_score) : null;
      if (!year || !period || score == null || Number.isNaN(score)) continue;
      const key = `${year}-${period}`;
      const rec = map.get(key) ?? { key, year, period, n: 0, sum: 0 };
      rec.n += 1;
      rec.sum += score;
      map.set(key, rec);
    }
    const orderPeriod = (p: string) => (p === 'BOY' ? 1 : p === 'EOY' ? 2 : 99);
    return [...map.values()]
      .sort((a, b) => (a.year - b.year) || (orderPeriod(a.period) - orderPeriod(b.period)))
      .map((r) => ({
        name: `${r.period} ${r.year}`,
        avg: Math.round(r.sum / Math.max(1, r.n)),
      }));
  }, [reports]);

  const bandDistributionByGrade = useMemo(() => {
    // Stacked bar: each grade (or "All") with band counts from student average score.
    if (!students.length) return [];
    const byGrade = new Map<string, Record<string, number>>();
    for (const s of students) {
      const g = s.grade?.name || 'Unknown';
      const score = s.averageGrowthMetricScore != null ? Number(s.averageGrowthMetricScore) : null;
      if (score == null || Number.isNaN(score)) continue;
      const band = getScoreInterpretation(score).label;
      const row = byGrade.get(g) ?? { Beginning: 0, Developing: 0, Approaching: 0, Proficient: 0, Advanced: 0 };
      row[band] = (row[band] || 0) + 1;
      byGrade.set(g, row);
    }
    return [...byGrade.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([gradeName, counts]) => ({ gradeName, ...counts }));
  }, [students]);

  const loadStudentReports = async () => {
    const reportsMap: Record<number, any[]> = {};
    
    for (const studentId of selectedStudents) {
      try {
        const response = await teacherDashboardAPI.getReports({
          gradeId: selectedGrade ?? undefined,
          subjectId: selectedSubject || undefined,
          sectionId: selectedSection ?? undefined
        });
        // Filter reports for this specific student
        const studentReports = (response.assessments || []).filter(
          (r: any) => r.student?.id === studentId
        );
        reportsMap[studentId] = studentReports;
      } catch (error) {
        console.error(`Error loading reports for student ${studentId}:`, error);
        reportsMap[studentId] = [];
      }
    }
    
    setStudentReports(reportsMap);
  };

  const toggleStudentSelection = (studentId: number) => {
    setSelectedStudents(prev => 
      prev.includes(studentId) 
        ? prev.filter(id => id !== studentId)
        : [...prev, studentId]
    );
  };

  const clearSelection = () => {
    setSelectedStudents([]);
    setStudentReports({});
  };

  // Prepare chart data for comparison
  const getComparisonChartData = () => {
    if (selectedStudents.length === 0 || !selectedSubject) return [];

    const selectedComparisons = comparisonData.filter(c => 
      selectedStudents.includes(c.student.id) && c.subject.id === selectedSubject
    );

    return selectedComparisons.map(c => ({
      name: `${c.student.firstName} ${c.student.lastName}`,
      averageRit: Math.round(c.averageGrowthMetric),
      maxRit: c.maxGrowthMetric,
      minRit: c.minGrowthMetric,
      assessmentCount: c.assessmentCount
    }));
  };

  // Prepare performance over time data
  const getPerformanceOverTimeData = () => {
    if (selectedStudents.length === 0) return [];

    const dataMap: Record<string, Record<number, number[]>> = {};

    selectedStudents.forEach(studentId => {
      const reports = studentReports[studentId] || [];
      reports.forEach((report: any) => {
        const dateKey = report.dateTaken ? new Date(report.dateTaken).toLocaleDateString('en-US', { 
          month: 'short', 
          day: 'numeric' 
        }) : 'Unknown';
        
        if (!dataMap[dateKey]) {
          dataMap[dateKey] = {};
        }
        if (!dataMap[dateKey][studentId]) {
          dataMap[dateKey][studentId] = [];
        }
        if (report.ritScore) {
          dataMap[dateKey][studentId].push(report.ritScore);
        }
      });
    });

    return Object.keys(dataMap).sort().map(date => {
      const entry: any = { date };
      selectedStudents.forEach(studentId => {
        const student = students.find(s => s.id === studentId);
        const scores = dataMap[date][studentId] || [];
        const avgScore = scores.length > 0 
          ? scores.reduce((a, b) => a + b, 0) / scores.length 
          : null;
        entry[`student_${studentId}`] = avgScore ? Math.round(avgScore) : null;
        entry[`name_${studentId}`] = student ? `${student.firstName} ${student.lastName}` : '';
      });
      return entry;
    });
  };

  // Filter students based on search term
  const filteredStudents = students.filter(student => {
    const fullName = `${student.firstName} ${student.lastName}`.toLowerCase();
    const username = student.username.toLowerCase();
    const search = searchTerm.toLowerCase();
    return fullName.includes(search) || username.includes(search);
  });

  // Paginate filtered students
  const totalPages = Math.ceil(filteredStudents.length / studentsPerPage);
  const startIndex = (currentPage - 1) * studentsPerPage;
  const endIndex = startIndex + studentsPerPage;
  const paginatedStudents = filteredStudents.slice(startIndex, endIndex);

  // Reset to page 1 when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedGrade]);

  // Paginate reports
  const reportsTotalPages = Math.ceil(reports.length / reportsPerPage);
  const reportsStartIndex = (reportsCurrentPage - 1) * reportsPerPage;
  const reportsEndIndex = reportsStartIndex + reportsPerPage;
  const paginatedReports = reports.slice(reportsStartIndex, reportsEndIndex);

  // Reset reports page when filters change
  useEffect(() => {
    setReportsCurrentPage(1);
  }, [selectedSubject, selectedPeriod, selectedYear, selectedGrade]);

  const handleReportsPageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= reportsTotalPages) {
      setReportsCurrentPage(newPage);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const loadDetailedReport = async () => {
    if (!selectedAssessment || !selectedStudentForReport) return;
    setLoadingDetailedReport(true);
    try {
      const data = await teacherDashboardAPI.getDetailedReport(selectedAssessment, selectedStudentForReport);
      setDetailedReport(data);
      setDetailedReportTab('overview');
    } catch (error) {
      console.error('Error loading detailed report:', error);
      setDetailedReport(null);
    } finally {
      setLoadingDetailedReport(false);
    }
  };

  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="fixed top-0 left-0 right-0 z-50">
          <Navigation />
        </div>
        <div className="flex items-center justify-center h-screen">
          <div className="flex flex-col items-center space-y-4">
            <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-600 border-t-transparent"></div>
            <p className="text-gray-600">Loading dashboard...</p>
          </div>
        </div>
      </div>
    );
  }

  const stats = dashboardData?.statistics || {};
  const assignedGrades = dashboardData?.assigned_grades || [];
  // gradeStats kept for potential future use in other views

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      {/* Fixed Navigation */}
      <div className="fixed top-0 left-0 right-0 z-50">
        <Navigation />
      </div>
      
      <div className="flex pt-16">
        {/* Sidebar */}
        <TeacherSidebar
          activeView={activeView}
          onViewChange={handleViewChange}
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
        />
        
        {/* Main Content Area */}
        <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'} overflow-y-auto h-[calc(100vh-4rem)]`}>
          <div className="p-6">
        {/* Header with Assigned Grades on the right */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
              <User className="h-8 w-8 text-blue-600" />
              Teacher Analytical Dashboard
            </h1>
            <p className="mt-2 text-gray-600">
              {user?.firstName} {user?.lastName} - Comprehensive analytics for your assigned grades
            </p>
          </div>
          {assignedGrades.length > 0 && (
            <div className="flex items-center gap-3 shrink-0 flex-wrap">
              <div className="flex items-center gap-2">
                <label htmlFor="assigned-grades-select" className="text-sm font-semibold text-gray-700 whitespace-nowrap">
                  Grade
                </label>
                <select
                  id="assigned-grades-select"
                  value={selectedGrade ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedGrade(val ? parseInt(val, 10) : null);
                    setSelectedSection(null);
                    setSelectedStudents([]);
                    setActiveView('overview');
                  }}
                  className="px-4 py-2.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 min-w-[140px]"
                >
                  <option value="">All Grades</option>
                  {assignedGrades.map((grade: any) => (
                    <option key={grade.id} value={grade.id}>
                      {grade.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2 min-w-[200px]">
                <div className="w-full">
                  <MultiSelectDropdown
                    label="Section"
                    options={sections}
                    selectedIds={competencyCompareSections}
                    onChange={(ids) => {
                      const limited = ids.slice(0, 2);
                      setCompetencyCompareSections(limited);
                      setSelectedSection(limited.length ? limited[0] : null);
                      setSelectedStudents([]);
                      setActiveView('overview');
                    }}
                    placeholder="All Sections"
                    getLabel={(o: any) => o.display_name || o.name || `Section ${o.id}`}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="header-subject-select" className="text-sm font-semibold text-gray-700 whitespace-nowrap">
                  Subject
                </label>
                <select
                  id="header-subject-select"
                  value={selectedSubject || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedSubject(val ? parseInt(val, 10) : null);
                    setActiveView('overview');
                  }}
                  className="px-4 py-2.5 border border-gray-300 rounded-lg text-sm font-medium text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 min-w-[160px]"
                >
                  <option value="">All Subjects</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      
        {activeView === 'overview' && (
          <>
        {/* Snapshot banner */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 mb-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 font-semibold">
              ◈
            </div>
            <div className="text-sm text-gray-900">
              <span className="font-semibold">This week’s snapshot:</span>{' '}
              <span className="text-gray-600">{dashboardTakeaway || 'Insights will appear as students complete assessments.'}</span>
            </div>
          </div>
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="text-2xl font-semibold text-gray-900">{students.length}</div>
            <div className="text-xs text-gray-500 mt-1">Total Students</div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="text-2xl font-semibold text-blue-600">{stats.average_rit_score ? Math.round(stats.average_rit_score) : '—'}</div>
            <div className="text-xs text-gray-500 mt-1">Average Score</div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="text-2xl font-semibold text-green-600">{avgYoYGrowth != null ? `${avgYoYGrowth >= 0 ? '+' : ''}${avgYoYGrowth}` : '—'}</div>
            <div className="text-xs text-gray-500 mt-1">Avg BOY→EOY Growth</div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="text-2xl font-semibold text-rose-500">{bandKpis.beginning}</div>
            <div className="text-xs text-gray-500 mt-1">Beginning Band</div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="text-2xl font-semibold text-purple-600">{bandKpis.advanced}</div>
            <div className="text-xs text-gray-500 mt-1">Advanced Students</div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="text-2xl font-semibold text-amber-600">{bandKpis.withScores ? `${bandKpis.profPlusPct}%` : '—'}</div>
            <div className="text-xs text-gray-500 mt-1">Proficient+</div>
          </div>
        </div>

        {/* Row: Growth over time + Band distribution */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="text-sm font-semibold text-gray-900 mb-1">Class Growth Over Time</div>
            <div className="text-xs text-gray-500 mb-3">Average Growth Metric score across assessment periods</div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={growthOverTime}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{ fill: '#6b7280', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', color: '#111827' }} />
                  <Line type="monotone" dataKey="avg" stroke="#2563eb" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="text-sm font-semibold text-gray-900 mb-3">Band Distribution by Grade</div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bandDistributionByGrade}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="gradeName" tick={{ fill: '#6b7280', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', color: '#111827' }} />
                  <Legend wrapperStyle={{ color: '#374151', fontSize: 11 }} />
                  {BAND_LABELS.map((b) => (
                    <Bar key={b} dataKey={b} stackId="bands" fill={BAND_COLORS[b]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Band Distribution by Section - full width */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm mb-6">
          <div className="text-sm font-semibold text-gray-900 mb-3">Band Distribution by Section</div>
          <div className="text-xs text-gray-500 mb-2">Student bands within each section (filtered by selected grade)</div>
          <div className="h-56">
            {bandDistributionBySection.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-gray-500">No section data for current filters.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bandDistributionBySection} layout="vertical" margin={{ left: 4, right: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis type="number" tick={{ fill: '#6b7280', fontSize: 11 }} />
                  <YAxis type="category" dataKey="sectionName" width={80} tick={{ fill: '#6b7280', fontSize: 10 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', color: '#111827' }} />
                  <Legend wrapperStyle={{ color: '#374151', fontSize: 11 }} />
                  {BAND_LABELS.map((b) => (
                    <Bar key={b} dataKey={b} stackId="sectionBands" fill={BAND_COLORS[b]} name={b} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Row: Teacher-level DOK + Band-wise question correctness */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <p className="text-sm font-semibold text-gray-900 mb-3">DOK level report</p>
            {dokOverviewLoading ? (
              <p className="text-sm text-gray-500 py-8 text-center">Loading DOK data…</p>
            ) : dokOverview && dokOverview.dokLevels?.length ? (
              <div className="space-y-4">
                {dokOverview.dokLevels.map((d) => {
                  const labels: Record<number, string> = {
                    1: 'DOK 1 — Recall',
                    2: 'DOK 2 — Skill/Concept',
                    3: 'DOK 3 — Strategic Thinking',
                    4: 'DOK 4 — Extended Thinking',
                  };
                  const label = labels[d.dokLevel] || `DOK ${d.dokLevel}`;
                  const pct = d.pct;
                  const color =
                    pct >= 70 ? '#4fc3f7' : pct >= 50 ? '#f06292' : '#ffb74d';
                  return (
                    <div key={d.dokLevel} className="flex items-center gap-3">
                      <div className="w-40 flex-shrink-0 text-xs text-gray-700">
                        {label}
                      </div>
                      <div className="flex-1 flex items-center gap-2">
                        <div className="flex-1 h-4 rounded overflow-hidden bg-gray-100">
                          <div
                            className="h-full rounded transition-all min-w-[2px]"
                            style={{ width: `${Math.min(100, pct)}%`, backgroundColor: color }}
                          />
                        </div>
                        <span
                          className="text-sm font-medium w-10 text-right"
                          style={{ color }}
                        >
                          {pct}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-500 py-8 text-center">
                No DOK data for the selected filters.
              </p>
            )}
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <p className="text-sm font-semibold text-gray-900 mb-1">
              Band-wise question correctness
            </p>
            <p className="text-xs text-gray-500 mb-3">
              % of questions answered correctly by difficulty (Growth Metric Score) band.
            </p>
            {bandCorrectnessLoading ? (
              <p className="text-sm text-gray-500 py-8 text-center">
                Loading band correctness data…
              </p>
            ) : bandCorrectness?.bands?.length ? (
              <div className="space-y-3">
                {bandCorrectness.bands.map((b) => {
                  const bandLabel = b.band;
                  const pct = b.pct;
                  const bandColor =
                    bandLabel === '100-150'
                      ? '#4fc3f7'
                      : bandLabel === '151-200'
                      ? '#81c784'
                      : bandLabel === '201-250'
                      ? '#ffb74d'
                      : bandLabel === '251-300'
                      ? '#f06292'
                      : '#ab47bc';
                  return (
                    <div key={bandLabel} className="flex items-center gap-3">
                      <span className="w-24 flex-shrink-0 text-sm text-gray-700">
                        {bandLabel}
                      </span>
                      <div className="flex-1 h-4 rounded overflow-hidden bg-gray-100">
                        <div
                          className="h-full rounded transition-all min-w-[2px]"
                          style={{ width: `${Math.min(100, pct)}%`, backgroundColor: bandColor }}
                        />
                      </div>
                      <span
                        className="text-sm font-medium w-10 text-right"
                        style={{ color: bandColor }}
                      >
                        {pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-500 py-8 text-center">
                No band correctness data for the selected filters.
              </p>
            )}
          </div>
        </div>

        {/* Row: Lexile distribution + Competency bar chart by framework */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <p className="text-sm font-semibold text-gray-900 mb-1">
              Lexile distribution
            </p>
            <p className="text-xs text-gray-500 mb-3">
              English only · Most meaningful when one grade is selected.
            </p>
            {lexileOverviewLoading ? (
              <p className="text-sm text-gray-500 py-8 text-center">
                Loading Lexile data…
              </p>
            ) : !lexileOverview?.lexile ? (
              <p className="text-sm text-gray-500 py-8 text-center">
                No Lexile data for the selected filters.
              </p>
            ) : (
              (() => {
                const L = lexileOverview.lexile;
                const benchStr =
                  lexileOverview.benchmarkMin != null &&
                  lexileOverview.benchmarkMax != null
                    ? `${lexileOverview.benchmarkMin}–${lexileOverview.benchmarkMax}L`
                    : null;
                const medianAtBench =
                  benchStr && L.median != null
                    ? L.median >= (lexileOverview.benchmarkMin ?? 0) &&
                      L.median <= (lexileOverview.benchmarkMax ?? 9999)
                    : null;
                const p25AtBench =
                  benchStr && L.p25 != null
                    ? L.p25 >= (lexileOverview.benchmarkMin ?? 0) &&
                      L.p25 <= (lexileOverview.benchmarkMax ?? 9999)
                    : null;
                const p75AtBench =
                  benchStr && L.p75 != null
                    ? L.p75 >= (lexileOverview.benchmarkMin ?? 0) &&
                      L.p75 <= (lexileOverview.benchmarkMax ?? 9999)
                    : null;
                return (
                  <div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="rounded-lg border border-gray-200 bg-sky-50/50 p-4">
                        <p className="text-2xl font-bold text-sky-700">
                          {L.median}L
                        </p>
                        <p className="text-sm text-gray-600">Median Lexile</p>
                        <p className="text-xs text-gray-500 mt-1">
                          {benchStr
                            ? medianAtBench
                              ? `Benchmark: ${benchStr}`
                              : `Below benchmark (${benchStr})`
                            : `n=${L.n}`}
                        </p>
                      </div>
                      <div className="rounded-lg border border-gray-200 bg-amber-50/50 p-4">
                        <p className="text-2xl font-bold text-amber-700">
                          {L.p25}L
                        </p>
                        <p className="text-sm text-gray-600">25th percentile</p>
                        <p className="text-xs text-gray-500 mt-1">
                          {p25AtBench === false
                            ? 'Below benchmark'
                            : p25AtBench === true
                            ? 'At/above benchmark'
                            : ''}
                        </p>
                      </div>
                      <div className="rounded-lg border border-gray-200 bg-emerald-50/50 p-4">
                        <p className="text-2xl font-bold text-emerald-700">
                          {L.p75}L
                        </p>
                        <p className="text-sm text-gray-600">75th percentile</p>
                        <p className="text-xs text-gray-500 mt-1">
                          {p75AtBench === false
                            ? 'Below benchmark'
                            : p75AtBench === true
                            ? 'At/above benchmark'
                            : ''}
                        </p>
                      </div>
                    </div>
                    {L.atBenchmarkPct != null && (
                      <p className="text-sm text-gray-600 mt-2">
                        At benchmark:{' '}
                        <strong>{L.atBenchmarkPct}% of students</strong>
                      </p>
                    )}
                  </div>
                );
              })()
            )}
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between gap-4 mb-3">
              <p className="text-sm font-semibold text-gray-900">
                Competency bar chart by framework
              </p>
              <div className="flex items-center gap-2">
                <label htmlFor="teacher-framework-select" className="text-xs text-gray-600">
                  Framework
                </label>
                <select
                  id="teacher-framework-select"
                  value={selectedFrameworkId ?? ''}
                  onChange={(e) =>
                    setSelectedFrameworkId(e.target.value ? Number(e.target.value) : null)
                  }
                  className="rounded-md border border-gray-300 px-2 py-1 text-xs bg-white text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  {allCompetencies
                    .filter((c) => (c.parent_id ?? 0) === 0)
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.code || f.name}
                      </option>
                    ))}
                  {allCompetencies.filter((c) => (c.parent_id ?? 0) === 0).length === 0 && (
                    <option value="">No frameworks</option>
                  )}
                </select>
              </div>
            </div>
            {competencyMasteryLoading ? (
              <p className="text-sm text-gray-500 py-8 text-center">
                Loading competency data…
              </p>
            ) : masteryForFramework.length > 0 ? (
              <div className="overflow-x-auto">
                <div className="min-w-[520px] flex flex-col gap-4">
                  {masteryForFramework
                    .sort((a: any, b: any) =>
                      (a.competency_code || '').localeCompare(b.competency_code || '')
                    )
                    .map((c: any) => {
                      const pct = getCompetencyPct(c);
                      const color =
                        pct >= 70 ? '#22c55e' : pct >= 50 ? '#f97316' : '#ef4444';
                      return (
                        <div key={c.competency_id} className="flex items-center gap-3">
                          <div
                            className="w-40 flex-shrink-0 text-xs text-gray-600 truncate"
                            title={c.competency_name}
                          >
                            {c.competency_code || c.competency_name}
                          </div>
                          <div className="flex-1 flex items-center gap-2">
                            <div className="flex-1 h-4 rounded overflow-hidden bg-gray-100">
                              <div
                                className="h-full rounded transition-all min-w-[2px]"
                                style={{
                                  width: `${Math.min(100, pct)}%`,
                                  backgroundColor: color,
                                }}
                              />
                            </div>
                            <span
                              className="text-sm font-medium w-10 text-right"
                              style={{ color }}
                            >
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
                No competency data for the selected filters.
              </p>
            )}
          </div>
        </div>

        {/* Upcoming Assignments + Top & Bottom Performing Students */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="text-sm font-semibold text-gray-900 mb-1 flex items-center gap-2">
              <FileText className="h-4 w-4 text-blue-600" />
              Upcoming Assignments
            </div>
            <div className="text-xs text-gray-500 mb-3">Active assignments by end date (filtered by selected grade)</div>
            <div className="max-h-56 overflow-y-auto">
              {upcomingAssignments.length === 0 ? (
                <p className="text-sm text-gray-500 py-4">No upcoming assignments for the selected filters.</p>
              ) : (
                <ul className="space-y-2">
                  {upcomingAssignments.map((a: any) => (
                    <li key={a.id} className="flex flex-col gap-0.5 py-2 border-b border-gray-100 last:border-0">
                      <span className="font-medium text-gray-900 text-sm">{a.name}</span>
                      <span className="text-xs text-gray-600">{a.subjectName} · {a.gradeName}</span>
                      {a.endDate && (
                        <span className="text-xs text-gray-500">Due: {new Date(a.endDate).toLocaleDateString()}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">Top & Bottom Students (by Avg Growth Metric)</h3>
                <p className="text-xs text-gray-500">
                  Based on current filters: Grade {selectedGrade ? '' : '(All)'} and Section {selectedSection ? '' : '(All)'}.
                </p>
              </div>
            </div>
            {topAndBottomStudents.top.length === 0 ? (
              <p className="text-sm text-gray-500">No students with Growth Metric scores yet for the selected filters.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h4 className="text-xs font-semibold text-green-700 uppercase tracking-wide mb-2">Top 3</h4>
                  <ul className="space-y-2">
                    {topAndBottomStudents.top.map((s, idx) => (
                      <li key={s.id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-green-50 border border-green-100">
                        <div>
                          <p className="text-sm font-semibold text-gray-900">
                            {s.firstName} {s.lastName}
                          </p>
                          <p className="text-xs text-gray-500">
                            {s.grade?.name || 'Grade N/A'}
                            {('gradeSectionName' in s && (s as any).gradeSectionName) ? ` · ${(s as any).gradeSectionName}` : ''}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-green-700">{Math.round(s.score)} pts</p>
                          <p className="text-[11px] text-gray-500">Rank #{idx + 1}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-rose-700 uppercase tracking-wide mb-2">Bottom 3</h4>
                  {topAndBottomStudents.bottom.length === 0 ? (
                    <p className="text-sm text-gray-500">Not enough students to compute bottom 3.</p>
                  ) : (
                    <ul className="space-y-2">
                      {topAndBottomStudents.bottom.map((s, idx) => (
                        <li key={s.id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-rose-50 border border-rose-100">
                          <div>
                            <p className="text-sm font-semibold text-gray-900">
                              {s.firstName} {s.lastName}
                            </p>
                            <p className="text-xs text-gray-500">
                              {s.grade?.name || 'Grade N/A'}
                              {('gradeSectionName' in s && (s as any).gradeSectionName) ? ` · ${(s as any).gradeSectionName}` : ''}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-bold text-rose-700">{Math.round(s.score)} pts</p>
                            <p className="text-[11px] text-gray-500">Rank #{idx + 1}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Section Performance Summary (similar to Class Overview table) */}
        {sectionPerformanceSummary.rows.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-xl p-5 mb-8 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-900">Section Performance Summary</h3>
              <p className="text-xs text-gray-500">
                Aggregated per section for current Grade / Section / Subject filters.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="bg-gray-50">
                    <th className="px-3 py-2 text-left font-semibold text-gray-700">Section</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-700">Students</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-700">Avg Score</th>
                    <th className="px-3 py-2 text-center font-semibold text-gray-700">BOY→EOY</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-700">Growth</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-700">Beginning</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-700">Proficient+</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-700">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {sectionPerformanceSummary.rows.map((row) => (
                    <tr key={row.sectionName}>
                      <td className="px-3 py-2 font-medium text-gray-900">{row.sectionName}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{row.students}</td>
                      <td className="px-3 py-2 text-right font-mono text-gray-900">
                        {row.avgScore != null ? row.avgScore : '—'}
                      </td>
                      <td className="px-3 py-2 text-center text-xs text-gray-600">
                        {row.boyAvg != null && row.eoyAvg != null
                          ? `${row.boyAvg}→${row.eoyAvg}`
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {row.growth != null ? (
                          <span
                            className={
                              row.growth > 0
                                ? 'text-green-600 font-semibold'
                                : row.growth < 0
                                ? 'text-red-600 font-semibold'
                                : 'text-gray-700'
                            }
                          >
                            {row.growth > 0 ? '+' : ''}
                            {row.growth}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-gray-700">
                        {row.beginning}
                      </td>
                      <td className="px-3 py-2 text-right text-gray-700">
                        {row.profPlusPct != null ? `${row.profPlusPct}%` : '—'}
                      </td>
                      <td className="px-3 py-2 text-left">
                        {row.action && (
                          <span
                            className={
                              row.action === 'Maintain'
                                ? 'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-green-50 text-green-700 border border-green-200'
                                : row.action === 'Urgent'
                                ? 'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200'
                                : row.action === 'Priority'
                                ? 'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200'
                                : 'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200'
                            }
                          >
                            {row.action}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {sectionPerformanceSummary.summary && (
                    <tr className="bg-gray-50">
                      <td className="px-3 py-2 font-semibold text-gray-900">
                        {sectionPerformanceSummary.summary.sectionName}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-gray-900">
                        {sectionPerformanceSummary.summary.students}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-gray-900">
                        {sectionPerformanceSummary.summary.avgScore ?? '—'}
                      </td>
                      <td className="px-3 py-2 text-center text-xs text-gray-700">
                        {sectionPerformanceSummary.summary.boyAvg != null &&
                        sectionPerformanceSummary.summary.eoyAvg != null
                          ? `${sectionPerformanceSummary.summary.boyAvg}→${sectionPerformanceSummary.summary.eoyAvg}`
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-gray-900">
                        {sectionPerformanceSummary.summary.growth != null
                          ? `${sectionPerformanceSummary.summary.growth > 0 ? '+' : ''}${
                              sectionPerformanceSummary.summary.growth
                            }`
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-gray-900">
                        {sectionPerformanceSummary.summary.beginning}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-gray-900">
                        {sectionPerformanceSummary.summary.profPlusPct != null
                          ? `${sectionPerformanceSummary.summary.profPlusPct}%`
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-left text-gray-500 text-xs">
                        Overall across all sections
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

     

        {/* Competency Heatmap + BOY→EOY Band Shift row */}
        {competencyHeatmap.columns.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
            {/* Competency Heatmap — % Proficient by Section */}
            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-900">
                  Competency Heatmap — % Proficient by Section
                </h3>
                <p className="text-xs text-gray-500">
                  Based on student competency scores (final score ≥ 70% counted as Proficient).
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="px-3 py-2 text-left font-semibold text-gray-700">
                        Section
                      </th>
                      {competencyHeatmap.columns.map((col) => (
                        <th
                          key={col.id}
                          className="px-3 py-2 text-center font-semibold text-gray-700 whitespace-nowrap"
                        >
                          {col.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from(
                      new Map(
                        competencyHeatmap.rows.map((r: any) => [
                          r.sectionName,
                          r.sectionName as string
                        ])
                      ).values()
                    ).map((sectionName) => (
                      <tr key={sectionName} className="border-t border-gray-100">
                        <td className="px-3 py-2 text-sm font-medium text-gray-900">
                          {sectionName}
                        </td>
                        {competencyHeatmap.columns.map((col) => {
                          const cell = competencyHeatmap.rows.find(
                            (r: any) =>
                              r.sectionName === sectionName &&
                              r.competencyId === col.id
                          );
                          const pct = cell ? Number(cell.proficientPct) : null;
                          let cls =
                            'inline-flex items-center justify-center min-w-[40px] px-1.5 py-0.5 rounded-md';
                          if (pct == null) {
                            cls += ' bg-gray-50 text-gray-400';
                          } else if (pct >= 70) {
                            cls += ' bg-emerald-50 text-emerald-700 font-semibold';
                          } else if (pct >= 55) {
                            cls += ' bg-blue-50 text-blue-700';
                          } else if (pct >= 40) {
                            cls += ' bg-amber-50 text-amber-700';
                          } else {
                            cls += ' bg-rose-50 text-rose-700 font-semibold';
                          }
                          return (
                            <td key={col.id} className="px-3 py-1.5 text-center">
                              {pct == null ? (
                                <span className={cls}>—</span>
                              ) : (
                                <span className={cls}>{pct}%</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                
              </div>
            </div>

            {/* BOY → EOY Band Shift — All Sections */}
            {bandShift && (
              <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-gray-900 mb-2">
                  BOY → EOY Band Shift — All Sections
                </h3>
                <div className="text-xs text-gray-500 mb-3">
                  Comparing most recent BOY and EOY cohorts across all sections for
                  the current filters.
                </div>
                <div className="space-y-3">
                  {[bandShift.boy, bandShift.eoy].map((cohort, idx) => (
                    <div key={idx}>
                      <div className="text-[11px] text-gray-500 mb-1">
                        {cohort.label} · Avg {cohort.avg}
                      </div>
                      <div className="flex h-3 rounded-full overflow-hidden">
                        {cohort.bands.map((v, i) => (
                          <div
                            key={BAND_LABELS[i]}
                            style={{
                              flex: Math.max(v, 0.5),
                              backgroundColor: BAND_COLORS[BAND_LABELS[i]]
                            }}
                            title={`${BAND_LABELS[i]}: ${v}%`}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 text-[11px] text-gray-500">
                  Beginning {bandShift.boy.bands[0]}% → {bandShift.eoy.bands[0]}% · Proficient+
                  {` ${bandShift.boy.bands[3] + bandShift.boy.bands[4]}% → ${
                    bandShift.eoy.bands[3] + bandShift.eoy.bands[4]
                  }%`}
                </div>
                {bandShiftSeries && (
                  <div className="mt-4 h-40">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={bandShiftSeries.data}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'white',
                            border: '1px solid #e5e7eb',
                            fontSize: 11
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        {bandShiftSeries.sections.map((sectionName, idx) => (
                          <Line
                            key={sectionName}
                            type="monotone"
                            dataKey={sectionName}
                            stroke={COLORS[idx % COLORS.length]}
                            strokeWidth={1.5}
                            dot={{ r: 2 }}
                            connectNulls
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

           {/* Subject Snapshot (student band distribution by subject, within current filters) */}
           {(() => {
          // Build per-student, per-subject average scores from reports
          const perStudentSubject = new Map<
            string,
            { subjectId: number; subjectName: string; studentId: number; sum: number; count: number }
          >();
          for (const r of reports) {
            const sid = r?.subject?.id ?? r?.subject_id;
            const sName = r?.subject?.name || r?.subject_name || 'Unknown';
            const studentId = r?.student?.id ?? r?.student_id;
            const scoreRaw = r?.ritScore ?? r?.rit_score;
            const score = scoreRaw != null ? Number(scoreRaw) : null;
            if (!sid || !studentId || score == null || Number.isNaN(score)) continue;
            const key = `${sid}-${studentId}`;
            const rec =
              perStudentSubject.get(key) ?? { subjectId: sid, subjectName: sName, studentId, sum: 0, count: 0 };
            rec.sum += score;
            rec.count += 1;
            perStudentSubject.set(key, rec);
          }

          // Aggregate band counts per subject
          const bySubject = new Map<
            string,
            {
              name: string;
              total: number;
              Beginning: number;
              Developing: number;
              Approaching: number;
              Proficient: number;
              Advanced: number;
            }
          >();

          for (const rec of perStudentSubject.values()) {
            const avg = rec.sum / Math.max(1, rec.count);
            const band = getScoreInterpretation(avg).label;
            const key = String(rec.subjectId);
            const subjectRow =
              bySubject.get(key) ?? {
                name: rec.subjectName,
                total: 0,
                Beginning: 0,
                Developing: 0,
                Approaching: 0,
                Proficient: 0,
                Advanced: 0
              };
            subjectRow.total += 1;
            if (band in subjectRow) {
              // @ts-ignore dynamic key
              subjectRow[band] += 1;
            }
            bySubject.set(key, subjectRow);
          }

          const subjectSummary = [...bySubject.values()].map(row => {
            const total = Math.max(1, row.total);
            const pct = (n: number) => Math.round((n / total) * 100);
            return {
              subjectName: row.name,
              totalStudents: row.total,
              BeginningPct: pct(row.Beginning),
              DevelopingPct: pct(row.Developing),
              ApproachingPct: pct(row.Approaching),
              ProficientPct: pct(row.Proficient),
              AdvancedPct: pct(row.Advanced)
            };
          });

          return (
            <div className="bg-white border border-gray-200 rounded-xl p-5 mb-8 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">Subject Snapshot</h3>
                  <p className="text-xs text-gray-500">
                    Student band distribution by subject for the current Grade / Section / Subject filters.
                  </p>
                </div>
              </div>
              {subjectSummary.length === 0 ? (
                <p className="text-sm text-gray-500">No subject-level student data yet for the selected filters.</p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="lg:col-span-2 h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={subjectSummary}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="subjectName" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} tickFormatter={v => `${v}%`} />
                        <Tooltip
                          formatter={(value: any) => `${value}%`}
                          contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', fontSize: 12 }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="BeginningPct" stackId="bands" fill={BAND_COLORS.Beginning} name="Beginning" />
                        <Bar dataKey="DevelopingPct" stackId="bands" fill={BAND_COLORS.Developing} name="Developing" />
                        <Bar dataKey="ApproachingPct" stackId="bands" fill={BAND_COLORS.Approaching} name="Approaching" />
                        <Bar dataKey="ProficientPct" stackId="bands" fill={BAND_COLORS.Proficient} name="Proficient" />
                        <Bar dataKey="AdvancedPct" stackId="bands" fill={BAND_COLORS.Advanced} name="Advanced" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="lg:col-span-1">
                    <ul className="space-y-2 text-sm text-gray-700">
                      {subjectSummary.map(s => (
                        <li
                          key={s.subjectName}
                          className="flex flex-col px-3 py-2 rounded-lg bg-gray-50 border border-gray-200"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-medium">{s.subjectName}</span>
                            <span className="text-xs text-gray-500">{s.totalStudents} students</span>
                          </div>
                          <div className="flex flex-wrap gap-1 text-[11px] text-gray-600">
                            <span>Beg {s.BeginningPct}%</span>
                            <span>Dev {s.DevelopingPct}%</span>
                            <span>App {s.ApproachingPct}%</span>
                            <span>Prof {s.ProficientPct}%</span>
                            <span>Adv {s.AdvancedPct}%</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Statistics Cards removed per latest requirements */}

        {/* Grade Statistics with Student Count */}
        {/* Grade Performance Overview removed per latest requirements */}

        {/* Overview View */}
          <div className="space-y-6">
            {/* Students List */}
            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Students in Grade</h2>
                  <p className="text-sm text-gray-600 mt-1">
                    Total Students: <span className="font-semibold text-gray-900">{filteredStudents.length}</span>
                    {searchTerm && (
                      <span className="ml-2">
                        (Filtered from {students.length})
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Search students..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              {loadingStudents ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                  <span className="ml-2 text-gray-600">Loading students...</span>
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="text-center py-12">
                  <Users className="h-12 w-12 text-gray-400 mx-auto mb-3" />
                  <p className="text-gray-500">No students found.</p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="text-left py-3 px-4 font-semibold text-gray-700">Student Name</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Assessments</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Avg Growth Metric</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Max Growth Metric</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Min Growth Metric</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {paginatedStudents.map((student) => (
                        <tr key={student.id} className="hover:bg-gray-50 transition-colors">
                          <td className="py-3 px-4 font-medium text-gray-900">
                            {student.firstName} {student.lastName}
                          </td>
                          <td className="py-3 px-4 text-center text-gray-600">
                            {student.assessmentCount}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {student.averageGrowthMetricScore ? (
                              <span className="font-semibold text-gray-900">
                                {Math.round(student.averageGrowthMetricScore)}
                              </span>
                            ) : (
                              <span className="text-gray-400">N/A</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {student.maxGrowthMetricScore ? (
                              <span className="text-green-600 font-medium">{Math.round(student.maxGrowthMetricScore)}</span>
                            ) : (
                              <span className="text-gray-400">N/A</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {student.minGrowthMetricScore ? (
                              <span className="text-red-600 font-medium">{Math.round(student.minGrowthMetricScore)}</span>
                            ) : (
                              <span className="text-gray-400">N/A</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={() => {
                                toggleStudentSelection(student.id);
                                setActiveView('comparison');
                              }}
                              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                                selectedStudents.includes(student.id)
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                              }`}
                            >
                              {selectedStudents.includes(student.id) ? 'Selected' : 'Select'}
                            </button>
                          </td>
                        </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Controls */}
                  {totalPages > 1 && (
                    <div className="mt-6 flex items-center justify-between border-t border-gray-200 pt-4">
                      <div className="text-sm text-gray-700">
                        Showing <span className="font-medium">{startIndex + 1}</span> to{' '}
                        <span className="font-medium">{Math.min(endIndex, filteredStudents.length)}</span> of{' '}
                        <span className="font-medium">{filteredStudents.length}</span> students
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          aria-label="Previous students page"
                          onClick={() => handlePageChange(currentPage - 1)}
                          disabled={currentPage === 1}
                          className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                            currentPage === 1
                              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                              : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
                          }`}
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        
                        <div className="flex items-center gap-1">
                          {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                            let pageNum;
                            if (totalPages <= 5) {
                              pageNum = i + 1;
                            } else if (currentPage <= 3) {
                              pageNum = i + 1;
                            } else if (currentPage >= totalPages - 2) {
                              pageNum = totalPages - 4 + i;
                            } else {
                              pageNum = currentPage - 2 + i;
                            }
                            
                            return (
                              <button
                                key={pageNum}
                                onClick={() => handlePageChange(pageNum)}
                                className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                                  currentPage === pageNum
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
                                }`}
                              >
                                {pageNum}
                              </button>
                            );
                          })}
                        </div>

                        <button
                          aria-label="Next students page"
                          onClick={() => handlePageChange(currentPage + 1)}
                          disabled={currentPage === totalPages}
                          className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                            currentPage === totalPages
                              ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                              : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
                          }`}
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
          </>
        )}

        {/* Comparison View */}
        {activeView === 'comparison' && (
          <>
          <div className="space-y-6">
            {selectedStudents.length === 0 ? (
              <div className="bg-white rounded-lg shadow p-12 text-center">
                <Users className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-xl font-semibold text-gray-900 mb-2">No Students Selected</h3>
                <p className="text-gray-600 mb-4">Select students from the Overview tab to compare their performance.</p>
                <button
                  onClick={() => setActiveView('overview')}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Go to Overview
                </button>
              </div>
            ) : (
              <>
                {/* Selected Students Header */}
                <div className="bg-white rounded-lg shadow p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-xl font-bold text-gray-900">
                      Comparing {selectedStudents.length} Student{selectedStudents.length !== 1 ? 's' : ''}
                    </h2>
                    <div className="flex items-center gap-2">
                      <label htmlFor="comparison-subject-select" className="text-xs font-medium text-gray-700">
                        Subject
                      </label>
                      <select
                        id="comparison-subject-select"
                        value={selectedSubject || ''}
                        onChange={(e) => setSelectedSubject(e.target.value ? parseInt(e.target.value) : null)}
                        className="px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      >
                        <option value="">All Subjects</option>
                        {subjects.map((subject) => (
                          <option key={subject.id} value={subject.id}>{subject.name}</option>
                        ))}
                      </select>
                      <button
                        onClick={clearSelection}
                        className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 text-gray-700 flex items-center gap-2"
                      >
                        <X className="h-4 w-4" />
                        Clear Selection
                      </button>
                    </div>
                  </div>

                  {/* Selected Students Tags */}
                  <div className="flex flex-wrap gap-2">
                    {selectedStudents.map(studentId => {
                      const student = students.find(s => s.id === studentId);
                      if (!student) return null;
                      return (
                        <div
                          key={studentId}
                          className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-sm font-medium flex items-center gap-2"
                        >
                          {student.firstName} {student.lastName}
                          <button
                            onClick={() => toggleStudentSelection(studentId)}
                            className="hover:bg-blue-200 rounded-full p-0.5"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Comparison Charts */}
                {selectedSubject && getComparisonChartData().length > 0 && (
                  <div className="bg-white rounded-lg shadow p-6">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">Average Growth Metric Score Comparison</h3>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={getComparisonChartData()}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="name" />
                          <YAxis />
                          <Tooltip />
                          <Legend />
                          <Bar dataKey="averageRit" fill="#3B82F6" name="Average Growth Metric" />
                          <Bar dataKey="maxRit" fill="#10B981" name="Max Growth Metric" />
                          <Bar dataKey="minRit" fill="#EF4444" name="Min Growth Metric" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Performance Over Time */}
                {getPerformanceOverTimeData().length > 0 && (
                  <div className="bg-white rounded-lg shadow p-6">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4">Performance Over Time</h3>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={getPerformanceOverTimeData()}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="date" />
                          <YAxis />
                          <Tooltip />
                          <Legend />
                          {selectedStudents.map((studentId, index) => {
                            const student = students.find(s => s.id === studentId);
                            return (
                              <Line
                                key={studentId}
                                type="monotone"
                                dataKey={`student_${studentId}`}
                                name={student ? `${student.firstName} ${student.lastName}` : `Student ${studentId}`}
                                stroke={COLORS[index % COLORS.length]}
                                strokeWidth={2}
                              />
                            );
                          })}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Detailed Comparison Table */}
                <div className="bg-white rounded-lg shadow p-6">
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Detailed Comparison</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="text-left py-3 px-4 font-semibold text-gray-700">Student</th>
                          <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Avg Growth Metric</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Max Growth Metric</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Min Growth Metric</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Assessments</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {comparisonData
                          .filter(c => selectedStudents.includes(c.student.id))
                          .map((comp) => (
                            <tr key={`${comp.student.id}-${comp.subject.id}`} className="hover:bg-gray-50">
                              <td className="py-3 px-4 font-medium text-gray-900">
                                {comp.student.firstName} {comp.student.lastName}
                              </td>
                              <td className="py-3 px-4">
                                <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs font-medium">
                                  {comp.subject.name}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-center font-semibold text-gray-900">
                                {Math.round(comp.averageGrowthMetric)}
                              </td>
                              <td className="py-3 px-4 text-center text-green-600 font-medium">
                                {comp.maxGrowthMetric}
                              </td>
                              <td className="py-3 px-4 text-center text-red-600 font-medium">
                                {comp.minGrowthMetric}
                              </td>
                              <td className="py-3 px-4 text-center text-gray-600">
                                {comp.assessmentCount}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
          </>
        )}

        {/* Competencies View */}
        {activeView === 'competencies' && (
          <div className="space-y-6">
            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Competency Reports</h2>
                  <p className="text-sm text-gray-600 mt-1">
                    Competency health and comparisons for your school, based on current Grade / Section / Subject filters.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                 
                  <div>
                    <label htmlFor="competency-framework-select" className="block text-xs font-medium text-gray-700 mb-1">
                      Competency Framework
                    </label>
                    <select
                      id="competency-framework-select"
                      value={selectedFrameworkId ?? ''}
                      onChange={(e) =>
                        setSelectedFrameworkId(e.target.value ? Number(e.target.value) : null)
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      {allCompetencies
                        .filter((c) => (c.parent_id ?? 0) === 0)
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.code || f.name}
                          </option>
                        ))}
                      {allCompetencies.filter((c) => (c.parent_id ?? 0) === 0).length === 0 && (
                        <option value="">No frameworks</option>
                      )}
                    </select>
                  </div>
                </div>
              </div>

              {competencyMasteryLoading ? (
                <p className="text-sm text-gray-500 py-8 text-center">
                  Loading competency data…
                </p>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  {/* Competency Health donut */}
                  <div className="bg-white rounded-xl border border-gray-200 p-6 flex flex-col items-center">
                    <p className="text-sm font-semibold text-gray-800 mb-4 text-center">Competency Health</p>
                    {competencyHealthSummary ? (
                      <>
                        <div className="relative w-40 h-40">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={competencyHealthSummary.donutData}
                                cx="50%"
                                cy="50%"
                                innerRadius={36}
                                outerRadius={64}
                                paddingAngle={2}
                                dataKey="value"
                                startAngle={90}
                                endAngle={-270}
                              >
                                {competencyHealthSummary.donutData.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={entry.color} stroke="#fff" strokeWidth={2} />
                                ))}
                              </Pie>
                              <Tooltip formatter={(value: number) => `${value}%`} />
                            </PieChart>
                          </ResponsiveContainer>
                          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                            <span className="text-2xl font-bold text-gray-900">
                              {competencyHealthSummary.overallPct}%
                            </span>
                            <span className="text-xs text-gray-500">Overall</span>
                          </div>
                        </div>
                        <div className="w-full mt-4 space-y-2">
                          {competencyHealthSummary.donutData.map((d: any) => (
                            <div key={d.name} className="flex justify-between items-center text-sm">
                              <span className="text-gray-700 truncate flex-1">{d.name}</span>
                              <span className="font-medium ml-2" style={{ color: d.color }}>
                                {d.value}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-gray-500 py-8 text-center">
                        No competency data for the selected filters.
                      </p>
                    )}
                  </div>

                  {/* Competency Radar: Section A vs Section B */}
                  <div className="bg-white rounded-xl border border-gray-200 p-6">
                    <p className="text-sm font-semibold text-gray-800 mb-2">
                      {competencyCompareSections.length === 2
                        ? `${competencyRadarData.sectionAName} vs ${competencyRadarData.sectionBName} — Competency Radar`
                        : 'Competency Radar'}
                    </p>
                    {competencyCompareSections.length === 2 &&
                    competencyRadarData.data.length > 0 ? (
                      <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <RadarChart
                            data={competencyRadarData.data}
                            margin={{ top: 20, right: 30, left: 20, bottom: 10 }}
                          >
                            <PolarGrid />
                            <PolarAngleAxis dataKey="competency" tick={{ fontSize: 11 }} />
                            <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 10 }} />
                            <Radar
                              name={competencyRadarData.sectionAName}
                              dataKey="sectionA"
                              stroke="#4fc3f7"
                              fill="#4fc3f7"
                              fillOpacity={0.3}
                              strokeWidth={2}
                            />
                            <Radar
                              name={competencyRadarData.sectionBName}
                              dataKey="sectionB"
                              stroke="#f06292"
                              fill="#f06292"
                              fillOpacity={0.3}
                              strokeWidth={2}
                            />
                            <Legend />
                            <Tooltip />
                          </RadarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <p className="text-sm text-gray-500 py-8 text-center">
                        Select 2 sections in the filters above to compare in the radar chart.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Reuse competency bar chart by framework */}
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
              <div className="flex items-center justify-between gap-4 mb-3">
                <p className="text-sm font-semibold text-gray-900">
                  Competency bar chart by framework
                </p>
              </div>
              {competencyMasteryLoading ? (
                <p className="text-sm text-gray-500 py-8 text-center">
                  Loading competency data…
                </p>
              ) : masteryForFramework.length > 0 ? (
                <div className="overflow-x-auto">
                  <div className="min-w-[520px] flex flex-col gap-4">
                    {masteryForFramework
                      .sort((a: any, b: any) =>
                        (a.competency_code || '').localeCompare(b.competency_code || '')
                      )
                      .map((c: any) => {
                        const pct = getCompetencyPct(c);
                        const color =
                          pct >= 70 ? '#22c55e' : pct >= 50 ? '#f97316' : '#ef4444';
                        return (
                          <div key={c.competency_id} className="flex items-center gap-3">
                            <div
                              className="w-40 flex-shrink-0 text-xs text-gray-600 truncate"
                              title={c.competency_name}
                            >
                              {c.competency_code || c.competency_name}
                            </div>
                            <div className="flex-1 flex items-center gap-2">
                              <div className="flex-1 h-4 rounded overflow-hidden bg-gray-100">
                                <div
                                  className="h-full rounded transition-all min-w-[2px]"
                                  style={{
                                    width: `${Math.min(100, pct)}%`,
                                    backgroundColor: color,
                                  }}
                                />
                              </div>
                              <span
                                className="text-sm font-medium w-10 text-right"
                                style={{ color }}
                              >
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
                  No competency data for the selected filters.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Reports View */}
        {activeView === 'reports' && (
          <>
              <div className="bg-white rounded-lg shadow p-6">
                <div className="mb-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                  <FileText className="h-5 w-5 text-blue-600" />
                  Student Assessment Reports
                </h2>
              </div>
              
              {/* Filters */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
                <div>
                  <label htmlFor="reports-subject-select" className="block text-xs font-medium text-gray-700 mb-1">Subject</label>
                  <select
                    id="reports-subject-select"
                    value={selectedSubject || ''}
                    onChange={(e) => setSelectedSubject(e.target.value ? parseInt(e.target.value) : null)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">All Subjects</option>
                    {subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>{subject.name}</option>
                    ))}
                  </select>
                </div>
                
                <div>
                  <label htmlFor="reports-period-select" className="block text-xs font-medium text-gray-700 mb-1">Assessment Period</label>
                  <select
                    id="reports-period-select"
                    value={selectedPeriod}
                    onChange={(e) => setSelectedPeriod(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">All Periods</option>
                    <option value="BOY">Beginning of Year (BOY)</option>
                    <option value="EOY">End of Year (EOY)</option>
                  </select>
                </div>
                
                <div>
                  <label htmlFor="reports-year-select" className="block text-xs font-medium text-gray-700 mb-1">Year</label>
                  <select
                    id="reports-year-select"
                    value={selectedYear?.toString() || ''}
                    onChange={(e) => setSelectedYear(e.target.value ? parseInt(e.target.value, 10) : null)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">All Years</option>
                    {Array.from({ length: 6 }).map((_, idx) => {
                      const year = new Date().getFullYear() - idx + 1;
                      return (
                        <option key={year} value={year}>
                          {year}
                        </option>
                      );
                    })}
                  </select>
                </div>
                
                <div className="flex items-end">
                  <button
                    onClick={() => {
                      setSelectedSubject(null);
                      setSelectedPeriod('');
                      setSelectedYear(null);
                    }}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 text-gray-700"
                  >
                    Clear Filters
                  </button>
                </div>
              </div>
            </div>

            {loadingReports ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                <span className="ml-2 text-gray-600">Loading reports...</span>
              </div>
            ) : reports.length === 0 ? (
              <div className="text-center py-12">
                <FileText className="h-12 w-12 text-gray-400 mx-auto mb-3" />
                <p className="text-gray-500">No assessment reports available for the selected filters.</p>
                <p className="text-sm text-gray-400 mt-1">Try adjusting your filters or select a different grade.</p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Student Name</th>
                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                        <th className="text-center py-3 px-4 font-semibold text-gray-700">Growth Metric Score</th>
                        <th className="text-center py-3 px-4 font-semibold text-gray-700">Score</th>
                        <th className="text-center py-3 px-4 font-semibold text-gray-700">Period</th>
                        <th className="text-center py-3 px-4 font-semibold text-gray-700">Year</th>
                        <th className="text-center py-3 px-4 font-semibold text-gray-700">Mode</th>
                        <th className="text-center py-3 px-4 font-semibold text-gray-700">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {paginatedReports.map((report) => {
                        const percentage = report.totalQuestions > 0 
                          ? Math.round((report.correctAnswers / report.totalQuestions) * 100) 
                          : 0;
                        return (
                          <tr key={report.id} className="hover:bg-gray-50 transition-colors">
                            <td className="py-3 px-4 font-medium text-gray-900">
                              {report.student?.firstName || ''} {report.student?.lastName || ''}
                              {!report.student?.firstName && !report.student?.lastName && (
                                <span className="text-gray-400">{report.student?.username || 'Unknown'}</span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs font-medium">
                                {report.subject?.name || 'N/A'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span className="font-bold text-gray-900">{report.ritScore || 'N/A'}</span>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <span className="font-semibold text-gray-900">
                                  {report.correctAnswers || 0}/{report.totalQuestions || 0}
                                </span>
                                <span className={`text-xs font-medium ${
                                  percentage >= 80 ? 'text-green-600' :
                                  percentage >= 60 ? 'text-yellow-600' :
                                  'text-red-600'
                                }`}>
                                  ({percentage}%)
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span className="px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs">
                                {report.assessmentPeriod || 'N/A'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center text-gray-600">
                              {report.year || 'N/A'}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span className={`px-2 py-1 rounded text-xs font-medium ${
                                report.assessmentMode === 'Adaptive' 
                                  ? 'bg-purple-100 text-purple-800' 
                                  : 'bg-gray-100 text-gray-800'
                              }`}>
                                {report.assessmentMode || 'Standard'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center text-gray-600">
                              {report.dateTaken ? new Date(report.dateTaken).toLocaleDateString('en-US', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric'
                              }) : 'N/A'}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                onClick={async () => {
                                  if (report.student?.id && report.id) {
                                    setSelectedStudentForReport(report.student.id);
                                    setSelectedAssessment(report.id);
                                    setActiveView('detailed-reports');
                                    // Wait for state to update, then load report
                                    setTimeout(async () => {
                                      setLoadingDetailedReport(true);
                                      try {
                                        const data = await teacherDashboardAPI.getDetailedReport(report.id, report.student.id);
                                        setDetailedReport(data);
                                        setDetailedReportTab('overview');
                                      } catch (error) {
                                        console.error('Error loading detailed report:', error);
                                        setDetailedReport(null);
                                      } finally {
                                        setLoadingDetailedReport(false);
                                      }
                                    }, 100);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
                                title="View detailed assessment"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View Assessment
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Reports Pagination Controls */}
                {reportsTotalPages > 1 && (
                  <div className="mt-6 flex items-center justify-between border-t border-gray-200 pt-4">
                    <div className="text-sm text-gray-700">
                      Showing <span className="font-medium">{reportsStartIndex + 1}</span> to{' '}
                      <span className="font-medium">{Math.min(reportsEndIndex, reports.length)}</span> of{' '}
                      <span className="font-medium">{reports.length}</span> reports
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        aria-label="Previous reports page"
                        onClick={() => handleReportsPageChange(reportsCurrentPage - 1)}
                        disabled={reportsCurrentPage === 1}
                        className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                          reportsCurrentPage === 1
                            ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                            : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      
                      <div className="flex items-center gap-1">
                        {Array.from({ length: Math.min(5, reportsTotalPages) }, (_, i) => {
                          let pageNum;
                          if (reportsTotalPages <= 5) {
                            pageNum = i + 1;
                          } else if (reportsCurrentPage <= 3) {
                            pageNum = i + 1;
                          } else if (reportsCurrentPage >= reportsTotalPages - 2) {
                            pageNum = reportsTotalPages - 4 + i;
                          } else {
                            pageNum = reportsCurrentPage - 2 + i;
                          }
                          
                          return (
                            <button
                              key={pageNum}
                              onClick={() => handleReportsPageChange(pageNum)}
                              className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                                reportsCurrentPage === pageNum
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
                              }`}
                            >
                              {pageNum}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        aria-label="Next reports page"
                        onClick={() => handleReportsPageChange(reportsCurrentPage + 1)}
                        disabled={reportsCurrentPage === reportsTotalPages}
                        className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                          reportsCurrentPage === reportsTotalPages
                            ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                            : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
              </div>
          </>
        )}

        {/* Detailed Reports View */}
        {activeView === 'detailed-reports' && (
          <>
              <div className="space-y-6">
                {/* Assessment Selection */}
                <div className="bg-white rounded-lg shadow p-6">
                  <h2 className="text-xl font-bold text-gray-900 mb-4">Select Assessment for Detailed Analysis</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Student</label>
                      <select
                        value={selectedStudentForReport || ''}
                        onChange={(e) => {
                          setSelectedStudentForReport(e.target.value ? parseInt(e.target.value) : null);
                          setSelectedAssessment(null);
                          setDetailedReport(null);
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      >
                        <option value="">Select Student</option>
                        {students.map((student) => (
                          <option key={student.id} value={student.id}>
                            {student.firstName} {student.lastName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Assessment</label>
                      <select
                        value={selectedAssessment || ''}
                        onChange={(e) => {
                          setSelectedAssessment(e.target.value ? parseInt(e.target.value) : null);
                          setDetailedReport(null);
                        }}
                        disabled={!selectedStudentForReport}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
                      >
                        <option value="">Select Assessment</option>
                        {selectedStudentForReport && reports
                          .filter((r: any) => r.student?.id === selectedStudentForReport)
                          .map((report: any) => (
                            <option key={report.id} value={report.id}>
                              {report.subject?.name} - {report.assessmentPeriod} {report.year} 
                              {report.dateTaken && ` (${new Date(report.dateTaken).toLocaleDateString()})`}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                  {selectedAssessment && selectedStudentForReport && (
                    <button
                      onClick={loadDetailedReport}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                      Load Detailed Report
                    </button>
                  )}
                </div>

                {/* Detailed Report Display */}
                {loadingDetailedReport ? (
                  <div className="bg-white rounded-lg shadow p-12 text-center">
                    <Loader2 className="h-8 w-8 animate-spin text-blue-600 mx-auto mb-4" />
                    <p className="text-gray-600">Loading detailed report...</p>
                  </div>
                ) : detailedReport ? (
                  <div className="space-y-6">
                    {/* Report Header */}
                    <div className="bg-white rounded-lg shadow p-6">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h2 className="text-2xl font-bold text-gray-900">
                            {detailedReport.assessment.student.firstName} {detailedReport.assessment.student.lastName}
                          </h2>
                          <p className="text-gray-600 mt-1">
                            {detailedReport.assessment.subject.name} - {detailedReport.assessment.assessmentPeriod} {detailedReport.assessment.year}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm text-gray-600">Growth Metric Score</p>
                          <p className="text-2xl font-bold text-blue-600">{detailedReport.assessment.growthMetricScore}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600">Total Questions</p>
                          <p className="text-lg font-semibold">{detailedReport.assessment.totalQuestions}</p>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600">Correct Answers</p>
                          <p className="text-lg font-semibold text-green-600">{detailedReport.assessment.correctAnswers}</p>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600">Accuracy</p>
                          <p className="text-lg font-semibold">
                            {detailedReport.assessment.totalQuestions > 0 
                              ? Math.round((detailedReport.assessment.correctAnswers / detailedReport.assessment.totalQuestions) * 100)
                              : 0}%
                          </p>
                        </div>
                        <div className="p-3 bg-gray-50 rounded-lg">
                          <p className="text-xs text-gray-600">Duration</p>
                          <p className="text-lg font-semibold">
                            {detailedReport.timing.totalDurationMinutes || 'N/A'} min
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Report Tabs */}
                    <div className="bg-white rounded-lg shadow">
                      <div className="border-b border-gray-200">
                        <nav className="flex -mb-px overflow-x-auto">
                          {[
                            { id: 'overview', label: 'Overview', icon: BarChartIcon },
                            { id: 'questions', label: 'Questions & Answers', icon: FileText },
                            { id: 'lexile', label: 'Lexile Analysis', icon: BookOpen },
                            { id: 'dok', label: 'DOK Analysis', icon: Brain },
                            { id: 'growth', label: 'Growth Metric', icon: TrendingUp },
                            { id: 'competency', label: 'Competency', icon: Target },
                            { id: 'timing', label: 'Time Analysis', icon: Timer }
                          ].map((tab) => {
                            const Icon = tab.icon;
                            return (
                              <button
                                key={tab.id}
                                onClick={() => setDetailedReportTab(tab.id as any)}
                                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                                  detailedReportTab === tab.id
                                    ? 'border-blue-600 text-blue-600'
                                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                }`}
                              >
                                <Icon className="h-4 w-4" />
                                {tab.label}
                              </button>
                            );
                          })}
                        </nav>
                      </div>

                      <div className="p-6">
                        {/* Overview Tab */}
                        {detailedReportTab === 'overview' && (
                          <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                              <div>
                                <h3 className="text-lg font-semibold text-gray-900 mb-4">DOK Level Performance</h3>
                                <div className="h-64">
                                  <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={detailedReport.distributions.dok}>
                                      <CartesianGrid strokeDasharray="3 3" />
                                      <XAxis dataKey="label" />
                                      <YAxis />
                                      <Tooltip />
                                      <Bar dataKey="correct" fill="#10B981" name="Correct" />
                                      <Bar dataKey="total" fill="#EF4444" name="Total" />
                                    </BarChart>
                                  </ResponsiveContainer>
                                </div>
                              </div>
                              <div>
                                <h3 className="text-lg font-semibold text-gray-900 mb-4">Growth Metric Ranges</h3>
                                <div className="h-64">
                                  <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={detailedReport.distributions.growthMetric}>
                                      <CartesianGrid strokeDasharray="3 3" />
                                      <XAxis dataKey="range" />
                                      <YAxis />
                                      <Tooltip />
                                      <Bar dataKey="correct" fill="#3B82F6" name="Correct" />
                                      <Bar dataKey="total" fill="#F59E0B" name="Total" />
                                    </BarChart>
                                  </ResponsiveContainer>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Questions & Answers Tab */}
                        {detailedReportTab === 'questions' && (
                          <div className="space-y-6">
                            <div className="mb-4">
                              <h3 className="text-lg font-semibold text-gray-900 mb-2">Question-by-Question Review</h3>
                              <p className="text-sm text-gray-600">
                                Review each question, the student's answer, and the correct answer.
                              </p>
                            </div>

                            {detailedReport.responses && detailedReport.responses.length > 0 ? (
                              <div className="space-y-6">
                                {detailedReport.responses.map((response: any, index: number) => {
                                  const options = response.options || [];
                                  const selectedIndex = response.selectedAnswer !== null && response.selectedAnswer !== undefined 
                                    ? response.selectedAnswer 
                                    : null;
                                  const correctIndex = response.correctAnswer !== null && response.correctAnswer !== undefined 
                                    ? response.correctAnswer 
                                    : null;
                                  
                                  const isCorrect = response.isCorrect;

                                  return (
                                    <div 
                                      key={response.questionOrder || index} 
                                      className={`border-2 rounded-lg p-6 ${
                                        isCorrect 
                                          ? 'border-green-200 bg-green-50' 
                                          : 'border-red-200 bg-red-50'
                                      }`}
                                    >
                                      <div className="flex items-start justify-between mb-4">
                                        <div className="flex items-center gap-3">
                                          <div className={`flex items-center justify-center w-8 h-8 rounded-full font-bold text-sm ${
                                            isCorrect 
                                              ? 'bg-green-600 text-white' 
                                              : 'bg-red-600 text-white'
                                          }`}>
                                            {response.questionOrder || index + 1}
                                          </div>
                                          <div>
                                            <h4 className="font-semibold text-gray-900">Question {response.questionOrder || index + 1}</h4>
                                            <div className="flex items-center gap-2 mt-1">
                                              {isCorrect ? (
                                                <span className="flex items-center gap-1 text-sm text-green-700 font-medium">
                                                  <CheckCircle className="h-4 w-4" />
                                                  Correct
                                                </span>
                                              ) : (
                                                <span className="flex items-center gap-1 text-sm text-red-700 font-medium">
                                                  <XCircle className="h-4 w-4" />
                                                  Incorrect
                                                </span>
                                              )}
                                              {response.difficulty && (
                                                <span className="text-xs px-2 py-1 bg-gray-200 text-gray-700 rounded">
                                                  Difficulty: {response.difficulty}
                                                </span>
                                              )}
                                              {response.dokLevel && (
                                                <span className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded">
                                                  DOK {response.dokLevel}
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      </div>

                                      <div className="mb-4">
                                        <div
                                          className="text-gray-900 font-medium mb-3 leading-relaxed break-words"
                                          dangerouslySetInnerHTML={{ __html: response.questionText || 'Question text not available' }}
                                        />
                                      </div>

                                      <div className="space-y-2">
                                        <p className="text-sm font-semibold text-gray-700 mb-2">Answer Options:</p>
                                        {options.length > 0 ? (
                                          options.map((option: string, optIndex: number) => {
                                            const isSelected = selectedIndex === optIndex;
                                            const isCorrectOption = correctIndex === optIndex;
                                            
                                            return (
                                              <div
                                                key={optIndex}
                                                className={`p-3 rounded-lg border-2 ${
                                                  isCorrectOption
                                                    ? 'border-green-500 bg-green-100'
                                                    : isSelected
                                                    ? 'border-red-500 bg-red-100'
                                                    : 'border-gray-200 bg-white'
                                                }`}
                                              >
                                                <div className="flex items-start gap-3">
                                                  <div className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center font-semibold text-sm ${
                                                    isCorrectOption
                                                      ? 'bg-green-600 text-white'
                                                      : isSelected
                                                      ? 'bg-red-600 text-white'
                                                      : 'bg-gray-300 text-gray-700'
                                                  }`}>
                                                    {String.fromCharCode(65 + optIndex)}
                                                  </div>
                                                  <div className="flex-1">
                                                    <p className={`text-gray-900 whitespace-pre-wrap ${
                                                      isCorrectOption || isSelected ? 'font-medium' : ''
                                                    }`}>
                                                      {option || `Option ${optIndex + 1}`}
                                                    </p>
                                                  </div>
                                                  <div className="flex-shrink-0 flex items-center gap-2">
                                                    {isCorrectOption && (
                                                      <span className="flex items-center gap-1 text-xs text-green-700 font-medium">
                                                        <CheckCircle className="h-4 w-4" />
                                                        Correct Answer
                                                      </span>
                                                    )}
                                                    {isSelected && !isCorrectOption && (
                                                      <span className="flex items-center gap-1 text-xs text-red-700 font-medium">
                                                        <XCircle className="h-4 w-4" />
                                                        Student's Answer
                                                      </span>
                                                    )}
                                                    {isSelected && isCorrectOption && (
                                                      <span className="flex items-center gap-1 text-xs text-green-700 font-medium">
                                                        <CheckCircle className="h-4 w-4" />
                                                        Student's Answer (Correct)
                                                      </span>
                                                    )}
                                                  </div>
                                                </div>
                                              </div>
                                            );
                                          })
                                        ) : (
                                          <div className="p-3 bg-gray-100 rounded-lg">
                                            <p className="text-gray-600 text-sm">Answer options not available</p>
                                          </div>
                                        )}
                                      </div>

                                      {response.competency && (response.competency.name || response.competency.code) && (
                                        <div className="mt-4 pt-4 border-t border-gray-300">
                                          <p className="text-sm text-gray-600">
                                            <span className="font-medium">Competency:</span>{' '}
                                            {response.competency.code && (
                                              <span className="font-mono">{response.competency.code}</span>
                                            )}
                                            {response.competency.code && response.competency.name && ' - '}
                                            {response.competency.name}
                                          </p>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="text-center py-12">
                                <FileText className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                                <p className="text-gray-500">No question details available for this assessment.</p>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Lexile Tab */}
                        {detailedReportTab === 'lexile' && (
                          <div className="space-y-6">
                            {detailedReport.assessment.lexile ? (
                              <>
                                <div className="bg-blue-50 rounded-lg p-4 mb-4">
                                  <h3 className="font-semibold text-gray-900 mb-2">Student Lexile Score</h3>
                                  <div className="flex items-center gap-4">
                                    <div>
                                      <p className="text-sm text-gray-600">Estimated Lexile</p>
                                      <p className="text-2xl font-bold text-blue-600">{detailedReport.assessment.lexile}L</p>
                                    </div>
                                    {detailedReport.assessment.lexileLow && detailedReport.assessment.lexileHigh && (
                                      <div>
                                        <p className="text-sm text-gray-600">Range</p>
                                        <p className="text-lg font-semibold">
                                          {detailedReport.assessment.lexileLow}L - {detailedReport.assessment.lexileHigh}L
                                        </p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {detailedReport.distributions.lexile.length > 0 ? (
                                  <div>
                                    <h3 className="text-lg font-semibold text-gray-900 mb-4">Performance by Lexile Range</h3>
                                    <div className="h-80">
                                      <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={detailedReport.distributions.lexile}>
                                          <CartesianGrid strokeDasharray="3 3" />
                                          <XAxis dataKey="range" angle={-45} textAnchor="end" height={100} />
                                          <YAxis />
                                          <Tooltip />
                                          <Legend />
                                          <Bar dataKey="total" fill="#3B82F6" name="Total Questions" />
                                          <Bar dataKey="correct" fill="#10B981" name="Correct Answers" />
                                        </BarChart>
                                      </ResponsiveContainer>
                                    </div>
                                    <div className="mt-4 overflow-x-auto">
                                      <table className="w-full text-sm">
                                        <thead className="bg-gray-50">
                                          <tr>
                                            <th className="text-left py-2 px-4 font-semibold text-gray-700">Lexile Range</th>
                                            <th className="text-center py-2 px-4 font-semibold text-gray-700">Total</th>
                                            <th className="text-center py-2 px-4 font-semibold text-gray-700">Correct</th>
                                            <th className="text-center py-2 px-4 font-semibold text-gray-700">Accuracy</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-200">
                                          {detailedReport.distributions.lexile.map((item: any, idx: number) => (
                                            <tr key={idx}>
                                              <td className="py-2 px-4 font-medium">{item.range}</td>
                                              <td className="py-2 px-4 text-center">{item.total}</td>
                                              <td className="py-2 px-4 text-center text-green-600">{item.correct}</td>
                                              <td className="py-2 px-4 text-center">{item.accuracy}%</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="text-gray-500 text-center py-8">No Lexile data available for this assessment.</p>
                                )}
                              </>
                            ) : (
                              <div className="text-center py-12">
                                <BookOpen className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                                <p className="text-gray-500">Lexile scores are only available for English/Reading assessments.</p>
                              </div>
                            )}
                          </div>
                        )}

                        {/* DOK Tab */}
                        {detailedReportTab === 'dok' && (
                          <div className="space-y-6">
                            <div>
                              <h3 className="text-lg font-semibold text-gray-900 mb-4">Performance by DOK Level</h3>
                              <div className="h-80">
                                <ResponsiveContainer width="100%" height="100%">
                                  <BarChart data={detailedReport.distributions.dok}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="label" />
                                    <YAxis />
                                    <Tooltip />
                                    <Legend />
                                    <Bar dataKey="total" fill="#8B5CF6" name="Total Questions" />
                                    <Bar dataKey="correct" fill="#10B981" name="Correct Answers" />
                                  </BarChart>
                                </ResponsiveContainer>
                              </div>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-sm">
                                <thead className="bg-gray-50">
                                  <tr>
                                    <th className="text-left py-2 px-4 font-semibold text-gray-700">DOK Level</th>
                                    <th className="text-center py-2 px-4 font-semibold text-gray-700">Total Questions</th>
                                    <th className="text-center py-2 px-4 font-semibold text-gray-700">Correct</th>
                                    <th className="text-center py-2 px-4 font-semibold text-gray-700">Accuracy</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                  {detailedReport.distributions.dok.map((item: any, idx: number) => (
                                    <tr key={idx}>
                                      <td className="py-2 px-4 font-medium">{item.label}</td>
                                      <td className="py-2 px-4 text-center">{item.total}</td>
                                      <td className="py-2 px-4 text-center text-green-600">{item.correct}</td>
                                      <td className="py-2 px-4 text-center">{item.accuracy}%</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {/* Growth Metric Tab */}
                        {detailedReportTab === 'growth' && (
                          <div className="space-y-6">
                            <div>
                              <h3 className="text-lg font-semibold text-gray-900 mb-4">Performance by Growth Metric Range</h3>
                              <div className="h-80">
                                <ResponsiveContainer width="100%" height="100%">
                                  <BarChart data={detailedReport.distributions.growthMetric}>
                                    <CartesianGrid strokeDasharray="3 3" />
                                    <XAxis dataKey="range" />
                                    <YAxis />
                                    <Tooltip />
                                    <Legend />
                                    <Bar dataKey="total" fill="#3B82F6" name="Total Questions" />
                                    <Bar dataKey="correct" fill="#10B981" name="Correct Answers" />
                                  </BarChart>
                                </ResponsiveContainer>
                              </div>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-sm">
                                <thead className="bg-gray-50">
                                  <tr>
                                    <th className="text-left py-2 px-4 font-semibold text-gray-700">Growth Metric Range</th>
                                    <th className="text-center py-2 px-4 font-semibold text-gray-700">Total</th>
                                    <th className="text-center py-2 px-4 font-semibold text-gray-700">Correct</th>
                                    <th className="text-center py-2 px-4 font-semibold text-gray-700">Accuracy</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                  {detailedReport.distributions.growthMetric.map((item: any, idx: number) => (
                                    <tr key={idx}>
                                      <td className="py-2 px-4 font-medium">{item.range}</td>
                                      <td className="py-2 px-4 text-center">{item.total}</td>
                                      <td className="py-2 px-4 text-center text-green-600">{item.correct}</td>
                                      <td className="py-2 px-4 text-center">{item.accuracy}%</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {/* Competency Tab */}
                        {detailedReportTab === 'competency' && (
                          <div className="space-y-6">
                            <div>
                              <h3 className="text-lg font-semibold text-gray-900 mb-4">Performance by Competency</h3>
                              {detailedReport.distributions.competency.length > 0 ? (
                                <>
                                  <div className="h-80">
                                    <ResponsiveContainer width="100%" height="100%">
                                      <BarChart data={detailedReport.distributions.competency}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis 
                                          dataKey="competencyCode" 
                                          angle={-45} 
                                          textAnchor="end" 
                                          height={120}
                                        />
                                        <YAxis />
                                        <Tooltip />
                                        <Legend />
                                        <Bar dataKey="total" fill="#F59E0B" name="Total Questions" />
                                        <Bar dataKey="correct" fill="#10B981" name="Correct Answers" />
                                      </BarChart>
                                    </ResponsiveContainer>
                                  </div>
                                  <div className="mt-4 overflow-x-auto">
                                    <table className="w-full text-sm">
                                      <thead className="bg-gray-50">
                                        <tr>
                                          <th className="text-left py-2 px-4 font-semibold text-gray-700">Competency</th>
                                          <th className="text-center py-2 px-4 font-semibold text-gray-700">Total</th>
                                          <th className="text-center py-2 px-4 font-semibold text-gray-700">Correct</th>
                                          <th className="text-center py-2 px-4 font-semibold text-gray-700">Accuracy</th>
                                          <th className="text-left py-2 px-4 font-semibold text-gray-700">Interpretation</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-gray-200">
                                        {detailedReport.distributions.competency.map((item: any, idx: number) => (
                                          <tr key={idx}>
                                            <td className="py-2 px-4">
                                              <div>
                                                <p className="font-medium">{item.competencyCode || 'N/A'}</p>
                                                <p className="text-xs text-gray-500">{item.competencyName}</p>
                                              </div>
                                            </td>
                                            <td className="py-2 px-4 text-center">{item.total}</td>
                                            <td className="py-2 px-4 text-center text-green-600">{item.correct}</td>
                                            <td className="py-2 px-4 text-center">{item.accuracy}%</td>
                                            <td className="py-2 px-4 text-gray-600">{item.interpretation || '—'}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </>
                              ) : (
                                <p className="text-gray-500 text-center py-8">No competency data available for this assessment.</p>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Timing Tab */}
                        {detailedReportTab === 'timing' && (
                          <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                              <div className="bg-blue-50 rounded-lg p-4">
                                <p className="text-sm text-gray-600 mb-1">Total Duration</p>
                                <p className="text-2xl font-bold text-blue-600">
                                  {detailedReport.timing.totalDurationMinutes || 'N/A'} minutes
                                </p>
                                {detailedReport.timing.totalDurationSeconds && (
                                  <p className="text-xs text-gray-500 mt-1">
                                    ({detailedReport.timing.totalDurationSeconds} seconds)
                                  </p>
                                )}
                              </div>
                              <div className="bg-green-50 rounded-lg p-4">
                                <p className="text-sm text-gray-600 mb-1">Average Time per Question</p>
                                <p className="text-2xl font-bold text-green-600">
                                  {detailedReport.timing.averageTimePerQuestion || 'N/A'} seconds
                                </p>
                              </div>
                              <div className="bg-purple-50 rounded-lg p-4">
                                <p className="text-sm text-gray-600 mb-1">Total Questions</p>
                                <p className="text-2xl font-bold text-purple-600">
                                  {detailedReport.timing.totalQuestions}
                                </p>
                              </div>
                            </div>

                            <div>
                              <h3 className="text-lg font-semibold text-gray-900 mb-4">Question-by-Question Timing</h3>
                              <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                  <thead className="bg-gray-50">
                                    <tr>
                                      <th className="text-left py-2 px-4 font-semibold text-gray-700">Question #</th>
                                      <th className="text-left py-2 px-4 font-semibold text-gray-700">Question</th>
                                      <th className="text-center py-2 px-4 font-semibold text-gray-700">Expected Time</th>
                                      <th className="text-center py-2 px-4 font-semibold text-gray-700">Estimated Time</th>
                                      <th className="text-center py-2 px-4 font-semibold text-gray-700">Status</th>
                                      <th className="text-center py-2 px-4 font-semibold text-gray-700">Difficulty</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-gray-200">
                                    {detailedReport.responses.map((response: any, idx: number) => (
                                      <tr key={idx} className="hover:bg-gray-50">
                                        <td className="py-2 px-4 font-medium">{response.questionOrder}</td>
                                        <td className="py-2 px-4">
                                          <div
                                            className="max-w-md text-gray-900 leading-relaxed break-words"
                                            dangerouslySetInnerHTML={{ __html: response.questionText || '' }}
                                          />
                                        </td>
                                        <td className="py-2 px-4 text-center">
                                          {response.expectedTimeSeconds}s
                                        </td>
                                        <td className="py-2 px-4 text-center">
                                          <span className={`font-medium ${
                                            response.estimatedTimeSeconds > response.expectedTimeSeconds * 1.5
                                              ? 'text-red-600'
                                              : response.estimatedTimeSeconds > response.expectedTimeSeconds
                                              ? 'text-yellow-600'
                                              : 'text-green-600'
                                          }`}>
                                            {response.estimatedTimeSeconds}s
                                          </span>
                                        </td>
                                        <td className="py-2 px-4 text-center">
                                          {response.isCorrect ? (
                                            <span className="px-2 py-1 bg-green-100 text-green-800 rounded text-xs font-medium">
                                              Correct
                                            </span>
                                          ) : (
                                            <span className="px-2 py-1 bg-red-100 text-red-800 rounded text-xs font-medium">
                                              Incorrect
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2 px-4 text-center">
                                          <span className="font-semibold">{response.difficulty}</span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : selectedAssessment && selectedStudentForReport ? (
                  <div className="bg-white rounded-lg shadow p-12 text-center">
                    <FileText className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                    <p className="text-gray-500">Click "Load Detailed Report" to view comprehensive analytics.</p>
                  </div>
                ) : null}
              </div>
          </>
        )}

        {assignedGrades.length === 0 && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 text-center">
            <p className="text-yellow-800">
              You don't have any assigned grades yet. Please contact your school administrator.
            </p>
          </div>
        )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default TeacherDashboard;