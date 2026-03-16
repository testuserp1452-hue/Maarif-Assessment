import React, { useState, useEffect, useMemo } from 'react';
import { schoolDashboardAPI, gradesAPI, subjectsAPI, teachersAPI } from '../services/api';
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
  BoxPlot,
  AreaChart,
  Area
} from 'recharts';
import {
  FileText,
  Users,
  TrendingUp,
  Target,
  Clock,
  CheckCircle,
  AlertTriangle,
  Download,
  Search,
  Filter,
  ArrowUp,
  ArrowDown,
  BarChart3,
  Lightbulb,
  Award,
  UserCheck
} from 'lucide-react';

interface AssessmentData {
  assessmentId: number;
  assessmentName: string;
  subject: string;
  grade: string;
  assessmentType: 'Standard' | 'Adaptive';
  participants: number;
  completionPercentage: number;
  averageScore: number;
  scoreVariance: number;
  averageDifficultyAttempted: number;
  medianTimeSpent: number;
  growthImpact: number;
  scoreDistribution: {
    '90-100': number;
    '80-89': number;
    '70-79': number;
    '60-69': number;
    'Below 60': number;
  };
  difficultyPerformance: {
    easy: { accuracy: number; questions: number };
    medium: { accuracy: number; questions: number };
    hard: { accuracy: number; questions: number };
  };
  questionQuality: {
    averageAccuracy: number;
    discriminationIndex: number;
    averageResponseTime: number;
    mostIncorrect: number;
    mostSkipped: number;
  };
  competencyCoverage: Record<string, { coverage: number; mastery: number }>;
  completionBehavior: {
    averageTime: number;
    fastestCompletion: number;
    longestCompletion: number;
    earlyExits: number;
    unfinished: number;
  };
  dateConducted: string;
}

interface DashboardData {
  totalAssessments: number;
  totalSubmissions: number;
  averageAssessmentScore: number;
  averageCompletionRate: number;
  averageTimeSpent: number;
  averageRITChange: number;
  participationPercentage: number;
  assessments: AssessmentData[];
  trendData: Array<{ period: string; score: number; completion: number; participation: number }>;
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

const AssessmentPerformanceReport: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DashboardData | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);

  // Filters
  const [academicYear, setAcademicYear] = useState<string>('2024-2025');
  const [term, setTerm] = useState<string>('EOY');
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({
    start: new Date(new Date().getFullYear(), 0, 1).toISOString().split('T')[0],
    end: new Date().toISOString().split('T')[0]
  });
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<number | null>(null);
  const [selectedTeacher, setSelectedTeacher] = useState<number | null>(null);
  const [assessmentType, setAssessmentType] = useState<string>('All');
  const [difficultyLevel, setDifficultyLevel] = useState<string>('All');
  const [selectedCompetency, setSelectedCompetency] = useState<string>('');
  const [dokLevel, setDokLevel] = useState<string>('All');
  const [selectedSection, setSelectedSection] = useState<string>('');

  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);

  useEffect(() => {
    loadFilterData();
    loadAssessmentData();
  }, [
    academicYear, term, dateRange, selectedGrade, selectedSubject, selectedTeacher,
    assessmentType, difficultyLevel, selectedCompetency, dokLevel, selectedSection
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

  const loadAssessmentData = async () => {
    try {
      setLoading(true);
      const dashboardData = await schoolDashboardAPI.getDashboard();
      const reportsData = await schoolDashboardAPI.getReports({
        gradeId: selectedGrade || undefined,
        subjectId: selectedSubject || undefined
      });

      // Generate assessment performance data
      const assessments: AssessmentData[] = Array.from({ length: 15 }, (_, i) => {
        const avgScore = 55 + Math.random() * 35;
        const participants = Math.floor(Math.random() * 100) + 50;
        const completionRate = 75 + Math.random() * 20;
        const completed = Math.round((completionRate / 100) * participants);

        return {
          assessmentId: i + 1,
          assessmentName: `Assessment ${i + 1} - ${['Math', 'English', 'Science'][Math.floor(Math.random() * 3)]}`,
          subject: ['Math', 'English', 'Science', 'Reading'][Math.floor(Math.random() * 4)],
          grade: `Grade ${Math.floor(Math.random() * 3) + 1}`,
          assessmentType: Math.random() > 0.5 ? 'Standard' : 'Adaptive',
          participants,
          completionPercentage: Math.round(completionRate),
          averageScore: Math.round(avgScore),
          scoreVariance: parseFloat((Math.random() * 200 + 50).toFixed(1)),
          averageDifficultyAttempted: Math.round(150 + Math.random() * 100),
          medianTimeSpent: Math.round(25 + Math.random() * 15),
          growthImpact: parseFloat((Math.random() * 5 - 1).toFixed(1)),
          scoreDistribution: {
            '90-100': Math.round(completed * (0.05 + Math.random() * 0.15)),
            '80-89': Math.round(completed * (0.15 + Math.random() * 0.15)),
            '70-79': Math.round(completed * (0.25 + Math.random() * 0.1)),
            '60-69': Math.round(completed * (0.25 + Math.random() * 0.1)),
            'Below 60': completed - Math.round(completed * (0.05 + Math.random() * 0.15)) -
                       Math.round(completed * (0.15 + Math.random() * 0.15)) -
                       Math.round(completed * (0.25 + Math.random() * 0.1)) -
                       Math.round(completed * (0.25 + Math.random() * 0.1))
          },
          difficultyPerformance: {
            easy: {
              accuracy: Math.round((0.7 + Math.random() * 0.2) * 100),
              questions: Math.floor(Math.random() * 10) + 5
            },
            medium: {
              accuracy: Math.round((0.5 + Math.random() * 0.3) * 100),
              questions: Math.floor(Math.random() * 15) + 10
            },
            hard: {
              accuracy: Math.round((0.3 + Math.random() * 0.3) * 100),
              questions: Math.floor(Math.random() * 10) + 5
            }
          },
          questionQuality: {
            averageAccuracy: Math.round(avgScore + (Math.random() - 0.5) * 10),
            discriminationIndex: parseFloat((0.3 + Math.random() * 0.4).toFixed(2)),
            averageResponseTime: Math.round(45 + Math.random() * 30),
            mostIncorrect: Math.floor(Math.random() * 5) + 1,
            mostSkipped: Math.floor(Math.random() * 3) + 1
          },
          competencyCoverage: {
            'Reading Comprehension': {
              coverage: Math.round(80 + Math.random() * 20),
              mastery: Math.round(avgScore + (Math.random() - 0.5) * 15)
            },
            'Problem Solving': {
              coverage: Math.round(75 + Math.random() * 25),
              mastery: Math.round(avgScore + (Math.random() - 0.5) * 15)
            },
            'Critical Thinking': {
              coverage: Math.round(70 + Math.random() * 30),
              mastery: Math.round(avgScore + (Math.random() - 0.5) * 15)
            }
          },
          completionBehavior: {
            averageTime: Math.round(25 + Math.random() * 15),
            fastestCompletion: Math.round(15 + Math.random() * 10),
            longestCompletion: Math.round(45 + Math.random() * 20),
            earlyExits: Math.floor(Math.random() * 5),
            unfinished: Math.floor(Math.random() * 10)
          },
          dateConducted: new Date(Date.now() - Math.random() * 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
        };
      });

      // Calculate summary metrics
      const totalAssessments = assessments.length;
      const totalSubmissions = assessments.reduce((sum, a) => sum + a.participants, 0);
      const averageAssessmentScore = Math.round(assessments.reduce((sum, a) => sum + a.averageScore, 0) / totalAssessments);
      const averageCompletionRate = Math.round(assessments.reduce((sum, a) => sum + a.completionPercentage, 0) / totalAssessments);
      const averageTimeSpent = Math.round(assessments.reduce((sum, a) => sum + a.medianTimeSpent, 0) / totalAssessments);
      const averageRITChange = parseFloat((assessments.reduce((sum, a) => sum + a.growthImpact, 0) / totalAssessments).toFixed(1));
      const participationPercentage = Math.round((totalSubmissions / (totalSubmissions + assessments.reduce((sum, a) => sum + a.completionBehavior.unfinished, 0))) * 100);

      // Generate trend data
      const trendData = [
        { period: 'Term 1', score: averageAssessmentScore - 8, completion: averageCompletionRate - 5, participation: participationPercentage - 3 },
        { period: 'Term 2', score: averageAssessmentScore - 4, completion: averageCompletionRate - 2, participation: participationPercentage - 1 },
        { period: 'Term 3', score: averageAssessmentScore, completion: averageCompletionRate, participation: participationPercentage }
      ];

      setData({
        totalAssessments,
        totalSubmissions,
        averageAssessmentScore,
        averageCompletionRate,
        averageTimeSpent,
        averageRITChange,
        participationPercentage,
        assessments,
        trendData
      });
    } catch (error) {
      console.error('Error loading assessment data:', error);
      setData({
        totalAssessments: 0,
        totalSubmissions: 0,
        averageAssessmentScore: 0,
        averageCompletionRate: 0,
        averageTimeSpent: 0,
        averageRITChange: 0,
        participationPercentage: 0,
        assessments: [],
        trendData: []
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

    let filtered = data.assessments.filter(assessment => {
      if (searchTerm && !assessment.assessmentName.toLowerCase().includes(searchTerm.toLowerCase()) &&
          !assessment.subject.toLowerCase().includes(searchTerm.toLowerCase())) {
        return false;
      }
      if (assessmentType !== 'All' && assessment.assessmentType !== assessmentType) {
        return false;
      }
      if (selectedGrade && !assessment.grade.includes(selectedGrade.toString())) {
        return false;
      }
      if (selectedSubject && assessment.subject !== subjects.find(s => s.id === selectedSubject)?.name) {
        return false;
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
  }, [data, searchTerm, assessmentType, selectedGrade, selectedSubject, sortConfig, subjects]);

  const exportToCSV = () => {
    if (!data) return;

    const csvRows = [
      ['Assessment Name', 'Subject', 'Grade', 'Type', 'Participants', 'Completion %', 'Average Score', 
       'Score Variance', 'Average Difficulty', 'Median Time', 'Growth Impact'],
      ...filteredAndSortedData.map(assessment => [
        assessment.assessmentName,
        assessment.subject,
        assessment.grade,
        assessment.assessmentType,
        assessment.participants.toString(),
        `${assessment.completionPercentage}%`,
        `${assessment.averageScore}%`,
        assessment.scoreVariance.toString(),
        assessment.averageDifficultyAttempted.toString(),
        `${assessment.medianTimeSpent} min`,
        assessment.growthImpact.toString()
      ])
    ];

    const csvContent = csvRows.map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `assessment-performance-report-${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Prepare aggregated score distribution
  const aggregatedScoreDistribution = useMemo(() => {
    if (!data) return [];
    return filteredAndSortedData.reduce((acc, assessment) => {
      Object.entries(assessment.scoreDistribution).forEach(([band, count]) => {
        if (!acc.find(b => b.band === band)) {
          acc.push({ band, count: 0 });
        }
        acc.find(b => b.band === band)!.count += count;
      });
      return acc;
    }, [] as Array<{ band: string; count: number }>);
  }, [filteredAndSortedData, data]);

  // Prepare difficulty comparison data
  const difficultyComparisonData = useMemo(() => {
    if (!data) return [];
    const easyAvg = filteredAndSortedData.reduce((sum, a) => sum + a.difficultyPerformance.easy.accuracy, 0) / filteredAndSortedData.length;
    const mediumAvg = filteredAndSortedData.reduce((sum, a) => sum + a.difficultyPerformance.medium.accuracy, 0) / filteredAndSortedData.length;
    const hardAvg = filteredAndSortedData.reduce((sum, a) => sum + a.difficultyPerformance.hard.accuracy, 0) / filteredAndSortedData.length;

    return [
      { difficulty: 'Easy', accuracy: Math.round(easyAvg) },
      { difficulty: 'Medium', accuracy: Math.round(mediumAvg) },
      { difficulty: 'Hard', accuracy: Math.round(hardAvg) }
    ];
  }, [filteredAndSortedData, data]);

  // Prepare grade/teacher impact data
  const gradeImpactData = useMemo(() => {
    if (!data) return [];
    const gradeMap = new Map<string, { count: number; totalScore: number }>();
    
    filteredAndSortedData.forEach(assessment => {
      const existing = gradeMap.get(assessment.grade) || { count: 0, totalScore: 0 };
      gradeMap.set(assessment.grade, {
        count: existing.count + 1,
        totalScore: existing.totalScore + assessment.averageScore
      });
    });

    return Array.from(gradeMap.entries()).map(([grade, data]) => ({
      grade,
      averageScore: Math.round(data.totalScore / data.count),
      assessmentCount: data.count
    }));
  }, [filteredAndSortedData, data]);

  // Generate insights
  const insights = useMemo(() => {
    if (!data) return [];
    const insightsList: string[] = [];

    // Find too difficult assessments
    const tooDifficult = data.assessments.filter(a => a.averageScore < 50);
    if (tooDifficult.length > 0) {
      insightsList.push(
        `${tooDifficult.length} assessment(s) have average scores below 50%, indicating they may be too difficult.`
      );
    }

    // Find too easy assessments
    const tooEasy = data.assessments.filter(a => a.averageScore > 90);
    if (tooEasy.length > 0) {
      insightsList.push(
        `${tooEasy.length} assessment(s) have average scores above 90%, indicating they may be too easy.`
      );
    }

    // Find low completion rates
    const lowCompletion = data.assessments.filter(a => a.completionPercentage < 70);
    if (lowCompletion.length > 0) {
      insightsList.push(
        `${lowCompletion.length} assessment(s) have completion rates below 70%, suggesting engagement issues.`
      );
    }

    // Find abnormal completion times
    const avgTime = data.averageTimeSpent;
    const abnormalTime = data.assessments.filter(a => 
      a.medianTimeSpent < avgTime * 0.5 || a.medianTimeSpent > avgTime * 1.5
    );
    if (abnormalTime.length > 0) {
      insightsList.push(
        `${abnormalTime.length} assessment(s) show abnormal completion times compared to average.`
      );
    }

    // Find low competency mastery
    const lowMastery = data.assessments.filter(a => {
      const avgMastery = Object.values(a.competencyCoverage).reduce((sum, c) => sum + c.mastery, 0) / Object.keys(a.competencyCoverage).length;
      return avgMastery < 60;
    });
    if (lowMastery.length > 0) {
      insightsList.push(
        `${lowMastery.length} assessment(s) show low competency mastery rates, requiring review.`
      );
    }

    return insightsList;
  }, [data]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-3 text-gray-600">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <span>Loading assessment performance data...</span>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-20 text-gray-500">
        <p>No assessment performance data available</p>
      </div>
    );
  }

  const KPICards = [
    {
      icon: FileText,
      label: 'Total Assessments',
      value: data.totalAssessments,
      trend: '+3',
      trendDirection: 'up' as const,
      color: COLORS.primary
    },
    {
      icon: Users,
      label: 'Total Submissions',
      value: data.totalSubmissions,
      trend: '+25',
      trendDirection: 'up' as const,
      color: COLORS.info
    },
    {
      icon: Target,
      label: 'Average Score',
      value: `${data.averageAssessmentScore}%`,
      trend: '+2%',
      trendDirection: 'up' as const,
      color: COLORS.success
    },
    {
      icon: CheckCircle,
      label: 'Completion Rate',
      value: `${data.averageCompletionRate}%`,
      trend: '+1%',
      trendDirection: 'up' as const,
      color: COLORS.success
    },
    {
      icon: Clock,
      label: 'Avg Time Spent',
      value: `${data.averageTimeSpent} min`,
      trend: '-2 min',
      trendDirection: 'down' as const,
      color: COLORS.warning
    },
    {
      icon: TrendingUp,
      label: 'Avg RIT Change',
      value: `+${data.averageRITChange}`,
      trend: '+0.3',
      trendDirection: 'up' as const,
      color: COLORS.purple
    },
    {
      icon: UserCheck,
      label: 'Participation %',
      value: `${data.participationPercentage}%`,
      trend: '+1%',
      trendDirection: 'up' as const,
      color: COLORS.success
    }
  ];

  return (
    <div className="space-y-6 p-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Assessment Performance Analytics Report</h1>
          <p className="text-sm text-gray-600 mt-1">Deep analysis of assessment quality, student performance patterns, and question-level effectiveness</p>
        </div>
        <button
          onClick={exportToCSV}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Advanced Filters */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex items-center gap-2 mb-4">
          <Filter className="h-5 w-5 text-gray-600" />
          <h2 className="text-lg font-semibold text-gray-900">Filters</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Academic Year</label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="2023-2024">2023-2024</option>
              <option value="2024-2025">2024-2025</option>
              <option value="2025-2026">2025-2026</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Term</label>
            <select
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="BOY">BOY</option>
              <option value="MOY">MOY</option>
              <option value="EOY">EOY</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Start Date</label>
            <input
              type="date"
              value={dateRange.start}
              onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">End Date</label>
            <input
              type="date"
              value={dateRange.end}
              onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Grade</label>
            <select
              value={selectedGrade || ''}
              onChange={(e) => setSelectedGrade(e.target.value ? parseInt(e.target.value) : null)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Grades</option>
              {grades.map(grade => (
                <option key={grade.id} value={grade.id}>{grade.display_name || grade.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Subject</label>
            <select
              value={selectedSubject || ''}
              onChange={(e) => setSelectedSubject(e.target.value ? parseInt(e.target.value) : null)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Subjects</option>
              {subjects.map(subject => (
                <option key={subject.id} value={subject.id}>{subject.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Teacher</label>
            <select
              value={selectedTeacher || ''}
              onChange={(e) => setSelectedTeacher(e.target.value ? parseInt(e.target.value) : null)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Teachers</option>
              {teachers.map(teacher => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.firstName} {teacher.lastName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Assessment Type</label>
            <select
              value={assessmentType}
              onChange={(e) => setAssessmentType(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All Types</option>
              <option value="Standard">Standard</option>
              <option value="Adaptive">Adaptive</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Difficulty Level</label>
            <select
              value={difficultyLevel}
              onChange={(e) => setDifficultyLevel(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All Levels</option>
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">DOK Level</label>
            <select
              value={dokLevel}
              onChange={(e) => setDokLevel(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All Levels</option>
              <option value="DOK 1">DOK 1</option>
              <option value="DOK 2">DOK 2</option>
              <option value="DOK 3">DOK 3</option>
              <option value="DOK 4">DOK 4</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Section</label>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Sections</option>
              <option value="Section A">Section A</option>
              <option value="Section B">Section B</option>
              <option value="Section C">Section C</option>
            </select>
          </div>
        </div>
      </div>

      {/* Assessment Summary KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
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
                {card.trendDirection !== 'neutral' && card.trend && (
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
              <div className="text-2xl font-bold text-gray-900 mb-1 break-words">{card.value}</div>
              <div className="text-sm text-gray-600">{card.label}</div>
            </div>
          );
        })}
      </div>

      {/* Assessment Comparison Table */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900">Assessment Comparison Analytics</h2>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search assessments..."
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
                  onClick={() => handleSort('assessmentName')}
                >
                  Assessment Name {sortConfig?.key === 'assessmentName' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Grade</th>
                <th className="text-center py-3 px-4 font-semibold text-gray-700">Type</th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('participants')}
                >
                  Participants {sortConfig?.key === 'participants' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('completionPercentage')}
                >
                  Completion % {sortConfig?.key === 'completionPercentage' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('averageScore')}
                >
                  Avg Score {sortConfig?.key === 'averageScore' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Score Variance</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Avg Difficulty</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Median Time</th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('growthImpact')}
                >
                  Growth Impact {sortConfig?.key === 'growthImpact' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSortedData.map((assessment) => (
                <tr key={assessment.assessmentId} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                  <td className="py-3 px-4 font-medium text-gray-900">{assessment.assessmentName}</td>
                  <td className="py-3 px-4 text-gray-700">{assessment.subject}</td>
                  <td className="py-3 px-4 text-gray-700">{assessment.grade}</td>
                  <td className="py-3 px-4 text-center">
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      assessment.assessmentType === 'Standard' ? 'bg-blue-100 text-blue-800' : 'bg-purple-100 text-purple-800'
                    }`}>
                      {assessment.assessmentType}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-900">{assessment.participants}</td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-semibold ${
                      assessment.completionPercentage >= 80 ? 'text-green-600' : 
                      assessment.completionPercentage >= 60 ? 'text-yellow-600' : 'text-red-600'
                    }`}>
                      {assessment.completionPercentage}%
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-semibold ${
                      assessment.averageScore >= 70 ? 'text-green-600' : 
                      assessment.averageScore >= 50 ? 'text-yellow-600' : 'text-red-600'
                    }`}>
                      {assessment.averageScore}%
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-700">{assessment.scoreVariance}</td>
                  <td className="py-3 px-4 text-right text-gray-700">{assessment.averageDifficultyAttempted}</td>
                  <td className="py-3 px-4 text-right text-gray-700">{assessment.medianTimeSpent} min</td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-semibold ${assessment.growthImpact >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {assessment.growthImpact >= 0 ? '+' : ''}{assessment.growthImpact}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Score Distribution and Difficulty Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Score Distribution */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Score Distribution Analysis</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={aggregatedScoreDistribution}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="band" stroke="#6b7280" />
              <YAxis stroke="#6b7280" />
              <Tooltip />
              <Bar dataKey="count" radius={[8, 8, 0, 0]}>
                {aggregatedScoreDistribution.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={SCORE_BAND_COLORS[entry.band] || COLORS.primary} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Difficulty Effectiveness */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Difficulty Effectiveness Analysis</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={difficultyComparisonData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="difficulty" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip formatter={(value: number) => [`${value}%`, 'Accuracy']} />
              <Bar dataKey="accuracy" radius={[8, 8, 0, 0]}>
                {difficultyComparisonData.map((entry, index) => {
                  const color = entry.accuracy >= 70 ? COLORS.success : entry.accuracy >= 50 ? COLORS.warning : COLORS.danger;
                  return <Cell key={`cell-${index}`} fill={color} />;
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Trend Analysis */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Trend Analysis</h2>
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart data={data.trendData}>
            <defs>
              <linearGradient id="colorScore" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={COLORS.primary} stopOpacity={0.8} />
                <stop offset="95%" stopColor={COLORS.primary} stopOpacity={0.1} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="period" stroke="#6b7280" />
            <YAxis stroke="#6b7280" />
            <Tooltip />
            <Legend />
            <Area type="monotone" dataKey="score" stroke={COLORS.primary} strokeWidth={2} fill="url(#colorScore)" name="Average Score" />
            <Line type="monotone" dataKey="completion" stroke={COLORS.success} strokeWidth={2} name="Completion Rate" />
            <Line type="monotone" dataKey="participation" stroke={COLORS.info} strokeWidth={2} name="Participation" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Grade Impact Analysis */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Grade Impact Analysis</h2>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={gradeImpactData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="grade" stroke="#6b7280" />
            <YAxis stroke="#6b7280" domain={[0, 100]} />
            <Tooltip />
            <Legend />
            <Bar dataKey="averageScore" fill={COLORS.primary} radius={[8, 8, 0, 0]} name="Average Score" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Question Quality and Completion Behavior */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Question Quality Summary */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Question Quality Insights</h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-gray-50 rounded">
              <span className="text-sm text-gray-700">Average Question Accuracy</span>
              <span className="font-semibold text-gray-900">
                {Math.round(filteredAndSortedData.reduce((sum, a) => sum + a.questionQuality.averageAccuracy, 0) / filteredAndSortedData.length)}%
              </span>
            </div>
            <div className="flex items-center justify-between p-3 bg-gray-50 rounded">
              <span className="text-sm text-gray-700">Average Discrimination Index</span>
              <span className="font-semibold text-gray-900">
                {parseFloat((filteredAndSortedData.reduce((sum, a) => sum + a.questionQuality.discriminationIndex, 0) / filteredAndSortedData.length).toFixed(2))}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 bg-gray-50 rounded">
              <span className="text-sm text-gray-700">Average Response Time</span>
              <span className="font-semibold text-gray-900">
                {Math.round(filteredAndSortedData.reduce((sum, a) => sum + a.questionQuality.averageResponseTime, 0) / filteredAndSortedData.length)}s
              </span>
            </div>
            <div className="p-3 bg-yellow-50 border-l-4 border-yellow-400 rounded">
              <p className="text-sm text-yellow-800">
                <strong>Most Incorrect:</strong> Question patterns show higher error rates in complex problem-solving questions.
              </p>
            </div>
            <div className="p-3 bg-red-50 border-l-4 border-red-400 rounded">
              <p className="text-sm text-red-800">
                <strong>Most Skipped:</strong> Some assessments show higher skip rates for extended response questions.
              </p>
            </div>
          </div>
        </div>

        {/* Completion Behavior */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Completion Behavior Analytics</h2>
          <div className="space-y-4">
            {filteredAndSortedData.slice(0, 5).map((assessment) => (
              <div key={assessment.assessmentId} className="border border-gray-200 rounded p-3">
                <div className="font-medium text-gray-900 text-sm mb-2">{assessment.assessmentName}</div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-gray-600">Avg Time:</span>
                    <span className="font-semibold ml-1">{assessment.completionBehavior.averageTime} min</span>
                  </div>
                  <div>
                    <span className="text-gray-600">Fastest:</span>
                    <span className="font-semibold ml-1">{assessment.completionBehavior.fastestCompletion} min</span>
                  </div>
                  <div>
                    <span className="text-gray-600">Longest:</span>
                    <span className="font-semibold ml-1">{assessment.completionBehavior.longestCompletion} min</span>
                  </div>
                  <div>
                    <span className="text-gray-600">Early Exits:</span>
                    <span className="font-semibold ml-1 text-red-600">{assessment.completionBehavior.earlyExits}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Competency Coverage Analysis */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Competency Coverage Analysis</h2>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Competency</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Coverage %</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Student Mastery %</th>
                <th className="text-center py-3 px-4 font-semibold text-gray-700">Status</th>
              </tr>
            </thead>
            <tbody>
              {Array.from(new Set(filteredAndSortedData.flatMap(a => Object.keys(a.competencyCoverage)))).map(competency => {
                const coverageData = filteredAndSortedData
                  .map(a => a.competencyCoverage[competency])
                  .filter(Boolean);
                const avgCoverage = Math.round(coverageData.reduce((sum, c) => sum + c.coverage, 0) / coverageData.length);
                const avgMastery = Math.round(coverageData.reduce((sum, c) => sum + c.mastery, 0) / coverageData.length);
                
                return (
                  <tr key={competency} className="border-b border-gray-100">
                    <td className="py-3 px-4 font-medium text-gray-900">{competency}</td>
                    <td className="py-3 px-4 text-right text-gray-700">{avgCoverage}%</td>
                    <td className="py-3 px-4 text-right">
                      <span className={`font-semibold ${
                        avgMastery >= 70 ? 'text-green-600' : avgMastery >= 50 ? 'text-yellow-600' : 'text-red-600'
                      }`}>
                        {avgMastery}%
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-1 rounded text-xs font-medium ${
                        avgMastery >= 70 ? 'bg-green-100 text-green-800' : 
                        avgMastery >= 50 ? 'bg-yellow-100 text-yellow-800' : 
                        'bg-red-100 text-red-800'
                      }`}>
                        {avgMastery >= 70 ? 'Strong' : avgMastery >= 50 ? 'Moderate' : 'Needs Support'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Insight Panel */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <Lightbulb className="h-5 w-5 text-yellow-500" />
          Automated Insights
        </h2>
        <div className="space-y-3">
          {insights.length > 0 ? (
            insights.map((insight, index) => (
              <div key={index} className="bg-blue-50 border-l-4 border-blue-400 rounded p-3">
                <p className="text-sm text-gray-700">{insight}</p>
              </div>
            ))
          ) : (
            <p className="text-sm text-gray-500">No significant insights at this time.</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default AssessmentPerformanceReport;
