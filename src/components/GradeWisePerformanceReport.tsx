import React, { useState, useEffect, useMemo } from 'react';
import { adminAPI, gradesAPI, subjectsAPI, teachersAPI } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  ComposedChart
} from 'recharts';
import {
  GraduationCap,
  Users,
  TrendingUp,
  Target,
  Award,
  AlertTriangle,
  Download,
  Search,
  Filter,
  ArrowUp,
  ArrowDown,
  CheckCircle,
  XCircle,
  Clock,
  BookOpen,
  Lightbulb,
  Eye,
  BarChart3
} from 'lucide-react';

interface GradePerformanceData {
  grade: string;
  totalStudentsEnrolled: number;
  totalStudentsParticipated: number;
  participationRate: number;
  totalAssessmentsTaken: number;
  averageScore: number;
  medianScore: number;
  averageRITScore: number;
  averageGrowthScore: number;
  passRate: number;
  failRate: number;
  competencyMastery: number;
  averageDifficultyAttempted: number;
  averageTimeSpent: number;
  questionAccuracyRate: number;
  adaptiveDifficultyProgression?: number;
  scoreDistribution: {
    '90-100': number;
    '80-89': number;
    '70-79': number;
    '60-69': number;
    'Below 60': number;
  };
  difficultyPerformance: {
    easy: number;
    medium: number;
    hard: number;
  };
  growthTrend: Array<{ period: string; ritScore: number }>;
}

interface DashboardData {
  totalGrades: number;
  totalStudentsAppeared: number;
  averageSchoolScore: number;
  averageSchoolRITScore: number;
  overallPassRate: number;
  averageGrowthScore: number;
  grades: GradePerformanceData[];
  highestPerformingGrade: { grade: string; score: number };
  lowestPerformingGrade: { grade: string; score: number };
}

const COLORS = {
  primary: '#3B82F6',
  success: '#10B981',
  warning: '#F59E0B',
  danger: '#EF4444',
  info: '#06B6D4',
  purple: '#8B5CF6',
  gray: '#6B7280'
};

const SCORE_BAND_COLORS: Record<string, string> = {
  '90-100': '#10B981',
  '80-89': '#3B82F6',
  '70-79': '#F59E0B',
  '60-69': '#F97316',
  'Below 60': '#EF4444'
};

const GradeWisePerformanceReport: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DashboardData | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
  const [selectedGrade, setSelectedGrade] = useState<string | null>(null);

  // Filters
  const [academicYear, setAcademicYear] = useState<string>('2024-2025');
  const [term, setTerm] = useState<string>('EOY');
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({
    start: new Date(new Date().getFullYear(), 0, 1).toISOString().split('T')[0],
    end: new Date().toISOString().split('T')[0]
  });
  const [selectedSchool, setSelectedSchool] = useState<number | null>(null);
  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<number | null>(null);
  const [selectedTeacher, setSelectedTeacher] = useState<number | null>(null);
  const [assessmentType, setAssessmentType] = useState<string>('All');
  const [assessmentName, setAssessmentName] = useState<string>('');
  const [selectedCompetency, setSelectedCompetency] = useState<string>('');
  const [difficultyLevel, setDifficultyLevel] = useState<string>('All');
  const [dokLevel, setDokLevel] = useState<string>('All');
  const [studentGender, setStudentGender] = useState<string>('All');
  const [studentCohort, setStudentCohort] = useState<string>('All');
  const [performanceBand, setPerformanceBand] = useState<string>('All');
  const [participationStatus, setParticipationStatus] = useState<string>('All');

  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);

  useEffect(() => {
    loadFilterData();
    loadGradePerformanceData();
  }, [
    academicYear, term, dateRange, selectedSchool, selectedGrades, selectedSubject,
    selectedTeacher, assessmentType, assessmentName, selectedCompetency, difficultyLevel,
    dokLevel, studentGender, studentCohort, performanceBand, participationStatus
  ]);

  const loadFilterData = async () => {
    try {
      const [gradesData, subjectsData] = await Promise.all([
        gradesAPI.getAll(),
        subjectsAPI.getAll()
      ]);
      setGrades(gradesData || []);
      setSubjects(subjectsData || []);

      if (user?.school?.id) {
        const teachersData = await teachersAPI.getBySchool(user.school.id);
        setTeachers(teachersData.teachers || []);
      }
    } catch (error) {
      console.error('Error loading filter data:', error);
    }
  };

  const loadGradePerformanceData = async () => {
    try {
      setLoading(true);
      const schoolId = user?.school?.id;
      const apiData = await adminAPI.getGradeWisePerformance(schoolId || undefined);

      // Map backend response to DashboardData shape used by this component
      const grades: GradePerformanceData[] = (apiData.grades || []).map((g: any) => ({
        grade: g.gradeName || `Grade ${g.grade}`,
        totalStudentsEnrolled: g.studentCount ?? 0,
        totalStudentsParticipated: g.studentCount ?? 0,
        participationRate: g.assessmentRate ?? 0,
        totalAssessmentsTaken: g.totalAssessments ?? 0,
        averageScore: g.averageScore ?? 0,
        medianScore: g.averageScore ?? 0,
        averageRITScore: g.averageScore ?? 0,
        averageGrowthScore: 0,
        passRate: g.performancePercentage ?? 0,
        failRate: Math.max(0, 100 - (g.performancePercentage ?? 0)),
        competencyMastery: g.performancePercentage ?? 0,
        averageDifficultyAttempted: 0,
        averageTimeSpent: 0,
        questionAccuracyRate: g.performancePercentage ?? 0,
        scoreDistribution: {
          '90-100': 0,
          '80-89': 0,
          '70-79': 0,
          '60-69': 0,
          'Below 60': 0
        },
        difficultyPerformance: {
          easy: 0,
          medium: 0,
          hard: 0
        },
        growthTrend: [
          { period: 'Term 1', ritScore: g.averageScore ?? 0 },
          { period: 'Term 2', ritScore: g.averageScore ?? 0 },
          { period: 'Term 3', ritScore: g.averageScore ?? 0 }
        ]
      }));

      const summary = apiData.summary || {};
      const totalGrades = summary.totalGrades ?? grades.length;
      const totalStudentsAppeared = summary.totalStudents ?? grades.reduce((sum: number, gr: GradePerformanceData) => sum + gr.totalStudentsParticipated, 0);
      const averageSchoolScore = apiData.overallAverage ?? 0;
      const averageSchoolRITScore = apiData.overallAverage ?? 0;

      // Approximate overall pass rate as average of grade performancePercentage
      const overallPassRate =
        grades.length > 0
          ? Math.round(
              grades.reduce((sum, gr) => sum + (gr.passRate ?? 0), 0) / grades.length
            )
          : 0;

      const dashboardData: DashboardData = {
        totalGrades,
        totalStudentsAppeared,
        averageSchoolScore,
        averageSchoolRITScore,
        overallPassRate,
        averageGrowthScore: 0,
        grades,
        highestPerformingGrade: apiData.highestPerformingGrade || { grade: 'N/A', score: 0 },
        lowestPerformingGrade: apiData.lowestPerformingGrade || { grade: 'N/A', score: 0 }
      };

      setData(dashboardData);
    } catch (error) {
      console.error('Error loading grade performance data:', error);
      setData({
        totalGrades: 0,
        totalStudentsAppeared: 0,
        averageSchoolScore: 0,
        averageSchoolRITScore: 0,
        overallPassRate: 0,
        averageGrowthScore: 0,
        grades: [],
        highestPerformingGrade: { grade: 'N/A', score: 0 },
        lowestPerformingGrade: { grade: 'N/A', score: 0 }
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const filteredAndSortedData = useMemo(() => {
    if (!data) return [];

    let filtered = data.grades.filter(grade => {
      if (searchTerm && !grade.grade.toLowerCase().includes(searchTerm.toLowerCase())) {
        return false;
      }
      if (selectedGrades.length > 0 && !selectedGrades.includes(grade.grade)) {
        return false;
      }
      if (participationStatus !== 'All') {
        if (participationStatus === 'Completed' && grade.participationRate < 80) return false;
        if (participationStatus === 'Not Attempted' && grade.participationRate >= 80) return false;
      }
      return true;
    });

    if (sortConfig) {
      filtered = [...filtered].sort((a, b) => {
        const aValue = (a as any)[sortConfig.key];
        const bValue = (b as any)[sortConfig.key];
        
        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return filtered;
  }, [data, searchTerm, selectedGrades, participationStatus, sortConfig]);

  const exportToCSV = () => {
    if (!data) return;

    const csvRows = [
      ['Grade', 'Total Students', 'Students Participated', 'Participation Rate (%)', 'Assessments Taken',
       'Average Score (%)', 'Median Score', 'Average RIT Score', 'Growth Score', 'Pass Rate (%)',
       'Fail Rate (%)', 'Competency Mastery (%)', 'Avg Difficulty Attempted'],
      ...filteredAndSortedData.map(grade => [
        grade.grade,
        grade.totalStudentsEnrolled.toString(),
        grade.totalStudentsParticipated.toString(),
        `${grade.participationRate}%`,
        grade.totalAssessmentsTaken.toString(),
        `${grade.averageScore}%`,
        grade.medianScore.toString(),
        grade.averageRITScore.toString(),
        grade.averageGrowthScore.toString(),
        `${grade.passRate}%`,
        `${grade.failRate}%`,
        `${grade.competencyMastery}%`,
        grade.averageDifficultyAttempted.toString()
      ])
    ];

    const csvContent = csvRows.map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `grade-performance-report-${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Generate insights
  const insights = useMemo(() => {
    if (!data) return [];
    const insightsList: string[] = [];

    // Highest performing grade
    if (data.highestPerformingGrade.grade !== 'N/A') {
      insightsList.push(
        `${data.highestPerformingGrade.grade} shows the highest performance with ${data.highestPerformingGrade.score}% average score.`
      );
    }

    // Lowest performing grade
    if (data.lowestPerformingGrade.grade !== 'N/A') {
      insightsList.push(
        `${data.lowestPerformingGrade.grade} shows the lowest performance with ${data.lowestPerformingGrade.score}% average score, requiring immediate attention.`
      );
    }

    // Highest growth
    const highestGrowth = [...data.grades].sort((a, b) => b.averageGrowthScore - a.averageGrowthScore)[0];
    if (highestGrowth) {
      insightsList.push(
        `${highestGrowth.grade} shows the highest growth (+${highestGrowth.averageGrowthScore} RIT) but ${highestGrowth.competencyMastery < 50 ? 'moderate' : 'strong'} competency mastery.`
      );
    }

    // Lowest participation
    const lowestParticipation = [...data.grades].sort((a, b) => a.participationRate - b.participationRate)[0];
    if (lowestParticipation && lowestParticipation.participationRate < 75) {
      insightsList.push(
        `${lowestParticipation.grade} has the lowest participation rate (${lowestParticipation.participationRate}%) indicating engagement issues.`
      );
    }

    // Weak competency mastery
    const weakMastery = data.grades.filter(g => g.competencyMastery < 40);
    if (weakMastery.length > 0) {
      insightsList.push(
        `${weakMastery.length} grade(s) show weak competency mastery (<40%): ${weakMastery.map(g => g.grade).join(', ')}.`
      );
    }

    // Declining performance
    const declining = data.grades.filter(g => g.averageGrowthScore < 0);
    if (declining.length > 0) {
      insightsList.push(
        `${declining.length} grade(s) show declining performance: ${declining.map(g => g.grade).join(', ')}.`
      );
    }

    return insightsList;
  }, [data]);

  // Generate recommendations
  const recommendations = useMemo(() => {
    if (!data) return [];
    const recs: string[] = [];

    // Grades requiring intervention
    const needsIntervention = data.grades.filter(g => g.averageScore < 40 || g.averageGrowthScore < 0);
    if (needsIntervention.length > 0) {
      recs.push(`Grades requiring academic intervention: ${needsIntervention.map(g => g.grade).join(', ')}.`);
    }

    // Grades needing curriculum support
    const needsCurriculum = data.grades.filter(g => g.competencyMastery < 45);
    if (needsCurriculum.length > 0) {
      recs.push(`Grades needing curriculum support: ${needsCurriculum.map(g => g.grade).join(', ')}.`);
    }

    // Grades with low participation
    const lowParticipation = data.grades.filter(g => g.participationRate < 75);
    if (lowParticipation.length > 0) {
      recs.push(`Grades requiring student engagement strategies: ${lowParticipation.map(g => g.grade).join(', ')}.`);
    }

    return recs;
  }, [data]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-3 text-gray-600">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <span>Loading grade performance data...</span>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-20 text-gray-500">
        <p>No grade performance data available</p>
      </div>
    );
  }

  const KPICards = [
    {
      icon: GraduationCap,
      label: 'Total Grades',
      value: data.totalGrades,
      trend: '+0',
      trendDirection: 'neutral' as const,
      color: COLORS.primary
    },
    {
      icon: Users,
      label: 'Total Students Appeared',
      value: data.totalStudentsAppeared,
      trend: '+5',
      trendDirection: 'up' as const,
      color: COLORS.info
    },
    {
      icon: Target,
      label: 'Average School Score',
      value: `${data.averageSchoolScore}%`,
      trend: '+2%',
      trendDirection: 'up' as const,
      color: COLORS.success
    },
    {
      icon: BarChart3,
      label: 'Average School RIT Score',
      value: data.averageSchoolRITScore.toFixed(4),
      trend: '+3',
      trendDirection: 'up' as const,
      color: COLORS.purple
    },
    {
      icon: CheckCircle,
      label: 'Overall Pass Rate',
      value: `${data.overallPassRate}%`,
      trend: '+1%',
      trendDirection: 'up' as const,
      color: COLORS.success
    },
    {
      icon: TrendingUp,
      label: 'Average Growth Score',
      value: `+${data.averageGrowthScore}`,
      trend: '+0.3',
      trendDirection: 'up' as const,
      color: COLORS.warning
    }
  ];

  return (
    <div className="space-y-6 p-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Grade-wise Performance Analytics Report</h1>
          <p className="text-sm text-gray-600 mt-1">Evaluate and compare academic performance across grades for data-driven decisions</p>
        </div>
        <button
          onClick={exportToCSV}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Filters removed as requested */}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {KPICards.map((card, index) => {
          const Icon = card.icon;
          return (
            <div
              key={index}
              className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow"
            >
              <div className="flex items-center justify-between mb-4">
                <div
                  className="p-3 rounded-lg"
                  style={{ backgroundColor: `${card.color}15`, color: card.color }}
                >
                  <Icon className="h-6 w-6" />
                </div>
                {card.trendDirection !== 'neutral' && (
                  <div className={`flex items-center gap-1 text-sm ${
                    card.trendDirection === 'up' ? 'text-green-600' : 'text-red-600'
                  }`}>
                    {card.trendDirection === 'up' ? (
                      <ArrowUp className="h-4 w-4" />
                    ) : (
                      <ArrowDown className="h-4 w-4" />
                    )}
                    <span>{card.trend}</span>
                  </div>
                )}
              </div>
              <div className="text-3xl font-bold text-gray-900 mb-1">{card.value}</div>
              <div className="text-sm text-gray-600">{card.label}</div>
              
              {/* Mini sparkline */}
              <div className="mt-4 h-12">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.grades.slice(0, 5).map(g => ({ value: g.averageScore }))}>
                    <Line
                      type="monotone"
                      dataKey="value"
                      stroke={card.color}
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })}
      </div>

      {/* Visual Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Grade Comparison Chart */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Grade Comparison Chart</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={filteredAndSortedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="grade" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip />
              <Bar dataKey="averageScore" fill={COLORS.primary} radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Pass Rate Comparison */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Pass Rate Comparison</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={filteredAndSortedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="grade" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip />
              <Bar dataKey="passRate" fill={COLORS.success} radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Grade Growth Trend and Participation Rate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Grade Growth Trend */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Grade Growth Trend</h2>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={filteredAndSortedData[0]?.growthTrend || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="period" stroke="#6b7280" />
              <YAxis stroke="#6b7280" />
              <Tooltip />
              <Line type="monotone" dataKey="ritScore" stroke={COLORS.primary} strokeWidth={3} dot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Participation Rate Chart */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Participation Rate by Grade</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={filteredAndSortedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="grade" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip />
              <Bar dataKey="participationRate" fill={COLORS.info} radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Score Distribution and Difficulty Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Score Distribution */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Score Distribution</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={filteredAndSortedData.slice(0, 3).flatMap(grade => 
              Object.entries(grade.scoreDistribution).map(([band, count]) => ({
                grade: grade.grade,
                band,
                count
              }))
            )}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="band" stroke="#6b7280" />
              <YAxis stroke="#6b7280" />
              <Tooltip />
              <Legend />
              <Bar dataKey="count" fill={COLORS.primary} radius={[8, 8, 0, 0]}>
                {filteredAndSortedData.slice(0, 3).flatMap((grade, gradeIndex) =>
                  Object.entries(grade.scoreDistribution).map((entry, index) => (
                    <Cell key={`cell-${gradeIndex}-${index}`} fill={SCORE_BAND_COLORS[entry[0]] || COLORS.primary} />
                  ))
                )}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Difficulty Performance */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Difficulty Performance</h2>
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={filteredAndSortedData.slice(0, 3)}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="grade" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip />
              <Legend />
              <Bar dataKey="difficultyPerformance.easy" stackId="a" fill={COLORS.success} name="Easy" />
              <Bar dataKey="difficultyPerformance.medium" stackId="a" fill={COLORS.warning} name="Medium" />
              <Bar dataKey="difficultyPerformance.hard" stackId="a" fill={COLORS.danger} name="Hard" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Grade Performance Table */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900">Grade Performance Table</h2>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search grades..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              onClick={exportToCSV}
              className="flex items-center gap-2 px-3 py-2 text-sm bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
            >
              <Download className="h-3 w-3" />
              Export
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th
                  className="text-left py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('grade')}
                >
                  Grade {sortConfig?.key === 'grade' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Total Students</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Students Participated</th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('participationRate')}
                >
                  Participation Rate {sortConfig?.key === 'participationRate' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Assessments Taken</th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('averageScore')}
                >
                  Avg Score {sortConfig?.key === 'averageScore' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Median Score</th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('averageRITScore')}
                >
                  Avg RIT Score {sortConfig?.key === 'averageRITScore' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('averageGrowthScore')}
                >
                  Growth Score {sortConfig?.key === 'averageGrowthScore' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Pass Rate</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Fail Rate</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Competency Mastery</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Avg Difficulty</th>
                <th className="text-center py-3 px-4 font-semibold text-gray-700">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSortedData.map((grade) => (
                <tr key={grade.grade} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                  <td className="py-3 px-4 font-medium text-gray-900">{grade.grade}</td>
                  <td className="py-3 px-4 text-right text-gray-900">{grade.totalStudentsEnrolled}</td>
                  <td className="py-3 px-4 text-right text-gray-900">{grade.totalStudentsParticipated}</td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-semibold ${
                      grade.participationRate >= 85 ? 'text-green-600' : 
                      grade.participationRate >= 70 ? 'text-yellow-600' : 'text-red-600'
                    }`}>
                      {grade.participationRate}%
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-900">{grade.totalAssessmentsTaken}</td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-semibold ${
                      grade.averageScore >= 70 ? 'text-green-600' : 
                      grade.averageScore >= 50 ? 'text-yellow-600' : 'text-red-600'
                    }`}>
                      {grade.averageScore}%
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-900">{grade.medianScore}%</td>
                  <td className="py-3 px-4 text-right text-gray-900 font-semibold">{grade.averageRITScore}</td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-semibold ${grade.averageGrowthScore >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {grade.averageGrowthScore >= 0 ? '+' : ''}{grade.averageGrowthScore}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-900">{grade.passRate}%</td>
                  <td className="py-3 px-4 text-right text-gray-900">{grade.failRate}%</td>
                  <td className="py-3 px-4 text-right text-gray-900">{grade.competencyMastery}%</td>
                  <td className="py-3 px-4 text-right text-gray-700">{grade.averageDifficultyAttempted}</td>
                  <td className="py-3 px-4 text-center">
                    <button
                      onClick={() => setSelectedGrade(grade.grade)}
                      className="text-blue-600 hover:text-blue-800"
                      title="View Details"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* AI-Driven Insights and Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* AI-Driven Insights */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-yellow-500" />
            AI-Driven Insights
          </h2>
          <div className="space-y-3">
            {insights.length > 0 ? (
              insights.map((insight, index) => (
                <div key={index} className="bg-blue-50 border-l-4 border-blue-400 rounded p-3">
                  <p className="text-sm text-gray-700">{insight}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500">No insights available at this time.</p>
            )}
          </div>
        </div>

        {/* Intervention Recommendations */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Target className="h-5 w-5 text-green-500" />
            Intervention Recommendations
          </h2>
          <div className="space-y-3">
            {recommendations.length > 0 ? (
              recommendations.map((rec, index) => (
                <div key={index} className="bg-green-50 border-l-4 border-green-400 rounded p-3">
                  <p className="text-sm text-gray-700">{rec}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500">No recommendations at this time.</p>
            )}
          </div>
        </div>
      </div>

      {/* Weak Grade Detection Panel */}
      {data.grades.filter(g => g.averageScore < 40 || g.averageGrowthScore < 0 || g.participationRate < 70).length > 0 && (
        <div className="bg-yellow-50 border-l-4 border-yellow-400 rounded-lg p-4">
          <h3 className="text-lg font-semibold text-yellow-800 mb-3 flex items-center gap-2">
            <AlertTriangle className="h-5 w-5" />
            Weak Grade Detection
          </h3>
          <div className="space-y-2">
            {data.grades
              .filter(g => g.averageScore < 40 || g.averageGrowthScore < 0 || g.participationRate < 70)
              .map((grade) => (
                <div key={grade.grade} className="bg-white rounded p-3 border border-yellow-200">
                  <p className="font-semibold text-yellow-900">{grade.grade}</p>
                  <p className="text-sm text-yellow-700">
                    Score: {grade.averageScore}% | Growth: {grade.averageGrowthScore >= 0 ? '+' : ''}{grade.averageGrowthScore} | 
                    Participation: {grade.participationRate}%
                  </p>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default GradeWisePerformanceReport;
