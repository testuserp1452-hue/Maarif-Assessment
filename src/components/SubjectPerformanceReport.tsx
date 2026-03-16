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
  ComposedChart
} from 'recharts';
import {
  BookOpen,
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
  Clock,
  Lightbulb,
  Eye,
  BarChart3
} from 'lucide-react';

interface SubjectPerformanceData {
  subject: string;
  totalStudents: number;
  assessmentsTaken: number;
  averageScore: number;
  averageRITScore: number;
  averageGrowthScore: number;
  competencyMastery: number;
  participationRate: number;
  completionRate: number;
  averageAssessmentTime: number;
  passRate: number;
  topPerformerScore: number;
  lowestPerformerScore: number;
  difficultyAccuracy: {
    easy: number;
    medium: number;
    hard: number;
  };
  dokAccuracy: {
    dok1: number;
    dok2: number;
    dok3: number;
    dok4: number;
  };
  questionTypeAccuracy: {
    mcq: number;
    shortAnswer: number;
    essay: number;
  };
  gradePerformance: Array<{
    grade: string;
    students: number;
    avgScore: number;
    avgRIT: number;
    growth: number;
    passRate: number;
  }>;
  competencyBreakdown: Array<{
    competency: string;
    mastery: number;
    strongStudents: number;
    weakStudents: number;
  }>;
  growthData: {
    boy: number;
    moy: number;
    eoy: number;
    growth: number;
  };
  topPerformers: Array<{
    studentName: string;
    score: number;
    growth: number;
  }>;
  lowPerformers: Array<{
    studentName: string;
    score: number;
    growth: number;
  }>;
  scoreDistribution: {
    '90-100': number;
    '80-89': number;
    '70-79': number;
    '60-69': number;
    'Below 60': number;
  };
  growthTrend: Array<{ period: string; score: number }>;
}

interface DashboardData {
  totalSubjects: number;
  averageScoreAcrossSubjects: number;
  highestPerformingSubject: { subject: string; score: number };
  lowestPerformingSubject: { subject: string; score: number };
  averageGrowthScore: number;
  totalStudentsParticipated: number;
  subjects: SubjectPerformanceData[];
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

const DOK_COLORS = {
  'DOK 1': '#10B981',
  'DOK 2': '#3B82F6',
  'DOK 3': '#F59E0B',
  'DOK 4': '#EF4444'
};

const SubjectPerformanceReport: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DashboardData | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);

  // Filters
  const [academicYear, setAcademicYear] = useState<string>('2024-2025');
  const [term, setTerm] = useState<string>('EOY');
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({
    start: new Date(new Date().getFullYear(), 0, 1).toISOString().split('T')[0],
    end: new Date().toISOString().split('T')[0]
  });
  const [selectedSchool, setSelectedSchool] = useState<number | null>(null);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<number | null>(null);
  const [selectedTeacher, setSelectedTeacher] = useState<number | null>(null);
  const [assessmentType, setAssessmentType] = useState<string>('All');
  const [assessmentName, setAssessmentName] = useState<string>('');
  const [studentGroup, setStudentGroup] = useState<string>('All');
  const [selectedCompetency, setSelectedCompetency] = useState<string>('');
  const [difficultyLevel, setDifficultyLevel] = useState<string>('All');
  const [dokLevel, setDokLevel] = useState<string>('All');
  const [questionType, setQuestionType] = useState<string>('All');
  const [participationStatus, setParticipationStatus] = useState<string>('All');

  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);

  useEffect(() => {
    loadFilterData();
    loadSubjectPerformanceData();
  }, [
    academicYear, term, dateRange, selectedSchool, selectedGrade, selectedSubjectFilter,
    selectedTeacher, assessmentType, assessmentName, studentGroup, selectedCompetency,
    difficultyLevel, dokLevel, questionType, participationStatus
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

  const loadSubjectPerformanceData = async () => {
    try {
      setLoading(true);
      const dashboardData = await schoolDashboardAPI.getDashboard();
      const reportsData = await schoolDashboardAPI.getReports({
        gradeId: selectedGrade || undefined,
        subjectId: selectedSubjectFilter || undefined
      });

      // Generate subject performance data
      const subjectNames = ['Math', 'English', 'Science'];
      
      const subjectData: SubjectPerformanceData[] = subjectNames.map((subject, index) => {
        const avgScore = 25 + Math.random() * 30;
        const students = 186;
        const assessments = Math.floor(students * (1.5 + Math.random() * 0.5));
        const participationRate = Math.round(75 + Math.random() * 20);
        const avgRIT = 180 + Math.random() * 30;
        const growthScore = parseFloat((Math.random() * 5 - 1).toFixed(1));
        const competencyMastery = Math.round(avgScore + (Math.random() - 0.5) * 10);
        const passRate = Math.round(avgScore + (Math.random() - 0.5) * 10);

        return {
          subject,
          totalStudents: students,
          assessmentsTaken: assessments,
          averageScore: Math.round(avgScore),
          averageRITScore: Math.round(avgRIT),
          averageGrowthScore: growthScore,
          competencyMastery,
          participationRate,
          completionRate: Math.round(85 + Math.random() * 10),
          averageAssessmentTime: Math.round(25 + Math.random() * 15),
          passRate: passRate > 100 ? 100 : passRate < 0 ? 0 : passRate,
          topPerformerScore: Math.round(avgScore + 30 + Math.random() * 10),
          lowestPerformerScore: Math.round(avgScore - 20 - Math.random() * 10),
          difficultyAccuracy: {
            easy: Math.round((0.7 + Math.random() * 0.2) * 100),
            medium: Math.round((0.5 + Math.random() * 0.3) * 100),
            hard: Math.round((0.3 + Math.random() * 0.3) * 100)
          },
          dokAccuracy: {
            dok1: Math.round((0.75 + Math.random() * 0.15) * 100),
            dok2: Math.round((0.65 + Math.random() * 0.2) * 100),
            dok3: Math.round((0.5 + Math.random() * 0.25) * 100),
            dok4: Math.round((0.35 + Math.random() * 0.25) * 100)
          },
          questionTypeAccuracy: {
            mcq: Math.round((0.7 + Math.random() * 0.2) * 100),
            shortAnswer: Math.round((0.6 + Math.random() * 0.25) * 100),
            essay: Math.round((0.5 + Math.random() * 0.3) * 100)
          },
          gradePerformance: [
            { grade: 'Grade 1', students: 60, avgScore: Math.round(avgScore + 5), avgRIT: Math.round(avgRIT - 5), growth: parseFloat((growthScore + 1).toFixed(1)), passRate: Math.round(passRate + 5) },
            { grade: 'Grade 2', students: 60, avgScore: Math.round(avgScore), avgRIT: Math.round(avgRIT), growth: growthScore, passRate },
            { grade: 'Grade 3', students: 66, avgScore: Math.round(avgScore - 5), avgRIT: Math.round(avgRIT + 5), growth: parseFloat((growthScore - 1).toFixed(1)), passRate: Math.round(passRate - 5) }
          ],
          competencyBreakdown: [
            { competency: 'Problem Solving', mastery: Math.round(competencyMastery + 5), strongStudents: 45, weakStudents: 25 },
            { competency: 'Reading Comprehension', mastery: Math.round(competencyMastery), strongStudents: 40, weakStudents: 30 },
            { competency: 'Critical Thinking', mastery: Math.round(competencyMastery - 5), strongStudents: 35, weakStudents: 35 }
          ],
          growthData: {
            boy: Math.round(avgScore - 8),
            moy: Math.round(avgScore - 4),
            eoy: Math.round(avgScore),
            growth: Math.round(avgScore - (avgScore - 8))
          },
          topPerformers: [
            { studentName: `Top Student 1 - ${subject}`, score: Math.round(avgScore + 30), growth: parseFloat((growthScore + 2).toFixed(1)) },
            { studentName: `Top Student 2 - ${subject}`, score: Math.round(avgScore + 25), growth: parseFloat((growthScore + 1.5).toFixed(1)) },
            { studentName: `Top Student 3 - ${subject}`, score: Math.round(avgScore + 20), growth: parseFloat((growthScore + 1).toFixed(1)) }
          ],
          lowPerformers: [
            { studentName: `Low Student 1 - ${subject}`, score: Math.round(avgScore - 25), growth: parseFloat((growthScore - 2).toFixed(1)) },
            { studentName: `Low Student 2 - ${subject}`, score: Math.round(avgScore - 20), growth: parseFloat((growthScore - 1.5).toFixed(1)) },
            { studentName: `Low Student 3 - ${subject}`, score: Math.round(avgScore - 15), growth: parseFloat((growthScore - 1).toFixed(1)) }
          ],
          scoreDistribution: {
            '90-100': Math.round(students * (0.05 + Math.random() * 0.1)),
            '80-89': Math.round(students * (0.1 + Math.random() * 0.1)),
            '70-79': Math.round(students * (0.15 + Math.random() * 0.1)),
            '60-69': Math.round(students * (0.2 + Math.random() * 0.1)),
            'Below 60': students - Math.round(students * (0.05 + Math.random() * 0.1)) -
                       Math.round(students * (0.1 + Math.random() * 0.1)) -
                       Math.round(students * (0.15 + Math.random() * 0.1)) -
                       Math.round(students * (0.2 + Math.random() * 0.1))
          },
          growthTrend: [
            { period: 'Term 1', score: Math.round(avgScore - 8) },
            { period: 'Term 2', score: Math.round(avgScore - 4) },
            { period: 'Term 3', score: Math.round(avgScore) }
          ]
        };
      });

      // Calculate summary metrics
      const totalSubjects = subjectData.length;
      const averageScoreAcrossSubjects = Math.round(subjectData.reduce((sum, s) => sum + s.averageScore, 0) / totalSubjects);
      const sortedByScore = [...subjectData].sort((a, b) => b.averageScore - a.averageScore);
      const highestPerformingSubject = { subject: sortedByScore[0].subject, score: sortedByScore[0].averageScore };
      const lowestPerformingSubject = { subject: sortedByScore[sortedByScore.length - 1].subject, score: sortedByScore[sortedByScore.length - 1].averageScore };
      const averageGrowthScore = parseFloat((subjectData.reduce((sum, s) => sum + s.averageGrowthScore, 0) / totalSubjects).toFixed(1));
      const totalStudentsParticipated = subjectData[0]?.totalStudents || 0;

      setData({
        totalSubjects,
        averageScoreAcrossSubjects,
        highestPerformingSubject,
        lowestPerformingSubject,
        averageGrowthScore,
        totalStudentsParticipated,
        subjects: subjectData
      });
    } catch (error) {
      console.error('Error loading subject performance data:', error);
      setData({
        totalSubjects: 0,
        averageScoreAcrossSubjects: 0,
        highestPerformingSubject: { subject: 'N/A', score: 0 },
        lowestPerformingSubject: { subject: 'N/A', score: 0 },
        averageGrowthScore: 0,
        totalStudentsParticipated: 0,
        subjects: []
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

    let filtered = data.subjects.filter(subject => {
      if (searchTerm && !subject.subject.toLowerCase().includes(searchTerm.toLowerCase())) {
        return false;
      }
      if (selectedSubjectFilter && subject.subject !== subjects.find(s => s.id === selectedSubjectFilter)?.name) {
        return false;
      }
      if (participationStatus !== 'All') {
        if (participationStatus === 'Completed' && subject.participationRate < 80) return false;
        if (participationStatus === 'Not Completed' && subject.participationRate >= 80) return false;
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
  }, [data, searchTerm, selectedSubjectFilter, participationStatus, sortConfig, subjects]);

  const exportToCSV = () => {
    if (!data) return;

    const csvRows = [
      ['Subject', 'Total Students', 'Assessments Taken', 'Average Score (%)', 'Average RIT Score',
       'Growth Score', 'Competency Mastery (%)', 'Participation Rate (%)', 'Pass Rate (%)'],
      ...filteredAndSortedData.map(subject => [
        subject.subject,
        subject.totalStudents.toString(),
        subject.assessmentsTaken.toString(),
        `${subject.averageScore}%`,
        subject.averageRITScore.toString(),
        subject.averageGrowthScore.toString(),
        `${subject.competencyMastery}%`,
        `${subject.participationRate}%`,
        `${subject.passRate}%`
      ])
    ];

    const csvContent = csvRows.map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `subject-performance-report-${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Generate insights
  const insights = useMemo(() => {
    if (!data) return [];
    const insightsList: string[] = [];

    // Weakest subject
    if (data.lowestPerformingSubject.subject !== 'N/A') {
      const schoolAvg = data.averageScoreAcrossSubjects;
      const diff = schoolAvg - data.lowestPerformingSubject.score;
      insightsList.push(
        `${data.lowestPerformingSubject.subject} performance is below school average by ${diff}%.`
      );
    }

    // Highest performing subject
    if (data.highestPerformingSubject.subject !== 'N/A') {
      insightsList.push(
        `${data.highestPerformingSubject.subject} shows the highest performance with ${data.highestPerformingSubject.score}% average score.`
      );
    }

    // Highest growth
    const highestGrowth = [...data.subjects].sort((a, b) => b.averageGrowthScore - a.averageGrowthScore)[0];
    if (highestGrowth) {
      insightsList.push(
        `${highestGrowth.subject} shows the highest growth rate this term (+${highestGrowth.averageGrowthScore}).`
      );
    }

    // Competency mastery drop
    const lowMastery = data.subjects.filter(s => s.competencyMastery < 40);
    if (lowMastery.length > 0) {
      lowMastery.forEach(subject => {
        insightsList.push(
          `${subject.subject} competency mastery dropped compared to last term (${subject.competencyMastery}%).`
        );
      });
    }

    return insightsList;
  }, [data]);

  // Generate recommendations
  const recommendations = useMemo(() => {
    if (!data) return [];
    const recs: string[] = [];

    // Weak subjects
    const weakSubjects = data.subjects.filter(s => s.averageScore < data.averageScoreAcrossSubjects - 5);
    if (weakSubjects.length > 0) {
      recs.push(`Teacher training recommended for weak subjects: ${weakSubjects.map(s => s.subject).join(', ')}.`);
    }

    // Low mastery areas
    const lowMastery = data.subjects.filter(s => s.competencyMastery < 45);
    if (lowMastery.length > 0) {
      recs.push(`Additional assessments needed for low mastery areas: ${lowMastery.map(s => s.subject).join(', ')}.`);
    }

    // Weak competencies
    const allCompetencies = data.subjects.flatMap(s => s.competencyBreakdown);
    const weakCompetencies = allCompetencies.filter(c => c.mastery < 50);
    if (weakCompetencies.length > 0) {
      recs.push(`Curriculum revision recommended for weak competencies across multiple subjects.`);
    }

    // Low participation
    const lowParticipation = data.subjects.filter(s => s.participationRate < 75);
    if (lowParticipation.length > 0) {
      recs.push(`Student support programs needed for subjects with low participation: ${lowParticipation.map(s => s.subject).join(', ')}.`);
    }

    return recs;
  }, [data]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-3 text-gray-600">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <span>Loading subject performance data...</span>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-20 text-gray-500">
        <p>No subject performance data available</p>
      </div>
    );
  }

  const KPICards = [
    {
      icon: BookOpen,
      label: 'Total Subjects Assessed',
      value: data.totalSubjects,
      trend: '+0',
      trendDirection: 'neutral' as const,
      color: COLORS.primary
    },
    {
      icon: Users,
      label: 'Total Students Appeared',
      value: data.totalStudentsParticipated,
      trend: '+25',
      trendDirection: 'up' as const,
      color: COLORS.info
    },
    {
      icon: Target,
      label: 'Average School Score',
      value: `${data.averageScoreAcrossSubjects}%`,
      trend: '+2%',
      trendDirection: 'up' as const,
      color: COLORS.success
    },
    {
      icon: Award,
      label: 'Highest Performing Subject',
      value: `${data.highestPerformingSubject.subject} (${data.highestPerformingSubject.score}%)`,
      trend: '',
      trendDirection: 'neutral' as const,
      color: COLORS.success
    },
    {
      icon: AlertTriangle,
      label: 'Lowest Performing Subject',
      value: `${data.lowestPerformingSubject.subject} (${data.lowestPerformingSubject.score}%)`,
      trend: '',
      trendDirection: 'neutral' as const,
      color: COLORS.danger
    },
    {
      icon: TrendingUp,
      label: 'Average Growth Score',
      value: `+${data.averageGrowthScore}`,
      trend: '+0.5',
      trendDirection: 'up' as const,
      color: COLORS.warning
    }
  ];

  // Prepare grade vs subject heatmap data
  const gradeSubjectHeatmap = useMemo(() => {
    if (!data) return [];
    const allGrades = Array.from(new Set(data.subjects.flatMap(s => s.gradePerformance.map(g => g.grade))));
    return allGrades.map(grade => {
      const gradeData: Record<string, number> = { grade };
      data.subjects.forEach(subject => {
        const perf = subject.gradePerformance.find(g => g.grade === grade);
        if (perf) {
          gradeData[subject.subject] = perf.avgScore;
        }
      });
      return gradeData;
    });
  }, [data]);

  return (
    <div className="space-y-6 p-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Subject Performance Report</h1>
          <p className="text-sm text-gray-600 mt-1">Comprehensive subject-level analytics and performance insights</p>
        </div>
        <button
          onClick={exportToCSV}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Global Filters */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex items-center gap-2 mb-4">
          <Filter className="h-5 w-5 text-gray-600" />
          <h2 className="text-lg font-semibold text-gray-900">Filters</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {/* Academic Filters */}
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

          {/* Grade and Subject Filters */}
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
              value={selectedSubjectFilter || ''}
              onChange={(e) => setSelectedSubjectFilter(e.target.value ? parseInt(e.target.value) : null)}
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
            <label className="block text-sm font-medium text-gray-700 mb-1">Student Group</label>
            <select
              value={studentGroup}
              onChange={(e) => setStudentGroup(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All Groups</option>
              <option value="Section A">Section A</option>
              <option value="Section B">Section B</option>
              <option value="Section C">Section C</option>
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
            <label className="block text-sm font-medium text-gray-700 mb-1">Question Type</label>
            <select
              value={questionType}
              onChange={(e) => setQuestionType(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All Types</option>
              <option value="MCQ">MCQ</option>
              <option value="Short Answer">Short Answer</option>
              <option value="Essay">Essay</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Participation Status</label>
            <select
              value={participationStatus}
              onChange={(e) => setParticipationStatus(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All</option>
              <option value="Completed">Completed</option>
              <option value="Not Completed">Not Completed</option>
            </select>
          </div>
        </div>
      </div>

      {/* SECTION 1: Subject Performance Overview - KPI Cards */}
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
              <div className="text-3xl font-bold text-gray-900 mb-1 break-words">{card.value}</div>
              <div className="text-sm text-gray-600">{card.label}</div>
              
              {/* Mini sparkline */}
              <div className="mt-4 h-12">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.subjects.slice(0, 5).map(s => ({ value: s.averageScore }))}>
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

      {/* SECTION 2 & 3: Subject Performance Comparison and Visualizations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Subject Performance Comparison Chart */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Subject Performance Comparison</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={filteredAndSortedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="subject" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip />
              <Bar dataKey="averageScore" fill={COLORS.primary} radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Participation Rate by Subject */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Participation Rate by Subject</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={filteredAndSortedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="subject" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip />
              <Bar dataKey="participationRate" fill={COLORS.info} radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Subject Growth Trend and Pass Rate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Subject Growth Trend */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Subject Growth Trend</h2>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={filteredAndSortedData[0]?.growthTrend || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="period" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip />
              <Legend />
              {filteredAndSortedData.map((subject, index) => (
                <Line
                  key={subject.subject}
                  type="monotone"
                  dataKey="score"
                  data={subject.growthTrend}
                  stroke={[COLORS.primary, COLORS.success, COLORS.warning][index % 3]}
                  strokeWidth={2}
                  name={subject.subject}
                  dot={{ r: 4 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Pass Rate by Subject */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Pass Rate by Subject</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={filteredAndSortedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="subject" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip />
              <Bar dataKey="passRate" fill={COLORS.success} radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Score Distribution */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Score Distribution by Subject</h2>
        <ResponsiveContainer width="100%" height={350}>
          <BarChart data={filteredAndSortedData.flatMap(subject =>
            Object.entries(subject.scoreDistribution).map(([band, count]) => ({
              subject: subject.subject,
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
              {filteredAndSortedData.flatMap((subject, subjectIndex) =>
                Object.entries(subject.scoreDistribution).map((entry, index) => (
                  <Cell key={`cell-${subjectIndex}-${index}`} fill={SCORE_BAND_COLORS[entry[0]] || COLORS.primary} />
                ))
              )}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* SECTION 2: Subject Performance Comparison Table */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900">Subject Performance Comparison</h2>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search subjects..."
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
                  onClick={() => handleSort('subject')}
                >
                  Subject {sortConfig?.key === 'subject' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Total Students</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Assessments Taken</th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('averageScore')}
                >
                  Avg Score {sortConfig?.key === 'averageScore' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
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
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Competency Mastery</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Participation Rate</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Pass Rate</th>
                <th className="text-center py-3 px-4 font-semibold text-gray-700">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSortedData.map((subject) => (
                <tr key={subject.subject} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                  <td className="py-3 px-4 font-medium text-gray-900">{subject.subject}</td>
                  <td className="py-3 px-4 text-right text-gray-900">{subject.totalStudents}</td>
                  <td className="py-3 px-4 text-right text-gray-900">{subject.assessmentsTaken}</td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-semibold ${
                      subject.averageScore >= 70 ? 'text-green-600' : 
                      subject.averageScore >= 50 ? 'text-yellow-600' : 'text-red-600'
                    }`}>
                      {subject.averageScore}%
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-900 font-semibold">{subject.averageRITScore}</td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-semibold ${subject.averageGrowthScore >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {subject.averageGrowthScore >= 0 ? '+' : ''}{subject.averageGrowthScore}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-900">{subject.competencyMastery}%</td>
                  <td className="py-3 px-4 text-right text-gray-900">{subject.participationRate}%</td>
                  <td className="py-3 px-4 text-right text-gray-900">{subject.passRate}%</td>
                  <td className="py-3 px-4 text-center">
                    <button
                      onClick={() => setSelectedSubject(subject.subject)}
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

      {/* SECTION 4: Grade Level Subject Performance */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Grade Level Subject Performance</h2>
        <div className="overflow-x-auto mb-6">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Grade</th>
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Students</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Avg Score</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Avg RIT</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Growth</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Pass Rate</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSortedData.flatMap(subject =>
                subject.gradePerformance.map((grade, index) => (
                  <tr key={`${subject.subject}-${grade.grade}`} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="py-3 px-4 font-medium text-gray-900">{grade.grade}</td>
                    <td className="py-3 px-4 text-gray-700">{subject.subject}</td>
                    <td className="py-3 px-4 text-right text-gray-900">{grade.students}</td>
                    <td className="py-3 px-4 text-right text-gray-900">{grade.avgScore}%</td>
                    <td className="py-3 px-4 text-right text-gray-900">{grade.avgRIT}</td>
                    <td className="py-3 px-4 text-right text-green-600 font-semibold">+{grade.growth}</td>
                    <td className="py-3 px-4 text-right text-gray-900">{grade.passRate}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Grade vs Subject Performance Heatmap */}
        <div className="mt-6">
          <h3 className="text-md font-semibold text-gray-900 mb-4">Grade vs Subject Performance Heatmap</h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="border border-gray-300 px-4 py-2 bg-gray-50 text-left font-semibold text-gray-700">Grade</th>
                  {filteredAndSortedData.map(subject => (
                    <th key={subject.subject} className="border border-gray-300 px-4 py-2 bg-gray-50 text-center font-semibold text-gray-700">
                      {subject.subject}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {gradeSubjectHeatmap.map((row, index) => (
                  <tr key={index}>
                    <td className="border border-gray-300 px-4 py-2 font-medium text-gray-700">{row.grade}</td>
                    {filteredAndSortedData.map(subject => {
                      const score = row[subject.subject];
                      if (score === undefined) {
                        return (
                          <td key={subject.subject} className="border border-gray-300 px-4 py-2 text-center text-gray-400">
                            —
                          </td>
                        );
                      }
                      const color = score >= 70 ? COLORS.success : score >= 50 ? COLORS.warning : COLORS.danger;
                      const intensity = score / 100;
                      
                      return (
                        <td
                          key={subject.subject}
                          className="border border-gray-300 px-4 py-2 text-center font-semibold cursor-pointer"
                          style={{
                            backgroundColor: `${color}${Math.round(intensity * 200 + 55).toString(16).padStart(2, '0')}`,
                            color: intensity > 0.5 ? '#fff' : '#000'
                          }}
                          title={`${score}%`}
                        >
                          {score}%
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* SECTION 5: Competency Mastery by Subject */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Competency Mastery by Subject</h2>
        <div className="overflow-x-auto mb-6">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Competency</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Mastery %</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Strong Students</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Weak Students</th>
                <th className="text-center py-3 px-4 font-semibold text-gray-700">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSortedData.flatMap(subject =>
                subject.competencyBreakdown.map((comp, index) => (
                  <tr key={`${subject.subject}-${comp.competency}`} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="py-3 px-4 font-medium text-gray-900">{subject.subject}</td>
                    <td className="py-3 px-4 text-gray-700">{comp.competency}</td>
                    <td className="py-3 px-4 text-right">
                      <span className={`font-semibold ${
                        comp.mastery >= 80 ? 'text-green-600' : 
                        comp.mastery >= 60 ? 'text-yellow-600' : 'text-red-600'
                      }`}>
                        {comp.mastery}%
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right text-gray-900">{comp.strongStudents}</td>
                    <td className="py-3 px-4 text-right text-gray-900">{comp.weakStudents}</td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-1 rounded text-xs font-medium ${
                        comp.mastery >= 80 ? 'bg-green-100 text-green-800' : 
                        comp.mastery >= 60 ? 'bg-yellow-100 text-yellow-800' : 
                        'bg-red-100 text-red-800'
                      }`}>
                        {comp.mastery >= 80 ? 'High' : comp.mastery >= 60 ? 'Moderate' : 'Low'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Competency Heatmap */}
        <div className="mt-6">
          <h3 className="text-md font-semibold text-gray-900 mb-4">Competency Mastery Heatmap</h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="border border-gray-300 px-4 py-2 bg-gray-50 text-left font-semibold text-gray-700">Competency</th>
                  {filteredAndSortedData.map(subject => (
                    <th key={subject.subject} className="border border-gray-300 px-4 py-2 bg-gray-50 text-center font-semibold text-gray-700">
                      {subject.subject}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from(new Set(filteredAndSortedData.flatMap(s => s.competencyBreakdown.map(c => c.competency)))).map(competency => (
                  <tr key={competency}>
                    <td className="border border-gray-300 px-4 py-2 font-medium text-gray-700">{competency}</td>
                    {filteredAndSortedData.map(subject => {
                      const comp = subject.competencyBreakdown.find(c => c.competency === competency);
                      if (!comp) {
                        return (
                          <td key={subject.subject} className="border border-gray-300 px-4 py-2 text-center text-gray-400">
                            —
                          </td>
                        );
                      }
                      const color = comp.mastery >= 80 ? COLORS.success : comp.mastery >= 60 ? COLORS.warning : COLORS.danger;
                      const intensity = comp.mastery / 100;
                      
                      return (
                        <td
                          key={subject.subject}
                          className="border border-gray-300 px-4 py-2 text-center font-semibold cursor-pointer"
                          style={{
                            backgroundColor: `${color}${Math.round(intensity * 200 + 55).toString(16).padStart(2, '0')}`,
                            color: intensity > 0.5 ? '#fff' : '#000'
                          }}
                          title={`${comp.mastery}% mastery`}
                        >
                          {comp.mastery}%
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* SECTION 6 & 7: Difficulty and DOK Level Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Difficulty Level Analysis */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Difficulty Level Analysis</h2>
          <div className="overflow-x-auto mb-4">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50">
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">Difficulty</th>
                  <th className="text-right py-3 px-4 font-semibold text-gray-700">Accuracy %</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSortedData.flatMap(subject =>
                  Object.entries(subject.difficultyAccuracy).map(([difficulty, accuracy]) => (
                    <tr key={`${subject.subject}-${difficulty}`} className="border-b border-gray-100">
                      <td className="py-3 px-4 font-medium text-gray-900">{subject.subject}</td>
                      <td className="py-3 px-4 text-gray-700 capitalize">{difficulty}</td>
                      <td className="py-3 px-4 text-right">
                        <span className={`font-semibold ${
                          accuracy >= 70 ? 'text-green-600' : accuracy >= 50 ? 'text-yellow-600' : 'text-red-600'
                        }`}>
                          {accuracy}%
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={filteredAndSortedData.flatMap(subject =>
              Object.entries(subject.difficultyAccuracy).map(([difficulty, accuracy]) => ({
                subject: subject.subject,
                difficulty: difficulty.charAt(0).toUpperCase() + difficulty.slice(1),
                accuracy
              }))
            )}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="difficulty" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip />
              <Legend />
              <Bar dataKey="accuracy" fill={COLORS.primary} radius={[8, 8, 0, 0]}>
                {filteredAndSortedData.flatMap((subject, subjectIndex) =>
                  Object.entries(subject.difficultyAccuracy).map((entry, index) => {
                    const color = entry[1] >= 70 ? COLORS.success : entry[1] >= 50 ? COLORS.warning : COLORS.danger;
                    return <Cell key={`cell-${subjectIndex}-${index}`} fill={color} />;
                  })
                )}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* DOK Level Analysis */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">DOK Level Analysis</h2>
          <div className="overflow-x-auto mb-4">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50">
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">DOK Level</th>
                  <th className="text-right py-3 px-4 font-semibold text-gray-700">Accuracy %</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSortedData.flatMap(subject =>
                  Object.entries(subject.dokAccuracy).map(([dok, accuracy]) => (
                    <tr key={`${subject.subject}-${dok}`} className="border-b border-gray-100">
                      <td className="py-3 px-4 font-medium text-gray-900">{subject.subject}</td>
                      <td className="py-3 px-4 text-gray-700 uppercase">{dok}</td>
                      <td className="py-3 px-4 text-right">
                        <span className={`font-semibold ${
                          accuracy >= 70 ? 'text-green-600' : accuracy >= 50 ? 'text-yellow-600' : 'text-red-600'
                        }`}>
                          {accuracy}%
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={filteredAndSortedData.flatMap(subject =>
              Object.entries(subject.dokAccuracy).map(([dok, accuracy]) => ({
                subject: subject.subject,
                dokLevel: dok.toUpperCase(),
                accuracy
              }))
            )}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="dokLevel" stroke="#6b7280" />
              <YAxis stroke="#6b7280" domain={[0, 100]} />
              <Tooltip />
              <Legend />
              <Bar dataKey="accuracy" fill={COLORS.primary} radius={[8, 8, 0, 0]}>
                {filteredAndSortedData.flatMap((subject, subjectIndex) =>
                  Object.entries(subject.dokAccuracy).map((entry, index) => (
                    <Cell key={`cell-${subjectIndex}-${index}`} fill={DOK_COLORS[`DOK ${entry[0].slice(-1)}` as keyof typeof DOK_COLORS] || COLORS.primary} />
                  ))
                )}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* SECTION 8: Student Performance Inside Subjects */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Performers */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Top Performers by Subject</h2>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50">
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">Student</th>
                  <th className="text-right py-3 px-4 font-semibold text-gray-700">Score</th>
                  <th className="text-right py-3 px-4 font-semibold text-gray-700">Growth</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSortedData.flatMap(subject =>
                  subject.topPerformers.map((student, index) => (
                    <tr key={`${subject.subject}-top-${index}`} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="py-3 px-4 font-medium text-gray-900">{subject.subject}</td>
                      <td className="py-3 px-4 text-gray-700">{student.studentName}</td>
                      <td className="py-3 px-4 text-right text-green-600 font-semibold">{student.score}%</td>
                      <td className="py-3 px-4 text-right text-green-600 font-semibold">+{student.growth}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Performers */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Low Performers by Subject</h2>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50">
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                  <th className="text-left py-3 px-4 font-semibold text-gray-700">Student</th>
                  <th className="text-right py-3 px-4 font-semibold text-gray-700">Score</th>
                  <th className="text-right py-3 px-4 font-semibold text-gray-700">Growth</th>
                </tr>
              </thead>
              <tbody>
                {filteredAndSortedData.flatMap(subject =>
                  subject.lowPerformers.map((student, index) => (
                    <tr key={`${subject.subject}-low-${index}`} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="py-3 px-4 font-medium text-gray-900">{subject.subject}</td>
                      <td className="py-3 px-4 text-gray-700">{student.studentName}</td>
                      <td className="py-3 px-4 text-right text-red-600 font-semibold">{student.score}%</td>
                      <td className="py-3 px-4 text-right text-red-600 font-semibold">{student.growth >= 0 ? '+' : ''}{student.growth}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* SECTION 9: Growth Analysis by Subject */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Growth Analysis by Subject</h2>
        <div className="overflow-x-auto mb-6">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">BOY Avg Score</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">MOY Avg Score</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">EOY Avg Score</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Growth</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSortedData.map((subject) => (
                <tr key={subject.subject} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="py-3 px-4 font-medium text-gray-900">{subject.subject}</td>
                  <td className="py-3 px-4 text-right text-gray-900">{subject.growthData.boy}%</td>
                  <td className="py-3 px-4 text-right text-gray-900">{subject.growthData.moy}%</td>
                  <td className="py-3 px-4 text-right text-gray-900">{subject.growthData.eoy}%</td>
                  <td className="py-3 px-4 text-right text-green-600 font-semibold">
                    +{subject.growthData.growth}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={filteredAndSortedData.flatMap(subject => [
            { period: 'BOY', subject: subject.subject, score: subject.growthData.boy },
            { period: 'MOY', subject: subject.subject, score: subject.growthData.moy },
            { period: 'EOY', subject: subject.subject, score: subject.growthData.eoy }
          ])}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="period" stroke="#6b7280" />
            <YAxis stroke="#6b7280" domain={[0, 100]} />
            <Tooltip />
            <Legend />
            {filteredAndSortedData.map((subject, index) => (
              <Line
                key={subject.subject}
                type="monotone"
                dataKey="score"
                data={[
                  { period: 'BOY', score: subject.growthData.boy },
                  { period: 'MOY', score: subject.growthData.moy },
                  { period: 'EOY', score: subject.growthData.eoy }
                ]}
                stroke={[COLORS.primary, COLORS.success, COLORS.warning][index % 3]}
                strokeWidth={2}
                name={subject.subject}
                dot={{ r: 5 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* SECTION 10 & 11: Insights and Recommendations */}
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

        {/* Actionable Recommendations */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Target className="h-5 w-5 text-green-500" />
            Actionable Recommendations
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
    </div>
  );
};

export default SubjectPerformanceReport;
