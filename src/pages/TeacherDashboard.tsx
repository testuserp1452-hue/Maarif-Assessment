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
  Users, Target, Search, ChevronLeft, ChevronRight,
  Brain, BarChart as BarChartIcon, Timer, Eye, ChevronDown, Plus
} from 'lucide-react';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend, ReferenceArea,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import GrowthOverTimeChart from '../components/GrowthOverTimeChart';
import MultiSelectDropdown from '../components/MultiSelectDropdown';
import OfflineAssessmentsPage from './OfflineAssessmentsPage';

interface Student {
  id: number;
  firstName: string;
  lastName: string;
  username: string;
  grade: { id: number; name: string };
  gradeSectionId?: number | null;
  gradeSectionName?: string | null;
  gradeSection?: { id: number; name: string } | null;
  grade_section_name?: string | null;
  studentId?: string | number | null;
  assessmentCount: number;
  averageGrowthMetricScore: number | null;
  maxGrowthMetricScore: number | null;
  minGrowthMetricScore: number | null;
  yoyGrowth?: number | null;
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
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [studentReports, setStudentReports] = useState<Record<number, any[]>>({});
  const [studentSubtab, setStudentSubtab] = useState<'roster' | 'profile' | 'compare'>('roster');
  const [studentRosterQuery, setStudentRosterQuery] = useState('');
  const [studentRosterBand, setStudentRosterBand] = useState<string>('All Bands');
  const [studentRosterPage, setStudentRosterPage] = useState(1);
  const [compareStudentAId, setCompareStudentAId] = useState<number | null>(null);
  const [compareStudentBId, setCompareStudentBId] = useState<number | null>(null);
  const [compareStudentReports, setCompareStudentReports] = useState<Record<number, any | null>>({});
  const initialTab =
    (searchParams.get('tab') as
      | 'overview'
      | 'reports'
      | 'students'
      | 'competencies'
      | 'dok'
      | 'lexile'
      | 'growth'
      | 'offline'
      | null) || 'overview';
  const [activeView, setActiveView] = useState<
    'overview' | 'reports' | 'students' | 'competencies' | 'dok' | 'lexile' | 'growth' | 'offline'
  >(initialTab);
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
  const [competencyHeatmap, setCompetencyHeatmap] = useState<{ rows: any[]; columns: { id: number; name: string }[] }>({ rows: [], columns: [] });
  const [competencyOverviewExpanded, setCompetencyOverviewExpanded] = useState<Set<number>>(new Set());

  // Teacher-level analytics (mirroring Admin overview reports)
  const [dokOverview, setDokOverview] = useState<{ dokLevels: Array<{ dokLevel: number; total: number; correct: number; pct: number }> } | null>(null);
  const [dokOverviewLoading, setDokOverviewLoading] = useState(false);
  const [lexileOverview, setLexileOverview] = useState<any | null>(null);
  const [lexileOverviewLoading, setLexileOverviewLoading] = useState(false);
  const [lexileAggregate, setLexileAggregate] = useState<{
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
  const [lexileGrowthData, setLexileGrowthData] = useState<{
    gradeLevel: number | null;
    benchmarkFloor: number | null;
    benchmarkTarget: number | null;
    periods: Array<{ year: number; assessmentPeriod: string; label: string; district: { n: number; median: number | null } }>;
    message?: string;
  } | null>(null);
  const [lexileGrowthLoading, setLexileGrowthLoading] = useState(false);
  const [bandCorrectness, setBandCorrectness] = useState<{
    bands: Array<{ band: string; total: number; correct: number; pct: number }>;
  } | null>(null);
  const [bandCorrectnessLoading, setBandCorrectnessLoading] = useState(false);
  const [competencyMasteryData, setCompetencyMasteryData] = useState<{
    competencyMastery: any[];
  } | null>(null);
  const [competencyMasteryLoading, setCompetencyMasteryLoading] = useState(false);
  const [allCompetencies, setAllCompetencies] = useState<Array<{ id: number; parent_id?: number | null; code: string; name: string }>>([]);
  const [growthData, setGrowthData] = useState<any | null>(null);
  const [growthLoading, setGrowthLoading] = useState(false);
  const [selectedFrameworkId, setSelectedFrameworkId] = useState<number | null>(null);
  const [competencyCompareSections, setCompetencyCompareSections] = useState<number[]>([]);

  // Single-student profile summary (used in Students tab when exactly one student is selected)
  const [studentProfileReport, setStudentProfileReport] = useState<any | null>(null);
  const [, setStudentProfileLoading] = useState(false);

  // Load single-student profile report (latest assessment) for Students tab
  useEffect(() => {
    if (activeView !== 'students') {
      setStudentProfileReport(null);
      setStudentProfileLoading(false);
      return;
    }
    if (selectedStudents.length !== 1) {
      setStudentProfileReport(null);
      setStudentProfileLoading(false);
      return;
    }
    const studentId = selectedStudents[0];
    const reportsForStudent = studentReports[studentId] || [];
    if (!reportsForStudent.length) {
      setStudentProfileReport(null);
      setStudentProfileLoading(false);
      return;
    }

    // Sort by dateTaken (fallback to year/assessmentPeriod if needed)
    const sorted = [...reportsForStudent].sort((a: any, b: any) => {
      const da = a.dateTaken ? new Date(a.dateTaken).getTime() : 0;
      const db = b.dateTaken ? new Date(b.dateTaken).getTime() : 0;
      if (da && db && da !== db) return da - db;
      const ya = Number(a.year) || 0;
      const yb = Number(b.year) || 0;
      if (ya !== yb) return ya - yb;
      const order = { BOY: 1, MOY: 2, EOY: 3 } as Record<string, number>;
      const pa = String(a.assessmentPeriod || a.assessment_period || '').toUpperCase();
      const pb = String(b.assessmentPeriod || b.assessment_period || '').toUpperCase();
      return (order[pa] || 0) - (order[pb] || 0);
    });

    const latest = sorted[sorted.length - 1];
    if (!latest?.id) {
      setStudentProfileReport(null);
      setStudentProfileLoading(false);
      return;
    }

    setStudentProfileLoading(true);
    teacherDashboardAPI
      .getDetailedReport(latest.id, studentId)
      .then((data) => setStudentProfileReport(data))
      .catch(() => setStudentProfileReport(null))
      .finally(() => setStudentProfileLoading(false));
  }, [activeView, selectedStudents, studentReports]);

  // Keep activeView in sync with ?tab= URL parameter
  useEffect(() => {
    const tab = searchParams.get('tab') as
      | 'overview'
      | 'reports'
      | 'students'
      | 'competencies'
      | 'dok'
      | 'lexile'
      | 'growth'
      | 'offline'
      | null;
    if (tab && tab !== activeView) {
      setActiveView(tab);
    }
  }, [searchParams]);

  const handleViewChange = (view: 'overview' | 'reports' | 'students' | 'competencies' | 'dok' | 'lexile' | 'growth' | 'offline') => {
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
      // All Grades: load sections from every assigned grade
      const gradeIds = grades.map((g: any) => g.id);
      Promise.all(gradeIds.map((gid: number) => gradesAPI.getSections(gid))).then((results) => {
        if (cancelled) return;
        const combined: Array<{ id: number; name: string; display_name: string }> = [];
        results.forEach((arr: any[]) => {
          if (Array.isArray(arr)) {
            arr.forEach((sec: any) => {
              combined.push({
                id: sec.id,
                name: sec.name,
                // Use the section's own display_name (which already includes grade when needed)
                display_name: sec.display_name || sec.name || `Section ${sec.id}`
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
    }
  }, [selectedGrade, selectedSection, selectedSubject, dashboardData]);

  useEffect(() => {
    // When filters change, keep the student selection coherent with the new roster.
    clearSelection();
  }, [selectedGrade, selectedSection, selectedSubject]);

  useEffect(() => {
    if (!dashboardData?.assigned_grades?.length) return;
    teacherDashboardAPI.getUpcomingAssignments(selectedGrade ?? undefined).then((data: any) => {
      setUpcomingAssignments(data.assignments || []);
    }).catch(() => setUpcomingAssignments([]));
  }, [dashboardData, selectedGrade]);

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

    setLexileOverviewLoading(true);
    teacherDashboardAPI
      .getLexileDistribution({ gradeId, subjectId })
      .then((data) => setLexileOverview(data || null))
      .catch(() => setLexileOverview(null))
      .finally(() => setLexileOverviewLoading(false));

    // Lexile aggregate (across grades) only when no specific grade is selected
    setLexileAggregateLoading(true);
    teacherDashboardAPI
      .getLexileAggregate({})
      .then((data) => setLexileAggregate(data || null))
      .catch(() => setLexileAggregate(null))
      .finally(() => setLexileAggregateLoading(false));

    // Lexile growth over time (teacher-scoped) — only when a specific grade is selected
    if (gradeId) {
      setLexileGrowthLoading(true);
      teacherDashboardAPI
        .getLexileGrowthOverTime({ gradeId, subjectId })
        .then((data) => setLexileGrowthData(data || null))
        .catch(() => setLexileGrowthData(null))
        .finally(() => setLexileGrowthLoading(false));
    } else {
      setLexileGrowthData(null);
      setLexileGrowthLoading(false);
    }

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

  // Load DOK overview when Grade / Section / Subject filters change
  useEffect(() => {
    const gradeId = selectedGrade ?? undefined;
    const sectionId = selectedSection ?? undefined;
    const sectionIds = competencyCompareSections.length ? competencyCompareSections : undefined;
    const subjectId = selectedSubject ?? undefined;

    setDokOverviewLoading(true);
    teacherDashboardAPI
      .getDokOverview({ gradeId, sectionId, sectionIds, subjectId })
      .then((data) => setDokOverview(data || null))
      .catch(() => setDokOverview(null))
      .finally(() => setDokOverviewLoading(false));
  }, [selectedGrade, selectedSubject, selectedSection, competencyCompareSections.join(',')]);

  // Load growth metric data (teacher-scoped) when Growth tab is active
  useEffect(() => {
    if (activeView !== 'growth') return;
    const gradeId = selectedGrade ?? undefined;
    const subjectId = selectedSubject ?? undefined;
    setGrowthLoading(true);
    teacherDashboardAPI
      .getGrowthData({ gradeId, subjectId })
      .then((data) => setGrowthData(data || null))
      .catch(() => setGrowthData(null))
      .finally(() => setGrowthLoading(false));
  }, [activeView, selectedGrade, selectedSubject]);

  const filteredGrowthData = useMemo(() => {
    if (!growthData) return null;
    const selectedSectionIds = competencyCompareSections.length ? competencyCompareSections : null;
    if (!selectedSectionIds) {
      return growthData;
    }
    const allowed = new Set(selectedSectionIds.map((id) => Number(id)));
    const schoolAverages =
      growthData.schoolAverages?.filter(
        (row: any) => row.schoolId != null && allowed.has(Number(row.schoolId))
      ) ?? [];
    return {
      ...growthData,
      schoolAverages
    };
  }, [growthData, competencyCompareSections]);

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

  const getCompetencyTotals = (c: any) => {
    const proficient = Number(c.proficient_count || 0);
    const developing = Number(c.developing_count || 0);
    const struggling = Number(c.struggling_count || 0);
    const total = proficient + developing + struggling;
    return { proficient, total };
  };

  /** Parent score is derived from children (weighted by totals). */
  const getDerivedCompetencyPct = (competencyId: number, masteryList: any[]) => {
    const idSet = new Set<number>((masteryList || []).map((m: any) => Number(m.competency_id)));
    const byId = new Map<number, any>((masteryList || []).map((m: any) => [Number(m.competency_id), m]));

    const dfs = (id: number): { proficient: number; total: number } => {
      const children = allCompetencies.filter((c) => (c.parent_id ?? 0) === id && idSet.has(Number(c.id)));
      if (children.length > 0) {
        return children.reduce(
          (acc, ch) => {
            const t = dfs(Number(ch.id));
            acc.proficient += t.proficient;
            acc.total += t.total;
            return acc;
          },
          { proficient: 0, total: 0 }
        );
      }
      const leaf = byId.get(id);
      if (!leaf) return { proficient: 0, total: 0 };
      return getCompetencyTotals(leaf);
    };

    const t = dfs(Number(competencyId));
    return t.total > 0 ? Math.round((t.proficient / t.total) * 100) : 0;
  };

  // Section comparison is now controlled via MultiSelectDropdown; helper removed.

  const competencyRadarData = useMemo(() => {
    if (!competencyHeatmap.rows.length) {
      return { data: [] as any[], sectionNames: [] as string[] };
    }

    const sectionNames = Array.from(
      new Map(
        (competencyHeatmap.rows as any[]).map((r) => [
          r.sectionName,
          r.sectionName as string
        ])
      ).values()
    )
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 6);

    // Prefer top-level children of selected framework; fallback to heatmap columns
    const directChildren =
      selectedFrameworkId && allCompetencies.length
        ? allCompetencies.filter((c) => (c.parent_id ?? 0) === selectedFrameworkId)
        : [];

    const competencies =
      directChildren.length > 0
        ? directChildren.map((c) => ({ id: c.id, name: c.name || c.code || `C${c.id}` }))
        : (competencyHeatmap.columns || []).map((c) => ({ id: c.id, name: c.name }));

    const getPct = (sectionName: string, competencyId: number) => {
      const matches = (competencyHeatmap.rows as any[]).filter(
        (r) =>
          r.sectionName === sectionName && Number(r.competencyId) === Number(competencyId)
      );
      if (!matches.length) return null;
      const nums = matches
        .map((m) => (m.proficientPct != null ? Number(m.proficientPct) : null))
        .filter((v) => v != null && !Number.isNaN(v as number)) as number[];
      if (!nums.length) return null;
      return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
    };

    const data: any[] = competencies.slice(0, 8).map((c) => {
      const label = c.name.length > 18 ? `${c.name.slice(0, 18)}…` : c.name;
      const row: any = { competency: label };
      sectionNames.forEach((sec) => {
        row[sec] = getPct(sec, c.id);
      });
      return row;
    });

    return { data, sectionNames };
  }, [competencyHeatmap, selectedFrameworkId, allCompetencies]);

  const competencyGroupedBySection = useMemo(() => {
    if (!competencyHeatmap?.rows?.length) return { sections: [] as string[], data: [] as any[] };

    const sectionNames = Array.from(
      new Map(
        (competencyHeatmap.rows as any[]).map((r) => [
          r.sectionName,
          r.sectionName as string
        ])
      ).values()
    ).sort((a, b) => a.localeCompare(b));

    // Prefer top-level children of the selected framework; fallback to heatmap columns
    const directChildren =
      selectedFrameworkId && allCompetencies.length
        ? allCompetencies.filter((c) => (c.parent_id ?? 0) === selectedFrameworkId)
        : [];

    const competencies =
      directChildren.length > 0
        ? directChildren.map((c) => ({ id: c.id, name: c.name || c.code || `C${c.id}` }))
        : (competencyHeatmap.columns || []).map((c) => ({ id: c.id, name: c.name }));

    const getPct = (sectionName: string, competencyId: number) => {
      const matches = (competencyHeatmap.rows as any[]).filter(
        (r) =>
          r.sectionName === sectionName && Number(r.competencyId) === Number(competencyId)
      );
      if (!matches.length) return null;
      const nums = matches
        .map((m) => (m.proficientPct != null ? Number(m.proficientPct) : null))
        .filter((v) => v != null && !Number.isNaN(v as number)) as number[];
      if (!nums.length) return null;
      return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
    };

    const data = competencies.slice(0, 8).map((c) => {
      const label = c.name.length > 18 ? `${c.name.slice(0, 18)}…` : c.name;
      const row: any = { competency: label };
      sectionNames.forEach((sec) => {
        row[sec] = getPct(sec, c.id);
      });
      return row;
    });

    return { sections: sectionNames, data };
  }, [competencyHeatmap, selectedFrameworkId, allCompetencies]);

  const competencySnapshot = useMemo(() => {
    if (!competencyHeatmap?.rows?.length) return null;

    const byComp = new Map<
      string,
      { sum: number; count: number; min: number; minSection: string | null }
    >();

    for (const r of competencyHeatmap.rows as any[]) {
      const name = String(r.competencyName || r.competency || '').trim();
      const pct = r?.proficientPct != null ? Number(r.proficientPct) : null;
      if (!name) continue;
      if (pct == null || Number.isNaN(pct)) continue;
      const rec = byComp.get(name) ?? { sum: 0, count: 0, min: 101, minSection: null as string | null };
      rec.sum += pct;
      rec.count += 1;
      if (pct < rec.min) {
        rec.min = pct;
        rec.minSection = String(r.sectionName || '');
      }
      byComp.set(name, rec);
    }

    const avgs = Array.from(byComp.entries())
      .map(([name, v]) => ({ name, avg: v.count ? Math.round(v.sum / v.count) : null, min: v.min, minSection: v.minSection }))
      .filter((x) => x.avg != null) as Array<{ name: string; avg: number; min: number; minSection: string | null }>;

    if (!avgs.length) return null;
    const weakest = [...avgs].sort((a, b) => a.avg - b.avg)[0];
    const strongest = [...avgs].sort((a, b) => b.avg - a.avg)[0];
    return { weakest, strongest };
  }, [competencyHeatmap]);

  const competencySectionMatrix = useMemo(() => {
    if (!competencyHeatmap?.rows?.length || !competencyHeatmap?.columns?.length) {
      return null as null | {
        sectionNames: string[];
        rows: Array<{
          competencyId: number;
          competencyName: string;
          values: Array<number | null>;
          avg: number | null;
          action: 'Sustain' | 'Maintain' | 'Reinforce' | 'Priority';
        }>;
        focus: {
          weakest: { name: string; avg: number } | null;
          strongest: { name: string; avg: number } | null;
          weakSections: Array<{ sectionName: string; pct: number }>;
        };
        recommendations: Array<{ title: string; avg: number; tone: 'priority' | 'reinforce' | 'maintain'; bullets: string[] }>;
      };
    }

    const sectionNames = Array.from(
      new Map(
        (competencyHeatmap.rows as any[]).map((r) => [r.sectionName, r.sectionName as string])
      ).values()
    )
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 6);

    const comps = competencyHeatmap.columns; // already top N by frequency

    const getCellPct = (sectionName: string, competencyId: number) => {
      const matches = (competencyHeatmap.rows as any[]).filter(
        (r) =>
          r.sectionName === sectionName && Number(r.competencyId) === Number(competencyId)
      );
      if (!matches.length) return null;
      const nums = matches
        .map((m) => (m.proficientPct != null ? Number(m.proficientPct) : null))
        .filter((v) => v != null && !Number.isNaN(v as number)) as number[];
      if (!nums.length) return null;
      return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
    };

    const actionFromAvg = (avg: number | null) => {
      if (avg == null) return 'Maintain' as const;
      if (avg >= 70) return 'Sustain' as const;
      if (avg >= 55) return 'Maintain' as const;
      if (avg >= 40) return 'Reinforce' as const;
      return 'Priority' as const;
    };

    const rows = comps.map((c) => {
      const values = sectionNames.map((sec) => getCellPct(sec, c.id));
      const nums = values.filter((v): v is number => v != null);
      const avg = nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null;
      return {
        competencyId: c.id,
        competencyName: c.name,
        values,
        avg,
        action: actionFromAvg(avg)
      };
    });

    const ranked = rows
      .filter((r) => r.avg != null)
      .map((r) => ({ name: r.competencyName, avg: r.avg as number, id: r.competencyId }))
      .sort((a, b) => a.avg - b.avg);

    const weakest = ranked[0] ?? null;
    const strongest = ranked.length ? ranked[ranked.length - 1] : null;

    const weakSections =
      weakest != null
        ? sectionNames
          .map((sec, idx) => ({ sectionName: sec, pct: rows.find((r) => r.competencyId === weakest.id)?.values[idx] }))
          .filter((x): x is { sectionName: string; pct: number } => x.pct != null)
          .filter((x) => x.pct < 55)
          .sort((a, b) => a.pct - b.pct)
          .slice(0, 3)
        : [];

    const recommendations = ranked.slice(0, 3).map((r) => {
      const tone = r.avg < 45 ? 'priority' : r.avg < 55 ? 'reinforce' : 'maintain';
      const bullets =
        tone === 'priority'
          ? [
            '2 explicit lessons per week for 2–4 weeks',
            'Sentence-combining + error-analysis practice',
            'Use short daily checks (5 questions) to track growth',
            'Reteach the most-missed subskills first'
          ]
          : tone === 'reinforce'
            ? [
              'Mix spiral review into warm-ups (10 minutes/day)',
              'Small-group rotations using targeted practice sets',
              'Use retrieval practice + quick exit tickets',
              'Reassess after 2 weeks and adjust'
            ]
            : [
              'Maintain current approach; add stretch tasks for top 20%',
              'Share effective strategies across sections',
              'Monitor lower quartile students closely',
              'Keep weekly checks to sustain performance'
            ];
      return {
        title:
          tone === 'priority'
            ? `${r.name} — Priority (avg ${r.avg}%)`
            : tone === 'reinforce'
              ? `${r.name} — Reinforce (avg ${r.avg}%)`
              : `${r.name} — Maintain (avg ${r.avg}%)`,
        avg: r.avg,
        tone,
        bullets
      };
    });

    return {
      sectionNames,
      rows,
      focus: { weakest: weakest ? { name: weakest.name, avg: weakest.avg } : null, strongest: strongest ? { name: strongest.name, avg: strongest.avg } : null, weakSections },
      recommendations
    };
  }, [competencyHeatmap]);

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
      // Map the response to use Growth Metric Score naming and normalized section fields
      const mappedStudents = (response.students || []).map((s: any) => ({
        id: s.id,
        firstName: s.firstName,
        lastName: s.lastName,
        username: s.username,
        grade: s.grade,
        gradeSectionId: s.gradeSectionId ?? null,
        gradeSectionName: s.gradeSectionName ?? null,
        gradeSection:
          s.gradeSectionId != null
            ? { id: s.gradeSectionId, name: s.gradeSectionName || `Section ${s.gradeSectionId}` }
            : null,
        grade_section_name: s.gradeSectionName ?? null,
        studentId: s.studentId ?? null,
        assessmentCount: s.assessmentCount,
        averageGrowthMetricScore: s.averageRitScore,
        maxGrowthMetricScore: s.maxRitScore,
        minGrowthMetricScore: s.minRitScore,
        yoyGrowth: s.yoyGrowth ?? null,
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

  useEffect(() => {
    // Do NOT auto-navigate away from the roster when users are checkbox-selecting.
    // Only enforce valid states when the current subtab becomes impossible.
    if (selectedStudents.length === 0) {
      setStudentSubtab('roster');
      return;
    }
    if (studentSubtab === 'profile' && selectedStudents.length !== 1) {
      setStudentSubtab('roster');
      return;
    }
    if (studentSubtab === 'compare' && selectedStudents.length < 2) {
      setStudentSubtab('roster');
      return;
    }
  }, [selectedStudents.length, studentSubtab]);

  useEffect(() => {
    if (studentSubtab !== 'compare') return;
    const ids = selectedStudents.slice(0, 4);
    if (ids.length >= 2) {
      setCompareStudentAId((prev) => (prev && ids.includes(prev) ? prev : ids[0]));
      setCompareStudentBId((prev) => (prev && ids.includes(prev) ? prev : ids[1]));
    } else {
      setCompareStudentAId(null);
      setCompareStudentBId(null);
    }
  }, [studentSubtab, selectedStudents]);

  useEffect(() => {
    if (studentSubtab !== 'compare') return;
    const aId = compareStudentAId;
    const bId = compareStudentBId;
    const ids = [aId, bId].filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
    if (ids.length === 0) return;

    let cancelled = false;
    (async () => {
      const next: Record<number, any | null> = {};
      for (const sid of ids) {
        const list = studentReports[sid] || [];
        const sorted = [...list].sort((x: any, y: any) => {
          const dx = x.dateTaken ? new Date(x.dateTaken).getTime() : 0;
          const dy = y.dateTaken ? new Date(y.dateTaken).getTime() : 0;
          return dy - dx;
        });
        const latest = sorted.find((r: any) => r?.id);
        if (!latest?.id) {
          next[sid] = null;
          continue;
        }
        try {
          const data = await teacherDashboardAPI.getDetailedReport(latest.id, sid);
          next[sid] = data;
        } catch {
          next[sid] = null;
        }
      }
      if (!cancelled) {
        setCompareStudentReports((prev) => ({ ...prev, ...next }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [studentSubtab, compareStudentAId, compareStudentBId, studentReports]);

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

  const studentBandCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of students) {
      const raw = s.averageGrowthMetricScore;
      const score = raw != null ? Number(raw) : null;
      if (score == null || Number.isNaN(score)) continue;
      const band = getScoreInterpretation(score).label;
      counts[band] = (counts[band] || 0) + 1;
    }
    return counts;
  }, [students]);

  const selectedStudentObjects = useMemo(
    () => selectedStudents.map((id) => students.find((s) => s.id === id)).filter(Boolean) as Student[],
    [selectedStudents, students]
  );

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

    const avgFromBands = (bands: number[]) => {
      const mids = [125, 175, 228, 278, 325];
      const totalPct = bands.reduce((a, v) => a + v, 0) || 1;
      const weighted =
        bands.reduce((acc, v, i) => acc + v * mids[i], 0) / totalPct;
      return Math.round(weighted);
    };

    // Order chronologically: earlier period first, later period second (e.g. EOY 2025 then BOY 2026)
    const chronologicalOrder = (c: Cohort) => c.year * 2 + (c.period === 'EOY' ? 1 : 0);
    const first = chronologicalOrder(latestBoy) < chronologicalOrder(latestEoy) ? latestBoy : latestEoy;
    const second = first === latestBoy ? latestEoy : latestBoy;
    const firstBands = buildBandsPct(first);
    const secondBands = buildBandsPct(second);

    return {
      earlier: {
        label: `${first.period} ${first.year}`,
        avg: avgFromBands(firstBands),
        bands: firstBands
      },
      later: {
        label: `${second.period} ${second.year}`,
        avg: avgFromBands(secondBands),
        bands: secondBands
      }
    };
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

    // Per-section: unique students with at least one report (for completion %)
    const sectionStudentsWithReport = new Map<string, Set<number>>();

    // From reports: BOY / EOY averages per section + completion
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
      const sid = r.student?.id ?? r.student_id;
      if (sid != null) {
        let set = sectionStudentsWithReport.get(key);
        if (!set) {
          set = new Set();
          sectionStudentsWithReport.set(key, set);
        }
        set.add(Number(sid));
      }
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
        const completionCount = sectionStudentsWithReport.get(r.sectionName)?.size ?? 0;
        const completionPct =
          r.students > 0 ? Math.round((completionCount / r.students) * 100) : null;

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
          completionPct,
          completionCount,
          action
        };
      })
      .sort((a, b) => a.sectionName.localeCompare(b.sectionName));

    if (!rows.length) return { rows: [], summary: null as any };

    const summary = rows.reduce(
      (acc, r) => {
        acc.students += r.students;
        acc.completionCount += r.completionCount ?? 0;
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
        completionCount: 0,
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
    const allCompletionPct =
      summary.students > 0 ? Math.round((summary.completionCount / summary.students) * 100) : null;

    const summaryRow = {
      sectionName: 'All Sections',
      students: summary.students,
      avgScore: allAvgScore,
      boyAvg: allBoyAvg,
      eoyAvg: allEoyAvg,
      growth: allGrowth,
      beginning: summary.beginning,
      profPlusPct: allProfPlusPct,
      completionPct: allCompletionPct,
      action: null as string | null
    };

    return { rows, summary: summaryRow };
  }, [students, reports]);

  const actionRequired = useMemo(() => {
    type Tone = 'urgent' | 'warn' | 'info' | 'good';
    type Item = { tone: Tone; title: string; body: string };

    const items: Item[] = [];

    // Helpers
    const sectionKeyFromStudent = (s: any) =>
      (s.gradeSectionName as string) ||
      (s.grade?.name ? `${s.grade.name} – No section` : 'No section');

    const sectionKeyFromReport = (r: any) =>
      r.gradeSection?.name || (r.grade?.name ? `${r.grade.name} – No section` : 'No section');

    const studentName = (s: any) =>
      [s?.firstName, s?.lastName].filter(Boolean).join(' ').trim() || s?.username || `Student ${s?.id}`;

    // 1) Students with no growth for 2 consecutive periods (needs 3 points)
    const byStudent = new Map<number, Array<{ t: number; score: number; sectionName: string }>>();
    const periodOrder = (p: string) => (p === 'BOY' ? 1 : p === 'MOY' ? 2 : p === 'EOY' ? 3 : 99);

    for (const r of reports as any[]) {
      const sid = r?.student?.id ?? r?.student_id;
      if (sid == null) continue;
      const year = Number(r?.year);
      const p = String(r?.assessmentPeriod || r?.assessment_period || '').toUpperCase();
      const scoreRaw = r?.ritScore ?? r?.rit_score;
      const score = scoreRaw != null ? Number(scoreRaw) : null;
      if (!year || Number.isNaN(year) || !p || score == null || Number.isNaN(score)) continue;

      const t = year * 10 + periodOrder(p);
      const arr = byStudent.get(Number(sid)) ?? [];
      arr.push({ t, score, sectionName: sectionKeyFromReport(r) });
      byStudent.set(Number(sid), arr);
    }

    const noGrowth = Array.from(byStudent.entries())
      .map(([sid, pts]) => {
        const sorted = pts.sort((a, b) => a.t - b.t);
        const last = sorted[sorted.length - 1];
        if (!last || sorted.length < 3) return null;
        const a = sorted[sorted.length - 3];
        const b = sorted[sorted.length - 2];
        const c = sorted[sorted.length - 1];
        const d1 = b.score - a.score;
        const d2 = c.score - b.score;
        if (d1 <= 0 && d2 <= 0) return { sid, sectionName: last.sectionName };
        return null;
      })
      .filter(Boolean) as Array<{ sid: number; sectionName: string }>;

    if (noGrowth.length > 0) {
      const bySection = new Map<string, number[]>();
      for (const e of noGrowth) {
        const arr = bySection.get(e.sectionName) ?? [];
        arr.push(e.sid);
        bySection.set(e.sectionName, arr);
      }
      const top = Array.from(bySection.entries()).sort((a, b) => b[1].length - a[1].length)[0];
      if (top) {
        const [sec, sids] = top;
        const nameMap = new Map<number, any>((students as any[]).map(s => [Number(s.id), s]));
        const names = sids
          .map(id => nameMap.get(id))
          .filter(Boolean)
          .slice(0, 3)
          .map(studentName);
        items.push({
          tone: 'urgent',
          title: `${sids.length} student${sids.length === 1 ? '' : 's'} — ${sec} · no growth in 2 periods`,
          body:
            names.length > 0
              ? `${names.join(', ')}${sids.length > 3 ? ' + more' : ''} — schedule quick 1:1 check-ins and adjust supports.`
              : `Identify these students and schedule quick 1:1 check-ins to adjust supports.`
        });
      }
    }

    // 2) Weakest competency overall (by average proficient %)
    if (competencyHeatmap?.rows?.length) {
      const byComp = new Map<string, { sum: number; count: number }>();
      for (const r of competencyHeatmap.rows as any[]) {
        const name = String(r.competencyName || '').trim();
        const pct = r?.proficientPct != null ? Number(r.proficientPct) : null;
        if (!name) continue;
        if (pct == null || Number.isNaN(pct)) continue;
        const rec = byComp.get(name) ?? { sum: 0, count: 0 };
        rec.sum += pct;
        rec.count += 1;
        byComp.set(name, rec);
      }
      const weakest = Array.from(byComp.entries())
        .map(([name, v]) => ({ name, avg: v.count ? Math.round(v.sum / v.count) : null }))
        .filter(x => x.avg != null)
        .sort((a, b) => (a.avg as number) - (b.avg as number))[0];

      if (weakest?.avg != null) {
        items.push({
          tone: weakest.avg < 45 ? 'urgent' : 'warn',
          title: `${weakest.name} avg ${weakest.avg}% — weakest competency overall`,
          body: `Plan a short targeted reteach cycle (2 weeks) and re-check with quick exit tickets.`
        });
      }

      const below55 = Array.from(byComp.entries())
        .map(([name, v]) => ({ name, avg: v.count ? Math.round(v.sum / v.count) : null }))
        .filter(x => x.avg != null && (x.avg as number) < 55)
        .sort((a, b) => (a.avg as number) - (b.avg as number));

      const sharedWeak = below55.find(x => x.name !== weakest?.name);
      if (sharedWeak?.avg != null) {
        items.push({
          tone: 'info',
          title: `${sharedWeak.name} below 55% across sections`,
          body: `Make it a shared routine: add 10 minutes/day of practice and spiral review questions.`
        });
      }
    }

    // 3) Lowest completion section
    if (sectionPerformanceSummary?.rows?.length) {
      const withCompletion = sectionPerformanceSummary.rows
        .filter((r: any) => r.completionPct != null && r.students > 0)
        .sort((a: any, b: any) => (a.completionPct ?? 999) - (b.completionPct ?? 999));
      const lowest = withCompletion[0];
      if (lowest?.completionPct != null) {
        const missing =
          (lowest.students ?? 0) - (lowest.completionCount ?? Math.round(((lowest.completionPct ?? 0) / 100) * (lowest.students ?? 0)));
        items.push({
          tone: lowest.completionPct < 70 ? 'warn' : 'info',
          title: `${lowest.sectionName} completion ${lowest.completionPct}% — lowest in your classes`,
          body: `${missing > 0 ? `${missing} student${missing === 1 ? '' : 's'} ` : 'Some students '}have not completed recent assessments. Follow up and remove blockers.`
        });
      }
    }

    // 4) Advanced-ready students (based on current Growth Metric score band)
    const advancedBySection = new Map<string, { ids: number[] }>();
    for (const s of students as any[]) {
      const scoreRaw = s?.averageGrowthMetricScore;
      const score = scoreRaw != null ? Number(scoreRaw) : null;
      if (score == null || Number.isNaN(score)) continue;
      const interp = getScoreInterpretation(score);
      if (interp.label !== 'Advanced') continue;
      const sec = sectionKeyFromStudent(s);
      const rec = advancedBySection.get(sec) ?? { ids: [] };
      rec.ids.push(Number(s.id));
      advancedBySection.set(sec, rec);
    }
    const topAdvanced = Array.from(advancedBySection.entries()).sort((a, b) => b[1].ids.length - a[1].ids.length)[0];
    if (topAdvanced && topAdvanced[1].ids.length >= 3) {
      const [sec, rec] = topAdvanced;
      const byId = new Map<number, any>((students as any[]).map(s => [Number(s.id), s]));
      const names = rec.ids
        .map(id => byId.get(id))
        .filter(Boolean)
        .slice(0, 3)
        .map(studentName);
      items.push({
        tone: 'good',
        title: `${rec.ids.length} Advanced students in ${sec} — ready for enrichment`,
        body: `${names.join(', ')}${rec.ids.length > 3 ? ' + more' : ''} — consider extension projects or independent research options.`
      });
    }

    return items.slice(0, 5);
  }, [students, reports, competencyHeatmap, sectionPerformanceSummary]);

  const topAndBottomStudents = useMemo(() => {
    const withScores = students
      .map(s => ({
        ...s,
        score: s.averageGrowthMetricScore != null ? Number(s.averageGrowthMetricScore) : null
      }))
      .filter(s => s.score != null && !Number.isNaN(s.score)) as Array<Student & { score: number }>;

    if (!withScores.length) return { top: [] as Array<Student & { score: number }>, bottom: [] as Array<Student & { score: number }> };

    const sorted = [...withScores].sort((a, b) => b.score - a.score);
    const top = sorted.slice(0, 5);
    let bottomSource = sorted.slice(-5);
    // Avoid duplicating students if there are fewer than 10 with scores
    const topIds = new Set(top.map(s => s.id));
    bottomSource = bottomSource.filter(s => !topIds.has(s.id));
    const bottom = bottomSource.reverse();
    return { top, bottom };
  }, [students]);

  const overallCompletionPct = useMemo(() => {
    if (!students.length || !reports?.length) return null;
    const idsWithReport = new Set(
      (reports as any[])
        .map((r: any) => r.student?.id ?? r.student_id)
        .filter((id: any) => id != null)
        .map(Number)
    );
    return Math.round((idsWithReport.size / students.length) * 100);
  }, [students.length, reports]);

  const growthOverTime = useMemo(() => {
    // Aggregate average RIT by period/year, for current filters (single overall line).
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

  // Per-grade growth over time: one line per grade (all sections in that grade averaged).
  const growthOverTimeByGrade = useMemo(() => {
    if (!reports?.length) return { data: [] as Array<Record<string, string | number>>, grades: [] as string[] };
    const gradePeriodMap = new Map<string, Map<string, { n: number; sum: number }>>();
    const periodOrder = new Map<string, { year: number; period: string }>();

    for (const r of reports as any[]) {
      const year = Number(r?.year);
      const period = String(r?.assessmentPeriod || r?.assessment_period || '').toUpperCase();
      const score = r?.ritScore != null ? Number(r.ritScore) : r?.rit_score != null ? Number(r.rit_score) : null;
      if (!year || !period || score == null || Number.isNaN(score)) continue;

      const gradeName = r.grade?.name ?? 'Unknown';
      const periodKey = `${year}-${period}`;
      if (!periodOrder.has(periodKey)) periodOrder.set(periodKey, { year, period });

      let gradeMap = gradePeriodMap.get(gradeName);
      if (!gradeMap) {
        gradeMap = new Map();
        gradePeriodMap.set(gradeName, gradeMap);
      }
      const rec = gradeMap.get(periodKey) ?? { n: 0, sum: 0 };
      rec.n += 1;
      rec.sum += score;
      gradeMap.set(periodKey, rec);
    }

    const orderPeriod = (p: string) => (p === 'BOY' ? 1 : p === 'EOY' ? 2 : 99);
    const sortedPeriods = [...periodOrder.entries()]
      .sort(
        (a, b) =>
          a[1].year - b[1].year || orderPeriod(a[1].period) - orderPeriod(b[1].period)
      )
      .map(([k, v]) => ({ key: k, name: `${v.period} ${v.year}` }));

    const grades = [...gradePeriodMap.keys()].sort();
    const data = sortedPeriods.map(({ key: periodKey, name }) => {
      const row: Record<string, string | number> = { name };
      grades.forEach((gradeName) => {
        const gradeMap = gradePeriodMap.get(gradeName)!;
        const rec = gradeMap.get(periodKey);
        const value =
          rec && rec.n > 0 ? Math.round(rec.sum / rec.n) : (null as unknown as number);
        row[gradeName] = value;
      });
      return row;
    });

    return { data, grades };
  }, [reports]);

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
    setStudentSubtab('roster');
  };

  // (Student compare/profile charts are built inline to match the redesign.)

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

  const rosterFilteredStudents = useMemo(() => {
    const q = studentRosterQuery.trim().toLowerCase();
    return students.filter((s) => {
      const name = ([s.firstName, s.lastName].filter(Boolean).join(' ') || s.username || '').toLowerCase();
      if (q && !name.includes(q)) return false;
      if (studentRosterBand !== 'All Bands') {
        const score = s.averageGrowthMetricScore != null ? Number(s.averageGrowthMetricScore) : null;
        if (score == null || Number.isNaN(score)) return false;
        const band = getScoreInterpretation(score).label;
        if (band !== studentRosterBand) return false;
      }
      return true;
    });
  }, [students, studentRosterQuery, studentRosterBand]);

  const rosterTotalPages = Math.max(1, Math.ceil(rosterFilteredStudents.length / studentsPerPage));
  const rosterStartIndex = (studentRosterPage - 1) * studentsPerPage;
  const rosterEndIndex = rosterStartIndex + studentsPerPage;
  const rosterPaginatedStudents = rosterFilteredStudents.slice(rosterStartIndex, rosterEndIndex);

  useEffect(() => {
    setStudentRosterPage(1);
  }, [studentRosterQuery, studentRosterBand, selectedGrade, selectedSection, selectedSubject]);

  const handleRosterPageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= rosterTotalPages) {
      setStudentRosterPage(newPage);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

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
                  <div className="flex items-center gap-2 min-w-[250px]">
                    <label className="text-sm font-semibold text-gray-700 whitespace-nowrap">
                      Section
                    </label>
                    <div className="w-full">
                      <MultiSelectDropdown
                        label=""
                        options={sections}
                        selectedIds={competencyCompareSections}
                        onChange={(ids) => {
                          setCompetencyCompareSections(ids);
                          setSelectedSection(ids.length ? ids[0] : null);
                          setSelectedStudents([]);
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

                {/* KPI row — design: Total Students, Avg Proficient+, Avg YoY Growth, Need Urgent Support, Completion Rate, Upcoming Assessments */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className="text-2xl font-semibold text-gray-900">{students.length}</div>
                    <div className="text-xs text-gray-500 mt-1">Total Students</div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className="text-2xl font-semibold text-emerald-600">{bandKpis.withScores ? `${bandKpis.profPlusPct}%` : '—'}</div>
                    <div className="text-xs text-gray-500 mt-1">Avg Proficient+</div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className={`text-2xl font-semibold ${avgYoYGrowth != null && avgYoYGrowth >= 0 ? 'text-violet-600' : 'text-rose-500'}`}>
                      {avgYoYGrowth != null ? `${avgYoYGrowth >= 0 ? '+' : ''}${avgYoYGrowth}` : '—'}
                    </div>
                    <div className="text-xs text-gray-500 mt-1">Avg YoY Growth</div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className="text-2xl font-semibold text-rose-500">{bandKpis.beginning}</div>
                    <div className="text-xs text-gray-500 mt-1">Need Urgent Support</div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className="text-2xl font-semibold text-sky-500">{overallCompletionPct != null ? `${overallCompletionPct}%` : '—'}</div>
                    <div className="text-xs text-gray-500 mt-1">Completion Rate</div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className="text-2xl font-semibold text-amber-500">{upcomingAssignments.length}</div>
                    <div className="text-xs text-gray-500 mt-1">Upcoming Assessments</div>
                  </div>
                </div>

                {/* Grade / Section wise cards — only show when section has meaningful data */}
                {(() => {
                  const rowsWithData = sectionPerformanceSummary.rows.filter(
                    (row) =>
                      row.avgScore != null ||
                      (row.profPlusPct != null && row.profPlusPct > 0) ||
                      (row.completionPct != null && row.completionPct > 0)
                  );
                  if (rowsWithData.length === 0) return null;
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-6">
                      {rowsWithData.map((row) => {
                        const bandLabel = row.avgScore != null ? getScoreInterpretation(row.avgScore).label : null;
                        const bandColor =
                          bandLabel && (BAND_LABELS as readonly string[]).includes(bandLabel)
                            ? BAND_COLORS[bandLabel as (typeof BAND_LABELS)[number]]
                            : '#6b7280';
                        return (
                          <div
                            key={row.sectionName}
                            className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm hover:border-gray-300 transition-colors"
                          >
                            <div className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">{row.sectionName}</div>
                            <div className="text-2xl font-bold font-mono" style={{ color: bandColor }}>
                              {row.avgScore != null ? row.avgScore : '—'}
                            </div>
                            <div className="text-xs text-gray-600 mt-1">
                              <span className="font-medium">{row.students} students</span>
                              <span className="mx-1">·</span>
                              <span className="font-semibold" style={{ color: bandColor }}>Prof+ {row.profPlusPct != null ? `${row.profPlusPct}%` : '—'}</span>
                            </div>
                            <div className="mt-2">
                              <div className="flex justify-between text-[11px] text-gray-500 mb-0.5">
                                <span>Completion</span>
                                <span>{row.completionPct != null ? `${row.completionPct}%` : '—'}</span>
                              </div>
                              <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: row.completionPct != null ? `${Math.min(100, row.completionPct)}%` : '0%',
                                    backgroundColor: bandColor
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Row: Growth over time + BOY → EOY Band Shift (replaces Band Distribution by Grade) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
                  <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                    <div className="text-sm font-semibold text-gray-900 mb-1">Class Growth Over Time</div>
                    <div className="text-xs text-gray-500 mb-3">
                      {growthOverTimeByGrade.grades.length > 1
                        ? 'One line per grade · Growth Metric score by assessment period'
                        : growthOverTimeByGrade.grades.length === 1
                          ? 'Growth Metric score by assessment period'
                          : 'Average Growth Metric score across assessment periods'}
                    </div>
                    <div className="h-56">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={
                            growthOverTimeByGrade.grades.length >= 1
                              ? growthOverTimeByGrade.data
                              : growthOverTime
                          }
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis dataKey="name" tick={{ fill: '#6b7280', fontSize: 11 }} />
                          <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} />
                          <Tooltip contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', color: '#111827' }} />
                          {growthOverTimeByGrade.grades.length >= 1 ? (
                            <>
                              {growthOverTimeByGrade.grades.map((gradeName, idx) => (
                                <Line
                                  key={gradeName}
                                  type="monotone"
                                  dataKey={gradeName}
                                  name={gradeName}
                                  stroke={COLORS[idx % COLORS.length]}
                                  strokeWidth={2}
                                  dot={{ r: 3 }}
                                  connectNulls
                                />
                              ))}
                              <Legend wrapperStyle={{ fontSize: 11 }} />
                            </>
                          ) : (
                            <Line type="monotone" dataKey="avg" stroke="#2563eb" strokeWidth={2} dot={false} name="Average" />
                          )}
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="flex flex-col gap-4">
                    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                      <div className="text-sm font-semibold text-gray-900 mb-3">BOY → EOY Band Shift</div>
                      {bandShift ? (
                        <>
                          <div className="space-y-3">
                            {[bandShift.earlier, bandShift.later].map((cohort, idx) => (
                              <div key={idx}>
                                <div className="text-[11px] text-gray-500 mb-1">
                                  {cohort.label} · Avg {cohort.avg}
                                </div>
                                <div className="flex h-3 rounded overflow-hidden">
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
                          {(() => {
                            const begEarlier = bandShift.earlier.bands[0];
                            const begLater = bandShift.later.bands[0];
                            const profEarlier = bandShift.earlier.bands[3] + bandShift.earlier.bands[4];
                            const profLater = bandShift.later.bands[3] + bandShift.later.bands[4];
                            const improved = begLater < begEarlier && profLater > profEarlier;
                            return (
                              <div className={`mt-3 px-3 py-2 rounded-r text-xs border-l-4 ${improved ? 'bg-sky-50 border-sky-400 text-gray-700' : 'bg-amber-50 border-amber-400 text-amber-900'}`}>
                                Beginning {begEarlier}% → {begLater}%
                                {' · '}
                                Proficient+ {profEarlier}% → {profLater}%
                                {improved
                                  ? ' – strong overall class improvement this year.'
                                  : ' – performance has declined compared to previous period.'}
                              </div>
                            );
                          })()}
                        </>
                      ) : (
                        <div className="h-32 flex items-center justify-center text-sm text-gray-500">BOY/EOY data will appear when assessments are available.</div>
                      )}
                    </div>
                    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                      <div className="text-sm font-semibold text-gray-900 mb-1 flex items-center gap-2">
                        <span className="text-amber-500">⏳</span> Upcoming
                      </div>
                      <div className="text-xs text-gray-500 mb-2">Assessments by end date (filtered by selected grade)</div>
                      <div className="max-h-40 overflow-y-auto">
                        {upcomingAssignments.length === 0 ? (
                          <p className="text-sm text-gray-500 py-2">No upcoming assessments for the selected filters.</p>
                        ) : (
                          <ul className="space-y-2">
                            {upcomingAssignments.slice(0, 5).map((a: any, idx: number) => (
                              <li key={a.id ?? idx} className="flex gap-2 items-start">
                                <span className="w-2 h-2 rounded-full mt-1.5 shrink-0 bg-rose-400" style={{ backgroundColor: idx === 0 ? '#f43f5e' : '#38bdf8' }} />
                                <div>
                                  <p className="font-medium text-gray-900 text-sm">{a.name}</p>
                                  <p className="text-[11px] text-gray-500">{a.endDate ? `Due: ${new Date(a.endDate).toLocaleDateString()}` : ''}{a.gradeName ? ` · ${a.gradeName}` : ''}</p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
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
                          // Performance-based: green 70%+, blue 55–69%, amber 40–54%, red &lt;40%
                          const color =
                            pct >= 70 ? '#81c784' : pct >= 55 ? '#4fc3f7' : pct >= 40 ? '#ffb74d' : '#f06292';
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
                          // Performance-based bar color: green 70%+, blue 55–69%, amber 40–54%, red &lt;40%
                          const barColor =
                            pct >= 70 ? '#81c784' : pct >= 55 ? '#4fc3f7' : pct >= 40 ? '#ffb74d' : '#f06292';
                          return (
                            <div key={bandLabel} className="flex items-center gap-3">
                              <span className="w-24 flex-shrink-0 text-sm text-gray-700">
                                {bandLabel}
                              </span>
                              <div className="flex-1 h-4 rounded overflow-hidden bg-gray-100">
                                <div
                                  className="h-full rounded transition-all min-w-[2px]"
                                  style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }}
                                />
                              </div>
                              <span
                                className="text-sm font-medium w-10 text-right"
                                style={{ color: barColor }}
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

                {/* Top & Bottom Performing Students */}
                <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm mb-8">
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
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="rounded-xl border border-gray-200 overflow-hidden">
                        <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
                          <p className="text-sm font-semibold text-gray-900">Top Performers — All Grades</p>
                          <p className="text-xs text-gray-500">Highest Avg Growth Metric</p>
                        </div>
                        <ul className="divide-y divide-gray-100">
                          {topAndBottomStudents.top.map((s) => {
                            const band = getScoreInterpretation(Number(s.score)).label as (typeof BAND_LABELS)[number];
                            const bandColor = BAND_COLORS[band];
                            const initials = `${s.firstName?.[0] ?? ''}${s.lastName?.[0] ?? ''}`.toUpperCase();
                            return (
                              <li key={s.id} className="px-4 py-3 flex items-center justify-between">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div
                                    className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                                    style={{ backgroundColor: `${bandColor}22`, color: bandColor, border: `1.5px solid ${bandColor}` }}
                                  >
                                    {initials || 'S'}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-gray-900 truncate">
                                      {s.firstName} {s.lastName}
                                    </p>
                                    <p className="text-xs text-gray-500 truncate">
                                      {s.grade?.name || 'Grade N/A'}
                                      {('gradeSectionName' in s && (s as any).gradeSectionName) ? ` · ${(s as any).gradeSectionName}` : ''}
                                    </p>
                                  </div>
                                </div>
                                <div className="text-right shrink-0 pl-3">
                                  <p className="text-sm font-bold" style={{ color: bandColor }}>
                                    {Math.round(s.score)}
                                  </p>
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                                    style={{ borderColor: `${bandColor}55`, backgroundColor: `${bandColor}18`, color: bandColor }}
                                  >
                                    {band}
                                  </span>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>

                      <div className="rounded-xl border border-gray-200 overflow-hidden">
                        <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
                          <p className="text-sm font-semibold text-gray-900">Need Most Support</p>
                          <p className="text-xs text-gray-500">Lowest Avg Growth Metric</p>
                        </div>
                        {topAndBottomStudents.bottom.length === 0 ? (
                          <div className="px-4 py-6 text-sm text-gray-500">Not enough students to compute the bottom list.</div>
                        ) : (
                          <ul className="divide-y divide-gray-100">
                            {topAndBottomStudents.bottom.map((s) => {
                              const band = getScoreInterpretation(Number(s.score)).label as (typeof BAND_LABELS)[number];
                              const bandColor = BAND_COLORS[band];
                              const initials = `${s.firstName?.[0] ?? ''}${s.lastName?.[0] ?? ''}`.toUpperCase();
                              return (
                                <li key={s.id} className="px-4 py-3 flex items-center justify-between">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div
                                      className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                                      style={{ backgroundColor: `${bandColor}22`, color: bandColor, border: `1.5px solid ${bandColor}` }}
                                    >
                                      {initials || 'S'}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-gray-900 truncate">
                                        {s.firstName} {s.lastName}
                                      </p>
                                      <p className="text-xs text-gray-500 truncate">
                                        {s.grade?.name || 'Grade N/A'}
                                        {('gradeSectionName' in s && (s as any).gradeSectionName) ? ` · ${(s as any).gradeSectionName}` : ''}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0 pl-3">
                                    <p className="text-sm font-bold" style={{ color: bandColor }}>
                                      {Math.round(s.score)}
                                    </p>
                                    <span
                                      className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                                      style={{ borderColor: `${bandColor}55`, backgroundColor: `${bandColor}18`, color: bandColor }}
                                    >
                                      {band}
                                    </span>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Section Performance Summary + Proficient+ Rate by Section */}
                {sectionPerformanceSummary.rows.length > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
                    {/* Section Performance Summary — 50% width */}
                    <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm min-w-0">
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-sm font-semibold text-gray-900">Section Performance Summary</h3>
                      </div>
                      <p className="text-xs text-gray-500 mb-2">
                        Aggregated per section for current filters
                      </p>
                      <div className="overflow-x-auto">
                        <table className="min-w-full text-xs">
                          <thead>
                            <tr className="bg-gray-50 border-y border-gray-200">
                              <th className="px-2 py-2 text-left text-[10px] font-semibold tracking-wide text-gray-700">Section</th>
                              <th className="px-2 py-2 text-left text-[10px] font-semibold tracking-wide text-gray-700">Students</th>
                              <th className="px-2 py-2 text-left text-[10px] font-semibold tracking-wide text-gray-700">BOY</th>
                              <th className="px-2 py-2 text-left text-[10px] font-semibold tracking-wide text-gray-700">EOY</th>
                              <th className="px-2 py-2 text-left text-[10px] font-semibold tracking-wide text-gray-700">Growth</th>
                              <th className="px-2 py-2 text-left text-[10px] font-semibold tracking-wide text-gray-700">Prof+</th>
                              <th className="px-2 py-2 text-left text-[10px] font-semibold tracking-wide text-gray-700">Completion</th>
                              <th className="px-2 py-2 text-left text-[10px] font-semibold tracking-wide text-gray-700">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {sectionPerformanceSummary.rows.map((row) => {
                              const status = row.action;
                              const statusStyles =
                                status === 'Maintain'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : status === 'Urgent'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : status === 'Priority'
                                      ? 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200'
                                      : 'bg-sky-50 text-sky-700 border-sky-200';

                              const growthPill =
                                row.growth == null
                                  ? 'bg-gray-50 text-gray-600 border-gray-200'
                                  : row.growth > 0
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : row.growth < 0
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : 'bg-gray-50 text-gray-700 border-gray-200';

                              const profPill =
                                row.profPlusPct == null
                                  ? 'bg-gray-50 text-gray-600 border-gray-200'
                                  : 'bg-sky-50 text-sky-700 border-sky-200';

                              const completionCls =
                                row.completionPct == null
                                  ? 'text-gray-400'
                                  : row.completionPct < 70
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-gray-900';

                              return (
                                <tr key={row.sectionName} className="hover:bg-gray-50/60">
                                  <td className="px-2 py-2 font-semibold text-gray-900 whitespace-nowrap">
                                    {row.sectionName}
                                  </td>
                                  <td className="px-2 py-2 text-gray-700">{row.students}</td>
                                  <td className="px-2 py-2 text-gray-900 font-mono">
                                    {row.boyAvg != null ? row.boyAvg : '—'}
                                  </td>
                                  <td className="px-2 py-2 text-gray-900 font-mono">
                                    {row.eoyAvg != null ? row.eoyAvg : '—'}
                                  </td>
                                  <td className="px-2 py-2">
                                    <span className={`inline-flex items-center justify-center min-w-[36px] px-1.5 py-0.5 rounded-full border text-[10px] font-semibold ${growthPill}`}>
                                      {row.growth == null ? '—' : `${row.growth > 0 ? '+' : ''}${row.growth}`}
                                    </span>
                                  </td>
                                  <td className="px-2 py-2">
                                    <span className={`inline-flex items-center justify-center min-w-[36px] px-1.5 py-0.5 rounded-full border text-[10px] font-semibold ${profPill}`}>
                                      {row.profPlusPct != null ? `${row.profPlusPct}%` : '—'}
                                    </span>
                                  </td>
                                  <td className={`px-2 py-2 ${completionCls}`}>
                                    {row.completionPct != null ? `${row.completionPct}%` : '—'}
                                  </td>
                                  <td className="px-2 py-2">
                                    <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${statusStyles}`}>
                                      {status === 'Maintain' ? (
                                        <CheckCircle className="h-3 w-3" />
                                      ) : status === 'Urgent' ? (
                                        <XCircle className="h-3 w-3" />
                                      ) : status === 'Priority' ? (
                                        <Target className="h-3 w-3" />
                                      ) : (
                                        <Eye className="h-3 w-3" />
                                      )}
                                      {status}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                            {sectionPerformanceSummary.summary && (
                              <tr className="bg-gray-50">
                                <td className="px-2 py-2 font-semibold text-gray-900">
                                  {sectionPerformanceSummary.summary.sectionName}
                                </td>
                                <td className="px-2 py-2 font-semibold text-gray-900">
                                  {sectionPerformanceSummary.summary.students}
                                </td>
                                <td className="px-2 py-2 font-semibold text-gray-900 font-mono">
                                  {sectionPerformanceSummary.summary.boyAvg ?? '—'}
                                </td>
                                <td className="px-2 py-2 font-semibold text-gray-900 font-mono">
                                  {sectionPerformanceSummary.summary.eoyAvg ?? '—'}
                                </td>
                                <td className="px-2 py-2">
                                  <span className="inline-flex items-center justify-center min-w-[36px] px-1.5 py-0.5 rounded-full border text-[10px] font-semibold bg-gray-50 text-gray-700 border-gray-200">
                                    {sectionPerformanceSummary.summary.growth != null
                                      ? `${sectionPerformanceSummary.summary.growth > 0 ? '+' : ''}${sectionPerformanceSummary.summary.growth}`
                                      : '—'}
                                  </span>
                                </td>
                                <td className="px-2 py-2">
                                  <span className="inline-flex items-center justify-center min-w-[36px] px-1.5 py-0.5 rounded-full border text-[10px] font-semibold bg-sky-50 text-sky-700 border-sky-200">
                                    {sectionPerformanceSummary.summary.profPlusPct != null
                                      ? `${sectionPerformanceSummary.summary.profPlusPct}%`
                                      : '—'}
                                  </span>
                                </td>
                                <td className="px-2 py-2 text-gray-700">
                                  {sectionPerformanceSummary.summary.completionPct != null
                                    ? `${sectionPerformanceSummary.summary.completionPct}%`
                                    : '—'}
                                </td>
                                <td className="px-2 py-2 text-gray-500 text-[10px]">
                                  Overall across all sections
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Proficient+ Rate by Section — 50% width */}
                    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm min-w-0">
                      <h3 className="text-sm font-semibold text-gray-900 mb-3">Proficient+ Rate by Section</h3>
                      <div className="space-y-3">
                        {sectionPerformanceSummary.rows.map((row, idx) => {
                          const pct = row.profPlusPct != null ? Math.min(100, Math.max(0, row.profPlusPct)) : 0;
                          const barColors = [
                            'bg-sky-400',
                            'bg-violet-400',
                            'bg-emerald-400',
                            'bg-teal-400',
                            'bg-pink-400',
                            'bg-amber-400',
                          ];
                          const barColor = barColors[idx % barColors.length];
                          return (
                            <div key={row.sectionName} className="space-y-1.5">
                              <div className="flex items-center justify-between gap-3">
                                <span
                                  className="text-xs font-medium text-gray-700 truncate"
                                  title={row.sectionName}
                                >
                                  {row.sectionName}
                                </span>
                                <span className="text-xs font-semibold text-gray-900 shrink-0">
                                  {row.profPlusPct != null ? `${row.profPlusPct}%` : '—'}
                                </span>
                              </div>
                              <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${barColor} transition-all`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}



                {/* Competency Heatmap + Action Required */}
                {competencyHeatmap.columns.length > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
                    {/* Competency Heatmap — competencies as rows, sections as columns */}
                    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm min-w-0">
                      {(() => {
                        const sectionNames = Array.from(
                          new Map(
                            competencyHeatmap.rows.map((r: any) => [
                              r.sectionName,
                              r.sectionName as string
                            ])
                          ).values()
                        );

                        const headerColors = [
                          'text-sky-700',
                          'text-violet-700',
                          'text-emerald-700',
                          'text-teal-700',
                          'text-pink-700',
                          'text-amber-700'
                        ];

                        const pillClassForPct = (pct: number | null) => {
                          let cls =
                            'inline-flex items-center justify-center min-w-[42px] px-2 py-0.5 rounded-md text-[11px] font-semibold';
                          if (pct == null || Number.isNaN(pct)) return `${cls} bg-gray-50 text-gray-400`;
                          if (pct >= 70) return `${cls} bg-emerald-50 text-emerald-700`;
                          if (pct >= 55) return `${cls} bg-sky-50 text-sky-700`;
                          if (pct >= 40) return `${cls} bg-amber-50 text-amber-700`;
                          return `${cls} bg-rose-50 text-rose-700`;
                        };

                        return (
                          <>
                            <div className="flex items-center justify-between mb-3">
                              <h3 className="text-sm font-semibold text-gray-900">
                                Competency Heatmap — All Sections
                              </h3>
                              <p className="text-xs text-gray-500">
                                % Proficient (final score ≥ 70%)
                              </p>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="min-w-full text-xs">
                                <thead>
                                  <tr className="bg-gray-50 border-y border-gray-200">
                                    <th className="px-3 py-2 text-left text-[11px] font-semibold text-gray-700">
                                      Competency
                                    </th>
                                    {sectionNames.map((name, idx) => (
                                      <th
                                        key={name}
                                        className={`px-3 py-2 text-center text-[11px] font-semibold whitespace-nowrap ${headerColors[idx % headerColors.length]}`}
                                        title={name}
                                      >
                                        {name}
                                      </th>
                                    ))}
                                    <th className="px-3 py-2 text-center text-[11px] font-semibold text-gray-700 whitespace-nowrap">
                                      Avg
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {competencyHeatmap.columns.map((comp) => {
                                    const values = sectionNames.map((sectionName) => {
                                      const cell = competencyHeatmap.rows.find(
                                        (r: any) =>
                                          r.sectionName === sectionName &&
                                          r.competencyId === comp.id
                                      );
                                      const pct = cell ? Number(cell.proficientPct) : null;
                                      return pct != null && !Number.isNaN(pct) ? pct : null;
                                    });

                                    const avg =
                                      values.filter((v): v is number => v != null).length > 0
                                        ? Math.round(
                                          (values.filter((v): v is number => v != null).reduce((a, b) => a + b, 0) /
                                            values.filter((v): v is number => v != null).length) as number
                                        )
                                        : null;

                                    return (
                                      <tr key={comp.id} className="border-t border-gray-100">
                                        <td className="px-3 py-2 text-sm font-semibold text-gray-900 whitespace-nowrap">
                                          {comp.name}
                                        </td>
                                        {values.map((pct, idx) => (
                                          <td key={`${comp.id}-${sectionNames[idx]}`} className="px-3 py-2 text-center">
                                            <span className={pillClassForPct(pct)}>{pct == null ? '—' : `${pct}%`}</span>
                                          </td>
                                        ))}
                                        <td className="px-3 py-2 text-center">
                                          <span className={pillClassForPct(avg)}>{avg == null ? '—' : `${avg}%`}</span>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>

                            </div>
                          </>
                        );
                      })()}
                    </div>

                    {/* Action Required */}
                    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm min-w-0">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-sm font-semibold text-rose-700">
                          ⚑ Action Required
                        </h3>
                        <p className="text-xs text-gray-500">Based on recent & overall trends</p>
                      </div>

                      <div className="flex flex-col gap-2">
                        {actionRequired.length === 0 ? (
                          <div className="text-sm text-gray-500">
                            No high-priority flags found for the current filters.
                          </div>
                        ) : (
                          actionRequired.map((it, idx) => {
                            const tone =
                              it.tone === 'urgent'
                                ? {
                                  dot: 'bg-rose-500',
                                  card: 'border-rose-200 bg-rose-50/40',
                                  title: 'text-rose-900',
                                  body: 'text-rose-700'
                                }
                                : it.tone === 'warn'
                                  ? {
                                    dot: 'bg-amber-400',
                                    card: 'border-amber-200 bg-amber-50/40',
                                    title: 'text-amber-900',
                                    body: 'text-amber-700'
                                  }
                                  : it.tone === 'good'
                                    ? {
                                      dot: 'bg-emerald-500',
                                      card: 'border-emerald-200 bg-emerald-50/40',
                                      title: 'text-emerald-900',
                                      body: 'text-emerald-700'
                                    }
                                    : {
                                      dot: 'bg-sky-500',
                                      card: 'border-sky-200 bg-sky-50/40',
                                      title: 'text-sky-900',
                                      body: 'text-sky-700'
                                    };

                            return (
                              <div
                                key={`${idx}-${it.title}`}
                                className={`rounded-lg border px-3 py-2 ${tone.card}`}
                              >
                                <div className="flex items-start gap-2">
                                  <div className={`mt-1.5 h-2 w-2 rounded-full ${tone.dot}`} />
                                  <div className="min-w-0">
                                    <div className={`text-sm font-semibold ${tone.title}`}>
                                      {it.title}
                                    </div>
                                    <div className={`text-xs ${tone.body}`}>
                                      {it.body}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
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
                                        handleViewChange('students');
                                      }}
                                      className={`px-3 py-1 rounded text-xs font-medium transition-colors ${selectedStudents.includes(student.id)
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
                                className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${currentPage === 1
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
                                      className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${currentPage === pageNum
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
                                className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${currentPage === totalPages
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

            {/* Growth Metric View */}
            {activeView === 'growth' && (
              <div className="space-y-6">
                <div className="bg-white rounded-lg shadow p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-xl font-bold text-gray-900">Growth Trajectory — All Sections</h2>
                      <p className="text-sm text-gray-600 mt-1">
                        Growth Metric Score progression across assessment periods for your assigned grades.
                      </p>
                    </div>
                  </div>

                  {growthLoading ? (
                    <div className="h-64 flex items-center justify-center text-gray-500 text-sm">
                      Loading growth data…
                    </div>
                  ) : !filteredGrowthData ? (
                    <div className="h-64 flex items-center justify-center text-gray-500 text-sm">
                      No growth data available yet for the selected filters.
                    </div>
                  ) : (
                    <GrowthOverTimeChart
                      data={filteredGrowthData}
                      userRole="admin"
                      filters={{
                        schoolName: dashboardData?.school_name || null,
                        gradeName:
                          selectedGrade != null
                            ? dashboardData?.assigned_grades?.find((g: any) => g.id === selectedGrade)?.name ??
                            null
                            : null,
                        subjectName:
                          selectedSubject != null
                            ? subjects.find((s) => s.id === selectedSubject)?.name ?? null
                            : null,
                      }}
                      schoolNamesMap={
                        filteredGrowthData?.schoolAverages
                          ? filteredGrowthData.schoolAverages.reduce(
                            (acc: Record<number, string>, row: any) => {
                              const sid = row.schoolId;
                              if (sid != null && row.sectionName) {
                                acc[Number(sid)] = String(row.sectionName);
                              }
                              return acc;
                            },
                            {} as Record<number, string>
                          )
                          : {}
                      }
                    />
                  )}
                </div>

                {/* Growth & Progress layout (matches reference) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Left: EOY + growth list */}
                  <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-semibold text-gray-900">EOY Score · Growth by Section</h3>
                      {(() => {
                        const growthValues = sectionPerformanceSummary.rows
                          .map((r: any) => r.growth)
                          .filter((g: any) => g != null && !Number.isNaN(Number(g))) as number[];
                        const avgGrowth =
                          growthValues.length > 0
                            ? Math.round(growthValues.reduce((a, b) => a + b, 0) / growthValues.length)
                            : null;
                        return (
                          <div className="text-xs text-gray-500">
                            <span className="font-semibold text-gray-900">
                              {avgGrowth != null ? `${avgGrowth > 0 ? '+' : ''}${avgGrowth}` : '—'}
                            </span>{' '}
                            Avg Growth (filtered)
                          </div>
                        );
                      })()}
                    </div>
                    <div className="divide-y divide-gray-100">
                      {[...sectionPerformanceSummary.rows]
                        .sort((a: any, b: any) => (b.growth ?? -999) - (a.growth ?? -999))
                        .map((r: any, idx: number) => {
                          const growthPill =
                            r.growth == null
                              ? 'bg-gray-50 text-gray-600 border-gray-200'
                              : r.growth >= 18
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : r.growth >= 12
                                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                                  : r.growth >= 0
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200';

                          const scorePill =
                            r.eoyAvg == null
                              ? 'bg-gray-50 text-gray-600 border-gray-200'
                              : 'bg-slate-50 text-slate-700 border-slate-200';

                          return (
                            <div
                              key={r.sectionName}
                              className={`py-2.5 ${idx === 0 ? 'pt-0' : ''}`}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-gray-900 truncate">
                                    {r.sectionName}
                                  </div>
                                  <div className="text-[11px] text-gray-500">
                                    EOY{' '}
                                    {r.eoyAvg != null ? (
                                      <span className="font-semibold text-gray-700">{r.eoyAvg}</span>
                                    ) : (
                                      '—'
                                    )}{' '}
                                    · Growth{' '}
                                    {r.growth != null ? (
                                      <span className="font-semibold text-gray-700">
                                        {r.growth > 0 ? '+' : ''}
                                        {r.growth}
                                      </span>
                                    ) : (
                                      '—'
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className={`inline-flex items-center justify-center min-w-[46px] px-2 py-0.5 rounded-full border text-xs font-semibold ${scorePill}`}
                                    title="EOY average score"
                                  >
                                    {r.eoyAvg != null ? r.eoyAvg : '—'}
                                  </span>
                                  <span
                                    className={`inline-flex items-center justify-center min-w-[46px] px-2 py-0.5 rounded-full border text-xs font-semibold ${growthPill}`}
                                    title="BOY→EOY growth"
                                  >
                                    {r.growth != null ? `${r.growth > 0 ? '+' : ''}${r.growth}` : '—'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>

                  {/* Right: Band shift + YoY directly under it */}
                  <div className="space-y-4">
                    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                      <h3 className="text-sm font-semibold text-gray-900 mb-2">BOY → EOY Band Shift</h3>
                      {!bandShift ? (
                        <div className="text-sm text-gray-500">Not enough BOY/EOY data to compute band shift.</div>
                      ) : (
                        <>
                          <div className="space-y-3">
                            {[bandShift.earlier, bandShift.later].map((cohort: any, idx: number) => (
                              <div key={idx}>
                                <div className="flex items-center justify-between text-[11px] text-gray-600 mb-1">
                                  <span>
                                    {cohort.label} · Avg{' '}
                                    <span className="font-semibold text-gray-900">{cohort.avg}</span>
                                  </span>
                                </div>
                                <div className="flex h-3 rounded-full overflow-hidden bg-gray-100">
                                  {cohort.bands.map((v: number, i: number) => (
                                    <div
                                      key={BAND_LABELS[i]}
                                      style={{
                                        width: `${v}%`,
                                        backgroundColor: BAND_COLORS[BAND_LABELS[i]]
                                      }}
                                      title={`${BAND_LABELS[i]}: ${v}%`}
                                    />
                                  ))}
                                </div>
                                <div className="mt-1 grid grid-cols-5 gap-1 text-[10px] text-gray-500">
                                  {cohort.bands.map((v: number, i: number) => (
                                    <div key={`${idx}-${i}`} className="text-center">
                                      {v}%
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>

                          {(() => {
                            const earlierBeg = bandShift.earlier.bands[0];
                            const laterBeg = bandShift.later.bands[0];
                            const earlierProfPlus = bandShift.earlier.bands[3] + bandShift.earlier.bands[4];
                            const laterProfPlus = bandShift.later.bands[3] + bandShift.later.bands[4];
                            const begDelta = laterBeg - earlierBeg;
                            const profDelta = laterProfPlus - earlierProfPlus;
                            const improved = profDelta > 0 && begDelta < 0;
                            return (
                              <div className="mt-3 text-xs text-gray-700">
                                Beginning{' '}
                                <span className={begDelta < 0 ? 'text-emerald-700' : begDelta > 0 ? 'text-rose-700' : ''}>
                                  {begDelta < 0 ? '↓' : begDelta > 0 ? '↑' : '→'} {Math.abs(begDelta)}%
                                </span>{' '}
                                · Proficient+{' '}
                                <span className={profDelta > 0 ? 'text-emerald-700' : profDelta < 0 ? 'text-rose-700' : ''}>
                                  {profDelta > 0 ? '↑' : profDelta < 0 ? '↓' : '→'} {Math.abs(profDelta)}%
                                </span>{' '}
                                — {improved ? 'strong overall class improvement this year.' : 'mixed performance change.'}
                              </div>
                            );
                          })()}
                        </>
                      )}
                    </div>

                    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                      <h3 className="text-sm font-semibold text-gray-900 mb-3">YoY Growth by Section</h3>
                      {(() => {
                        const rows = [...sectionPerformanceSummary.rows].sort((a: any, b: any) => (b.growth ?? -999) - (a.growth ?? -999));
                        const max = Math.max(1, ...rows.map((r: any) => Math.max(0, Number(r.growth ?? 0))));
                        const barColors = ['bg-sky-400', 'bg-violet-400', 'bg-emerald-400', 'bg-teal-400', 'bg-pink-400', 'bg-amber-400'];
                        return (
                          <div className="space-y-3">
                            {rows.map((r: any, idx: number) => {
                              const g = r.growth != null ? Number(r.growth) : null;
                              const pct = g == null ? 0 : Math.round((Math.max(0, g) / max) * 100);
                              return (
                                <div key={r.sectionName} className="space-y-1">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold text-gray-800">{r.sectionName}</span>
                                    <span className="font-semibold text-gray-900">{g == null ? '—' : `${g > 0 ? '+' : ''}${g}`}</span>
                                  </div>
                                  <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden">
                                    <div className={`h-full ${barColors[idx % barColors.length]} rounded-full`} style={{ width: `${pct}%` }} />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-gray-900">Section Performance Breakdown</h3>
                    <p className="text-xs text-gray-500">BOY/EOY from reports · Prof+/Completion from roster & submissions</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-y border-gray-200">
                          <th className="px-3 py-2 text-left font-semibold text-gray-700 whitespace-nowrap">Section</th>
                          <th className="px-3 py-2 text-right font-semibold text-gray-700 whitespace-nowrap">Students</th>
                          <th className="px-3 py-2 text-right font-semibold text-gray-700 whitespace-nowrap">BOY Avg</th>
                          <th className="px-3 py-2 text-right font-semibold text-gray-700 whitespace-nowrap">EOY Avg</th>
                          <th className="px-3 py-2 text-right font-semibold text-gray-700 whitespace-nowrap">Growth</th>
                          <th className="px-3 py-2 text-right font-semibold text-gray-700 whitespace-nowrap">Proficient+</th>
                          <th className="px-3 py-2 text-right font-semibold text-gray-700 whitespace-nowrap">Completion</th>
                          <th className="px-3 py-2 text-right font-semibold text-gray-700 whitespace-nowrap">vs School Avg</th>
                          <th className="px-3 py-2 text-left font-semibold text-gray-700 whitespace-nowrap">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {(() => {
                          const rows = sectionPerformanceSummary.rows as any[];
                          const growthValues = rows
                            .map(r => r.growth)
                            .filter((g: any) => g != null && !Number.isNaN(Number(g))) as number[];
                          const avgGrowth =
                            growthValues.length > 0
                              ? Math.round(growthValues.reduce((a, b) => a + b, 0) / growthValues.length)
                              : null;
                          return rows.map((r, idx) => {
                            const delta = avgGrowth != null && r.growth != null ? Math.round(Number(r.growth) - avgGrowth) : null;
                            const action = r.action as string | null;
                            const actionCls =
                              action === 'Maintain'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : action === 'Urgent'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : action === 'Priority'
                                    ? 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200'
                                    : 'bg-sky-50 text-sky-700 border-sky-200';
                            const actionIcon =
                              action === 'Maintain' ? '✓' : action === 'Priority' ? '⚑' : action === 'Urgent' ? '⚑' : '↗';
                            const growthChip =
                              r.growth == null
                                ? 'bg-gray-50 text-gray-600 border-gray-200'
                                : Number(r.growth) >= 18
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : Number(r.growth) >= 12
                                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200';
                            const profChip =
                              r.profPlusPct == null
                                ? 'bg-gray-50 text-gray-600 border-gray-200'
                                : 'bg-sky-50 text-sky-700 border-sky-200';
                            const completionChip =
                              r.completionPct == null
                                ? 'bg-gray-50 text-gray-600 border-gray-200'
                                : Number(r.completionPct) < 70
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                            const deltaChip =
                              delta == null
                                ? 'bg-gray-50 text-gray-600 border-gray-200'
                                : delta >= 0
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200';
                            return (
                              <tr key={r.sectionName} className={idx % 2 === 0 ? 'bg-gray-50/40' : ''}>
                                <td className="px-3 py-2 font-semibold text-gray-900 whitespace-nowrap">{r.sectionName}</td>
                                <td className="px-3 py-2 text-right text-gray-700">{r.students}</td>
                                <td className="px-3 py-2 text-right font-mono text-gray-900">{r.boyAvg ?? '—'}</td>
                                <td className="px-3 py-2 text-right font-mono text-gray-900">{r.eoyAvg ?? '—'}</td>
                                <td className="px-3 py-2 text-right">
                                  <span className={`inline-flex items-center justify-center min-w-[40px] px-2 py-0.5 rounded-full border text-[11px] font-semibold ${growthChip}`}>
                                    {r.growth != null ? `${r.growth > 0 ? '+' : ''}${r.growth}` : '—'}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <span className={`inline-flex items-center justify-center min-w-[40px] px-2 py-0.5 rounded-full border text-[11px] font-semibold ${profChip}`}>
                                    {r.profPlusPct != null ? `${r.profPlusPct}%` : '—'}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <span className={`inline-flex items-center justify-center min-w-[40px] px-2 py-0.5 rounded-full border text-[11px] font-semibold ${completionChip}`}>
                                    {r.completionPct != null ? `${r.completionPct}%` : '—'}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <span className={`inline-flex items-center justify-center min-w-[36px] px-2 py-0.5 rounded-full border text-[11px] font-semibold ${deltaChip}`}>
                                    {delta != null ? `${delta > 0 ? '+' : ''}${delta}` : '—'}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-left">
                                  {action ? (
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${actionCls}`}>
                                      {actionIcon} {action}
                                    </span>
                                  ) : (
                                    <span className="text-gray-400">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          });
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Insights row (3 cards) */}
                {(() => {
                  const rows = sectionPerformanceSummary.rows.filter((r: any) => r.growth != null) as any[];
                  const growthValues = rows.map(r => Number(r.growth)).filter(n => !Number.isNaN(n));
                  const avgGrowth =
                    growthValues.length > 0 ? growthValues.reduce((a, b) => a + b, 0) / growthValues.length : null;
                  const sorted = [...rows].sort((a, b) => (Number(b.growth) - Number(a.growth)));
                  const leader = sorted[0];
                  const below = avgGrowth == null ? [] : rows.filter(r => Number(r.growth) < avgGrowth - 3);
                  const onTrack = avgGrowth == null ? [] : rows.filter(r => Math.abs(Number(r.growth) - avgGrowth) <= 3);

                  return (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                      <div className="bg-white border border-rose-200 rounded-xl p-5 shadow-sm">
                        <div className="text-sm font-semibold text-rose-700 mb-1">⚑ Below-average Growth Sections</div>
                        <div className="text-xs text-gray-600 mb-2">
                          {below.length
                            ? below.map(r => `${r.sectionName} (${r.growth > 0 ? '+' : ''}${r.growth} pts)`).join(' · ')
                            : 'None flagged for current filters.'}
                        </div>
                        <ul className="text-xs text-gray-700 list-disc pl-5 space-y-1">
                          <li>Increase formative assessment frequency — weekly check-ins</li>
                          <li>Identify students with &lt;5pt growth for 1-on-1 intervention</li>
                          <li>Review BOY→EOY instructional coverage gaps</li>
                          <li>Set incremental +4pt targets per period</li>
                        </ul>
                      </div>

                      <div className="bg-white border border-sky-200 rounded-xl p-5 shadow-sm">
                        <div className="text-sm font-semibold text-sky-700 mb-1">↗ On-Track Sections</div>
                        <div className="text-xs text-gray-600 mb-2">
                          {onTrack.length
                            ? onTrack.map(r => `${r.sectionName} (${r.growth > 0 ? '+' : ''}${r.growth} pts)`).join(' · ')
                            : '—'}
                        </div>
                        <ul className="text-xs text-gray-700 list-disc pl-5 space-y-1">
                          <li>Maintain pacing and instructional strategies</li>
                          <li>Introduce stretch activities for top 20%</li>
                          <li>Share strategies with lower-growth sections</li>
                          <li>Monitor lower quartile students closely</li>
                        </ul>
                      </div>

                      <div className="bg-white border border-emerald-200 rounded-xl p-5 shadow-sm">
                        <div className="text-sm font-semibold text-emerald-700 mb-1">★ Leading Section</div>
                        <div className="text-xs text-gray-600 mb-2">
                          {leader
                            ? `${leader.sectionName} (${leader.growth > 0 ? '+' : ''}${leader.growth} pts)${leader.profPlusPct != null ? ` · ${leader.profPlusPct}% Proficient+` : ''
                            }`
                            : '—'}
                        </div>
                        <ul className="text-xs text-gray-700 list-disc pl-5 space-y-1">
                          <li>Document and share effective strategies</li>
                          <li>Use as peer-tutoring / enrichment resource</li>
                          <li>Consider advanced enrichment pathways</li>
                          <li>Sustain momentum in later periods</li>
                        </ul>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Student Reports view (reusing comparison/student-analysis UI for teachers) */}
            {activeView === 'students' && (
              <>
                <div className="space-y-6">
                  <div className="bg-white rounded-lg shadow border border-slate-200">
                    <div className="flex items-center gap-1 border-b border-slate-200 px-4 pt-4">
                      {(
                        [
                          { id: 'roster', label: 'Student Roster' },
                          { id: 'profile', label: 'Individual Profile' },
                          { id: 'compare', label: 'Compare Students' },
                        ] as const
                      ).map((t) => {
                        const active = studentSubtab === t.id;
                        const disabled =
                          (t.id === 'profile' && selectedStudents.length !== 1) ||
                          (t.id === 'compare' && selectedStudents.length < 2);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              if (disabled) return;
                              setStudentSubtab(t.id);
                            }}
                            className={[
                              'pb-2 px-4 text-sm font-semibold border-b-2 -mb-px transition-colors',
                              active ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900',
                              disabled ? 'opacity-50 cursor-not-allowed hover:text-slate-500' : '',
                            ].join(' ')}
                            aria-disabled={disabled}
                          >
                            {t.label}
                          </button>
                        );
                      })}
                      <div className="flex-1" />
                      {selectedStudents.length > 0 && (
                        <button
                          type="button"
                          onClick={clearSelection}
                          className="text-xs text-slate-500 hover:text-slate-900 font-semibold pb-2 px-4"
                        >
                          ✕ Clear
                        </button>
                      )}
                    </div>

                    {studentSubtab === 'roster' && (
                      <div className="p-6">
                        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
                          <div>
                            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                              Student Performance Roster
                            </h2>
                            <p className="text-slate-500 text-sm mt-1">
                              Click any student row to view their detailed profile.
                            </p>
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              value={studentRosterQuery}
                              onChange={(e) => setStudentRosterQuery(e.target.value)}
                              type="text"
                              placeholder="Search students..."
                              className="px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/5 w-full sm:w-56"
                            />
                            <select
                              value={studentRosterBand}
                              onChange={(e) => setStudentRosterBand(e.target.value)}
                              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                            >
                              <option>All Bands</option>
                              {BAND_LABELS.map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
                          <div className="rounded-xl border border-slate-200 bg-white p-4 text-center">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">
                              Total Students
                            </p>
                            <p className="text-2xl font-bold text-slate-900">{students.length}</p>
                          </div>
                          <div className="rounded-xl border border-emerald-100 bg-white p-4 text-center border-l-4 border-l-emerald-500">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-600 mb-1">
                              At / Above Grade
                            </p>
                            <p className="text-2xl font-bold text-emerald-700">
                              {(studentBandCounts.Proficient || 0) + (studentBandCounts.Advanced || 0)}
                            </p>
                            <p className="text-xs text-slate-500">{bandKpis.profPlusPct}%</p>
                          </div>
                          <div className="rounded-xl border border-blue-100 bg-white p-4 text-center border-l-4 border-l-blue-500">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-blue-600 mb-1">
                              Approaching
                            </p>
                            <p className="text-2xl font-bold text-blue-700">
                              {studentBandCounts.Approaching || 0}
                            </p>
                            <p className="text-xs text-slate-500">
                              {Object.values(studentBandCounts).reduce((a, n) => a + n, 0)
                                ? Math.round(
                                  ((studentBandCounts.Approaching || 0) /
                                    Object.values(studentBandCounts).reduce((a, n) => a + n, 0)) *
                                  100
                                )
                                : 0}
                              %
                            </p>
                          </div>
                          <div className="rounded-xl border border-rose-100 bg-white p-4 text-center border-l-4 border-l-rose-500">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-rose-600 mb-1">
                              Needs Support
                            </p>
                            <p className="text-2xl font-bold text-rose-700">
                              {(studentBandCounts.Beginning || 0) + (studentBandCounts.Developing || 0)}
                            </p>
                            <p className="text-xs text-slate-500">
                              {Object.values(studentBandCounts).reduce((a, n) => a + n, 0)
                                ? Math.round(
                                  (((studentBandCounts.Beginning || 0) +
                                    (studentBandCounts.Developing || 0)) /
                                    Object.values(studentBandCounts).reduce((a, n) => a + n, 0)) *
                                  100
                                )
                                : 0}
                              %
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-white p-4 text-center">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">
                              Avg Growth
                            </p>
                            <p className="text-2xl font-bold text-emerald-600">
                              {avgYoYGrowth != null ? `+${avgYoYGrowth}` : '—'}
                            </p>
                            <p className="text-xs text-slate-500">since BOY</p>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                          <div className="flex gap-2 m-4">
                            <button
                              type="button"
                              className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
                              disabled={selectedStudents.length < 2}
                              onClick={() => setStudentSubtab('compare')}
                            >
                              Compare Selected
                            </button>
                          </div>
                          <table className="w-full text-left text-sm">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-100">
                                <th className="p-4 text-[10px] font-bold text-slate-400 uppercase w-8">
                                  <input
                                    type="checkbox"
                                    className="rounded"
                                    checked={
                                      students.length > 0 &&
                                      selectedStudents.length > 0 &&
                                      selectedStudents.length === students.length
                                    }
                                    onChange={(e) => {
                                      if (e.target.checked) setSelectedStudents(students.map((s) => s.id).slice(0, 4));
                                      else clearSelection();
                                    }}
                                  />
                                </th>
                                <th className="p-4 text-[10px] font-bold text-slate-400 uppercase">Student</th>
                                <th className="p-4 text-[10px] font-bold text-slate-400 uppercase text-center">Score</th>
                                <th className="p-4 text-[10px] font-bold text-slate-400 uppercase text-center">Band</th>
                                <th className="p-4 text-[10px] font-bold text-slate-400 uppercase text-center">Growth</th>
                                <th className="p-4 text-[10px] font-bold text-slate-400 uppercase text-center">Section</th>
                                <th className="p-4 text-[10px] font-bold text-slate-400 uppercase text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                              {rosterPaginatedStudents.map((s) => {
                                const selected = selectedStudents.includes(s.id);
                                const fullName =
                                  [s.firstName, s.lastName].filter(Boolean).join(' ') || s.username || `Student ${s.id}`;
                                const initials = `${s.firstName?.[0] ?? ''}${s.lastName?.[0] ?? ''}`.toUpperCase();
                                const score =
                                  s.averageGrowthMetricScore != null ? Number(s.averageGrowthMetricScore) : null;
                                const scoreBand =
                                  score == null || Number.isNaN(score) ? null : getScoreInterpretation(score);
                                const bandLabel = scoreBand?.label ?? '—';
                                const bandColor = scoreBand?.color ?? '#64748b';
                                const growth = s.yoyGrowth != null ? Number(s.yoyGrowth) : null;

                                return (
                                  <tr
                                    key={s.id}
                                    className="hover:bg-slate-50/50 transition-colors cursor-pointer"
                                    onClick={() => {
                                      setSelectedStudents([s.id]);
                                      setStudentSubtab('profile');
                                    }}
                                  >
                                    <td className="p-4" onClick={(e) => e.stopPropagation()}>
                                      <input
                                        type="checkbox"
                                        className="rounded"
                                        checked={selected}
                                        onChange={(e) => {
                                          const next = new Set(selectedStudents);
                                          if (e.target.checked) next.add(s.id);
                                          else next.delete(s.id);
                                          setSelectedStudents(Array.from(next).slice(0, 4));
                                        }}
                                      />
                                    </td>
                                    <td className="p-4">
                                      <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-full bg-violet-100 flex items-center justify-center text-violet-700 text-xs font-bold">
                                          {initials || 'S'}
                                        </div>
                                        <div>
                                          <p className="font-medium text-slate-900">{fullName}</p>
                                          <p className="text-[10px] text-slate-400">ID: {s.studentId || s.id}</p>
                                        </div>
                                      </div>
                                    </td>
                                    <td className="p-4 text-center">
                                      <span className="font-bold text-lg text-slate-900">
                                        {score != null && !Number.isNaN(score) ? Math.round(score) : '—'}
                                      </span>
                                    </td>
                                    <td className="p-4 text-center">
                                      <span
                                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-tight border"
                                        style={{
                                          backgroundColor: `${bandColor}12`,
                                          borderColor: `${bandColor}22`,
                                          color: bandColor,
                                        }}
                                      >
                                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: bandColor }} />
                                        {bandLabel}
                                      </span>
                                    </td>
                                    <td className="p-4 text-center">
                                      {growth == null || Number.isNaN(growth) ? (
                                        <span className="text-slate-500">—</span>
                                      ) : (
                                        <span className={growth >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                                          {growth >= 0 ? `↑ +${Math.round(growth)}` : `↓ ${Math.round(growth)}`}
                                        </span>
                                      )}
                                    </td>
                                    <td className="p-4 text-center text-slate-500">
                                      {s.gradeSection?.name || s.grade_section_name || '—'}
                                    </td>
                                    <td className="p-4 text-right" onClick={(e) => e.stopPropagation()}>
                                      <button
                                        type="button"
                                        className="text-slate-400 hover:text-slate-900 text-xs font-bold"
                                        onClick={() => {
                                          setSelectedStudents([s.id]);
                                          setStudentSubtab('profile');
                                        }}
                                      >
                                        View →
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
                              disabled={selectedStudents.length < 2}
                              onClick={() => setStudentSubtab('compare')}
                            >
                              Compare Selected
                            </button>
                          </div>
                          <span className="text-xs text-slate-500">
                            Showing {rosterPaginatedStudents.length} of {rosterFilteredStudents.length}{' '}
                            student{rosterFilteredStudents.length === 1 ? '' : 's'}
                          </span>
                        </div>

                        <div className="mt-4 flex justify-center">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleRosterPageChange(studentRosterPage - 1)}
                              disabled={studentRosterPage === 1}
                              className={`px-3 py-2 text-sm rounded-md border ${studentRosterPage === 1
                                  ? 'text-gray-400 border-gray-200 cursor-not-allowed'
                                  : 'text-gray-700 border-gray-300 hover:bg-gray-50'
                                }`}
                            >
                              <ChevronLeft className="h-4 w-4" />
                            </button>

                            {Array.from({ length: Math.min(5, rosterTotalPages) }, (_, i) => {
                              let pageNum: number;
                              if (rosterTotalPages <= 5) {
                                pageNum = i + 1;
                              } else if (studentRosterPage <= 3) {
                                pageNum = i + 1;
                              } else if (studentRosterPage >= rosterTotalPages - 2) {
                                pageNum = rosterTotalPages - 4 + i;
                              } else {
                                pageNum = studentRosterPage - 2 + i;
                              }
                              return (
                                <button
                                  key={pageNum}
                                  type="button"
                                  onClick={() => handleRosterPageChange(pageNum)}
                                  className={`px-3 py-2 text-sm rounded-md border ${studentRosterPage === pageNum
                                      ? 'bg-blue-600 text-white border-blue-600'
                                      : 'text-gray-700 border-gray-300 hover:bg-gray-50'
                                    }`}
                                >
                                  {pageNum}
                                </button>
                              );
                            })}

                            <button
                              type="button"
                              onClick={() => handleRosterPageChange(studentRosterPage + 1)}
                              disabled={studentRosterPage === rosterTotalPages}
                              className={`px-3 py-2 text-sm rounded-md border ${studentRosterPage === rosterTotalPages
                                  ? 'text-gray-400 border-gray-200 cursor-not-allowed'
                                  : 'text-gray-700 border-gray-300 hover:bg-gray-50'
                                }`}
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {studentSubtab === 'roster' && (
                      <div className="px-6 pb-6">
                        {(() => {
                          const saMode =
                            selectedStudents.length === 0
                              ? 'roster'
                              : selectedStudents.length === 1
                                ? 'profile'
                                : 'compare';
                          const totalStudents = students.length;
                          const totalWithScores = Object.values(studentBandCounts).reduce(
                            (acc, n) => acc + n,
                            0
                          );
                          return (
                            <div className="bg-white rounded-lg shadow p-6 border border-sky-100">
                              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-3">
                                <div>
                                  <h2 className="text-xl font-bold text-gray-900">Student Analysis</h2>
                                  <p className="text-sm text-gray-600 mt-1">
                                    Individual student performance for your current filters. Select students to
                                    view profiles or compare side by side.
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`text-xs font-semibold px-2 py-1 rounded-lg ${saMode === 'roster'
                                        ? 'bg-sky-100 text-sky-700'
                                        : saMode === 'profile'
                                          ? 'bg-emerald-100 text-emerald-700'
                                          : 'bg-violet-100 text-violet-700'
                                      }`}
                                  >
                                    {saMode === 'roster'
                                      ? 'Roster View'
                                      : saMode === 'profile'
                                        ? 'Student Profile'
                                        : `Comparing ${selectedStudents.length} Students`}
                                  </span>
                                  {selectedStudents.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={clearSelection}
                                      className="text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-2 py-1"
                                    >
                                      ✕ Deselect all
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 mb-3 text-sm text-gray-700">
                                <strong className="text-sky-700">Key takeaway:</strong>{' '}
                                {saMode === 'roster' && (
                                  <>
                                    {totalStudents
                                      ? `${totalWithScores} student${totalWithScores === 1 ? '' : 's'
                                      } with Growth Metric scores · ${bandKpis.beginning} in Beginning · ${bandKpis.profPlusPct
                                      }% Proficient+.`
                                      : 'Insights will appear as students complete assessments.'}
                                  </>
                                )}
                                {saMode === 'profile' && selectedStudentObjects[0] && (
                                  <>
                                    {selectedStudentObjects[0].firstName}{' '}
                                    {selectedStudentObjects[0].lastName} — focus on this learner’s trends and
                                    assessments below.
                                  </>
                                )}
                                {saMode === 'compare' && selectedStudentObjects.length > 0 && (
                                  <>
                                    Comparing{' '}
                                    {selectedStudentObjects
                                      .map((s) => `${s.firstName} ${s.lastName}`)
                                      .join(' · ')}{' '}
                                    across Growth Metric and assessment history below.
                                  </>
                                )}
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                                <div className="bg-white rounded-lg border border-gray-100 p-3">
                                  <div className="text-xs font-semibold text-gray-500 mb-1">
                                    Band Health Snapshot
                                  </div>
                                  <div className="space-y-1">
                                    {BAND_LABELS.map((b) => {
                                      const n = studentBandCounts[b] || 0;
                                      const pct =
                                        totalWithScores > 0 ? Math.round((n / totalWithScores) * 100) : 0;
                                      return (
                                        <div key={b} className="flex items-center gap-2">
                                          <span
                                            className="text-[11px] w-20 shrink-0"
                                            style={{ color: BAND_COLORS[b] }}
                                          >
                                            {b}
                                          </span>
                                          <div className="flex-1 h-1.5 bg-gray-100 rounded overflow-hidden">
                                            <div
                                              className="h-full rounded"
                                              style={{
                                                width: `${pct}%`,
                                                backgroundColor: BAND_COLORS[b],
                                              }}
                                            />
                                          </div>
                                          <span
                                            className="text-[11px] font-mono w-10 text-right"
                                            style={{ color: BAND_COLORS[b] }}
                                          >
                                            {n}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                                <div className="bg-white rounded-lg border border-gray-100 p-3">
                                  <div className="text-xs font-semibold text-gray-500 mb-1">
                                    At a Glance
                                  </div>
                                  <div className="space-y-1">
                                    <div className="flex items-baseline justify-between">
                                      <span className="text-xs text-gray-500">Beginning</span>
                                      <span className="text-sm font-semibold text-rose-600">
                                        {bandKpis.beginning}
                                      </span>
                                    </div>
                                    <div className="flex items-baseline justify-between">
                                      <span className="text-xs text-gray-500">Advanced</span>
                                      <span className="text-sm font-semibold text-emerald-600">
                                        {bandKpis.advanced}
                                      </span>
                                    </div>
                                    <div className="flex items-baseline justify-between">
                                      <span className="text-xs text-gray-500">Proficient+</span>
                                      <span className="text-sm font-semibold text-sky-700">
                                        {bandKpis.profPlusPct}%
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                <div className="bg-white rounded-lg border border-amber-100 p-3">
                                  <div className="text-xs font-semibold text-amber-700 mb-1">
                                    Suggested Next Step
                                  </div>
                                  <p className="text-xs text-amber-800">
                                    Use the student selector below to pull up individual profiles or compare a
                                    small group for targeted instruction planning.
                                  </p>
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {studentSubtab !== 'roster' && selectedStudents.length === 0 && (
                      <div className="p-6">
                        <div className="flex items-start gap-3">
                          <Users className="h-10 w-10 text-slate-200" />
                          <div>
                            <h3 className="text-lg font-semibold text-slate-900">
                              Select a student to view reports
                            </h3>
                            <p className="text-sm text-slate-600 mt-1">
                              Pick 1 student for an individual profile, or select 2+ to compare.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {studentSubtab !== 'roster' && selectedStudents.length > 0 && (
                    <>
                      {studentSubtab === 'profile' && (() => {
                        const sid = selectedStudents[0];
                        const s = students.find((x) => x.id === sid) || null;
                        if (!s) return null;

                        const fullName =
                          [s.firstName, s.lastName].filter(Boolean).join(' ') || s.username || `Student ${s.id}`;
                        const initials = `${s.firstName?.[0] ?? ''}${s.lastName?.[0] ?? ''}`.toUpperCase();
                        const subjectName =
                          selectedSubject ? subjects.find((sub) => sub.id === selectedSubject)?.name : null;

                        const studentReportsForHeader = studentReports[s.id] || [];
                        const sortedByTime = [...studentReportsForHeader].sort((a: any, b: any) => {
                          const da = a.dateTaken ? new Date(a.dateTaken).getTime() : 0;
                          const db = b.dateTaken ? new Date(b.dateTaken).getTime() : 0;
                          if (da && db && da !== db) return da - db;
                          const ya = Number(a.year) || 0;
                          const yb = Number(b.year) || 0;
                          if (ya !== yb) return ya - yb;
                          const order = { BOY: 1, MOY: 2, EOY: 3 } as Record<string, number>;
                          const pa = String(a.assessmentPeriod || a.assessment_period || '').toUpperCase();
                          const pb = String(b.assessmentPeriod || b.assessment_period || '').toUpperCase();
                          return (order[pa] || 0) - (order[pb] || 0);
                        });
                        const periodKey = (r: any) =>
                          `${String(r?.assessmentPeriod || r?.assessment_period || '').toUpperCase()}-${Number(r?.year) || 0}`;
                        const dedupLatestByPeriod = (list: any[]) => {
                          const m = new Map<string, any>();
                          for (const r of list) {
                            const k = periodKey(r);
                            if (!k || k === ' -0' || k === '-0') continue;
                            const t = r?.dateTaken ? new Date(r.dateTaken).getTime() : 0;
                            const prev = m.get(k);
                            const pt = prev?.dateTaken ? new Date(prev.dateTaken).getTime() : 0;
                            if (!prev || (t && (!pt || t > pt)) || (!pt && t)) m.set(k, r);
                          }
                          const order = { BOY: 1, MOY: 2, EOY: 3 } as Record<string, number>;
                          return Array.from(m.values()).sort((a, b) => {
                            const ya = Number(a.year) || 0;
                            const yb = Number(b.year) || 0;
                            if (ya !== yb) return ya - yb;
                            const pa = String(a.assessmentPeriod || a.assessment_period || '').toUpperCase();
                            const pb = String(b.assessmentPeriod || b.assessment_period || '').toUpperCase();
                            return (order[pa] || 0) - (order[pb] || 0);
                          });
                        };
                        const latestByPeriodForStudent = dedupLatestByPeriod(sortedByTime);
                        const latestReport = sortedByTime[sortedByTime.length - 1] || null;
                        const prevReport = sortedByTime.length > 1 ? sortedByTime[sortedByTime.length - 2] : null;
                        const latestScore =
                          latestReport?.ritScore != null
                            ? Math.round(Number(latestReport.ritScore))
                            : s.averageGrowthMetricScore != null
                              ? Math.round(Number(s.averageGrowthMetricScore))
                              : null;
                        const prevScore = prevReport?.ritScore != null ? Math.round(Number(prevReport.ritScore)) : null;
                        const deltaScore = latestScore != null && prevScore != null ? latestScore - prevScore : null;

                        const band =
                          latestScore != null ? getScoreInterpretation(latestScore) : null;

                        const dokDist: any[] = studentProfileReport?.distributions?.dok || [];
                        const competencyDist: any[] = studentProfileReport?.distributions?.competency || [];
                        const lexileScore = studentProfileReport?.assessment?.lexile ?? null;
                        const lexileLow = studentProfileReport?.assessment?.lexileLow ?? studentProfileReport?.assessment?.lexile_low ?? null;
                        const lexileHigh = studentProfileReport?.assessment?.lexileHigh ?? studentProfileReport?.assessment?.lexile_high ?? null;

                        const growthSeries = latestByPeriodForStudent
                          .map((r: any) => {
                            const score = r?.ritScore != null ? Number(r.ritScore) : null;
                            const label =
                              r?.label ||
                              (r?.assessmentPeriod && r?.year
                                ? `${String(r.assessmentPeriod).toUpperCase()} ${r.year}`
                                : r?.dateTaken
                                  ? new Date(r.dateTaken).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                                  : '—');
                            if (score == null || Number.isNaN(score)) return null;
                            return { label, score: Math.round(score) };
                          })
                          .filter(Boolean) as Array<{ label: string; score: number }>;

                        const getPeriodLabel = (r: any) =>
                          r?.assessmentPeriod && r?.year
                            ? `${String(r.assessmentPeriod).toUpperCase()} ${r.year}`
                            : r?.dateTaken
                              ? new Date(r.dateTaken).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                              : null;

                        const periodClassScores: Record<string, number[]> = {};
                        const periodGradeScores: Record<string, number[]> = {};
                        // newest attempt per student per period-year, then average
                        const latestAttempt = new Map<string, any>();
                        (reports || []).forEach((r: any) => {
                          const rit = r?.ritScore ?? r?.rit_score;
                          if (rit == null || Number.isNaN(Number(rit))) return;
                          const label = getPeriodLabel(r);
                          if (!label) return;
                          const gradeId = r?.grade?.id ?? r?.grade_id;
                          const studentId = r?.student?.id ?? r?.student_id ?? null;
                          if (!studentId) return;
                          const sameGrade = gradeId != null && gradeId === s.grade?.id;
                          if (!sameGrade) return;
                          const key = `${studentId}-${label}`;
                          const t = r?.dateTaken ? new Date(r.dateTaken).getTime() : 0;
                          const prev = latestAttempt.get(key);
                          const pt = prev?.dateTaken ? new Date(prev.dateTaken).getTime() : 0;
                          if (!prev || (t && (!pt || t > pt)) || (!pt && t)) latestAttempt.set(key, r);
                        });

                        for (const r of latestAttempt.values()) {
                          const rit = Number(r?.ritScore ?? r?.rit_score);
                          const label = getPeriodLabel(r);
                          if (!label) continue;
                          const sectionId = r?.gradeSection?.id ?? r?.grade_section_id ?? null;
                          const sameSection = s.gradeSectionId != null
                            ? sectionId === s.gradeSectionId
                            : (s.gradeSectionName != null && (r?.gradeSection?.name ?? r?.grade_section_name) === s.gradeSectionName);
                          if (!periodGradeScores[label]) periodGradeScores[label] = [];
                          periodGradeScores[label].push(rit);
                          if (sameSection) {
                            if (!periodClassScores[label]) periodClassScores[label] = [];
                            periodClassScores[label].push(rit);
                          }
                        }

                        const growthWithBenchmarks = growthSeries.map(({ label, score }) => {
                          const classScores = periodClassScores[label] || [];
                          const gradeScores = periodGradeScores[label] || [];
                          const classAvg = classScores.length > 0
                            ? Math.round(classScores.reduce((a, b) => a + b, 0) / classScores.length)
                            : null;
                          const gradeAvg = gradeScores.length > 0
                            ? Math.round(gradeScores.reduce((a, b) => a + b, 0) / gradeScores.length)
                            : null;
                          return { label, score, classAvg, gradeAvg, nationalAvg: gradeAvg };
                        });

                        const competencyRadar = competencyDist
                          .filter((c: any) => (c?.accuracy ?? c?.pct) != null)
                          .slice(0, 8)
                          .map((c: any) => ({
                            competency: c.competencyName || c.competencyCode || '—',
                            value: Number(c.accuracy ?? c.pct) || 0,
                          }));

                        return (
                          <div className="space-y-4">
                            <button
                              type="button"
                              onClick={() => setStudentSubtab('roster')}
                              className="text-xs text-slate-500 hover:text-slate-900 font-semibold"
                            >
                              ← Back to Roster
                            </button>

                            <div className="rounded-xl border border-slate-200 bg-white p-6">
                              <div className="flex items-start justify-between gap-4">
                                <div className="flex items-center gap-5">
                                  <div className="w-16 h-16 rounded-full bg-violet-100 flex items-center justify-center text-violet-700 text-xl font-bold border-2 border-violet-200">
                                    {initials || 'S'}
                                  </div>
                                  <div>
                                    <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                                      {fullName}
                                    </h2>
                                    <p className="text-slate-500 text-sm">
                                      {s.grade?.name ? `${s.grade.name}` : '—'}
                                      {s.gradeSection?.name ? ` · Section ${s.gradeSection.name}` : ''}
                                      {subjectName ? ` · ${subjectName}` : ''}
                                      {s.studentId ? ` · ID: ${s.studentId}` : ''}
                                    </p>
                                    <div className="flex flex-wrap gap-3 mt-2">
                                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-50 text-violet-700 text-xs font-bold border border-violet-100">
                                        <span className="w-2 h-2 rounded-full bg-violet-500" />
                                        {band?.label || '—'}
                                        {latestScore != null ? ` (${latestScore})` : ''}
                                      </span>
                                      {deltaScore != null && (
                                        <span className="text-xs text-emerald-600 font-bold">
                                          {deltaScore >= 0 ? `↑ +${deltaScore}` : `↓ ${Math.abs(deltaScore)}`} growth
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                {/* <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => window.print()}
                              className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50"
                            >
                              Print Report
                            </button>
                            <button
                              type="button"
                              onClick={() => window.print()}
                              className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50"
                            >
                              Export PDF
                            </button>
                          </div> */}
                              </div>
                            </div>

                            <div className="grid grid-cols-12 gap-4">
                              <div className="col-span-12 lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5 text-center">
                                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                                  Growth Metric Score
                                </p>
                                <p className="text-5xl font-bold text-violet-700">
                                  {latestScore != null ? latestScore : '—'}
                                </p>
                                <div className="mt-3 h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: latestScore != null ? `${Math.max(0, Math.min(100, ((latestScore - 100) / 250) * 100))}%` : '0%',
                                      background:
                                        'linear-gradient(90deg, #f43f5e 0%, #f59e0b 20%, #3b82f6 40%, #10b981 60%, #8b5cf6 80%)',
                                    }}
                                  />
                                </div>
                              </div>

                              <div className="col-span-12 lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5">
                                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3">
                                  Vs. Benchmarks
                                </p>
                                {(() => {
                                  // Class = same school, same grade, same section (one class)
                                  const sameGradeAndSection = (x: Student) =>
                                    x.grade?.id === s.grade?.id &&
                                    (s.gradeSectionId != null
                                      ? x.gradeSectionId === s.gradeSectionId
                                      : s.gradeSectionName != null
                                        ? x.gradeSectionName === s.gradeSectionName
                                        : true);
                                  const classScores = students
                                    .filter((x) => sameGradeAndSection(x))
                                    .map((x) => (x.averageGrowthMetricScore != null ? Number(x.averageGrowthMetricScore) : null))
                                    .filter((n): n is number => n != null && !Number.isNaN(n));
                                  const classAvg = classScores.length > 0
                                    ? Math.round(classScores.reduce((a, b) => a + b, 0) / classScores.length)
                                    : null;

                                  // Grade = same school, same grade, all sections combined
                                  const gradeScores = students
                                    .filter((x) => x.grade?.id === s.grade?.id)
                                    .map((x) => (x.averageGrowthMetricScore != null ? Number(x.averageGrowthMetricScore) : null))
                                    .filter((n): n is number => n != null && !Number.isNaN(n));
                                  const gradeAvg = gradeScores.length > 0
                                    ? Math.round(gradeScores.reduce((a, b) => a + b, 0) / gradeScores.length)
                                    : null;

                                  const diffClass = latestScore != null && classAvg != null ? latestScore - classAvg : null;
                                  const diffGrade = latestScore != null && gradeAvg != null ? latestScore - gradeAvg : null;
                                  return (
                                    <div className="space-y-3 text-xs">
                                      <div className="flex justify-between items-center">
                                        <span className="text-slate-500">Class Avg</span>
                                        <span className="font-bold text-slate-900">{classAvg ?? '—'}</span>
                                        {diffClass != null ? (
                                          <span className={`text-[10px] font-bold ${diffClass >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                            {diffClass >= 0 ? `+${diffClass} above` : `${diffClass} below`}
                                          </span>
                                        ) : (
                                          <span className="text-[10px] text-slate-400 font-bold">—</span>
                                        )}
                                      </div>
                                      <div className="flex justify-between items-center">
                                        <span className="text-slate-500">Grade Avg</span>
                                        <span className="font-bold text-slate-900">{gradeAvg ?? '—'}</span>
                                        {diffGrade != null ? (
                                          <span className={`text-[10px] font-bold ${diffGrade >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                            {diffGrade >= 0 ? `+${diffGrade} above` : `${diffGrade} below`}
                                          </span>
                                        ) : (
                                          <span className="text-[10px] text-slate-400 font-bold">—</span>
                                        )}
                                      </div>
                                      <div className="flex justify-between items-center">
                                        <span className="text-slate-500">National</span>
                                        <span className="font-bold text-slate-900">{gradeAvg ?? '—'}</span>
                                        {diffGrade != null ? (
                                          <span className={`text-[10px] font-bold ${diffGrade >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                                            {diffGrade >= 0 ? `+${diffGrade} above` : `${diffGrade} below`}
                                          </span>
                                        ) : (
                                          <span className="text-[10px] text-slate-400 font-bold">—</span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>

                              <div className="col-span-12 lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5">
                                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3">
                                  Lexile Reading Level
                                </p>
                                {lexileScore ? (
                                  (() => {
                                    // Try to compute growth vs previous Lexile for this student
                                    let prevLexile: number | null = null;
                                    const lexileHistory = sortedByTime
                                      .map((r: any) => {
                                        const lx = r?.estimatedLexile ?? r?.estimated_lexile ?? r?.lexile ?? null;
                                        if (lx == null || Number.isNaN(Number(lx))) return null;
                                        return { date: r.dateTaken, value: Number(lx) };
                                      })
                                      .filter(Boolean) as Array<{ date: any; value: number }>;
                                    if (lexileHistory.length > 1) {
                                      prevLexile = lexileHistory[lexileHistory.length - 2].value;
                                    }
                                    const lexileDelta =
                                      prevLexile != null ? Math.round(lexileScore - prevLexile) : null;

                                    // Try to find benchmark band for this grade
                                    let benchmarkText: string | null = null;
                                    if (lexileAggregate && s.grade?.name) {
                                      const gradeNum = parseInt(String(s.grade.name).replace(/\D/g, ''), 10);
                                      const gradeRow =
                                        lexileAggregate.grades.find((g) => g.gradeLevel === gradeNum) || null;
                                      if (gradeRow && gradeRow.benchmarkMin != null && gradeRow.benchmarkMax != null) {
                                        const floor = gradeRow.benchmarkMin;
                                        const target = gradeRow.benchmarkMax;
                                        const within = lexileScore >= floor && lexileScore <= target;
                                        const above = lexileScore > target;
                                        const status = within
                                          ? 'at benchmark'
                                          : above
                                            ? 'above benchmark'
                                            : 'below benchmark';
                                        benchmarkText = `\u2713 ${status} for Grade ${gradeRow.gradeLevel} (${floor} - ${target}L)`;
                                      }
                                    }

                                    return (
                                      <>
                                        <p className="text-3xl font-bold text-blue-700">{lexileScore}L</p>
                                        {lexileLow != null && lexileHigh != null && (
                                          <p className="text-xs text-slate-500 mt-1">
                                            Range: {lexileLow}L - {lexileHigh}L
                                          </p>
                                        )}
                                        {lexileDelta != null && (
                                          <p className="text-xs text-emerald-600 font-bold mt-2">
                                            {lexileDelta >= 0 ? `\u2191 +${lexileDelta}L since previous test` : `- ${Math.abs(lexileDelta)}L vs previous test`}
                                          </p>
                                        )}
                                        {benchmarkText && (
                                          <p className="mt-2 px-2 py-1 bg-emerald-50 rounded text-[10px] text-emerald-700 font-semibold">
                                            {benchmarkText}
                                          </p>
                                        )}
                                        {!benchmarkText && (
                                          <p className="text-xs text-slate-500 mt-1">
                                            Latest available reading assessment.
                                          </p>
                                        )}
                                      </>
                                    );
                                  })()
                                ) : (
                                  <p className="text-xs text-slate-500">
                                    Lexile scores are only available for English/Reading assessments.
                                  </p>
                                )}
                              </div>

                              <div className="col-span-12 lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5">
                                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3">
                                  Assessment Summary
                                </p>
                                <div className="space-y-2 text-xs">
                                  <div className="flex justify-between">
                                    <span className="text-slate-500">Period</span>
                                    <span className="font-bold text-slate-900">
                                      {latestReport?.assessmentPeriod ? String(latestReport.assessmentPeriod).toUpperCase() : '—'}{' '}
                                      {latestReport?.year ?? ''}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span className="text-slate-500">Date</span>
                                    <span className="font-bold text-slate-900">
                                      {latestReport?.dateTaken ? new Date(latestReport.dateTaken).toLocaleDateString() : '—'}
                                    </span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span className="text-slate-500">Mode</span>
                                    <span className="font-bold text-slate-900">
                                      {latestReport?.mode ?? latestReport?.assessment_mode ?? studentProfileReport?.assessment?.assessmentMode ?? '—'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-12 gap-4">
                              <div className="col-span-12 lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6">
                                <h3 className="text-sm font-semibold text-slate-900 mb-1">Growth Over Time</h3>
                                <p className="text-xs text-slate-500 mb-4">
                                  Growth Metric score compared to class average across assessment periods
                                </p>
                                <div className="h-64">
                                  {growthSeries.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                      <LineChart data={growthWithBenchmarks}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                                        <YAxis tick={{ fontSize: 11 }} />
                                        <Tooltip />
                                        <Legend />
                                        <Line type="monotone" dataKey="score" name={fullName} stroke="#7c3aed" strokeWidth={2} dot={{ r: 3 }} />
                                        <Line type="monotone" dataKey="classAvg" name="Class avg" stroke="#64748b" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 2 }} />
                                        <Line type="monotone" dataKey="gradeAvg" name="Grade avg" stroke="#3b82f6" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 2 }} />
                                        <Line type="monotone" dataKey="nationalAvg" name="National" stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="2 2" dot={{ r: 1.5 }} />
                                      </LineChart>
                                    </ResponsiveContainer>
                                  ) : (
                                    <div className="h-full flex items-center justify-center text-xs text-slate-500">
                                      No growth trajectory data for this student yet.
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="col-span-12 lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
                                <h3 className="text-sm font-semibold text-slate-900 mb-1">Competency Profile</h3>
                                <p className="text-xs text-slate-500 mb-4">
                                  Performance by competency area
                                </p>
                                <div className="h-64">
                                  {competencyRadar.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                      <RadarChart data={competencyRadar} outerRadius="70%">
                                        <PolarGrid />
                                        <PolarAngleAxis dataKey="competency" tick={{ fontSize: 10 }} />
                                        <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                                        <Radar dataKey="value" stroke="#7c3aed" fill="#7c3aed" fillOpacity={0.15} />
                                        <Tooltip />
                                      </RadarChart>
                                    </ResponsiveContainer>
                                  ) : (
                                    <div className="h-full flex items-center justify-center text-xs text-slate-500">
                                      Competency performance will appear for assessments with mapped competencies.
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-white p-6">
                              <h3 className="text-sm font-semibold text-slate-900 mb-1">
                                Competency Breakdown & Instructional Actions
                              </h3>
                              <p className="text-xs text-slate-500 mb-4">
                                Per-competency performance and suggested next steps
                              </p>
                              {competencyDist && competencyDist.length > 0 ? (
                                <div className="overflow-x-auto">
                                  <table className="w-full text-sm">
                                    <thead>
                                      <tr className="bg-slate-50 border-b border-slate-100">
                                        <th className="p-3 text-[10px] font-bold text-slate-400 uppercase">Competency</th>
                                        <th className="p-3 text-[10px] font-bold text-slate-400 uppercase text-center">Score %</th>
                                        <th className="p-3 text-[10px] font-bold text-slate-400 uppercase">Bar</th>
                                        <th className="p-3 text-[10px] font-bold text-slate-400 uppercase">Interpretation</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-50">
                                      {competencyDist.slice(0, 8).map((c: any) => {
                                        const pct = Number(c.accuracy ?? c.pct) || 0;
                                        const name = c.competencyName || c.competencyCode || '—';
                                        const color = pct >= 75 ? 'bg-emerald-500' : pct >= 50 ? 'bg-blue-500' : 'bg-amber-500';
                                        const interpretation =
                                          (c.interpretation && String(c.interpretation).trim()) ||
                                          (pct < 50
                                            ? 'Focus area — assign targeted practice and re-check weekly.'
                                            : pct < 75
                                              ? 'On track — reinforce with mixed practice and small-group support.'
                                              : 'Mastered — consider enrichment and application tasks.');
                                        return (
                                          <tr key={name}>
                                            <td className="p-3 font-medium text-slate-900">{name}</td>
                                            <td className="p-3 text-center font-bold text-slate-900">{Math.round(pct)}%</td>
                                            <td className="p-3">
                                              <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                                                <div className={`h-full ${color} rounded-full`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                                              </div>
                                            </td>
                                            <td className="p-3 text-xs text-slate-600">
                                              {interpretation}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <div className="text-xs text-slate-500">
                                  Competency performance will appear for assessments with mapped competencies.
                                </div>
                              )}
                            </div>

                            <div className="grid grid-cols-12 gap-4">
                              <div className="col-span-12 lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
                                <h3 className="text-sm font-semibold text-slate-900 mb-1">DOK Breakdown</h3>
                                <p className="text-xs text-slate-500 mb-4">Depth of Knowledge performance</p>
                                {dokDist && dokDist.length > 0 ? (
                                  <>
                                    <div className="h-48">
                                      <ResponsiveContainer width="100%" height="100%">
                                        <BarChart
                                          data={dokDist.map((d: any) => ({
                                            ...d,
                                            displayLabel:
                                              d.level === 1 ? 'DOK 1 Recall' :
                                                d.level === 2 ? 'DOK 2 Skill' :
                                                  d.level === 3 ? 'DOK 3 Strategic' :
                                                    d.level === 4 ? 'DOK 4 Extended' :
                                                      d.label || `DOK ${d.level || 0}`,
                                            pct: d.accuracy ?? d.pct ?? 0,
                                          }))}
                                          margin={{ top: 8, right: 8, left: 0, bottom: 24 }}
                                        >
                                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                          <XAxis dataKey="displayLabel" tick={{ fontSize: 10 }} interval={0} angle={-12} textAnchor="end" height={44} />
                                          <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} width={28} />
                                          <Tooltip formatter={(v: unknown) => (v != null ? [`${Number(v)}%`, 'Correct %'] : [v, 'Correct %'])} />
                                          <Bar dataKey="pct" fill="#7c3aed" radius={[4, 4, 0, 0]} name="% correct" />
                                        </BarChart>
                                      </ResponsiveContainer>
                                    </div>
                                    <p className="text-xs text-slate-600 mt-4 p-3 bg-slate-50 rounded-lg">
                                      {dokDist.some((d: any) => (d.accuracy ?? d.pct ?? 0) >= 70) && dokDist.some((d: any) => (d.accuracy ?? d.pct ?? 0) < 60)
                                        ? 'Strongest at recall (DOK 1) and skill application (DOK 2). Strategic thinking (DOK 3) shows room for growth — assign problems requiring multi-step reasoning.'
                                        : 'Use the chart above to see depth of knowledge performance by level.'}
                                    </p>
                                  </>
                                ) : (
                                  <p className="text-xs text-slate-500">
                                    DOK breakdown will appear once this assessment has question-level data.
                                  </p>
                                )}
                              </div>

                              <div className="col-span-12 lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6">
                                <h3 className="text-sm font-semibold text-slate-900 mb-1">Standards-Level Performance</h3>
                                <p className="text-xs text-slate-500 mb-4">Detailed per-standard breakdown</p>
                                <div className="text-xs text-slate-500">
                                  Standards-level performance will appear for assessments with mapped standards.
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-12 gap-4">
                              <div className="col-span-12 lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6">
                                <h3 className="text-sm font-semibold text-slate-900 mb-3">📋 Instructional Summary</h3>
                                <div className="space-y-3">
                                  <div className="p-3 bg-violet-50 rounded-lg border border-violet-100">
                                    <p className="text-[10px] font-bold text-violet-800 uppercase tracking-wider mb-1">Next step</p>
                                    <p className="text-xs text-violet-700">
                                      Use the competency breakdown to pick 1–2 focus skills for the next 2 weeks, then re-check progress.
                                    </p>
                                  </div>
                                  {competencyDist?.length ? (
                                    <div className="p-3 bg-amber-50 rounded-lg border border-amber-100">
                                      <p className="text-[10px] font-bold text-amber-800 uppercase tracking-wider mb-1">Focus area</p>
                                      <p className="text-xs text-amber-700">
                                        Prioritize low-performing competencies first; aim for +10% improvement with short daily practice.
                                      </p>
                                    </div>
                                  ) : null}
                                  {dokDist?.length ? (
                                    <div className="p-3 bg-blue-50 rounded-lg border border-blue-100">
                                      <p className="text-[10px] font-bold text-blue-800 uppercase tracking-wider mb-1">Higher-order thinking</p>
                                      <p className="text-xs text-blue-700">
                                        Add 1–2 multi-step reasoning tasks weekly to strengthen DOK 3–4 performance.
                                      </p>
                                    </div>
                                  ) : null}
                                </div>
                              </div>

                              <div className="col-span-12 lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6">
                                <h3 className="text-sm font-semibold text-slate-900 mb-3">📊 Assessment History</h3>
                                {sortedByTime.length > 0 ? (
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-xs">
                                      <thead>
                                        <tr className="border-b border-slate-100">
                                          <th className="pb-2 text-left text-[10px] font-bold text-slate-400 uppercase">Period</th>
                                          <th className="pb-2 text-center text-[10px] font-bold text-slate-400 uppercase">Score</th>
                                          <th className="pb-2 text-center text-[10px] font-bold text-slate-400 uppercase">Date</th>
                                          <th className="pb-2 text-center text-[10px] font-bold text-slate-400 uppercase">Change</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-50">
                                        {sortedByTime.slice(-8).map((r: any, idx: number) => {
                                          const score = r?.ritScore != null ? Math.round(Number(r.ritScore)) : null;
                                          const prev = idx > 0 ? sortedByTime.slice(-8)[idx - 1] : null;
                                          const prevS = prev?.ritScore != null ? Math.round(Number(prev.ritScore)) : null;
                                          const delta = score != null && prevS != null ? score - prevS : null;
                                          const period = r?.assessmentPeriod ? String(r.assessmentPeriod).toUpperCase() : '—';
                                          const year = r?.year ?? '';
                                          return (
                                            <tr key={`${period}-${year}-${idx}`}>
                                              <td className="py-2">{period} {year}</td>
                                              <td className="py-2 text-center font-bold">{score != null ? score : '—'}</td>
                                              <td className="py-2 text-center">{r?.dateTaken ? new Date(r.dateTaken).toLocaleDateString() : '—'}</td>
                                              <td className="py-2 text-center">
                                                {delta == null ? '—' : (
                                                  <span className={delta >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                                                    {delta >= 0 ? `+${delta}` : `${delta}`}
                                                  </span>
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                ) : (
                                  <div className="text-xs text-slate-500">No assessment history yet.</div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {studentSubtab === 'compare' && (() => {
                        const aId = compareStudentAId;
                        const bId = compareStudentBId;
                        const a = aId ? students.find((x) => x.id === aId) || null : null;
                        const b = bId ? students.find((x) => x.id === bId) || null : null;
                        if (!a || !b || a.id === b.id) {
                          return (
                            <div className="bg-white rounded-lg shadow p-6 border border-slate-200">
                              <p className="text-sm text-slate-600">Select two different students to compare.</p>
                            </div>
                          );
                        }

                        const nameA = [a.firstName, a.lastName].filter(Boolean).join(' ') || a.username || `Student ${a.id}`;
                        const nameB = [b.firstName, b.lastName].filter(Boolean).join(' ') || b.username || `Student ${b.id}`;
                        const initialsA = `${a.firstName?.[0] ?? ''}${a.lastName?.[0] ?? ''}`.toUpperCase();
                        const initialsB = `${b.firstName?.[0] ?? ''}${b.lastName?.[0] ?? ''}`.toUpperCase();

                        const reportsA = (studentReports[a.id] || []) as any[];
                        const reportsB = (studentReports[b.id] || []) as any[];
                        const toSeries = (list: any[]) =>
                          [...list]
                            .sort((x, y) => {
                              const dx = x.dateTaken ? new Date(x.dateTaken).getTime() : 0;
                              const dy = y.dateTaken ? new Date(y.dateTaken).getTime() : 0;
                              return dx - dy;
                            })
                            .map((r) => {
                              const score = r?.ritScore != null ? Number(r.ritScore) : null;
                              const label =
                                r?.label ||
                                (r?.assessmentPeriod && r?.year
                                  ? `${String(r.assessmentPeriod).toUpperCase()} ${r.year}`
                                  : r?.dateTaken
                                    ? new Date(r.dateTaken).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                                    : '—');
                              if (score == null || Number.isNaN(score)) return null;
                              return { label, score: Math.round(score) };
                            })
                            .filter(Boolean) as Array<{ label: string; score: number }>;

                        const seriesA = toSeries(reportsA);
                        const seriesB = toSeries(reportsB);
                        const growthA =
                          seriesA.length >= 2 ? seriesA[seriesA.length - 1].score - seriesA[seriesA.length - 2].score : null;
                        const growthB =
                          seriesB.length >= 2 ? seriesB[seriesB.length - 1].score - seriesB[seriesB.length - 2].score : null;

                        const latestLexileFrom = (list: any[]) => {
                          const sorted = [...list].sort((x, y) => {
                            const dx = x.dateTaken ? new Date(x.dateTaken).getTime() : 0;
                            const dy = y.dateTaken ? new Date(y.dateTaken).getTime() : 0;
                            return dx - dy;
                          });
                          const lexileRows = sorted
                            .map((r) => ({
                              lexile: r?.estimatedLexile ?? r?.estimated_lexile ?? r?.lexile ?? null,
                              low: r?.estimatedLexileLow ?? r?.estimated_lexile_low ?? r?.lexileLow ?? null,
                              high: r?.estimatedLexileHigh ?? r?.estimated_lexile_high ?? r?.lexileHigh ?? null,
                            }))
                            .filter((x) => x.lexile != null && !Number.isNaN(Number(x.lexile)));
                          if (!lexileRows.length) return null;
                          const latest = lexileRows[lexileRows.length - 1];
                          const prev = lexileRows.length > 1 ? lexileRows[lexileRows.length - 2] : null;
                          return {
                            lexile: Number(latest.lexile),
                            low: latest.low != null ? Number(latest.low) : null,
                            high: latest.high != null ? Number(latest.high) : null,
                            delta: prev?.lexile != null ? Number(latest.lexile) - Number(prev.lexile) : null,
                          };
                        };
                        const lexA = latestLexileFrom(reportsA);
                        const lexB = latestLexileFrom(reportsB);
                        const mergedLabels = Array.from(new Set([...seriesA, ...seriesB].map((d) => d.label)));
                        const compareGrowth = mergedLabels.map((label) => ({
                          label,
                          a: seriesA.find((x) => x.label === label)?.score ?? null,
                          b: seriesB.find((x) => x.label === label)?.score ?? null,
                        }));

                        const scoreA = seriesA.length ? seriesA[seriesA.length - 1].score : (a.averageGrowthMetricScore != null ? Math.round(Number(a.averageGrowthMetricScore)) : null);
                        const scoreB = seriesB.length ? seriesB[seriesB.length - 1].score : (b.averageGrowthMetricScore != null ? Math.round(Number(b.averageGrowthMetricScore)) : null);
                        const bandA = scoreA != null ? getScoreInterpretation(scoreA) : null;
                        const bandB = scoreB != null ? getScoreInterpretation(scoreB) : null;

                        const compA: any[] = compareStudentReports[a.id]?.distributions?.competency || [];
                        const compB: any[] = compareStudentReports[b.id]?.distributions?.competency || [];
                        const compKeys = Array.from(
                          new Set(
                            [...compA, ...compB].map((c: any) => c.competencyName || c.competencyCode).filter(Boolean)
                          )
                        ).slice(0, 8);
                        const compareRadar = compKeys.map((k) => ({
                          competency: k,
                          a: Number((compA.find((c: any) => (c.competencyName || c.competencyCode) === k)?.accuracy) ?? 0),
                          b: Number((compB.find((c: any) => (c.competencyName || c.competencyCode) === k)?.accuracy) ?? 0),
                        }));

                        return (
                          <div className="space-y-4">
                            <button
                              type="button"
                              onClick={() => setStudentSubtab('roster')}
                              className="text-xs text-slate-500 hover:text-slate-900 font-semibold"
                            >
                              ← Back to Roster
                            </button>

                            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                              <div>
                                <h2 className="text-2xl font-bold tracking-tight text-slate-900">Student Comparison</h2>
                                <p className="text-slate-500 text-sm mt-1">
                                  Side-by-side comparison of selected students across key metrics
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-2 items-center">
                                <select
                                  value={a.id}
                                  onChange={(e) => setCompareStudentAId(Number(e.target.value))}
                                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg font-medium bg-white"
                                >
                                  {selectedStudents.map((id) => {
                                    const st = students.find((x) => x.id === id);
                                    if (!st) return null;
                                    const nm = [st.firstName, st.lastName].filter(Boolean).join(' ') || st.username;
                                    return (
                                      <option key={id} value={id}>
                                        {nm}
                                      </option>
                                    );
                                  })}
                                </select>
                                <span className="text-xs text-slate-400 font-bold">vs</span>
                                <select
                                  value={b.id}
                                  onChange={(e) => setCompareStudentBId(Number(e.target.value))}
                                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg font-medium bg-white"
                                >
                                  {selectedStudents.map((id) => {
                                    const st = students.find((x) => x.id === id);
                                    if (!st) return null;
                                    const nm = [st.firstName, st.lastName].filter(Boolean).join(' ') || st.username;
                                    return (
                                      <option key={id} value={id}>
                                        {nm}
                                      </option>
                                    );
                                  })}
                                </select>
                                <button
                                  type="button"
                                  className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                                  onClick={() => {
                                    // data reacts automatically; button kept for UI parity with design
                                  }}
                                >
                                  Update Comparison
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                              <div className="rounded-xl border border-slate-200 bg-white p-6 border-l-4 border-l-blue-500">
                                <div className="flex items-center gap-3 mb-4">
                                  <div className="w-12 h-12 rounded-full bg-violet-100 flex items-center justify-center text-violet-700 font-bold">
                                    {initialsA || 'S'}
                                  </div>
                                  <div>
                                    <h3 className="font-bold text-lg text-slate-900">{nameA}</h3>
                                    <p className="text-xs text-slate-500">{a.gradeSection?.name ? `Section ${a.gradeSection.name}` : '—'}</p>
                                  </div>
                                </div>
                                <div className="grid grid-cols-3 gap-3">
                                  <div className="text-center p-3 bg-slate-50 rounded-lg">
                                    <p className="text-[10px] text-slate-400 font-bold uppercase">Score</p>
                                    <p className="text-2xl font-bold text-violet-700">{scoreA ?? '—'}</p>
                                    <span className="text-[10px] font-semibold text-slate-600">{bandA?.label ?? '—'}</span>
                                  </div>
                                  <div className="text-center p-3 bg-slate-50 rounded-lg">
                                    <p className="text-[10px] text-slate-400 font-bold uppercase">Lexile</p>
                                    <p className="text-2xl font-bold text-blue-700">{lexA ? `${Math.round(lexA.lexile)}L` : '—'}</p>
                                    <span className="text-[10px] text-slate-500 font-bold">
                                      {lexA?.low != null && lexA?.high != null ? `${Math.round(lexA.low)}–${Math.round(lexA.high)}L` : '—'}
                                    </span>
                                  </div>
                                  <div className="text-center p-3 bg-slate-50 rounded-lg">
                                    <p className="text-[10px] text-slate-400 font-bold uppercase">Growth</p>
                                    <p className="text-2xl font-bold text-emerald-600">
                                      {growthA == null ? '—' : growthA >= 0 ? `+${growthA}` : `${growthA}`}
                                    </p>
                                    <span className="text-[10px] text-slate-500">
                                      {growthA == null ? '—' : 'vs previous'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="rounded-xl border border-slate-200 bg-white p-6 border-l-4 border-l-amber-500">
                                <div className="flex items-center gap-3 mb-4">
                                  <div className="w-12 h-12 rounded-full bg-rose-100 flex items-center justify-center text-rose-700 font-bold">
                                    {initialsB || 'S'}
                                  </div>
                                  <div>
                                    <h3 className="font-bold text-lg text-slate-900">{nameB}</h3>
                                    <p className="text-xs text-slate-500">{b.gradeSection?.name ? `Section ${b.gradeSection.name}` : '—'}</p>
                                  </div>
                                </div>
                                <div className="grid grid-cols-3 gap-3">
                                  <div className="text-center p-3 bg-slate-50 rounded-lg">
                                    <p className="text-[10px] text-slate-400 font-bold uppercase">Score</p>
                                    <p className="text-2xl font-bold text-rose-700">{scoreB ?? '—'}</p>
                                    <span className="text-[10px] font-semibold text-slate-600">{bandB?.label ?? '—'}</span>
                                  </div>
                                  <div className="text-center p-3 bg-slate-50 rounded-lg">
                                    <p className="text-[10px] text-slate-400 font-bold uppercase">Lexile</p>
                                    <p className="text-2xl font-bold text-rose-700">{lexB ? `${Math.round(lexB.lexile)}L` : '—'}</p>
                                    <span className="text-[10px] text-slate-500 font-bold">
                                      {lexB?.low != null && lexB?.high != null ? `${Math.round(lexB.low)}–${Math.round(lexB.high)}L` : '—'}
                                    </span>
                                  </div>
                                  <div className="text-center p-3 bg-slate-50 rounded-lg">
                                    <p className="text-[10px] text-slate-400 font-bold uppercase">Growth</p>
                                    <p className="text-2xl font-bold text-rose-600">
                                      {growthB == null ? '—' : growthB >= 0 ? `+${growthB}` : `${growthB}`}
                                    </p>
                                    <span className="text-[10px] text-slate-500">
                                      {growthB == null ? '—' : 'vs previous'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-12 gap-4">
                              <div className="col-span-12 lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6">
                                <h3 className="text-sm font-semibold text-slate-900 mb-1">Growth Trajectory Comparison</h3>
                                <p className="text-xs text-slate-500 mb-4">Growth Metric scores over time for both students</p>
                                <div className="h-56">
                                  <ResponsiveContainer width="100%" height="100%">
                                    <LineChart data={compareGrowth}>
                                      <CartesianGrid strokeDasharray="3 3" />
                                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                                      <YAxis tick={{ fontSize: 11 }} />
                                      <Tooltip />
                                      <Line type="monotone" dataKey="a" stroke="#3b82f6" strokeWidth={2} dot={false} name={nameA} />
                                      <Line type="monotone" dataKey="b" stroke="#f59e0b" strokeWidth={2} dot={false} name={nameB} />
                                    </LineChart>
                                  </ResponsiveContainer>
                                </div>
                              </div>
                              <div className="col-span-12 lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
                                <h3 className="text-sm font-semibold text-slate-900 mb-1">Competency Comparison</h3>
                                <p className="text-xs text-slate-500 mb-4">Radar view of competency strengths</p>
                                <div className="h-56">
                                  {compareRadar.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                      <RadarChart data={compareRadar} outerRadius="70%">
                                        <PolarGrid />
                                        <PolarAngleAxis dataKey="competency" tick={{ fontSize: 10 }} />
                                        <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                                        <Radar dataKey="a" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.12} name={nameA} />
                                        <Radar dataKey="b" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.12} name={nameB} />
                                        <Tooltip />
                                      </RadarChart>
                                    </ResponsiveContainer>
                                  ) : (
                                    <div className="h-full flex items-center justify-center text-xs text-slate-500">
                                      Competency comparison will appear for assessments with mapped competencies.
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-12 gap-4">
                              <div className="col-span-12 lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
                                <h3 className="text-sm font-semibold text-slate-900 mb-1">DOK Comparison</h3>
                                <p className="text-xs text-slate-500 mb-4">% correct at each depth of knowledge level</p>
                                {(() => {
                                  const dokA: any[] = compareStudentReports[a.id]?.distributions?.dok || [];
                                  const dokB: any[] = compareStudentReports[b.id]?.distributions?.dok || [];
                                  const levels = [1, 2, 3, 4];
                                  const byLevel = (list: any[]) => {
                                    const m = new Map<number, number>();
                                    for (const d of list) {
                                      const lvl = Number(d.level ?? d.dokLevel ?? d.dok_level);
                                      const pct = Number(d.accuracy ?? d.pct ?? 0);
                                      if (!Number.isFinite(lvl)) continue;
                                      m.set(lvl, Number.isFinite(pct) ? pct : 0);
                                    }
                                    return m;
                                  };
                                  const mA = byLevel(dokA);
                                  const mB = byLevel(dokB);
                                  const hasAny = dokA.length > 0 || dokB.length > 0;
                                  const data = levels.map((lvl) => ({
                                    level: `DOK ${lvl}`,
                                    a: mA.get(lvl) ?? null,
                                    b: mB.get(lvl) ?? null,
                                  }));
                                  if (!hasAny) {
                                    return (
                                      <div className="text-xs text-slate-500">
                                        DOK comparison will appear once both students have question-level DOK data.
                                      </div>
                                    );
                                  }
                                  return (
                                    <div className="h-48">
                                      <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                                          <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                          <XAxis dataKey="level" tick={{ fontSize: 10 }} />
                                          <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} width={28} />
                                          <Tooltip formatter={(v: unknown) => (v != null ? [`${Number(v)}%`, ''] : [v, ''])} />
                                          <Legend />
                                          <Bar dataKey="a" name={nameA} fill="#3b82f6" radius={[4, 4, 0, 0]} />
                                          <Bar dataKey="b" name={nameB} fill="#f59e0b" radius={[4, 4, 0, 0]} />
                                        </BarChart>
                                      </ResponsiveContainer>
                                    </div>
                                  );
                                })()}
                              </div>
                              <div className="col-span-12 lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6">
                                <h3 className="text-sm font-semibold text-slate-900 mb-1">Competency-by-Competency Breakdown</h3>
                                <p className="text-xs text-slate-500 mb-4">Direct comparison with lead indicator</p>
                                {(() => {
                                  const compA: any[] = compareStudentReports[a.id]?.distributions?.competency || [];
                                  const compB: any[] = compareStudentReports[b.id]?.distributions?.competency || [];
                                  const keyOf = (c: any) => c.competencyName || c.competencyCode || null;
                                  const pctOf = (c: any) => {
                                    const v = c?.accuracy ?? c?.pct ?? null;
                                    return v == null ? null : Number(v);
                                  };
                                  const mapOf = (list: any[]) => {
                                    const m = new Map<string, number>();
                                    for (const c of list) {
                                      const k = keyOf(c);
                                      if (!k) continue;
                                      const v = pctOf(c);
                                      if (v == null || Number.isNaN(v)) continue;
                                      m.set(String(k), v);
                                    }
                                    return m;
                                  };
                                  const mA = mapOf(compA);
                                  const mB = mapOf(compB);
                                  const keys = Array.from(new Set([...mA.keys(), ...mB.keys()])).slice(0, 10);
                                  if (keys.length === 0) {
                                    return (
                                      <div className="text-xs text-slate-500">
                                        Competency breakdown will appear for assessments with mapped competencies.
                                      </div>
                                    );
                                  }
                                  const rows = keys.map((k) => {
                                    const aPct = mA.get(k) ?? null;
                                    const bPct = mB.get(k) ?? null;
                                    const gap = aPct != null && bPct != null ? Math.round(aPct - bPct) : null;
                                    const lead =
                                      aPct == null || bPct == null
                                        ? null
                                        : aPct === bPct
                                          ? 'Tie'
                                          : aPct > bPct
                                            ? 'A'
                                            : 'B';
                                    return { k, aPct, bPct, gap, lead };
                                  });

                                  const leadCountA = rows.filter((r) => r.lead === 'A').length;
                                  const leadCountB = rows.filter((r) => r.lead === 'B').length;
                                  const tieCount = rows.filter((r) => r.lead === 'Tie').length;

                                  return (
                                    <>
                                      <div className="overflow-x-auto">
                                        <table className="w-full text-xs">
                                          <thead>
                                            <tr className="border-b border-slate-100">
                                              <th className="pb-2 text-left text-[10px] font-bold text-slate-400 uppercase">Competency</th>
                                              <th className="pb-2 text-center text-[10px] font-bold text-blue-600 uppercase">{nameA}</th>
                                              <th className="pb-2 text-center text-[10px] font-bold text-amber-600 uppercase">{nameB}</th>
                                              <th className="pb-2 text-center text-[10px] font-bold text-slate-400 uppercase">Gap</th>
                                              <th className="pb-2 text-center text-[10px] font-bold text-slate-400 uppercase">Who Leads</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-50">
                                            {rows.map((r) => (
                                              <tr key={r.k}>
                                                <td className="py-2 font-medium text-slate-900">{r.k}</td>
                                                <td className="py-2 text-center font-bold text-blue-700">{r.aPct == null ? '—' : `${Math.round(r.aPct)}%`}</td>
                                                <td className="py-2 text-center font-bold text-amber-700">{r.bPct == null ? '—' : `${Math.round(r.bPct)}%`}</td>
                                                <td className="py-2 text-center font-bold">
                                                  {r.gap == null ? (
                                                    <span className="text-slate-400">—</span>
                                                  ) : (
                                                    <span className={r.gap >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                                                      {r.gap >= 0 ? `+${r.gap}%` : `${r.gap}%`}
                                                    </span>
                                                  )}
                                                </td>
                                                <td className="py-2 text-center">
                                                  {r.lead === 'A' ? (
                                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">
                                                      {nameA}
                                                    </span>
                                                  ) : r.lead === 'B' ? (
                                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold">
                                                      {nameB}
                                                    </span>
                                                  ) : r.lead === 'Tie' ? (
                                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-slate-50 text-slate-700 font-semibold">
                                                      Tie
                                                    </span>
                                                  ) : (
                                                    <span className="text-slate-400">—</span>
                                                  )}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                      <p className="text-xs text-slate-600 mt-3 p-2 bg-slate-50 rounded font-medium">
                                        Summary: {nameA} leads in {leadCountA} competency{leadCountA === 1 ? '' : 'ies'}
                                        {tieCount ? ` · Ties: ${tieCount}` : ''}
                                        {leadCountB ? ` · ${nameB} leads in ${leadCountB}` : ''}.
                                      </p>
                                    </>
                                  );
                                })()}
                              </div>
                            </div>
                          </div>
                        );
                      })()}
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
                    <>
                      {competencySnapshot && (
                        <div className="mb-4 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-700">
                          <strong className="text-slate-900">Competency Snapshot:</strong>{' '}
                          <span>
                            <span className="font-semibold text-rose-700">
                              {competencySnapshot.weakest.name} (avg {competencySnapshot.weakest.avg}%)
                            </span>{' '}
                            is the weakest competency across all sections
                            {competencySnapshot.weakest.minSection && (
                              <>
                                {' '}
                                —{' '}
                                <span className="font-semibold text-rose-700">
                                  {competencySnapshot.weakest.minSection} at {Math.round(competencySnapshot.weakest.min)}%
                                </span>{' '}
                                {competencySnapshot.weakest.min < 45 ? 'is critical.' : 'needs attention.'}
                              </>
                            )}
                            {' '}
                            <span className="font-semibold text-emerald-700">
                              {competencySnapshot.strongest.name} (avg {competencySnapshot.strongest.avg}%)
                            </span>{' '}
                            is your strongest. Select 2 sections above to see a side‑by‑side radar comparison.
                          </span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                        {/* % Proficient by Competency — Grouped by Section */}
                        <div className="bg-white rounded-xl border border-gray-200 p-6">
                          <p className="text-sm font-semibold text-gray-800 mb-1">
                            % Proficient by Competency — Grouped by Section
                          </p>
                          <p className="text-xs text-gray-500 mb-3">
                            Each group is one competency; bars are sections.
                          </p>
                          {competencyGroupedBySection.data.length > 0 &&
                            competencyGroupedBySection.sections.length > 0 ? (
                            <div className="h-72">
                              <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={competencyGroupedBySection.data}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                                  <XAxis dataKey="competency" tick={{ fontSize: 10 }} interval={0} height={50} />
                                  <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                                  <Tooltip
                                    formatter={(value: unknown, name: unknown) => [
                                      value == null ? '—' : `${value}%`,
                                      String(name)
                                    ]}
                                    contentStyle={{
                                      backgroundColor: 'white',
                                      border: '1px solid #e5e7eb',
                                      fontSize: 11
                                    }}
                                  />
                                  <Legend wrapperStyle={{ fontSize: 10 }} />
                                  {competencyGroupedBySection.sections.slice(0, 6).map((sec, idx) => (
                                    <Bar
                                      key={sec}
                                      dataKey={sec}
                                      fill={COLORS[idx % COLORS.length]}
                                      radius={[4, 4, 0, 0]}
                                    />
                                  ))}
                                </BarChart>
                              </ResponsiveContainer>
                            </div>
                          ) : (
                            <p className="text-sm text-gray-500 py-8 text-center">
                              No competency heatmap data for the selected filters.
                            </p>
                          )}
                        </div>

                        {/* Competency Radar — All Sections (compare 2 sections) */}
                        <div className="bg-white rounded-xl border border-gray-200 p-6">
                          <p className="text-sm font-semibold text-gray-800 mb-2">
                            Competency Radar — All Sections
                          </p>
                          <p className="text-xs text-gray-500 mb-3">
                            Compare section proficiency across key competencies.
                          </p>
                          {competencyRadarData.data.length > 0 &&
                            competencyRadarData.sectionNames.length > 0 ? (
                            <div className="h-64">
                              <ResponsiveContainer width="100%" height="100%">
                                <RadarChart
                                  data={competencyRadarData.data}
                                  margin={{ top: 48, right: 20, left: 10, bottom: 10 }}
                                >
                                  <PolarGrid />
                                  <PolarAngleAxis dataKey="competency" tick={{ fontSize: 11, dy: 6 }} />
                                  <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 10 }} />
                                  {competencyRadarData.sectionNames.map((sec, idx) => (
                                    <Radar
                                      key={sec}
                                      name={sec}
                                      dataKey={sec}
                                      stroke={COLORS[idx % COLORS.length]}
                                      fill={COLORS[idx % COLORS.length]}
                                      fillOpacity={0.12}
                                      strokeWidth={2}
                                      connectNulls
                                    />
                                  ))}
                                  <Legend />
                                  <Tooltip />
                                </RadarChart>
                              </ResponsiveContainer>
                            </div>
                          ) : (
                            <p className="text-sm text-gray-500 py-8 text-center">
                              No competency heatmap data available for the selected filters.
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Competency × Section Matrix + Teaching Recommendations */}
                      {competencySectionMatrix && (
                        <div className="mt-6 space-y-4">
                          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                            <div className="flex items-center justify-between gap-4 mb-3">
                              <div>
                                <h3 className="text-sm font-semibold text-gray-900">
                                  Competency × Section Matrix — with Teaching Actions
                                </h3>
                                <p className="text-xs text-gray-500">
                                  % Proficient by competency (rows) across sections (columns). Avg is across sections.
                                </p>
                              </div>
                            </div>

                            <div className="overflow-x-auto">
                              <table className="min-w-full text-xs">
                                <thead>
                                  <tr className="bg-gray-50 border-y border-gray-200">
                                    <th className="px-3 py-2 text-left font-semibold text-gray-700 whitespace-nowrap">
                                      Competency
                                    </th>
                                    {competencySectionMatrix.sectionNames.map((sec) => (
                                      <th
                                        key={sec}
                                        className="px-3 py-2 text-center font-semibold text-gray-700 whitespace-nowrap"
                                        title={sec}
                                      >
                                        {sec}
                                      </th>
                                    ))}
                                    <th className="px-3 py-2 text-center font-semibold text-gray-700 whitespace-nowrap">
                                      Avg
                                    </th>
                                    <th className="px-3 py-2 text-center font-semibold text-gray-700 whitespace-nowrap">
                                      Action
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  {competencySectionMatrix.rows.map((row, idx) => {
                                    const pillClassForPct = (pct: number | null) => {
                                      let cls =
                                        'inline-flex items-center justify-center min-w-[40px] px-2 py-0.5 rounded-md text-[11px] font-semibold';
                                      if (pct == null) return `${cls} bg-gray-50 text-gray-400`;
                                      if (pct >= 70) return `${cls} bg-emerald-50 text-emerald-700`;
                                      if (pct >= 55) return `${cls} bg-sky-50 text-sky-700`;
                                      if (pct >= 40) return `${cls} bg-amber-50 text-amber-700`;
                                      return `${cls} bg-rose-50 text-rose-700`;
                                    };

                                    const actionChip =
                                      row.action === 'Sustain'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : row.action === 'Maintain'
                                          ? 'bg-sky-50 text-sky-700 border-sky-200'
                                          : row.action === 'Reinforce'
                                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                                            : 'bg-rose-50 text-rose-700 border-rose-200';

                                    const actionLabel =
                                      row.action === 'Sustain'
                                        ? '✓ Sustain'
                                        : row.action === 'Maintain'
                                          ? '↗ Maintain'
                                          : row.action === 'Reinforce'
                                            ? '↗ Reinforce'
                                            : '⚑ Priority';

                                    return (
                                      <tr key={row.competencyId} className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50/40'}>
                                        <td className="px-3 py-2 text-sm font-semibold text-gray-900 whitespace-nowrap">
                                          {row.competencyName}
                                        </td>
                                        {row.values.map((pct, i) => (
                                          <td key={`${row.competencyId}-${i}`} className="px-3 py-2 text-center">
                                            <span className={pillClassForPct(pct)}>
                                              {pct == null ? '—' : `${pct}%`}
                                            </span>
                                          </td>
                                        ))}
                                        <td className="px-3 py-2 text-center">
                                          <span className={pillClassForPct(row.avg)}>
                                            {row.avg == null ? '—' : `${row.avg}%`}
                                          </span>
                                        </td>
                                        <td className="px-3 py-2 text-center">
                                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${actionChip}`}>
                                            {actionLabel}
                                          </span>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>

                            {/* Instructional focus */}
                            <div className="mt-4 bg-slate-50 border border-slate-200 rounded-lg p-3 text-sm text-slate-700">
                              <div className="font-semibold text-slate-900 mb-1">Instructional Focus</div>
                              <ul className="text-xs text-slate-700 list-disc pl-5 space-y-1">
                                {competencySectionMatrix.focus.weakest && (
                                  <li>
                                    <span className="font-semibold text-rose-700">
                                      Weakest competency: {competencySectionMatrix.focus.weakest.name}
                                    </span>{' '}
                                    — baseline {competencySectionMatrix.focus.weakest.avg}%.
                                  </li>
                                )}
                                {competencySectionMatrix.focus.strongest && (
                                  <li>
                                    <span className="font-semibold text-emerald-700">
                                      Strongest competency: {competencySectionMatrix.focus.strongest.name}
                                    </span>{' '}
                                    — maintain and add enrichment for top performers.
                                  </li>
                                )}
                                {competencySectionMatrix.focus.weakSections.length > 0 && competencySectionMatrix.focus.weakest && (
                                  <li>
                                    Sections below 55% in {competencySectionMatrix.focus.weakest.name}:{' '}
                                    <span className="font-semibold">
                                      {competencySectionMatrix.focus.weakSections
                                        .map((s) => `${s.sectionName} (${s.pct}%)`)
                                        .join(' · ')}
                                    </span>
                                    .
                                  </li>
                                )}
                              </ul>
                            </div>
                          </div>

                          {/* Competency-Based Teaching Recommendations */}
                          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                            <h3 className="text-sm font-semibold text-gray-900 mb-3">
                              Competency‑Based Teaching Recommendations
                            </h3>
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                              {competencySectionMatrix.recommendations.map((rec) => {
                                const border =
                                  rec.tone === 'priority'
                                    ? 'border-rose-200'
                                    : rec.tone === 'reinforce'
                                      ? 'border-amber-200'
                                      : 'border-sky-200';
                                const title =
                                  rec.tone === 'priority'
                                    ? 'text-rose-800'
                                    : rec.tone === 'reinforce'
                                      ? 'text-amber-800'
                                      : 'text-sky-800';
                                const bg =
                                  rec.tone === 'priority'
                                    ? 'bg-rose-50/40'
                                    : rec.tone === 'reinforce'
                                      ? 'bg-amber-50/40'
                                      : 'bg-sky-50/40';
                                return (
                                  <div key={rec.title} className={`rounded-xl border ${border} ${bg} p-4`}>
                                    <div className={`text-sm font-semibold mb-2 ${title}`}>{rec.title}</div>
                                    <ul className="text-xs text-gray-700 list-disc pl-5 space-y-1">
                                      {rec.bullets.map((b) => (
                                        <li key={b}>{b}</li>
                                      ))}
                                    </ul>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Competency Overview (expandable hierarchy; parent score derived from children) */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="p-4 pb-2">
                    <h3 className="text-lg font-bold text-gray-900">Competency Overview</h3>
                    <p className="text-sm text-gray-500">
                      Expand a parent competency to view child competencies. Parent % is derived from child results.
                    </p>
                  </div>

                  {competencyMasteryLoading ? (
                    <p className="text-sm text-gray-500 py-8 text-center">Loading competency data…</p>
                  ) : masteryForFramework.length === 0 || selectedFrameworkId == null ? (
                    <p className="text-sm text-gray-500 py-8 text-center">No competency data for the selected filters.</p>
                  ) : (
                    (() => {
                      type TreeNode = { competency: { id: number; name?: string; code?: string }; children: TreeNode[] };
                      const idSet = new Set<number>(masteryForFramework.map((m: any) => Number(m.competency_id)));

                      const buildTree = (parentId: number): TreeNode[] => {
                        return allCompetencies
                          .filter((c) => (c.parent_id ?? 0) === parentId && idSet.has(Number(c.id)))
                          .sort((a, b) => (a.code || '').localeCompare(b.code || ''))
                          .map((c) => ({
                            competency: { id: c.id, name: c.name, code: c.code },
                            children: buildTree(c.id)
                          }));
                      };

                      const framework = allCompetencies.find((c) => c.id === selectedFrameworkId);
                      const rootChildren = buildTree(selectedFrameworkId);

                      const toggleOverview = (id: number) => {
                        setCompetencyOverviewExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(id)) next.delete(id);
                          else next.add(id);
                          return next;
                        });
                      };

                      const scoreBg = (pct: number) =>
                        pct >= 75
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : pct >= 50
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200';

                      const renderRow = (node: TreeNode, depth: number, rowIndex: { current: number }): React.ReactNode => {
                        const c = node.competency;
                        const pct = getDerivedCompetencyPct(c.id, masteryForFramework);
                        const hasChildren = node.children.length > 0;
                        const isExpanded = competencyOverviewExpanded.has(c.id);
                        const isEven = rowIndex.current++ % 2 === 0;
                        return (
                          <React.Fragment key={c.id}>
                            <tr className={isEven ? 'bg-white' : 'bg-gray-50/50'} style={{ borderBottom: '1px solid #f3f4f6' }}>
                              <td className="py-3 px-4 text-gray-800 align-middle">
                                <div className="flex items-center gap-1" style={{ paddingLeft: depth * 20 }}>
                                  {hasChildren ? (
                                    <button
                                      type="button"
                                      onClick={() => toggleOverview(c.id)}
                                      className="p-0.5 rounded hover:bg-gray-200 text-gray-600"
                                      aria-label={isExpanded ? 'Collapse' : 'Expand'}
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="h-4 w-4 shrink-0" />
                                      ) : (
                                        <ChevronRight className="h-4 w-4 shrink-0" />
                                      )}
                                    </button>
                                  ) : (
                                    <span className="w-5 inline-block" />
                                  )}
                                  <span className="font-medium text-gray-900">{c.name || c.code || '—'}</span>
                                  {c.code && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-200 text-gray-700">
                                      {c.code}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-center align-middle">
                                <span className={`inline-block px-3 py-1 rounded-full border text-sm font-semibold ${scoreBg(pct)}`}>
                                  {pct}%
                                </span>
                              </td>
                            </tr>
                            {hasChildren && isExpanded && node.children.map((child) => renderRow(child, depth + 1, rowIndex))}
                          </React.Fragment>
                        );
                      };

                      const rowIndex = { current: 0 };
                      const overallPct = getDerivedCompetencyPct(selectedFrameworkId, masteryForFramework);
                      const frameworkExpanded = competencyOverviewExpanded.has(selectedFrameworkId);

                      return (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="bg-gray-600 text-white">
                                <th className="text-left py-3 px-4 font-semibold">Competency</th>
                                <th className="text-center py-3 px-4 font-semibold w-28">Score %</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="bg-white border-b border-gray-100">
                                <td className="py-3 px-4 text-gray-800 align-middle">
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => toggleOverview(selectedFrameworkId)}
                                      className="p-0.5 rounded hover:bg-gray-200 text-gray-600"
                                      aria-label={frameworkExpanded ? 'Collapse' : 'Expand'}
                                    >
                                      {frameworkExpanded ? (
                                        <ChevronDown className="h-4 w-4 shrink-0" />
                                      ) : (
                                        <ChevronRight className="h-4 w-4 shrink-0" />
                                      )}
                                    </button>
                                    <span className="font-medium text-gray-900">{framework?.name ?? 'Framework'}</span>
                                    {framework?.code && (
                                      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-200 text-gray-700">
                                        {framework.code}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-center align-middle">
                                  <span className={`inline-block px-3 py-1 rounded-full border text-sm font-semibold ${scoreBg(overallPct)}`}>
                                    {overallPct}%
                                  </span>
                                </td>
                              </tr>
                              {frameworkExpanded && rootChildren.map((node) => renderRow(node, 1, rowIndex))}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()
                  )}
                </div>
              </div>
            )}

            {/* DOK Levels View */}
            {activeView === 'dok' && (
              <div className="space-y-6">
                <div className="bg-white rounded-lg shadow p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-xl font-bold text-gray-900">DOK Levels</h2>
                      <p className="text-sm text-gray-600 mt-1">
                        Depth of Knowledge · Webb&apos;s framework · target higher‑order thinking across your sections.
                      </p>
                    </div>
                  </div>

                  {dokOverviewLoading ? (
                    <p className="text-sm text-gray-500 py-8 text-center">Loading DOK data…</p>
                  ) : !dokOverview?.dokLevels?.length ||
                    (dokOverview.dokLevels || []).every((d) => Number(d.total ?? 0) <= 0) ? (
                    <p className="text-sm text-gray-500 py-8 text-center">
                      No DOK data available for your current filters. Try selecting a different grade or subject.
                    </p>
                  ) : (
                    (() => {
                      const levels = [1, 2, 3, 4].map((dokLevel) => {
                        const row = dokOverview.dokLevels.find((d) => d.dokLevel === dokLevel);
                        return {
                          dokLevel,
                          pct: row?.pct ?? 0,
                        };
                      });

                      const pctByLevel = new Map(levels.map((l) => [l.dokLevel, l.pct]));
                      const d3 = pctByLevel.get(3) ?? 0;
                      const d4 = pctByLevel.get(4) ?? 0;

                      const snapshot = (
                        <span>
                          <strong>DOK Snapshot:</strong> Students perform best at DOK 1 &amp; 2 (recall &amp; skills).
                          {` DOK 3 is at ${d3}% — a key gap.`} {`DOK 4 is at ${d4}%.`}{' '}
                          <strong>Integrate more open‑ended tasks and project work</strong> to build higher‑order thinking.
                        </span>
                      );

                      const levelMeta: Record<number, { title: string; desc: string; tone: 'good' | 'ok' | 'warn' | 'crit' }> = {
                        1: { title: 'DOK 1 — Recall & Reproduction', desc: 'Recall facts, identify terms, list information.', tone: 'good' },
                        2: { title: 'DOK 2 — Skills & Concepts', desc: 'Apply procedures, interpret data.', tone: 'ok' },
                        3: { title: 'DOK 3 — Strategic Thinking', desc: 'Analyse, compare, justify reasoning.', tone: 'warn' },
                        4: { title: 'DOK 4 — Extended Thinking', desc: 'Research, synthesise, design solutions.', tone: 'crit' },
                      };

                      const colorForPct = (pct: number) =>
                        pct >= 70 ? '#81c784' : pct >= 55 ? '#4fc3f7' : pct >= 40 ? '#ffb74d' : '#f06292';

                      // Optional: per-section DOK if backend provides it. Fallback uses overall for all sections.
                      const bySectionRaw =
                        (dokOverview as any).dokBySection ||
                        (dokOverview as any).dokByGradeSection ||
                        (dokOverview as any).dokBySectionName ||
                        null;

                      const hasSectionBreakdown = Array.isArray(bySectionRaw) && bySectionRaw.length > 0;

                      const sectionLevels: Array<{ sectionName: string; levels: Record<number, number> }> = hasSectionBreakdown
                        ? bySectionRaw
                          .map((s: any) => {
                            const name = String(s.sectionName || s.name || s.section || '');
                            const m: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
                            const lvls = s.dokLevels || s.levels || [];
                            if (Array.isArray(lvls)) {
                              lvls.forEach((d: any) => {
                                const k = Number(d.dokLevel ?? d.level);
                                if (k >= 1 && k <= 4) m[k] = Number(d.pct ?? 0);
                              });
                            }
                            return { sectionName: name, levels: m };
                          })
                          .filter((x: any) => x.sectionName)
                          .slice(0, 6)
                        : [];

                      const groupedChartData = hasSectionBreakdown
                        ? [1, 2, 3, 4].map((k) => {
                          const row: any = { name: `DOK ${k}` };
                          sectionLevels.forEach((s) => {
                            row[s.sectionName] = s.levels[k] ?? 0;
                          });
                          return row;
                        })
                        : [];

                      const matrixRows = hasSectionBreakdown
                        ? sectionLevels.slice(0, 8).map((s) => {
                          const avg = Math.round((s.levels[1] + s.levels[2] + s.levels[3] + s.levels[4]) / 4);
                          const gap =
                            s.levels[4] < 40 && s.levels[3] < 50
                              ? '⚑ All DOK 2+'
                              : s.levels[4] < 40
                                ? '↗ Extend DOK 4'
                                : s.levels[3] < 55
                                  ? '↗ DOK 3+4'
                                  : '✓ Maintain';
                          const gapTone =
                            gap.startsWith('⚑') ? 'rose' : gap.includes('DOK 3') ? 'amber' : gap.includes('DOK 4') ? 'sky' : 'emerald';
                          return { ...s, avg, gap, gapTone };
                        })
                        : [];

                      const cellClass = (pct: number) =>
                        pct >= 70
                          ? 'bg-emerald-50 text-emerald-700'
                          : pct >= 55
                            ? 'bg-sky-50 text-sky-700'
                            : pct >= 40
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700';

                      return (
                        <>
                          <div className="bg-sky-50/70 border border-sky-200/60 rounded-lg py-2.5 px-4 mb-4 flex gap-2.5 items-start text-[13px] text-gray-800 leading-relaxed">
                            <span className="text-sky-600 mt-0.5 shrink-0">◈</span>
                            {snapshot}
                          </div>

                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                            {levels.map((l) => {
                              const col = colorForPct(l.pct);
                              const lbl =
                                l.dokLevel === 1
                                  ? 'DOK 1 — Recall'
                                  : l.dokLevel === 2
                                    ? 'DOK 2 — Skills & Concepts'
                                    : l.dokLevel === 3
                                      ? 'DOK 3 — Strategic Thinking'
                                      : 'DOK 4 — Extended Thinking';
                              return (
                                <div key={l.dokLevel} className="bg-white border border-gray-200 rounded-lg px-4 py-3.5 shadow-sm">
                                  <div className="text-[26px] font-bold font-mono leading-none mb-1.5" style={{ color: col }}>
                                    {l.pct}%
                                  </div>
                                  <div className="text-[11px] text-gray-500">{lbl}</div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
                            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                              <div className="text-sm font-semibold text-gray-900 mb-0.5">DOK % Correct by Section</div>
                              <div className="text-[11px] text-gray-500 mb-3">
                                Each group = one DOK level · bars = sections
                              </div>
                              {sectionLevels.length > 0 ? (
                                <ResponsiveContainer width="100%" height={240}>
                                  <BarChart data={groupedChartData}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#374151' }} />
                                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#6b7280' }} />
                                    <Tooltip formatter={(v: unknown) => `${v != null ? v : '—'}%`} />
                                    <Legend wrapperStyle={{ fontSize: 11 }} />
                                    {sectionLevels.map((s, idx) => (
                                      <Bar
                                        key={s.sectionName}
                                        dataKey={s.sectionName}
                                        fill={COLORS[idx % COLORS.length]}
                                        radius={[4, 4, 0, 0]}
                                      />
                                    ))}
                                  </BarChart>
                                </ResponsiveContainer>
                              ) : (
                                <div className="text-sm text-gray-500 py-10 text-center">
                                  Section-level DOK breakdown isn’t available from the current API response, so the per‑section chart can’t be shown.
                                </div>
                              )}
                            </div>

                            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
                              <div className="text-sm font-semibold text-gray-900 mb-3">DOK Level Breakdown — All Sections</div>
                              <div className="flex flex-col gap-4">
                                {levels.map((l) => {
                                  const meta = levelMeta[l.dokLevel];
                                  const barColor = colorForPct(l.pct);
                                  const toneText =
                                    meta.tone === 'good'
                                      ? 'Strong'
                                      : meta.tone === 'ok'
                                        ? 'Solidifying'
                                        : meta.tone === 'warn'
                                          ? 'Gap area'
                                          : 'Needs development';
                                  return (
                                    <div key={l.dokLevel}>
                                      <div className="flex items-center justify-between mb-1">
                                        <span className="text-[12px] font-semibold text-gray-900">{meta.title}</span>
                                        <span className="font-mono font-bold" style={{ color: barColor }}>{l.pct}%</span>
                                      </div>
                                      <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
                                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, l.pct)}%`, backgroundColor: barColor }} />
                                      </div>
                                      <div className="text-[11px] text-gray-500 mt-1">
                                        {meta.desc}{' '}
                                        <span style={{ color: barColor, fontWeight: 600 }}>{toneText}</span>
                                        {l.dokLevel === 3 ? ' — add written arguments and discussion tasks.' : ''}
                                        {l.dokLevel === 4 ? ' — introduce project-based units.' : ''}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>

                          {matrixRows.length > 0 && (
                            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm mb-6">
                              <div className="text-sm font-semibold text-gray-900 mb-3">Section × DOK Performance Matrix</div>
                              <div className="overflow-x-auto">
                                <table className="min-w-full text-xs">
                                  <thead>
                                    <tr className="bg-gray-50 border-y border-gray-200">
                                      <th className="px-3 py-2 text-left font-semibold text-gray-700">Section</th>
                                      <th className="px-3 py-2 text-center font-semibold text-gray-700">DOK 1</th>
                                      <th className="px-3 py-2 text-center font-semibold text-gray-700">DOK 2</th>
                                      <th className="px-3 py-2 text-center font-semibold text-gray-700">DOK 3</th>
                                      <th className="px-3 py-2 text-center font-semibold text-gray-700">DOK 4</th>
                                      <th className="px-3 py-2 text-center font-semibold text-gray-700">Avg</th>
                                      <th className="px-3 py-2 text-center font-semibold text-gray-700">Priority Gap</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-gray-100">
                                    {matrixRows.map((r, idx) => (
                                      <tr key={r.sectionName} className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50/40'}>
                                        <td className="px-3 py-2 font-semibold text-gray-900 whitespace-nowrap">
                                          {r.sectionName}
                                        </td>
                                        {[1, 2, 3, 4].map((k) => (
                                          <td key={k} className="px-3 py-2 text-center">
                                            <span className={`inline-flex items-center justify-center min-w-[42px] px-2 py-0.5 rounded-md text-[11px] font-semibold ${cellClass(r.levels[k] ?? 0)}`}>
                                              {Math.round(r.levels[k] ?? 0)}%
                                            </span>
                                          </td>
                                        ))}
                                        <td className="px-3 py-2 text-center font-mono font-bold text-gray-900">{r.avg}%</td>
                                        <td className="px-3 py-2 text-center">
                                          <span
                                            className={
                                              r.gapTone === 'rose'
                                                ? 'inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold bg-rose-50 text-rose-700 border-rose-200'
                                                : r.gapTone === 'amber'
                                                  ? 'inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold bg-amber-50 text-amber-700 border-amber-200'
                                                  : r.gapTone === 'sky'
                                                    ? 'inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold bg-sky-50 text-sky-700 border-sky-200'
                                                    : 'inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-200'
                                            }
                                          >
                                            {r.gap}
                                          </span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {(() => {
                              const gradeLevels = assignedGrades
                                .map((g: any) => Number(g.gradeLevel ?? g.grade_level ?? 0))
                                .filter((n: number) => !Number.isNaN(n) && n > 0);
                              const minAssigned = gradeLevels.length ? Math.min(...gradeLevels) : null;
                              const maxAssigned = gradeLevels.length ? Math.max(...gradeLevels) : null;

                              const selected = selectedGrade
                                ? Number(
                                  dashboardData?.assigned_grades?.find((g: any) => g.id === selectedGrade)?.gradeLevel ??
                                  dashboardData?.assigned_grades?.find((g: any) => g.id === selectedGrade)?.grade_level ??
                                  0
                                )
                                : null;

                              const bandBase = selected && selected > 0 ? selected : (minAssigned ?? null);
                              const band: 'primary' | 'middle' | 'secondary' | 'unknown' =
                                bandBase == null
                                  ? 'unknown'
                                  : bandBase <= 3
                                    ? 'primary'
                                    : bandBase <= 8
                                      ? 'middle'
                                      : 'secondary';

                              const gradeRangeLabel =
                                selected && selected > 0
                                  ? `Gr ${selected}`
                                  : minAssigned != null && maxAssigned != null
                                    ? `Gr ${minAssigned}–${maxAssigned}`
                                    : 'your grades';

                              const dok3Bullets =
                                band === 'primary'
                                  ? [
                                    `Picture-based “why” questions + sentence frames (${gradeRangeLabel})`,
                                    'Think‑pair‑share with “because…” justification',
                                    'Sort & explain: choose the best evidence card',
                                    'Teacher think‑alouds with guided reasoning prompts',
                                    'Exit tickets: 1 “justify your answer” prompt'
                                  ]
                                  : band === 'middle'
                                    ? [
                                      `Structured discussion protocols (${gradeRangeLabel})`,
                                      'Written claim‑evidence‑reasoning tasks',
                                      'Compare/contrast organizers + short constructed responses',
                                      'Annotation routines for informational texts',
                                      'Weekly “justify your reasoning” exit tickets'
                                    ]
                                    : band === 'secondary'
                                      ? [
                                        `Socratic seminars / academic discussions (${gradeRangeLabel})`,
                                        'Evidence-based argument writing (claims + counterclaims)',
                                        'Text-dependent analysis with citations',
                                        'Multi-step problem solving with written justification',
                                        'Rubric-based feedback on reasoning quality'
                                      ]
                                      : [
                                        'Add discussion routines that require justification',
                                        'Use claim‑evidence‑reasoning writing tasks',
                                        'Increase constructed-response items',
                                        'Model reasoning with think‑alouds',
                                        'Track growth with weekly exit tickets'
                                      ];

                              const dok4Bullets =
                                band === 'primary'
                                  ? [
                                    `Mini research projects (1–2 weeks) with teacher scaffolds (${gradeRangeLabel})`,
                                    'Create‑and‑explain tasks (posters, models, simple experiments)',
                                    'Story retell + extension: change an outcome and justify',
                                    'Project checkpoints with small-group coaching',
                                    'Share-out presentations using sentence starters'
                                  ]
                                  : band === 'middle'
                                    ? [
                                      `2–4 week cross-curricular inquiry project (${gradeRangeLabel})`,
                                      'Portfolio writing with revision cycles',
                                      'Student-led presentations synthesising multiple sources',
                                      'Literature circles with independent analysis journals',
                                      'Introduce with structured scaffolding and checkpoints'
                                    ]
                                    : band === 'secondary'
                                      ? [
                                        `4–6 week research project with multiple sources (${gradeRangeLabel})`,
                                        'Debate / panel presentations with citations',
                                        'Project-based learning with authentic products',
                                        'Independent analysis journals + peer review cycles',
                                        'Capstone-style tasks for top performers'
                                      ]
                                      : [
                                        'Introduce project-based units with checkpoints',
                                        'Increase extended-response tasks',
                                        'Use multi-source synthesis writing',
                                        'Add presentations with rubrics',
                                        'Plan a longer-term inquiry project'
                                      ];

                              return (
                                <>
                                  <div className="bg-white border border-sky-200 rounded-xl p-4 shadow-sm">
                                    <div className="text-sm font-semibold text-sky-800 mb-2">
                                      ↗ Boost DOK 3 — Strategic Thinking
                                    </div>
                                    <ul className="text-xs text-gray-700 list-disc pl-5 space-y-1">
                                      {dok3Bullets.map((b) => (
                                        <li key={b}>{b}</li>
                                      ))}
                                    </ul>
                                  </div>
                                  <div className="bg-white border border-violet-200 rounded-xl p-4 shadow-sm">
                                    <div className="text-sm font-semibold text-violet-800 mb-2">
                                      ★ Build DOK 4 — Extended Thinking
                                    </div>
                                    <ul className="text-xs text-gray-700 list-disc pl-5 space-y-1">
                                      {dok4Bullets.map((b) => (
                                        <li key={b}>{b}</li>
                                      ))}
                                    </ul>
                                  </div>
                                </>
                              );
                            })()}
                          </div>
                        </>
                      );
                    })()
                  )}
                </div>
              </div>
            )}

            {/* Lexile Level View */}
            {activeView === 'lexile' && (
              <div className="space-y-6">
                <div className="bg-white rounded-lg shadow p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-xl font-bold text-gray-900">Lexile Level</h2>
                      <p className="text-sm text-gray-600 mt-1">
                        Lexile® Framework for Reading · English only · Benchmarks by grade. Scoped to your selected Grade, Section, and Subject.
                      </p>
                    </div>
                  </div>

                  {/* Aggregate view across grades (when no specific grade selected) */}
                  {!selectedGrade && (
                    <div className="mb-8">
                      {lexileAggregateLoading ? (
                        <p className="text-sm text-gray-500 py-8 text-center">Loading Lexile aggregate…</p>
                      ) : !lexileAggregate?.grades?.length ? (
                        <p className="text-sm text-gray-500 py-8 text-center">
                          {lexileAggregate?.message ||
                            'No Lexile data for the selected filters. Complete English assessments to see Lexile estimates.'}
                        </p>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 lg:grid-cols-[7fr_3fr] gap-4">
                            {/* Median Lexile vs Grade Benchmark Floor — Teacher's School */}
                            <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
                              <h3 className="text-[13px] font-semibold text-gray-900 mb-1">
                                Median Lexile vs Grade Benchmark Floor — Your School
                              </h3>
                              <p className="text-xs text-gray-500 mb-3">
                                Benchmark floor and target per grade. Lines connect across grades with no data.
                              </p>
                              <ResponsiveContainer width="100%" height={260}>
                                <LineChart
                                  data={lexileAggregate.grades.map((g) => ({
                                    name: g.displayName,
                                    benchmarkFloor: g.benchmarkFloor,
                                    target: g.benchmarkTarget,
                                    schoolMedian: g.district.median
                                  }))}
                                  margin={{ top: 10, right: 16, bottom: 4, left: 8 }}
                                >
                                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                                  <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: '#e5e7eb' }} />
                                  <YAxis tickFormatter={(v) => `${v}L`} tickLine={false} axisLine={{ stroke: '#e5e7eb' }} />
                                  <Tooltip formatter={(v: unknown) => `${v != null ? v : '—'}L`} />
                                  <Legend />
                                  <Line
                                    type="monotone"
                                    dataKey="benchmarkFloor"
                                    name="Benchmark floor"
                                    stroke="#f97316"
                                    strokeWidth={2}
                                    dot={false}
                                    isAnimationActive={false}
                                  />
                                  <Line
                                    type="monotone"
                                    dataKey="target"
                                    name="Target"
                                    stroke="#22c55e"
                                    strokeWidth={2}
                                    dot={false}
                                    isAnimationActive={false}
                                  />
                                  <Line
                                    type="monotone"
                                    dataKey="schoolMedian"
                                    name="School Median"
                                    stroke="#0ea5e9"
                                    strokeWidth={2}
                                    dot={{ r: 3 }}
                                    isAnimationActive={false}
                                  />
                                </LineChart>
                              </ResponsiveContainer>
                            </div>

                            {/* At-benchmark % by Grade (Teacher's School) */}
                            <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
                              <h3 className="text-[13px] font-semibold text-gray-900 mb-3">
                                At-benchmark % by Grade — Your School
                              </h3>
                              <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
                                {lexileAggregate.grades.map((g) => {
                                  const pct = g.district.atBenchmarkPct ?? null;
                                  return (
                                    <div key={g.displayName} className="flex items-center gap-3">
                                      <span className="text-xs text-gray-600 w-24 shrink-0">{g.displayName}</span>
                                      <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                        {pct != null && (
                                          <div
                                            className="h-full rounded-full bg-emerald-500"
                                            style={{ width: `${Math.min(100, pct)}%` }}
                                          />
                                        )}
                                      </div>
                                      <span className="text-[11px] text-gray-700 w-10 text-right">
                                        {pct != null ? `${pct}%` : '—'}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>

                          {/* Benchmark Gap by Grade — Median Lexile vs Benchmark Floor */}
                          <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm mt-4">
                            <h3 className="text-[13px] font-semibold text-gray-900 mb-1">
                              Benchmark Gap by Grade — Median Lexile vs Benchmark Floor
                            </h3>
                            <p className="text-xs text-gray-500 mb-3">
                              Bars above zero = above benchmark floor · below zero = deficit.
                            </p>
                            <ResponsiveContainer width="100%" height={220}>
                              <BarChart
                                data={lexileAggregate.grades.map((g) => ({
                                  name: g.displayName,
                                  gap:
                                    g.district.median != null
                                      ? Math.round((g.district.median - g.benchmarkFloor) * 10) / 10
                                      : null
                                }))}
                              >
                                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: '#e5e7eb' }} />
                                <YAxis
                                  tickFormatter={(v) => `${v}L`}
                                  tickLine={false}
                                  axisLine={{ stroke: '#e5e7eb' }}
                                />
                                <Tooltip formatter={(v: unknown) => `${v != null ? v : '—'}L`} />
                                <Bar dataKey="gap" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Single-grade Lexile view (when a grade is selected) */}
                  {lexileOverviewLoading ? (
                    <p className="text-sm text-gray-500 py-8 text-center">Loading Lexile data…</p>
                  ) : !lexileOverview?.lexile ? (
                    <p className="text-sm text-gray-500 py-8 text-center">
                      No Lexile data for the selected filters. Ensure English assessments with Lexile tags are completed.
                    </p>
                  ) : (
                    (() => {
                      const L = lexileOverview.lexile;
                      const bands = lexileOverview.lexileBandDistribution || [];
                      const benchMin = lexileOverview.benchmarkMin ?? null;
                      const benchMax = lexileOverview.benchmarkMax ?? null;
                      const benchStr =
                        benchMin != null && benchMax != null ? `${benchMin}–${benchMax}L` : null;
                      const selectedGradeLabel =
                        dashboardData?.assigned_grades?.find((g: any) => g.id === selectedGrade)
                          ?.display_name || 'Selected Grade';

                      const medianAtBench =
                        benchStr && L.median != null
                          ? L.median >= (benchMin ?? 0) && L.median <= (benchMax ?? 9999)
                          : null;
                      const p25AtBench =
                        benchStr && L.p25 != null
                          ? L.p25 >= (benchMin ?? 0) && L.p25 <= (benchMax ?? 9999)
                          : null;
                      const p75AtBench =
                        benchStr && L.p75 != null
                          ? L.p75 >= (benchMin ?? 0) && L.p75 <= (benchMax ?? 9999)
                          : null;

                      const bandChartData = bands.map((row: any) => ({
                        name: row.band,
                        pct: Number(row.district ?? row.percentage ?? 0)
                      }));

                      const maxPct =
                        bandChartData.length > 0
                          ? Math.max(
                            30,
                            ...bandChartData.map((r: { name: string; pct: number }) =>
                              Number(r.pct ?? 0)
                            )
                          )
                          : 0;
                      const yDomainMax = maxPct ? Math.ceil(maxPct / 10) * 10 + 10 : 100;

                      // Roughly infer which bands fall inside the benchmark range, for shaded area
                      let benchmarkStartBand: string | null = null;
                      let benchmarkEndBand: string | null = null;
                      if (benchMin != null && benchMax != null && bandChartData.length) {
                        const parseRange = (label: string): [number, number] => {
                          const less = label.match(/^<(\d+)L$/);
                          if (less) return [0, parseInt(less[1], 10)];
                          const greater = label.match(/^>(\d+)L$/);
                          if (greater) return [parseInt(greater[1], 10), 10000];
                          const between = label.match(/^(\d+)-(\d+)L?$/);
                          if (between) return [parseInt(between[1], 10), parseInt(between[2], 10)];
                          return [0, 0];
                        };
                        bandChartData.forEach((row: { name: string; pct: number }) => {
                          const [lo, hi] = parseRange(row.name || '');
                          const overlaps =
                            (lo <= benchMax && hi >= benchMin) ||
                            (lo >= benchMin && lo <= benchMax) ||
                            (hi >= benchMin && hi <= benchMax);
                          if (overlaps) {
                            if (!benchmarkStartBand) benchmarkStartBand = row.name;
                            benchmarkEndBand = row.name;
                          }
                        });
                      }

                      const summaryText = (() => {
                        if (!bandChartData.length) return '';
                        const belowBand = bandChartData[0];
                        const atBand =
                          bandChartData.find((bandRow: { name: string; pct: number }) =>
                            bandRow.name?.toLowerCase().includes('benchmark')
                          ) || null;
                        const aboveBand = bandChartData[bandChartData.length - 1];
                        const belowPct = belowBand?.pct ?? 0;
                        const atPct = atBand?.pct ?? 0;
                        const abovePct = aboveBand?.pct ?? 0;
                        return `Approximately ${belowPct.toFixed(
                          0
                        )}% of students are below the target Lexile band, ${atPct.toFixed(
                          0
                        )}% are within the target band, and ${abovePct.toFixed(
                          0
                        )}% are above benchmark. Use this to target interventions and stretch goals.`;
                      })();

                      const lowest = (L as any).min ?? L.p25 ?? L.median ?? 0;
                      const highest = (L as any).max ?? L.p75 ?? L.median ?? 0;
                      const atBenchmarkPct = L.atBenchmarkPct ?? 0;

                      return (
                        <>
                          {/* KPI cards */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                            <div className="rounded-lg border border-gray-200 bg-sky-50/50 p-4">
                              <p className="text-2xl font-bold text-sky-700">{L.median}L</p>
                              <p className="text-sm text-gray-600">Median Lexile</p>
                              <p className="text-xs text-gray-500 mt-1">
                                {benchStr
                                  ? medianAtBench
                                    ? `At/above benchmark (${benchStr})`
                                    : `Below benchmark (${benchStr})`
                                  : `n=${L.n}`}
                              </p>
                            </div>
                            <div className="rounded-lg border border-gray-200 bg-amber-50/50 p-4">
                              <p className="text-2xl font-bold text-amber-700">{L.p25}L</p>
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
                              <p className="text-2xl font-bold text-emerald-700">{L.p75}L</p>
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

                          {/* Lexile Distribution – All Selected Sections · Grade X (admin-style) */}
                          <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm mb-6">
                            <h3 className="text-[13px] font-semibold text-gray-900 mb-1">
                              Lexile Distribution – All Selected Sections · {selectedGradeLabel}
                            </h3>
                            <p className="text-xs text-gray-500 mb-3">
                              % of students per Lexile band · shaded region = {selectedGradeLabel} benchmark{' '}
                              {benchStr ? `(${benchStr})` : ''}
                            </p>
                            {bandChartData.length ? (
                              <ResponsiveContainer width="100%" height={260}>
                                <BarChart data={bandChartData} margin={{ top: 16, right: 12, left: 12, bottom: 32 }}>
                                  {benchmarkStartBand && benchmarkEndBand && (
                                    <ReferenceArea
                                      x1={benchmarkStartBand}
                                      x2={benchmarkEndBand}
                                      y1={0}
                                      y2={yDomainMax}
                                      fill="rgba(134,239,172,0.35)"
                                      stroke="none"
                                    />
                                  )}
                                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                                  <XAxis
                                    dataKey="name"
                                    tickLine={false}
                                    axisLine={{ stroke: '#e5e7eb' }}
                                    tick={{ fontSize: 10 }}
                                  />
                                  <YAxis
                                    tickLine={false}
                                    axisLine={{ stroke: '#e5e7eb' }}
                                    tickFormatter={(v) => `${v}%`}
                                    domain={[0, yDomainMax]}
                                    tick={{ fontSize: 11 }}
                                  />
                                  <Tooltip formatter={(v: any) => `${v}%`} />
                                  <Bar dataKey="pct" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                                </BarChart>
                              </ResponsiveContainer>
                            ) : (
                              <p className="text-sm text-gray-500 py-8 text-center">
                                No Lexile band distribution data available.
                              </p>
                            )}
                          </div>

                          {/* Lexile Profile card – with box-plot diagram, similar to admin "Lexile Profile" */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                            <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
                              <div className="p-4 pb-3 border-b border-gray-200 flex items-start justify-between gap-2">
                                <div>
                                  <h3 className="font-semibold text-gray-900 text-[15px]">
                                    {dashboardData?.school_name || 'School'} – Lexile Profile
                                  </h3>
                                  <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 mt-0.5">
                                    Score Distribution ({selectedGradeLabel})
                                  </p>
                                </div>
                              </div>
                              <div className="p-4 pt-3">
                                {/* Box-plot style diagram (independent of benchmark values) */}
                                {(() => {
                                  const stats = [lowest, L.p25, L.median, L.p75, highest].filter(
                                    (v) => typeof v === 'number' && !Number.isNaN(v)
                                  ) as number[];
                                  if (!stats.length) return null;
                                  const rawMin = Math.min(...stats);
                                  const rawMax = Math.max(...stats);
                                  const LEX_MIN = Math.max(0, Math.floor((rawMin - 100) / 100) * 100);
                                  const LEX_MAX = Math.ceil((rawMax + 200) / 100) * 100;
                                  const range = Math.max(400, LEX_MAX - LEX_MIN);
                                  const step = Math.round(range / 3 / 100) * 100 || 100;
                                  const ticks: number[] = [
                                    LEX_MIN,
                                    LEX_MIN + step,
                                    LEX_MIN + 2 * step,
                                    LEX_MIN + 3 * step
                                  ].filter((t, i, a) => i === 0 || t !== a[i - 1]);
                                  if (ticks[ticks.length - 1] !== LEX_MAX) ticks.push(LEX_MAX);
                                  const lexileScaleMax = ticks[ticks.length - 1];
                                  const xScale = (v: number) =>
                                    ((Math.max(LEX_MIN, Math.min(lexileScaleMax, v)) - LEX_MIN) /
                                      (lexileScaleMax - LEX_MIN)) *
                                    400;
                                  const boxLeft = xScale(L.p25);
                                  const boxWidth = xScale(L.p75) - boxLeft;
                                  return (
                                    <div className="relative h-16 mb-3">
                                      <svg
                                        width="100%"
                                        height="64"
                                        viewBox="0 0 400 64"
                                        preserveAspectRatio="none"
                                        className="overflow-visible"
                                      >
                                        <line
                                          x1="0"
                                          y1="32"
                                          x2="400"
                                          y2="32"
                                          stroke="#d1d5db"
                                          strokeWidth="1"
                                          strokeDasharray="4 2"
                                        />
                                        {ticks.map((tick) => {
                                          const x = ((tick - LEX_MIN) / (lexileScaleMax - LEX_MIN)) * 400;
                                          return (
                                            <g key={tick}>
                                              <line
                                                x1={x}
                                                y1="28"
                                                x2={x}
                                                y2="36"
                                                stroke="#9ca3af"
                                                strokeWidth="1"
                                              />
                                              <text
                                                x={x}
                                                y="54"
                                                fill="#6b7280"
                                                fontSize="10"
                                                textAnchor="middle"
                                              >
                                                {tick}L
                                              </text>
                                            </g>
                                          );
                                        })}
                                        <line
                                          x1={xScale(lowest)}
                                          y1="32"
                                          x2={boxLeft}
                                          y2="32"
                                          stroke="#4fc3f7"
                                          strokeWidth="1.5"
                                        />
                                        <rect
                                          x={boxLeft}
                                          y="14"
                                          width={boxWidth}
                                          height="36"
                                          fill="rgba(79,195,247,0.35)"
                                          stroke="#4fc3f7"
                                          strokeWidth="1.5"
                                          rx="2"
                                        />
                                        <line
                                          x1={xScale(L.median)}
                                          y1="14"
                                          x2={xScale(L.median)}
                                          y2="50"
                                          stroke="#1e40af"
                                          strokeWidth="2"
                                        />
                                        <line
                                          x1={boxLeft + boxWidth}
                                          y1="32"
                                          x2={xScale(highest)}
                                          y2="32"
                                          stroke="#4fc3f7"
                                          strokeWidth="1.5"
                                        />
                                        <circle cx={xScale(L.median)} cy="32" r="4" fill="#1e40af" />
                                      </svg>
                                      <div
                                        className="absolute top-0 -translate-y-1 -translate-x-1/2 text-center"
                                        style={{ left: `${(xScale(L.median) / 400) * 100}%` }}
                                      >
                                        <span className="text-sm font-bold font-mono text-sky-600">
                                          {L.median}L
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })()}

                                <div className="grid grid-cols-3 gap-2 text-[11px] mb-4">
                                  <div>
                                    <div className="text-gray-500">Median</div>
                                    <div className="font-mono font-semibold text-gray-900">{L.median}L</div>
                                    <div className="text-gray-500">Lowest</div>
                                    <div className="font-mono text-gray-700">{lowest}L</div>
                                  </div>
                                  <div>
                                    <div className="text-gray-500">25th %</div>
                                    <div className="font-mono font-semibold text-gray-900">{L.p25}L</div>
                                    <div className="text-gray-500">Highest</div>
                                    <div className="font-mono text-gray-700">{highest}L</div>
                                  </div>
                                  <div>
                                    <div className="text-gray-500">75th %</div>
                                    <div className="font-mono font-semibold text-gray-900">{L.p75}L</div>
                                    <div className="text-gray-500">% At benchmark</div>
                                    <div className="font-mono text-sky-600 font-semibold">
                                      {atBenchmarkPct != null ? `${atBenchmarkPct}%` : '—'}
                                    </div>
                                  </div>
                                </div>
                                {summaryText && (
                                  <div className="rounded-lg bg-gray-50 border border-gray-200 p-2.5 text-[11px] text-gray-700 leading-relaxed">
                                    {summaryText}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Grade-wise simple profiles for assigned grades, using aggregate data when available */}
                            {!selectedGrade && lexileAggregate?.grades?.length ? (
                              <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
                                <div className="p-4 pb-3 border-b border-gray-200">
                                  <h3 className="font-semibold text-gray-900 text-[15px]">
                                    Grade-wise Lexile Profiles
                                  </h3>
                                  <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 mt-0.5">
                                    Assigned grades – median vs benchmark
                                  </p>
                                </div>
                                <div className="p-4 pt-3 space-y-3 max-h-72 overflow-y-auto">
                                  {(() => {
                                    const assigned = (dashboardData?.assigned_grades || []) as Array<{
                                      id: number;
                                      name: string;
                                      display_name?: string;
                                      grade_level?: number | null;
                                    }>;
                                    const allowedLevels = new Set(
                                      assigned
                                        .map((g) => g.grade_level)
                                        .filter((v) => v != null) as number[]
                                    );
                                    const allowedNames = new Set(
                                      assigned.map(
                                        (g) => g.display_name || g.name || String(g.id)
                                      )
                                    );
                                    const rows = lexileAggregate.grades.filter((g) => {
                                      if (allowedLevels.size && g.gradeLevel != null) {
                                        if (allowedLevels.has(g.gradeLevel)) return true;
                                      }
                                      return allowedNames.has(g.displayName);
                                    });
                                    return rows.map((g: {
                                      displayName: string;
                                      benchmarkFloor: number;
                                      district: { median: number | null; atBenchmarkPct: number | null };
                                    }) => (
                                      <div
                                        key={g.displayName}
                                        className="border border-gray-100 rounded-lg px-3 py-2 text-[11px] flex items-center justify-between gap-3"
                                      >
                                        <div>
                                          <div className="text-xs font-semibold text-gray-800">
                                            {g.displayName}
                                          </div>
                                          <div className="text-[10px] text-gray-500">
                                            Benchmark floor {g.benchmarkFloor}L
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-4">
                                          <div className="text-right">
                                            <div className="text-gray-500">Median</div>
                                            <div className="font-mono font-semibold text-gray-900">
                                              {g.district.median != null ? `${g.district.median}L` : '—'}
                                            </div>
                                          </div>
                                          <div className="text-right">
                                            <div className="text-gray-500">% At bench.</div>
                                            <div className="font-mono font-semibold text-sky-600">
                                              {g.district.atBenchmarkPct != null
                                                ? `${g.district.atBenchmarkPct}%`
                                                : '—'}
                                            </div>
                                          </div>
                                        </div>
                                      </div>
                                    ));
                                  })()}
                                </div>
                              </div>
                            ) : null}
                          </div>

                          {/* Lexile Growth Over Time – Grade X */}
                          <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
                            <h3 className="text-[13px] font-semibold text-gray-900 mb-0.5">
                              Lexile Growth Over Time{selectedGradeLabel ? ` – ${selectedGradeLabel}` : ''}
                            </h3>
                            <p className="text-[11px] text-gray-500 mb-3">
                              Median Lexile score across assessment periods
                            </p>
                            {selectedGrade == null ? (
                              <p className="text-xs text-gray-500 py-6">
                                Select exactly one grade to see growth over time.
                              </p>
                            ) : lexileGrowthLoading ? (
                              <p className="text-xs text-gray-500 py-6">Loading growth trend…</p>
                            ) : !lexileGrowthData || !(lexileGrowthData.periods?.length ?? 0) ? (
                              <p className="text-xs text-gray-500 py-6">
                                No growth-over-time data available for this grade yet.
                              </p>
                            ) : (
                              (() => {
                                const benchmarkFloor = lexileGrowthData?.benchmarkFloor ?? null;
                                const periods = lexileGrowthData.periods || [];
                                const growthChartData = periods.map((p) => ({
                                  period: p.label,
                                  median: p.district?.median ?? null,
                                  benchmark: benchmarkFloor
                                }));

                                const allVals: number[] = [];
                                growthChartData.forEach((row) => {
                                  ['median', 'benchmark'].forEach((k) => {
                                    const v = (row as any)[k];
                                    if (typeof v === 'number' && !Number.isNaN(v)) allVals.push(v);
                                  });
                                });
                                const minV = allVals.length ? Math.min(...allVals) : 0;
                                const maxV = allVals.length ? Math.max(...allVals) : 1000;
                                const yMin = Math.max(0, Math.floor((minV - 50) / 50) * 50);
                                const yMax = Math.ceil((maxV + 50) / 50) * 50;

                                return (
                                  <ResponsiveContainer width="100%" height={220}>
                                    <LineChart data={growthChartData} margin={{ top: 8, right: 8, left: 8, bottom: 24 }}>
                                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                                      <XAxis
                                        dataKey="period"
                                        tick={{ fontSize: 10 }}
                                        axisLine={{ stroke: '#e5e7eb' }}
                                        tickLine={{ stroke: '#e5e7eb' }}
                                      />
                                      <YAxis
                                        domain={[yMin, yMax]}
                                        tick={{ fontSize: 10 }}
                                        axisLine={{ stroke: '#e5e7eb' }}
                                        tickLine={{ stroke: '#e5e7eb' }}
                                      />
                                      <Tooltip formatter={(v: any) => `${v}L`} />
                                      <Legend wrapperStyle={{ fontSize: 11 }} />
                                      <Line
                                        type="monotone"
                                        dataKey="median"
                                        name="Median Lexile"
                                        stroke="#2563eb"
                                        strokeWidth={2}
                                        dot={{ r: 3 }}
                                        connectNulls
                                        isAnimationActive={false}
                                      />
                                      {benchmarkFloor != null && (
                                        <Line
                                          type="monotone"
                                          dataKey="benchmark"
                                          name="Benchmark floor"
                                          stroke="#f59e0b"
                                          strokeWidth={2}
                                          strokeDasharray="6 4"
                                          dot={{ r: 2 }}
                                          connectNulls
                                          isAnimationActive={false}
                                        />
                                      )}
                                    </LineChart>
                                  </ResponsiveContainer>
                                );
                              })()
                            )}
                          </div>
                        </>
                      );
                    })()
                  )}
                </div>
              </div>
            )}

            {/* Offline Assessments View */}
            {activeView === 'offline' && <OfflineAssessmentsPage />}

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
                      <button
                        onClick={() => navigate('/teacher/assessments/new')}
                        className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium ml-4 transition-colors"
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Create Practice Assessment
                      </button>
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
                                      <span className={`text-xs font-medium ${percentage >= 80 ? 'text-green-600' :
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
                                    <span className={`px-2 py-1 rounded text-xs font-medium ${report.assessmentMode === 'Adaptive'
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
                                          handleViewChange('reports');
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
                              className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${reportsCurrentPage === 1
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
                                    className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${reportsCurrentPage === pageNum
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
                              className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${reportsCurrentPage === reportsTotalPages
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

            {/* Detailed Reports View (removed from teacher UI) */}
            {false && (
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
                                  className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${detailedReportTab === tab.id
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
                                        className={`border-2 rounded-lg p-6 ${isCorrect
                                            ? 'border-green-200 bg-green-50'
                                            : 'border-red-200 bg-red-50'
                                          }`}
                                      >
                                        <div className="flex items-start justify-between mb-4">
                                          <div className="flex items-center gap-3">
                                            <div className={`flex items-center justify-center w-8 h-8 rounded-full font-bold text-sm ${isCorrect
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
                                                  className={`p-3 rounded-lg border-2 ${isCorrectOption
                                                      ? 'border-green-500 bg-green-100'
                                                      : isSelected
                                                        ? 'border-red-500 bg-red-100'
                                                        : 'border-gray-200 bg-white'
                                                    }`}
                                                >
                                                  <div className="flex items-start gap-3">
                                                    <div className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center font-semibold text-sm ${isCorrectOption
                                                        ? 'bg-green-600 text-white'
                                                        : isSelected
                                                          ? 'bg-red-600 text-white'
                                                          : 'bg-gray-300 text-gray-700'
                                                      }`}>
                                                      {String.fromCharCode(65 + optIndex)}
                                                    </div>
                                                    <div className="flex-1">
                                                      <p className={`text-gray-900 whitespace-pre-wrap ${isCorrectOption || isSelected ? 'font-medium' : ''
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
                                            <span className={`font-medium ${response.estimatedTimeSeconds > response.expectedTimeSeconds * 1.5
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