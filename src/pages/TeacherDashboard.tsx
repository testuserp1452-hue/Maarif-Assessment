import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { teacherDashboardAPI, subjectsAPI } from '../services/api';
import { Subject } from '../types';
import Navigation from '../components/Navigation';
import TeacherSidebar from '../components/TeacherSidebar';
import { getScoreInterpretation } from '../utils/scoreInterpretation';
import { 
  User, BookOpen, TrendingUp, FileText, GraduationCap,
  CheckCircle, XCircle, Loader2,
  Users, Target, X, Search, ChevronLeft, ChevronRight,
  Brain, BarChart as BarChartIcon, Timer, Eye
} from 'lucide-react';
import { 
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, 
  Tooltip, ResponsiveContainer, Legend
} from 'recharts';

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
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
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
  const [activeView, setActiveView] = useState<'overview' | 'comparison' | 'reports' | 'detailed-reports'>('overview');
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

  useEffect(() => {
    if (user?.role !== 'teacher') {
      navigate('/login');
      return;
    }
    loadDashboard();
    loadSubjects();
  }, [user, navigate]);

  useEffect(() => {
    const grades = dashboardData?.assigned_grades || [];
    if (grades.length > 0) {
      loadStudents();
      loadReports();
      loadComparisons();
    }
  }, [selectedGrade, selectedSubject, dashboardData]);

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
      const response = await teacherDashboardAPI.getStudents(selectedGrade ?? undefined);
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
        year: selectedYear || undefined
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
        subjectId: selectedSubject || undefined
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
    if (selectedGrade) {
      loadReports();
    }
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
          subjectId: selectedSubject || undefined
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
  const gradeStats = dashboardData?.grade_statistics || [];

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
          onViewChange={setActiveView}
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
            <div className="flex items-center gap-3 shrink-0">
              <label htmlFor="assigned-grades-select" className="text-sm font-semibold text-gray-700 whitespace-nowrap">
                Your Assigned Grades
              </label>
              <select
                id="assigned-grades-select"
                value={selectedGrade ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedGrade(val ? parseInt(val, 10) : null);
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
          )}
        </div>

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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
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

        {/* Statistics Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-lg shadow p-6 border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Students</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_students || 0}</p>
                {selectedGrade && (
                  <p className="text-xs text-gray-500 mt-1">
                    {students.length} in selected grade
                  </p>
                )}
              </div>
              <Users className="h-8 w-8 text-blue-600" />
            </div>
          </div>

          <div className="bg-white rounded-lg shadow p-6 border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Assessments</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_assessments || 0}</p>
              </div>
              <FileText className="h-8 w-8 text-green-600" />
            </div>
          </div>

          <div className="bg-white rounded-lg shadow p-6 border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Average Growth Metric Score</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">
                  {stats.average_rit_score ? Math.round(stats.average_rit_score) : 'N/A'}
                </p>
              </div>
              <TrendingUp className="h-8 w-8 text-purple-600" />
            </div>
          </div>

          <div className="bg-white rounded-lg shadow p-6 border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Subjects</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_subjects || 0}</p>
              </div>
              <BookOpen className="h-8 w-8 text-orange-600" />
            </div>
          </div>
        </div>

        {/* Grade Statistics with Student Count */}
        {gradeStats.length > 0 && (
          <div className="bg-white rounded-lg shadow p-6 mb-8">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Grade Performance Overview</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {gradeStats.map((gradeStat: any) => (
                <div key={gradeStat.grade_id} className="p-4 bg-gradient-to-br from-blue-50 to-white rounded-lg border border-blue-100">
                  <div className="flex items-center justify-between mb-2">
                    <p className="font-semibold text-gray-900 text-lg">{gradeStat.grade_name}</p>
                    <GraduationCap className="h-5 w-5 text-blue-600" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm text-gray-600 flex items-center gap-2">
                      <Users className="h-4 w-4" />
                      <span className="font-medium">{gradeStat.student_count} students</span>
                    </p>
                    <p className="text-sm text-gray-600 flex items-center gap-2">
                      <FileText className="h-4 w-4" />
                      <span>{gradeStat.assessment_count} assessments</span>
                    </p>
                    {gradeStat.average_rit && (
                      <p className="text-sm font-medium text-gray-900 mt-2 flex items-center gap-2">
                        <Target className="h-4 w-4 text-purple-600" />
                        Avg Growth Metric: {Math.round(gradeStat.average_rit)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}


        {/* Overview View */}
        {activeView === 'overview' && (
          <>
          <div className="space-y-6">
            {/* Subject Filter */}
            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-gray-900">Performance Analytics</h2>
                <select
                  value={selectedSubject || ''}
                  onChange={(e) => setSelectedSubject(e.target.value ? parseInt(e.target.value) : null)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">All Subjects</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>{subject.name}</option>
                  ))}
                </select>
              </div>

              {/* Student Performance Chart */}
              {comparisonData.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-lg font-semibold text-gray-900 mb-4">Student Performance by Subject</h3>
                  <div className="h-80">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparisonData.slice(0, 20).map(c => ({
                        name: `${c.student.firstName} ${c.student.lastName}`.substring(0, 15),
                        averageRit: Math.round(c.averageGrowthMetric),
                        subject: c.subject.name
                      }))}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="name" angle={-45} textAnchor="end" height={100} />
                        <YAxis />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="averageRit" fill="#3B82F6" name="Average Growth Metric Score" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>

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
                      <select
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
                  <label className="block text-xs font-medium text-gray-700 mb-1">Subject</label>
                  <select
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
                  <label className="block text-xs font-medium text-gray-700 mb-1">Assessment Period</label>
                  <select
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
                  <label className="block text-xs font-medium text-gray-700 mb-1">Year</label>
                  <input
                    type="number"
                    value={selectedYear || ''}
                    onChange={(e) => setSelectedYear(e.target.value ? parseInt(e.target.value) : null)}
                    placeholder="e.g., 2024"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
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
