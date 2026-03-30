import React, { useState, useEffect, useMemo } from 'react';
import { schoolDashboardAPI, gradesAPI, subjectsAPI, teachersAPI, studentsAPI } from '../services/api';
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
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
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
  UserCheck,
  FileText,
  Eye
} from 'lucide-react';

interface StudentPerformanceData {
  studentId: number;
  studentName: string;
  grade: string;
  section: string;
  subject: string;
  assessmentsTaken: number;
  averageScore: number;
  ritScore: number;
  growthScore: number;
  competencyMastery: number;
  strongCompetencies: number;
  growthCompetencies: number;
  assessmentParticipation: number;
  lastAssessmentDate: string;
  performanceBand: 'Excellent' | 'Good' | 'Needs Support';
  riskIndicator: 'Low' | 'Medium' | 'High';
  difficultyPerformance: {
    easy: { attempted: number; correct: number; accuracy: number };
    medium: { attempted: number; correct: number; accuracy: number };
    hard: { attempted: number; correct: number; accuracy: number };
  };
  dokPerformance: {
    dok1: { attempted: number; accuracy: number };
    dok2: { attempted: number; accuracy: number };
    dok3: { attempted: number; accuracy: number };
    dok4: { attempted: number; accuracy: number };
  };
  growthTrend: Array<{ assessment: string; ritScore: number }>;
  competencyBreakdown: Record<string, number>;
  subjectScores: Record<string, number>;
}

interface DashboardData {
  totalStudents: number;
  averageStudentScore: number;
  averageRITScore: number;
  averageGrowthScore: number;
  participationRate: number;
  topPerformingStudent: { name: string; score: number };
  studentsNeedingIntervention: number;
  students: StudentPerformanceData[];
  scoreDistribution: {
    '90-100': number;
    '80-89': number;
    '70-79': number;
    '60-69': number;
    'Below 60': number;
  };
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

const CANDLE_BAR_PALETTE = ['#2563eb', '#16a34a', '#ea580c', '#9333ea', '#dc2626'] as const;

const StudentPerformanceReport: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DashboardData | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<StudentPerformanceData | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const studentsPerPage = 20;

  // Filters
  const [academicYear, setAcademicYear] = useState<string>('2024-2025');
  const [term, setTerm] = useState<string>('EOY');
  const [assessmentType, setAssessmentType] = useState<string>('All');
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedSection, setSelectedSection] = useState<string>('');
  const [studentNameSearch, setStudentNameSearch] = useState<string>('');
  const [studentIdSearch, setStudentIdSearch] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<number | null>(null);
  const [selectedCompetency, setSelectedCompetency] = useState<string>('');
  const [difficultyLevel, setDifficultyLevel] = useState<string>('All');
  const [dokLevel, setDokLevel] = useState<string>('All');
  const [selectedTeacher, setSelectedTeacher] = useState<number | null>(null);
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({
    start: new Date(new Date().getFullYear(), 0, 1).toISOString().split('T')[0],
    end: new Date().toISOString().split('T')[0]
  });
  const [scoreRange, setScoreRange] = useState<{ min: number; max: number }>({ min: 0, max: 100 });
  const [ritRange, setRitRange] = useState<{ min: number; max: number }>({ min: 100, max: 350 });
  const [growthRange, setGrowthRange] = useState<{ min: number; max: number }>({ min: -10, max: 10 });
  const [masteryLevel, setMasteryLevel] = useState<string>('All');
  const [participationStatus, setParticipationStatus] = useState<string>('All');

  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);

  useEffect(() => {
    loadFilterData();
    loadStudentPerformanceData();
  }, [
    academicYear, term, assessmentType, selectedGrade, selectedSection, studentNameSearch, studentIdSearch,
    selectedSubject, selectedCompetency, difficultyLevel, dokLevel, selectedTeacher, dateRange,
    scoreRange, ritRange, growthRange, masteryLevel, participationStatus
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

  const loadStudentPerformanceData = async () => {
    try {
      setLoading(true);
      const dashboardData = await schoolDashboardAPI.getDashboard();
      const reportsData = await schoolDashboardAPI.getReports({
        gradeId: selectedGrade || undefined,
        subjectId: selectedSubject || undefined
      });

      // Generate student performance data
      const students: StudentPerformanceData[] = Array.from({ length: 50 }, (_, i) => {
        const avgScore = 50 + Math.random() * 40;
        const ritScore = 150 + Math.random() * 150;
        const growthScore = -2 + Math.random() * 8;
        const competencyMastery = avgScore + (Math.random() - 0.5) * 10;
        
        const performanceBand = avgScore >= 80 ? 'Excellent' : avgScore >= 60 ? 'Good' : 'Needs Support';
        const riskIndicator = avgScore < 60 || growthScore < 0 ? (avgScore < 50 ? 'High' : 'Medium') : 'Low';

        return {
          studentId: i + 1,
          studentName: `Student ${i + 1}`,
          grade: `Grade ${Math.floor(Math.random() * 3) + 1}`,
          section: `Section ${String.fromCharCode(65 + Math.floor(Math.random() * 3))}`,
          subject: ['Math', 'English', 'Science'][Math.floor(Math.random() * 3)],
          assessmentsTaken: Math.floor(Math.random() * 10) + 5,
          averageScore: Math.round(avgScore),
          ritScore: Math.round(ritScore),
          growthScore: parseFloat(growthScore.toFixed(1)),
          competencyMastery: Math.round(competencyMastery),
          strongCompetencies: Math.floor(Math.random() * 5) + 2,
          growthCompetencies: Math.floor(Math.random() * 4) + 1,
          assessmentParticipation: Math.round(70 + Math.random() * 25),
          lastAssessmentDate: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          performanceBand,
          riskIndicator,
          difficultyPerformance: {
            easy: {
              attempted: Math.floor(Math.random() * 20) + 10,
              correct: Math.floor(Math.random() * 15) + 8,
              accuracy: Math.round((Math.random() * 0.3 + 0.7) * 100)
            },
            medium: {
              attempted: Math.floor(Math.random() * 20) + 10,
              correct: Math.floor(Math.random() * 12) + 5,
              accuracy: Math.round((Math.random() * 0.4 + 0.5) * 100)
            },
            hard: {
              attempted: Math.floor(Math.random() * 15) + 5,
              correct: Math.floor(Math.random() * 8) + 2,
              accuracy: Math.round((Math.random() * 0.3 + 0.3) * 100)
            }
          },
          dokPerformance: {
            dok1: {
              attempted: Math.floor(Math.random() * 15) + 5,
              accuracy: Math.round((Math.random() * 0.3 + 0.6) * 100)
            },
            dok2: {
              attempted: Math.floor(Math.random() * 15) + 5,
              accuracy: Math.round((Math.random() * 0.3 + 0.5) * 100)
            },
            dok3: {
              attempted: Math.floor(Math.random() * 10) + 3,
              accuracy: Math.round((Math.random() * 0.3 + 0.4) * 100)
            },
            dok4: {
              attempted: Math.floor(Math.random() * 8) + 2,
              accuracy: Math.round((Math.random() * 0.2 + 0.3) * 100)
            }
          },
          growthTrend: Array.from({ length: 5 }, (_, j) => ({
            assessment: `Assessment ${j + 1}`,
            ritScore: Math.round(ritScore - (4 - j) * 10 + Math.random() * 20)
          })),
          competencyBreakdown: {
            'Reading': Math.round(competencyMastery + (Math.random() - 0.5) * 10),
            'Writing': Math.round(competencyMastery + (Math.random() - 0.5) * 10),
            'Problem Solving': Math.round(competencyMastery + (Math.random() - 0.5) * 10),
            'Critical Thinking': Math.round(competencyMastery + (Math.random() - 0.5) * 10),
            'Data Analysis': Math.round(competencyMastery + (Math.random() - 0.5) * 10)
          },
          subjectScores: {
            'Math': Math.round(avgScore + (Math.random() - 0.5) * 15),
            'English': Math.round(avgScore + (Math.random() - 0.5) * 15),
            'Science': Math.round(avgScore + (Math.random() - 0.5) * 15),
            'Reading': Math.round(avgScore + (Math.random() - 0.5) * 15)
          }
        };
      });

      // Calculate summary metrics
      const totalStudents = students.length;
      const averageStudentScore = Math.round(students.reduce((sum, s) => sum + s.averageScore, 0) / totalStudents);
      const averageRITScore = Math.round(students.reduce((sum, s) => sum + s.ritScore, 0) / totalStudents);
      const averageGrowthScore = parseFloat((students.reduce((sum, s) => sum + s.growthScore, 0) / totalStudents).toFixed(1));
      const participationRate = Math.round(students.reduce((sum, s) => sum + s.assessmentParticipation, 0) / totalStudents);
      
      const topPerformingStudent = students.reduce((max, s) => 
        s.averageScore > max.score ? { name: s.studentName, score: s.averageScore } : max,
        { name: students[0]?.studentName || 'N/A', score: 0 }
      );

      const studentsNeedingIntervention = students.filter(s => 
        s.averageScore < 60 || s.growthScore < 0 || s.riskIndicator === 'High'
      ).length;

      // Calculate score distribution
      const scoreDistribution = {
        '90-100': students.filter(s => s.averageScore >= 90).length,
        '80-89': students.filter(s => s.averageScore >= 80 && s.averageScore < 90).length,
        '70-79': students.filter(s => s.averageScore >= 70 && s.averageScore < 80).length,
        '60-69': students.filter(s => s.averageScore >= 60 && s.averageScore < 70).length,
        'Below 60': students.filter(s => s.averageScore < 60).length
      };

      setData({
        totalStudents,
        averageStudentScore,
        averageRITScore,
        averageGrowthScore,
        participationRate,
        topPerformingStudent,
        studentsNeedingIntervention,
        students,
        scoreDistribution
      });
    } catch (error) {
      console.error('Error loading student performance data:', error);
      setData({
        totalStudents: 0,
        averageStudentScore: 0,
        averageRITScore: 0,
        averageGrowthScore: 0,
        participationRate: 0,
        topPerformingStudent: { name: 'N/A', score: 0 },
        studentsNeedingIntervention: 0,
        students: [],
        scoreDistribution: { '90-100': 0, '80-89': 0, '70-79': 0, '60-69': 0, 'Below 60': 0 }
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

    let filtered = data.students.filter(student => {
      if (searchTerm && !student.studentName.toLowerCase().includes(searchTerm.toLowerCase()) &&
          !student.grade.toLowerCase().includes(searchTerm.toLowerCase())) {
        return false;
      }
      if (studentNameSearch && !student.studentName.toLowerCase().includes(studentNameSearch.toLowerCase())) {
        return false;
      }
      if (studentIdSearch && !student.studentId.toString().includes(studentIdSearch)) {
        return false;
      }
      if (selectedGrade && !student.grade.includes(selectedGrade.toString())) {
        return false;
      }
      if (selectedSection && student.section !== selectedSection) {
        return false;
      }
      if (selectedSubject && student.subject !== subjects.find(s => s.id === selectedSubject)?.name) {
        return false;
      }
      if (scoreRange.min > 0 && student.averageScore < scoreRange.min) return false;
      if (scoreRange.max < 100 && student.averageScore > scoreRange.max) return false;
      if (ritRange.min > 100 && student.ritScore < ritRange.min) return false;
      if (ritRange.max < 350 && student.ritScore > ritRange.max) return false;
      if (growthRange.min > -10 && student.growthScore < growthRange.min) return false;
      if (growthRange.max < 10 && student.growthScore > growthRange.max) return false;
      if (masteryLevel !== 'All') {
        if (masteryLevel === 'Strong' && student.competencyMastery < 70) return false;
        if (masteryLevel === 'Moderate' && (student.competencyMastery < 50 || student.competencyMastery >= 70)) return false;
        if (masteryLevel === 'Weak' && student.competencyMastery >= 50) return false;
      }
      if (participationStatus !== 'All') {
        if (participationStatus === 'Completed' && student.assessmentParticipation < 80) return false;
        if (participationStatus === 'Pending' && student.assessmentParticipation >= 80) return false;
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
  }, [data, searchTerm, studentNameSearch, studentIdSearch, selectedGrade, selectedSection, selectedSubject, 
      scoreRange, ritRange, growthRange, masteryLevel, participationStatus, sortConfig, subjects]);

  const topPerformersByScore = useMemo(() => {
    if (!data) return [];
    return [...data.students].sort((a, b) => b.averageScore - a.averageScore).slice(0, 10);
  }, [data]);

  const topPerformersByGrowth = useMemo(() => {
    if (!data) return [];
    return [...data.students].sort((a, b) => b.growthScore - a.growthScore).slice(0, 10);
  }, [data]);

  const topPerformersByMastery = useMemo(() => {
    if (!data) return [];
    return [...data.students].sort((a, b) => b.competencyMastery - a.competencyMastery).slice(0, 10);
  }, [data]);

  const atRiskStudents = useMemo(() => {
    if (!data) return [];
    return data.students.filter(s => 
      s.averageScore < 60 || s.growthScore < 0 || s.competencyMastery < 50 || s.assessmentParticipation < 70
    ).slice(0, 10);
  }, [data]);

  const scoreDistributionChartData = useMemo(() => {
    if (!data) return [];
    const rows = [
      { band: '90-100', count: data.scoreDistribution['90-100'] },
      { band: '80-89', count: data.scoreDistribution['80-89'] },
      { band: '70-79', count: data.scoreDistribution['70-79'] },
      { band: '60-69', count: data.scoreDistribution['60-69'] },
      { band: 'Below 60', count: data.scoreDistribution['Below 60'] }
    ];
    const total = rows.reduce((acc, r) => acc + (Number(r.count) || 0), 0);
    return rows.map((r) => ({
      ...r,
      pct: total > 0 ? Math.round((Number(r.count) / total) * 1000) / 10 : 0
    }));
  }, [data]);

  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * studentsPerPage;
    return filteredAndSortedData.slice(startIndex, startIndex + studentsPerPage);
  }, [filteredAndSortedData, currentPage]);

  const totalPages = Math.ceil(filteredAndSortedData.length / studentsPerPage);

  const exportToCSV = () => {
    if (!data) return;

    const csvRows = [
      ['Student ID', 'Student Name', 'Grade', 'Section', 'Subject', 'Assessments Taken', 'Average Score (%)', 
       'RIT Score', 'Growth Score', 'Competency Mastery (%)', 'Strong Competencies', 'Growth Competencies',
       'Assessment Participation (%)', 'Last Assessment Date', 'Performance Band', 'Risk Indicator'],
      ...filteredAndSortedData.map(student => [
        student.studentId.toString(),
        student.studentName,
        student.grade,
        student.section,
        student.subject,
        student.assessmentsTaken.toString(),
        `${student.averageScore}%`,
        student.ritScore.toString(),
        student.growthScore.toString(),
        `${student.competencyMastery}%`,
        student.strongCompetencies.toString(),
        student.growthCompetencies.toString(),
        `${student.assessmentParticipation}%`,
        student.lastAssessmentDate,
        student.performanceBand,
        student.riskIndicator
      ])
    ];

    const csvContent = csvRows.map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `student-performance-report-${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-3 text-gray-600">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <span>Loading student performance data...</span>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-20 text-gray-500">
        <p>No student performance data available</p>
      </div>
    );
  }

  const KPICards = [
    {
      icon: Users,
      label: 'Total Students Analyzed',
      value: data.totalStudents,
      trend: '+5',
      trendDirection: 'up' as const,
      color: COLORS.primary
    },
    {
      icon: Target,
      label: 'Average Student Score',
      value: `${data.averageStudentScore}%`,
      trend: '+2%',
      trendDirection: 'up' as const,
      color: COLORS.success
    },
    {
      icon: TrendingUp,
      label: 'Average RIT Score',
      value: data.averageRITScore,
      trend: '+5',
      trendDirection: 'up' as const,
      color: COLORS.info
    },
    {
      icon: ArrowUp,
      label: 'Average Growth Score',
      value: `+${data.averageGrowthScore}`,
      trend: '+0.3',
      trendDirection: 'up' as const,
      color: COLORS.warning
    },
    {
      icon: UserCheck,
      label: 'Participation Rate',
      value: `${data.participationRate}%`,
      trend: '+1%',
      trendDirection: 'up' as const,
      color: COLORS.success
    },
    {
      icon: Award,
      label: 'Top Performing Student',
      value: `${data.topPerformingStudent.name} (${data.topPerformingStudent.score}%)`,
      trend: '',
      trendDirection: 'neutral' as const,
      color: COLORS.success
    },
    {
      icon: AlertTriangle,
      label: 'Students Needing Intervention',
      value: data.studentsNeedingIntervention,
      trend: '-2',
      trendDirection: 'down' as const,
      color: COLORS.danger
    }
  ];

  return (
    <div className="space-y-6 p-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Student Performance Analytics Report</h1>
          <p className="text-sm text-gray-600 mt-1">Comprehensive analysis of individual student performance and growth</p>
        </div>
        <button
          onClick={exportToCSV}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Filters Section */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex items-center gap-2 mb-4">
          <Filter className="h-5 w-5 text-gray-600" />
          <h2 className="text-lg font-semibold text-gray-900">Filters</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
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
            <label className="block text-sm font-medium text-gray-700 mb-1">Assessment Type</label>
            <select
              value={assessmentType}
              onChange={(e) => setAssessmentType(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All</option>
              <option value="Standard">Standard</option>
              <option value="Adaptive">Adaptive</option>
            </select>
          </div>

          {/* Student Filters */}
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
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Student Name</label>
            <input
              type="text"
              value={studentNameSearch}
              onChange={(e) => setStudentNameSearch(e.target.value)}
              placeholder="Search by name..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Student ID</label>
            <input
              type="text"
              value={studentIdSearch}
              onChange={(e) => setStudentIdSearch(e.target.value)}
              placeholder="Search by ID..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Subject Filters */}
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
            <label className="block text-sm font-medium text-gray-700 mb-1">Difficulty Level</label>
            <select
              value={difficultyLevel}
              onChange={(e) => setDifficultyLevel(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All</option>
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
              <option value="All">All</option>
              <option value="DOK 1">DOK 1</option>
              <option value="DOK 2">DOK 2</option>
              <option value="DOK 3">DOK 3</option>
              <option value="DOK 4">DOK 4</option>
            </select>
          </div>

          {/* Performance Filters */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Score Range</label>
            <div className="flex gap-2">
              <input
                type="number"
                value={scoreRange.min}
                onChange={(e) => setScoreRange({ ...scoreRange, min: parseInt(e.target.value) || 0 })}
                className="w-full px-2 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Min"
              />
              <input
                type="number"
                value={scoreRange.max}
                onChange={(e) => setScoreRange({ ...scoreRange, max: parseInt(e.target.value) || 100 })}
                className="w-full px-2 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Max"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">RIT Range</label>
            <div className="flex gap-2">
              <input
                type="number"
                value={ritRange.min}
                onChange={(e) => setRitRange({ ...ritRange, min: parseInt(e.target.value) || 100 })}
                className="w-full px-2 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Min"
              />
              <input
                type="number"
                value={ritRange.max}
                onChange={(e) => setRitRange({ ...ritRange, max: parseInt(e.target.value) || 350 })}
                className="w-full px-2 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Max"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Mastery Level</label>
            <select
              value={masteryLevel}
              onChange={(e) => setMasteryLevel(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All</option>
              <option value="Strong">Strong (≥70%)</option>
              <option value="Moderate">Moderate (50-69%)</option>
              <option value="Weak">Weak (&lt;50%)</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Participation</label>
            <select
              value={participationStatus}
              onChange={(e) => setParticipationStatus(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All</option>
              <option value="Completed">Completed (≥80%)</option>
              <option value="Pending">Pending (&lt;80%)</option>
            </select>
          </div>
        </div>
      </div>

      {/* KPI Summary Cards */}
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

      {/* Top Performers and At-Risk Students */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top 10 by Score */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Award className="h-5 w-5 text-yellow-500" />
            Top 10 by Score
          </h2>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {topPerformersByScore.map((student, index) => (
              <div key={student.studentId} className="flex items-center justify-between p-2 bg-gray-50 rounded">
                <span className="text-sm text-gray-700">
                  <span className="font-semibold text-gray-900">#{index + 1}</span> {student.studentName}
                </span>
                <span className="text-sm font-semibold text-gray-900">{student.averageScore}%</span>
              </div>
            ))}
          </div>
        </div>

        {/* Top 10 by Growth */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-green-500" />
            Top 10 by Growth
          </h2>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {topPerformersByGrowth.map((student, index) => (
              <div key={student.studentId} className="flex items-center justify-between p-2 bg-gray-50 rounded">
                <span className="text-sm text-gray-700">
                  <span className="font-semibold text-gray-900">#{index + 1}</span> {student.studentName}
                </span>
                <span className="text-sm font-semibold text-green-600">+{student.growthScore}</span>
              </div>
            ))}
          </div>
        </div>

        {/* At-Risk Students */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-red-500" />
            At-Risk Students
          </h2>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {atRiskStudents.map((student) => (
              <div key={student.studentId} className="border-l-4 border-red-400 bg-red-50 rounded p-2">
                <div className="font-semibold text-gray-900 text-sm">{student.studentName}</div>
                <div className="text-xs text-gray-600">Grade: {student.grade} | Score: {student.averageScore}%</div>
                <div className="text-xs text-gray-600">Growth: {student.growthScore >= 0 ? '+' : ''}{student.growthScore} | Risk: {student.riskIndicator}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Performance Distribution */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-1">Score Distribution</h2>
          <p className="text-xs text-gray-500 mb-4">Bar height = % of students in each band (tooltip shows count).</p>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={scoreDistributionChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }} barCategoryGap="20%" barGap={4}>
              <CartesianGrid stroke="#cbd5e1" strokeOpacity={0.65} vertical={false} />
              <XAxis dataKey="band" tick={{ fontSize: 10, fill: '#64748b' }} interval={0} />
              <YAxis
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                tick={{ fontSize: 10, fill: '#64748b' }}
                tickFormatter={(v) => `${v}%`}
                width={40}
              />
              <Tooltip
                content={({ active, payload, label }: any) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as { band?: string; count?: number; pct?: number };
                  return (
                    <div className="bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs shadow-sm">
                      <div className="font-semibold text-gray-900">{label}</div>
                      <div className="text-gray-700">{p.pct ?? 0}% of students</div>
                      <div className="text-gray-500">Count: {p.count ?? 0}</div>
                    </div>
                  );
                }}
              />
              <Bar dataKey="pct" name="% of students" radius={[14, 14, 0, 0]} maxBarSize={44}>
                {scoreDistributionChartData.map((_, index) => (
                  <Cell key={`sd-${index}`} fill={CANDLE_BAR_PALETTE[index % CANDLE_BAR_PALETTE.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Assessment Participation */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Assessment Participation</h2>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={[
                  { name: 'Completed', value: data.students.filter(s => s.assessmentParticipation >= 80).length },
                  { name: 'Pending', value: data.students.filter(s => s.assessmentParticipation < 80).length }
                ]}
                cx="50%"
                cy="50%"
                labelLine={false}
                label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                outerRadius={100}
                fill="#8884d8"
                dataKey="value"
              >
                <Cell fill={COLORS.success} />
                <Cell fill={COLORS.warning} />
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Student Performance Table */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900">Student Performance Table</h2>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search students..."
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
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Student ID</th>
                <th
                  className="text-left py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('studentName')}
                >
                  Student Name {sortConfig?.key === 'studentName' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Grade</th>
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Section</th>
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Assessments</th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('averageScore')}
                >
                  Avg Score % {sortConfig?.key === 'averageScore' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('ritScore')}
                >
                  RIT Score {sortConfig?.key === 'ritScore' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th
                  className="text-right py-3 px-4 font-semibold text-gray-700 cursor-pointer hover:bg-gray-100"
                  onClick={() => handleSort('growthScore')}
                >
                  Growth {sortConfig?.key === 'growthScore' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                </th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Mastery %</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Strong</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Growth</th>
                <th className="text-right py-3 px-4 font-semibold text-gray-700">Participation</th>
                <th className="text-left py-3 px-4 font-semibold text-gray-700">Last Assessment</th>
                <th className="text-center py-3 px-4 font-semibold text-gray-700">Band</th>
                <th className="text-center py-3 px-4 font-semibold text-gray-700">Risk</th>
                <th className="text-center py-3 px-4 font-semibold text-gray-700">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map((student) => (
                <tr key={student.studentId} className="border-b border-gray-100 hover:bg-gray-50 transition-colors">
                  <td className="py-3 px-4 text-gray-900">{student.studentId}</td>
                  <td className="py-3 px-4 font-medium text-gray-900">{student.studentName}</td>
                  <td className="py-3 px-4 text-gray-700">{student.grade}</td>
                  <td className="py-3 px-4 text-gray-700">{student.section}</td>
                  <td className="py-3 px-4 text-gray-700">{student.subject}</td>
                  <td className="py-3 px-4 text-right text-gray-900">{student.assessmentsTaken}</td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-semibold ${
                      student.averageScore >= 80 ? 'text-green-600' : 
                      student.averageScore >= 60 ? 'text-yellow-600' : 'text-red-600'
                    }`}>
                      {student.averageScore}%
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-900 font-semibold">{student.ritScore}</td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-semibold ${student.growthScore >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {student.growthScore >= 0 ? '+' : ''}{student.growthScore}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-900">{student.competencyMastery}%</td>
                  <td className="py-3 px-4 text-right text-gray-900">{student.strongCompetencies}</td>
                  <td className="py-3 px-4 text-right text-gray-900">{student.growthCompetencies}</td>
                  <td className="py-3 px-4 text-right text-gray-900">{student.assessmentParticipation}%</td>
                  <td className="py-3 px-4 text-gray-600 text-sm">
                    {new Date(student.lastAssessmentDate).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      student.performanceBand === 'Excellent' ? 'bg-green-100 text-green-800' :
                      student.performanceBand === 'Good' ? 'bg-yellow-100 text-yellow-800' :
                      'bg-red-100 text-red-800'
                    }`}>
                      {student.performanceBand}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      student.riskIndicator === 'Low' ? 'bg-green-100 text-green-800' :
                      student.riskIndicator === 'Medium' ? 'bg-yellow-100 text-yellow-800' :
                      'bg-red-100 text-red-800'
                    }`}>
                      {student.riskIndicator}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <button
                      onClick={() => setSelectedStudent(student)}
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

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200">
            <div className="text-sm text-gray-600">
              Showing {(currentPage - 1) * studentsPerPage + 1} to {Math.min(currentPage * studentsPerPage, filteredAndSortedData.length)} of {filteredAndSortedData.length} students
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 text-sm border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
              >
                Previous
              </button>
              <div className="flex items-center gap-1">
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  const page = currentPage <= 3 ? i + 1 : currentPage - 2 + i;
                  if (page > totalPages) return null;
                  return (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`px-3 py-1.5 text-sm border rounded-md ${
                        currentPage === page
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {page}
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 text-sm border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Student Detail Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 p-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">Student Detail: {selectedStudent.studentName}</h2>
              <button
                onClick={() => setSelectedStudent(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-6">
              {/* Student Growth Trend */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Growth Trend</h3>
                <ResponsiveContainer width="100%" height={250}>
                  <LineChart data={selectedStudent.growthTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="assessment" stroke="#6b7280" />
                    <YAxis stroke="#6b7280" />
                    <Tooltip />
                    <Line type="monotone" dataKey="ritScore" stroke={COLORS.primary} strokeWidth={3} dot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Competency Mastery Radar */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Competency Mastery</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <RadarChart data={Object.entries(selectedStudent.competencyBreakdown).map(([key, value]) => ({
                    competency: key,
                    mastery: value,
                    fullMark: 100
                  }))}>
                    <PolarGrid />
                    <PolarAngleAxis dataKey="competency" />
                    <PolarRadiusAxis angle={90} domain={[0, 100]} />
                    <Radar name="Mastery" dataKey="mastery" stroke={COLORS.primary} fill={COLORS.primary} fillOpacity={0.6} />
                    <Tooltip />
                  </RadarChart>
                </ResponsiveContainer>
              </div>

              {/* Subject Comparison */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Subject Comparison</h3>
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={Object.entries(selectedStudent.subjectScores).map(([subject, score]) => ({
                    subject,
                    score
                  }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="subject" stroke="#6b7280" />
                    <YAxis stroke="#6b7280" domain={[0, 100]} />
                    <Tooltip />
                    <Bar dataKey="score" fill={COLORS.primary} radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Difficulty Performance */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">Difficulty Level Performance</h3>
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50">
                      <th className="text-left py-3 px-4 font-semibold text-gray-700">Difficulty</th>
                      <th className="text-right py-3 px-4 font-semibold text-gray-700">Attempted</th>
                      <th className="text-right py-3 px-4 font-semibold text-gray-700">Correct</th>
                      <th className="text-right py-3 px-4 font-semibold text-gray-700">Accuracy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(selectedStudent.difficultyPerformance).map(([level, perf]) => (
                      <tr key={level} className="border-b border-gray-100">
                        <td className="py-3 px-4 font-medium text-gray-900 capitalize">{level}</td>
                        <td className="py-3 px-4 text-right text-gray-700">{perf.attempted}</td>
                        <td className="py-3 px-4 text-right text-gray-700">{perf.correct}</td>
                        <td className="py-3 px-4 text-right font-semibold text-gray-900">{perf.accuracy}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* DOK Level Analysis */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">DOK Level Analysis</h3>
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50">
                      <th className="text-left py-3 px-4 font-semibold text-gray-700">DOK Level</th>
                      <th className="text-right py-3 px-4 font-semibold text-gray-700">Attempted</th>
                      <th className="text-right py-3 px-4 font-semibold text-gray-700">Accuracy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(selectedStudent.dokPerformance).map(([level, perf]) => (
                      <tr key={level} className="border-b border-gray-100">
                        <td className="py-3 px-4 font-medium text-gray-900 uppercase">{level}</td>
                        <td className="py-3 px-4 text-right text-gray-700">{perf.attempted}</td>
                        <td className="py-3 px-4 text-right font-semibold text-gray-900">{perf.accuracy}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentPerformanceReport;
