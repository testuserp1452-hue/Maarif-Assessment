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
  AreaChart,
  Area,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar
} from 'recharts';
import {
  TrendingUp,
  Target,
  BookOpen,
  BarChart3,
  Users,
  Download,
  Search,
  Filter,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  Lightbulb,
  Award,
  FileText
} from 'lucide-react';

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

const AdvancedAnalyticsReport: React.FC = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<'growth' | 'difficulty' | 'dok' | 'lexile' | 'competency'>('growth');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);

  // Common Filters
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
  const [selectedCompetency, setSelectedCompetency] = useState<string>('');
  const [questionType, setQuestionType] = useState<string>('All');

  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);

  // Data states
  const [growthData, setGrowthData] = useState<any>(null);
  const [difficultyData, setDifficultyData] = useState<any>(null);
  const [dokData, setDokData] = useState<any>(null);
  const [lexileData, setLexileData] = useState<any>(null);
  const [competencyData, setCompetencyData] = useState<any>(null);

  useEffect(() => {
    loadFilterData();
  }, []);

  useEffect(() => {
    loadAllData();
  }, [
    academicYear, term, dateRange, selectedGrade, selectedSubject, selectedTeacher,
    assessmentType, selectedCompetency, questionType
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

  const loadAllData = async () => {
    try {
      setLoading(true);
      const dashboardData = await schoolDashboardAPI.getDashboard();
      const reportsData = await schoolDashboardAPI.getReports({
        gradeId: selectedGrade || undefined,
        subjectId: selectedSubject || undefined
      });

      // Generate Student Growth Data
      const students = Array.from({ length: 50 }, (_, i) => {
        const boyScore = 50 + Math.random() * 30;
        const moyScore = boyScore + (Math.random() * 10 - 2);
        const eoyScore = moyScore + (Math.random() * 10 - 2);
        const totalGrowth = eoyScore - boyScore;
        const growthPercentile = Math.round((totalGrowth + 20) / 40 * 100);
        const growthCategory = totalGrowth >= 10 ? 'High Growth' : totalGrowth >= 0 ? 'Average' : 'Low Growth';

        return {
          studentId: i + 1,
          studentName: `Student ${i + 1}`,
          grade: `Grade ${Math.floor(Math.random() * 3) + 1}`,
          boyScore: Math.round(boyScore),
          moyScore: Math.round(moyScore),
          eoyScore: Math.round(eoyScore),
          totalGrowth: parseFloat(totalGrowth.toFixed(1)),
          growthPercentile,
          growthCategory
        };
      });

      const avgBOY = Math.round(students.reduce((sum, s) => sum + s.boyScore, 0) / students.length);
      const avgMOY = Math.round(students.reduce((sum, s) => sum + s.moyScore, 0) / students.length);
      const avgEOY = Math.round(students.reduce((sum, s) => sum + s.eoyScore, 0) / students.length);
      const avgGrowth = parseFloat((students.reduce((sum, s) => sum + s.totalGrowth, 0) / students.length).toFixed(1));
      const positiveGrowth = students.filter(s => s.totalGrowth > 0).length;
      const negativeGrowth = students.filter(s => s.totalGrowth < 0).length;
      const medianGrowth = parseFloat(students.sort((a, b) => a.totalGrowth - b.totalGrowth)[Math.floor(students.length / 2)].totalGrowth.toFixed(1));

      setGrowthData({
        averageBOY: avgBOY,
        averageMOY: avgMOY,
        averageEOY: avgEOY,
        averageGrowth: avgGrowth,
        growthPercentile: Math.round((avgGrowth + 20) / 40 * 100),
        studentsWithPositiveGrowth: positiveGrowth,
        studentsWithNegativeGrowth: negativeGrowth,
        medianGrowth,
        students,
        growthDistribution: {
          'High Growth': students.filter(s => s.totalGrowth >= 10).length,
          'Average': students.filter(s => s.totalGrowth >= 0 && s.totalGrowth < 10).length,
          'Low Growth': students.filter(s => s.totalGrowth >= -5 && s.totalGrowth < 0).length,
          'Negative Growth': students.filter(s => s.totalGrowth < -5).length
        },
        gradeGrowth: [
          { grade: 'Grade 1', averageGrowth: parseFloat((avgGrowth + Math.random() * 3).toFixed(1)) },
          { grade: 'Grade 2', averageGrowth: parseFloat((avgGrowth + (Math.random() - 0.5) * 2).toFixed(1)) },
          { grade: 'Grade 3', averageGrowth: parseFloat((avgGrowth - Math.random() * 2).toFixed(1)) }
        ],
        subjectGrowth: [
          { subject: 'Math', growth: parseFloat((avgGrowth + Math.random() * 2).toFixed(1)) },
          { subject: 'English', growth: parseFloat((avgGrowth + (Math.random() - 0.5) * 2).toFixed(1)) },
          { subject: 'Science', growth: parseFloat((avgGrowth - Math.random() * 1).toFixed(1)) }
        ]
      });

      // Generate Difficulty Data
      setDifficultyData({
        totalQuestions: {
          easy: 150,
          medium: 200,
          hard: 100
        },
        averageAccuracy: {
          easy: 78,
          medium: 62,
          hard: 45
        },
        difficultySuccessRate: {
          easy: 85,
          medium: 70,
          hard: 55
        },
        studentAttemptRate: {
          easy: 95,
          medium: 88,
          hard: 72
        },
        difficultyPerformance: [
          {
            difficulty: 'Easy',
            questions: 150,
            accuracy: 78,
            responseTime: 35,
            attemptRate: 95,
            successRatio: 85
          },
          {
            difficulty: 'Medium',
            questions: 200,
            accuracy: 62,
            responseTime: 52,
            attemptRate: 88,
            successRatio: 70
          },
          {
            difficulty: 'Hard',
            questions: 100,
            accuracy: 45,
            responseTime: 75,
            attemptRate: 72,
            successRatio: 55
          }
        ],
        difficultyBalance: {
          easy: 33,
          medium: 44,
          hard: 23
        }
      });

      // Generate DOK Data
      setDokData({
        totalQuestions: {
          dok1: 120,
          dok2: 180,
          dok3: 100,
          dok4: 50
        },
        averageAccuracy: {
          dok1: 75,
          dok2: 65,
          dok3: 55,
          dok4: 40
        },
        averageResponseTime: {
          dok1: 30,
          dok2: 45,
          dok3: 65,
          dok4: 90
        },
        attemptRate: {
          dok1: 98,
          dok2: 92,
          dok3: 78,
          dok4: 60
        },
        dokPerformance: [
          {
            dokLevel: 'DOK 1',
            questions: 120,
            accuracy: 75,
            responseTime: 30,
            attemptRate: 98,
            difficultyAlignment: 'Low'
          },
          {
            dokLevel: 'DOK 2',
            questions: 180,
            accuracy: 65,
            responseTime: 45,
            attemptRate: 92,
            difficultyAlignment: 'Medium'
          },
          {
            dokLevel: 'DOK 3',
            questions: 100,
            accuracy: 55,
            responseTime: 65,
            attemptRate: 78,
            difficultyAlignment: 'High'
          },
          {
            dokLevel: 'DOK 4',
            questions: 50,
            accuracy: 40,
            responseTime: 90,
            attemptRate: 60,
            difficultyAlignment: 'Very High'
          }
        ],
        cognitiveBalance: {
          dok1: 27,
          dok2: 40,
          dok3: 22,
          dok4: 11
        }
      });

      // Generate Lexile Data
      const lexileScores = Array.from({ length: 50 }, () => 200 + Math.random() * 1000);
      const avgLexile = Math.round(lexileScores.reduce((sum, s) => sum + s, 0) / lexileScores.length);
      const medianLexile = Math.round(lexileScores.sort((a, b) => a - b)[Math.floor(lexileScores.length / 2)]);
      const highestLexile = Math.round(Math.max(...lexileScores));
      const lowestLexile = Math.round(Math.min(...lexileScores));
      const belowGradeLevel = lexileScores.filter(s => s < 500).length;
      const aboveGradeLevel = lexileScores.filter(s => s > 800).length;

      setLexileData({
        averageLexile: avgLexile,
        medianLexile,
        highestLexile,
        lowestLexile,
        studentsBelowGradeLevel: belowGradeLevel,
        studentsAboveGradeLevel: aboveGradeLevel,
        lexileDistribution: [
          { range: '0-200', students: lexileScores.filter(s => s < 200).length },
          { range: '200-400', students: lexileScores.filter(s => s >= 200 && s < 400).length },
          { range: '400-600', students: lexileScores.filter(s => s >= 400 && s < 600).length },
          { range: '600-800', students: lexileScores.filter(s => s >= 600 && s < 800).length },
          { range: '800-1000', students: lexileScores.filter(s => s >= 800 && s < 1000).length },
          { range: '1000+', students: lexileScores.filter(s => s >= 1000).length }
        ],
        gradeLexileComparison: [
          { grade: 'Grade 1', averageLexile: 350, benchmark: 300 },
          { grade: 'Grade 2', averageLexile: 450, benchmark: 400 },
          { grade: 'Grade 3', averageLexile: 550, benchmark: 500 }
        ]
      });

      // Generate Competency Heatmap Data
      const competencies = ['Reading Comprehension', 'Problem Solving', 'Critical Thinking', 'Writing Skills', 'Data Analysis', 'Scientific Reasoning'];
      const gradeNames = ['Grade 1', 'Grade 2', 'Grade 3'];
      
      const competencyHeatmap: Record<string, Record<string, number>> = {};
      competencies.forEach(comp => {
        competencyHeatmap[comp] = {};
        gradeNames.forEach(grade => {
          competencyHeatmap[comp][grade] = Math.round(50 + Math.random() * 40);
        });
      });

      const competencyTableData = competencies.flatMap(comp =>
        gradeNames.map(grade => ({
          competency: comp,
          grade,
          mastery: competencyHeatmap[comp][grade],
          studentsStrong: Math.round((competencyHeatmap[comp][grade] / 100) * 30),
          studentsDeveloping: Math.round(((100 - competencyHeatmap[comp][grade]) / 100) * 20),
          studentsStruggling: Math.round(((100 - competencyHeatmap[comp][grade]) / 100) * 10)
        }))
      );

      setCompetencyData({
        totalCompetencies: competencies.length,
        averageMastery: Math.round(competencyTableData.reduce((sum, c) => sum + c.mastery, 0) / competencyTableData.length),
        highestMastery: {
          competency: competencies[0],
          mastery: Math.max(...competencyTableData.map(c => c.mastery))
        },
        lowestMastery: {
          competency: competencies[competencies.length - 1],
          mastery: Math.min(...competencyTableData.map(c => c.mastery))
        },
        heatmap: competencyHeatmap,
        tableData: competencyTableData,
        competencies,
        gradeNames
      });

    } catch (error) {
      console.error('Error loading analytics data:', error);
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

  const exportToCSV = (section: string) => {
    // Implementation for CSV export based on section
    console.log(`Exporting ${section} data to CSV`);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-3 text-gray-600">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <span>Loading advanced analytics data...</span>
        </div>
      </div>
    );
  }

  const sections = [
    { id: 'growth' as const, label: 'Student Growth', icon: TrendingUp },
    { id: 'difficulty' as const, label: 'Difficulty Analysis', icon: BarChart3 },
    { id: 'dok' as const, label: 'DOK Analysis', icon: Target },
    { id: 'lexile' as const, label: 'Lexile Distribution', icon: BookOpen },
    { id: 'competency' as const, label: 'Competency Heatmap', icon: FileText }
  ];

  return (
    <div className="space-y-6 p-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Advanced Analytics Report</h1>
          <p className="text-sm text-gray-600 mt-1">Comprehensive analysis of student growth, difficulty, DOK, Lexile, and competency mastery</p>
        </div>
        <button
          onClick={() => exportToCSV(activeSection)}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Section Tabs */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-2">
        <div className="flex space-x-1">
          {sections.map((section) => {
            const Icon = section.icon;
            const isActive = activeSection === section.id;
            return (
              <button
                key={section.id}
                onClick={() => setActiveSection(section.id)}
                className={`
                  flex items-center gap-2 px-6 py-3 font-medium text-sm transition-all rounded-lg
                  ${isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }
                `}
              >
                <Icon className="h-4 w-4" />
                <span>{section.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Common Filters */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex items-center gap-2 mb-4">
          <Filter className="h-5 w-5 text-gray-600" />
          <h2 className="text-lg font-semibold text-gray-900">Filters</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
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
        </div>
      </div>

      {/* SECTION 1: Student Growth Report */}
      {activeSection === 'growth' && growthData && (
        <div className="space-y-6">
          {/* Growth Summary Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Average BOY Score', value: `${growthData.averageBOY}%`, color: COLORS.primary },
              { label: 'Average MOY Score', value: `${growthData.averageMOY}%`, color: COLORS.info },
              { label: 'Average EOY Score', value: `${growthData.averageEOY}%`, color: COLORS.success },
              { label: 'Average Growth', value: `+${growthData.averageGrowth}`, color: COLORS.warning },
              { label: 'Growth Percentile', value: `${growthData.growthPercentile}`, color: COLORS.purple },
              { label: 'Positive Growth', value: growthData.studentsWithPositiveGrowth, color: COLORS.success },
              { label: 'Negative Growth', value: growthData.studentsWithNegativeGrowth, color: COLORS.danger },
              { label: 'Median Growth', value: `+${growthData.medianGrowth}`, color: COLORS.info }
            ].map((metric, index) => (
              <div key={index} className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="text-2xl font-bold text-gray-900 mb-1">{metric.value}</div>
                <div className="text-sm text-gray-600">{metric.label}</div>
              </div>
            ))}
          </div>

          {/* Growth Curve Visualization */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Growth Curve Visualization</h2>
            <ResponsiveContainer width="100%" height={350}>
              <LineChart data={[
                { period: 'BOY', average: growthData.averageBOY },
                { period: 'MOY', average: growthData.averageMOY },
                { period: 'EOY', average: growthData.averageEOY }
              ]}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="period" stroke="#6b7280" />
                <YAxis stroke="#6b7280" domain={[0, 100]} />
                <Tooltip />
                <Line type="monotone" dataKey="average" stroke={COLORS.primary} strokeWidth={3} dot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Grade and Subject Growth Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Grade Growth Comparison</h2>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={growthData.gradeGrowth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="grade" stroke="#6b7280" />
                  <YAxis stroke="#6b7280" />
                  <Tooltip />
                  <Bar dataKey="averageGrowth" fill={COLORS.primary} radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Subject Growth Analysis</h2>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={growthData.subjectGrowth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="subject" stroke="#6b7280" />
                  <YAxis stroke="#6b7280" />
                  <Tooltip />
                  <Bar dataKey="growth" fill={COLORS.success} radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Growth Distribution */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Growth Distribution</h2>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={Object.entries(growthData.growthDistribution).map(([category, count]) => ({
                category,
                count
              }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="category" stroke="#6b7280" />
                <YAxis stroke="#6b7280" />
                <Tooltip />
                <Bar dataKey="count" fill={COLORS.primary} radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Student Growth Table */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-900">Student Growth Table</h2>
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
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50">
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Student Name</th>
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Grade</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">BOY Score</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">MOY Score</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">EOY Score</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Total Growth</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Growth %ile</th>
                    <th className="text-center py-3 px-4 font-semibold text-gray-700">Category</th>
                  </tr>
                </thead>
                <tbody>
                  {growthData.students
                    .filter(s => s.studentName.toLowerCase().includes(searchTerm.toLowerCase()))
                    .map((student) => (
                      <tr key={student.studentId} className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="py-3 px-4 font-medium text-gray-900">{student.studentName}</td>
                        <td className="py-3 px-4 text-gray-700">{student.grade}</td>
                        <td className="py-3 px-4 text-right text-gray-900">{student.boyScore}%</td>
                        <td className="py-3 px-4 text-right text-gray-900">{student.moyScore}%</td>
                        <td className="py-3 px-4 text-right text-gray-900">{student.eoyScore}%</td>
                        <td className="py-3 px-4 text-right">
                          <span className={`font-semibold ${student.totalGrowth >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {student.totalGrowth >= 0 ? '+' : ''}{student.totalGrowth}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right text-gray-700">{student.growthPercentile}</td>
                        <td className="py-3 px-4 text-center">
                          <span className={`px-2 py-1 rounded text-xs font-medium ${
                            student.growthCategory === 'High Growth' ? 'bg-green-100 text-green-800' :
                            student.growthCategory === 'Average' ? 'bg-yellow-100 text-yellow-800' :
                            'bg-red-100 text-red-800'
                          }`}>
                            {student.growthCategory}
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* At-Risk Growth Detection */}
          <div className="bg-red-50 border-l-4 border-red-400 rounded-lg p-4">
            <h3 className="text-lg font-semibold text-red-800 mb-3 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              At-Risk Growth Detection
            </h3>
            <div className="space-y-2">
              {growthData.students
                .filter(s => s.totalGrowth < 0 || s.growthCategory === 'Low Growth')
                .slice(0, 5)
                .map((student) => (
                  <div key={student.studentId} className="bg-white rounded p-3 border border-red-200">
                    <p className="font-semibold text-red-900">{student.studentName} ({student.grade})</p>
                    <p className="text-sm text-red-700">Growth: {student.totalGrowth >= 0 ? '+' : ''}{student.totalGrowth} | Category: {student.growthCategory}</p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: Difficulty Level Analysis */}
      {activeSection === 'difficulty' && difficultyData && (
        <div className="space-y-6">
          {/* Difficulty Summary Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Easy Questions', value: difficultyData.totalQuestions.easy, color: COLORS.success },
              { label: 'Total Medium Questions', value: difficultyData.totalQuestions.medium, color: COLORS.warning },
              { label: 'Total Hard Questions', value: difficultyData.totalQuestions.hard, color: COLORS.danger },
              { label: 'Avg Easy Accuracy', value: `${difficultyData.averageAccuracy.easy}%`, color: COLORS.success },
              { label: 'Avg Medium Accuracy', value: `${difficultyData.averageAccuracy.medium}%`, color: COLORS.warning },
              { label: 'Avg Hard Accuracy', value: `${difficultyData.averageAccuracy.hard}%`, color: COLORS.danger },
              { label: 'Easy Success Rate', value: `${difficultyData.difficultySuccessRate.easy}%`, color: COLORS.success },
              { label: 'Hard Success Rate', value: `${difficultyData.difficultySuccessRate.hard}%`, color: COLORS.danger }
            ].map((metric, index) => (
              <div key={index} className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="text-2xl font-bold text-gray-900 mb-1">{metric.value}</div>
                <div className="text-sm text-gray-600">{metric.label}</div>
              </div>
            ))}
          </div>

          {/* Difficulty Performance Visualization */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Difficulty Accuracy Comparison</h2>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={difficultyData.difficultyPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="difficulty" stroke="#6b7280" />
                  <YAxis stroke="#6b7280" domain={[0, 100]} />
                  <Tooltip />
                  <Bar dataKey="accuracy" radius={[8, 8, 0, 0]}>
                    {difficultyData.difficultyPerformance.map((entry, index) => {
                      const color = entry.difficulty === 'Easy' ? COLORS.success : entry.difficulty === 'Medium' ? COLORS.warning : COLORS.danger;
                      return <Cell key={`cell-${index}`} fill={color} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Difficulty vs Response Time</h2>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={difficultyData.difficultyPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="difficulty" stroke="#6b7280" />
                  <YAxis stroke="#6b7280" />
                  <Tooltip />
                  <Bar dataKey="responseTime" fill={COLORS.info} radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Difficulty Balance Analysis */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Difficulty Balance Analysis</h2>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={Object.entries(difficultyData.difficultyBalance).map(([level, value]) => ({
                    name: level,
                    value
                  }))}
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
                  <Cell fill={COLORS.danger} />
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Difficulty Performance Table */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Difficulty Performance Table</h2>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50">
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Difficulty Level</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Questions</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Avg Accuracy</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Response Time</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Attempt Rate</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Success Ratio</th>
                  </tr>
                </thead>
                <tbody>
                  {difficultyData.difficultyPerformance.map((entry, index) => (
                    <tr key={index} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="py-3 px-4 font-medium text-gray-900">{entry.difficulty}</td>
                      <td className="py-3 px-4 text-right text-gray-900">{entry.questions}</td>
                      <td className="py-3 px-4 text-right">
                        <span className={`font-semibold ${
                          entry.accuracy >= 70 ? 'text-green-600' : entry.accuracy >= 50 ? 'text-yellow-600' : 'text-red-600'
                        }`}>
                          {entry.accuracy}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right text-gray-700">{entry.responseTime}s</td>
                      <td className="py-3 px-4 text-right text-gray-700">{entry.attemptRate}%</td>
                      <td className="py-3 px-4 text-right text-gray-700">{entry.successRatio}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: DOK Level Analysis */}
      {activeSection === 'dok' && dokData && (
        <div className="space-y-6">
          {/* DOK Summary Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'DOK 1 Questions', value: dokData.totalQuestions.dok1, color: COLORS.success },
              { label: 'DOK 2 Questions', value: dokData.totalQuestions.dok2, color: COLORS.primary },
              { label: 'DOK 3 Questions', value: dokData.totalQuestions.dok3, color: COLORS.warning },
              { label: 'DOK 4 Questions', value: dokData.totalQuestions.dok4, color: COLORS.danger },
              { label: 'DOK 1 Accuracy', value: `${dokData.averageAccuracy.dok1}%`, color: COLORS.success },
              { label: 'DOK 2 Accuracy', value: `${dokData.averageAccuracy.dok2}%`, color: COLORS.primary },
              { label: 'DOK 3 Accuracy', value: `${dokData.averageAccuracy.dok3}%`, color: COLORS.warning },
              { label: 'DOK 4 Accuracy', value: `${dokData.averageAccuracy.dok4}%`, color: COLORS.danger }
            ].map((metric, index) => (
              <div key={index} className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="text-2xl font-bold text-gray-900 mb-1">{metric.value}</div>
                <div className="text-sm text-gray-600">{metric.label}</div>
              </div>
            ))}
          </div>

          {/* Cognitive Complexity Visualization */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">DOK Performance Comparison</h2>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={dokData.dokPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="dokLevel" stroke="#6b7280" />
                  <YAxis stroke="#6b7280" domain={[0, 100]} />
                  <Tooltip />
                  <Bar dataKey="accuracy" radius={[8, 8, 0, 0]}>
                    {dokData.dokPerformance.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={DOK_COLORS[entry.dokLevel as keyof typeof DOK_COLORS] || COLORS.primary} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Cognitive Complexity Distribution</h2>
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={Object.entries(dokData.cognitiveBalance).map(([level, value]) => ({
                      name: level,
                      value
                    }))}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                    outerRadius={100}
                    fill="#8884d8"
                    dataKey="value"
                  >
                    <Cell fill={DOK_COLORS['DOK 1']} />
                    <Cell fill={DOK_COLORS['DOK 2']} />
                    <Cell fill={DOK_COLORS['DOK 3']} />
                    <Cell fill={DOK_COLORS['DOK 4']} />
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* DOK Performance Table */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">DOK Performance Table</h2>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50">
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">DOK Level</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Questions</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Accuracy</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Response Time</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Attempt Rate</th>
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Difficulty Alignment</th>
                  </tr>
                </thead>
                <tbody>
                  {dokData.dokPerformance.map((entry, index) => (
                    <tr key={index} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="py-3 px-4 font-medium text-gray-900">{entry.dokLevel}</td>
                      <td className="py-3 px-4 text-right text-gray-900">{entry.questions}</td>
                      <td className="py-3 px-4 text-right">
                        <span className={`font-semibold ${
                          entry.accuracy >= 70 ? 'text-green-600' : entry.accuracy >= 50 ? 'text-yellow-600' : 'text-red-600'
                        }`}>
                          {entry.accuracy}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right text-gray-700">{entry.responseTime}s</td>
                      <td className="py-3 px-4 text-right text-gray-700">{entry.attemptRate}%</td>
                      <td className="py-3 px-4 text-gray-700">{entry.difficultyAlignment}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: Lexile Distribution */}
      {activeSection === 'lexile' && lexileData && (
        <div className="space-y-6">
          {/* Lexile Summary Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { label: 'Average Lexile Score', value: lexileData.averageLexile, color: COLORS.primary },
              { label: 'Median Lexile Score', value: lexileData.medianLexile, color: COLORS.info },
              { label: 'Highest Lexile', value: lexileData.highestLexile, color: COLORS.success },
              { label: 'Lowest Lexile', value: lexileData.lowestLexile, color: COLORS.danger },
              { label: 'Below Grade Level', value: lexileData.studentsBelowGradeLevel, color: COLORS.danger },
              { label: 'Above Grade Level', value: lexileData.studentsAboveGradeLevel, color: COLORS.success }
            ].map((metric, index) => (
              <div key={index} className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="text-2xl font-bold text-gray-900 mb-1">{metric.value}</div>
                <div className="text-sm text-gray-600">{metric.label}</div>
              </div>
            ))}
          </div>

          {/* Lexile Distribution Visualization */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Lexile Distribution Histogram</h2>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={lexileData.lexileDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="range" stroke="#6b7280" />
                  <YAxis stroke="#6b7280" />
                  <Tooltip />
                  <Bar dataKey="students" fill={COLORS.primary} radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Grade-Level Reading Comparison</h2>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={lexileData.gradeLexileComparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="grade" stroke="#6b7280" />
                  <YAxis stroke="#6b7280" />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="averageLexile" fill={COLORS.primary} radius={[8, 8, 0, 0]} name="Average Lexile" />
                  <Bar dataKey="benchmark" fill={COLORS.info} radius={[8, 8, 0, 0]} name="Grade Benchmark" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Lexile Distribution Table */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Lexile Distribution Table</h2>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50">
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Lexile Range</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Number of Students</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Percentage</th>
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Grade Level Benchmark</th>
                  </tr>
                </thead>
                <tbody>
                  {lexileData.lexileDistribution.map((entry, index) => {
                    const total = lexileData.lexileDistribution.reduce((sum, e) => sum + e.students, 0);
                    const percentage = total > 0 ? Math.round((entry.students / total) * 100) : 0;
                    return (
                      <tr key={index} className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="py-3 px-4 font-medium text-gray-900">{entry.range}</td>
                        <td className="py-3 px-4 text-right text-gray-900">{entry.students}</td>
                        <td className="py-3 px-4 text-right text-gray-700">{percentage}%</td>
                        <td className="py-3 px-4 text-gray-700">
                          {entry.range === '0-200' ? 'Below Grade 1' :
                           entry.range === '200-400' ? 'Grade 1-2' :
                           entry.range === '400-600' ? 'Grade 3-4' :
                           entry.range === '600-800' ? 'Grade 5-6' :
                           entry.range === '800-1000' ? 'Grade 7-8' : 'Grade 9+'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 5: Competency Heatmap */}
      {activeSection === 'competency' && competencyData && (
        <div className="space-y-6">
          {/* Competency Summary Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Competencies', value: competencyData.totalCompetencies, color: COLORS.primary },
              { label: 'Average Mastery', value: `${competencyData.averageMastery}%`, color: COLORS.info },
              { label: 'Highest Mastery', value: `${competencyData.highestMastery.competency} (${competencyData.highestMastery.mastery}%)`, color: COLORS.success },
              { label: 'Lowest Mastery', value: `${competencyData.lowestMastery.competency} (${competencyData.lowestMastery.mastery}%)`, color: COLORS.danger }
            ].map((metric, index) => (
              <div key={index} className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="text-2xl font-bold text-gray-900 mb-1 break-words">{metric.value}</div>
                <div className="text-sm text-gray-600">{metric.label}</div>
              </div>
            ))}
          </div>

          {/* Competency Heatmap Visualization */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Competency Mastery Heatmap</h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="border border-gray-300 px-4 py-2 bg-gray-50 text-left font-semibold text-gray-700">Competency</th>
                    {competencyData.gradeNames.map(grade => (
                      <th key={grade} className="border border-gray-300 px-4 py-2 bg-gray-50 text-center font-semibold text-gray-700">
                        {grade}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {competencyData.competencies.map((competency) => (
                    <tr key={competency}>
                      <td className="border border-gray-300 px-4 py-2 font-medium text-gray-700">{competency}</td>
                      {competencyData.gradeNames.map(grade => {
                        const mastery = competencyData.heatmap[competency][grade];
                        const color = mastery >= 70 ? COLORS.success : mastery >= 50 ? COLORS.warning : COLORS.danger;
                        const intensity = mastery / 100;
                        
                        return (
                          <td
                            key={grade}
                            className="border border-gray-300 px-4 py-2 text-center font-semibold cursor-pointer"
                            style={{
                              backgroundColor: `${color}${Math.round(intensity * 200 + 55).toString(16).padStart(2, '0')}`,
                              color: intensity > 0.5 ? '#fff' : '#000'
                            }}
                            title={`${mastery}% mastery`}
                          >
                            {mastery}%
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex items-center gap-4 text-sm text-gray-600">
              <span>Legend:</span>
              <span className="flex items-center gap-1">
                <span className="w-4 h-4 rounded" style={{ backgroundColor: '#10B981' }}></span>
                Strong (≥70%)
              </span>
              <span className="flex items-center gap-1">
                <span className="w-4 h-4 rounded" style={{ backgroundColor: COLORS.warning }}></span>
                Moderate (50-69%)
              </span>
              <span className="flex items-center gap-1">
                <span className="w-4 h-4 rounded" style={{ backgroundColor: COLORS.danger }}></span>
                Weak (&lt;50%)
              </span>
            </div>
          </div>

          {/* Competency Performance Table */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Competency Performance Table</h2>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50">
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Competency</th>
                    <th className="text-left py-3 px-4 font-semibold text-gray-700">Grade</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Mastery %</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Students Strong</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Students Developing</th>
                    <th className="text-right py-3 px-4 font-semibold text-gray-700">Students Struggling</th>
                  </tr>
                </thead>
                <tbody>
                  {competencyData.tableData.map((entry, index) => (
                    <tr key={index} className="border-b border-gray-100 hover:bg-gray-50">
                      <td className="py-3 px-4 font-medium text-gray-900">{entry.competency}</td>
                      <td className="py-3 px-4 text-gray-700">{entry.grade}</td>
                      <td className="py-3 px-4 text-right">
                        <span className={`font-semibold ${
                          entry.mastery >= 70 ? 'text-green-600' : entry.mastery >= 50 ? 'text-yellow-600' : 'text-red-600'
                        }`}>
                          {entry.mastery}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right text-gray-900">{entry.studentsStrong}</td>
                      <td className="py-3 px-4 text-right text-gray-900">{entry.studentsDeveloping}</td>
                      <td className="py-3 px-4 text-right text-gray-900">{entry.studentsStruggling}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Insights Panel (Common for all sections) */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <Lightbulb className="h-5 w-5 text-yellow-500" />
          Automated Insights
        </h2>
        <div className="space-y-3">
          {activeSection === 'growth' && growthData && (
            <>
              <div className="bg-blue-50 border-l-4 border-blue-400 rounded p-3">
                <p className="text-sm text-gray-700">
                  <strong>Highest Growth Grade:</strong> {growthData.gradeGrowth.reduce((max, g) => g.averageGrowth > max.averageGrowth ? g : max).grade} 
                  with +{growthData.gradeGrowth.reduce((max, g) => g.averageGrowth > max.averageGrowth ? g : max).averageGrowth} average growth.
                </p>
              </div>
              <div className="bg-red-50 border-l-4 border-red-400 rounded p-3">
                <p className="text-sm text-gray-700">
                  <strong>Students Needing Intervention:</strong> {growthData.students.filter(s => s.totalGrowth < 0).length} students 
                  show negative growth and require academic support.
                </p>
              </div>
            </>
          )}
          {activeSection === 'difficulty' && difficultyData && (
            <>
              <div className="bg-yellow-50 border-l-4 border-yellow-400 rounded p-3">
                <p className="text-sm text-gray-700">
                  <strong>Difficulty Balance:</strong> Assessment difficulty distribution is {difficultyData.difficultyBalance.medium > 40 ? 'well-balanced' : 'needs adjustment'}.
                </p>
              </div>
              <div className="bg-red-50 border-l-4 border-red-400 rounded p-3">
                <p className="text-sm text-gray-700">
                  <strong>Low Accuracy:</strong> Hard questions show only {difficultyData.averageAccuracy.hard}% accuracy, 
                  indicating they may be too challenging for current student level.
                </p>
              </div>
            </>
          )}
          {activeSection === 'dok' && dokData && (
            <>
              <div className="bg-red-50 border-l-4 border-red-400 rounded p-3">
                <p className="text-sm text-gray-700">
                  <strong>DOK Level Struggles:</strong> Students show lowest performance on DOK 4 questions ({dokData.averageAccuracy.dok4}% accuracy), 
                  indicating need for higher-order thinking skill development.
                </p>
              </div>
              <div className="bg-blue-50 border-l-4 border-blue-400 rounded p-3">
                <p className="text-sm text-gray-700">
                  <strong>Cognitive Balance:</strong> Assessment includes {dokData.cognitiveBalance.dok4}% DOK 4 questions, 
                  {dokData.cognitiveBalance.dok4 < 15 ? ' which may need to be increased for better cognitive complexity.' : ' providing good cognitive challenge.'}
                </p>
              </div>
            </>
          )}
          {activeSection === 'lexile' && lexileData && (
            <>
              <div className="bg-red-50 border-l-4 border-red-400 rounded p-3">
                <p className="text-sm text-gray-700">
                  <strong>Reading Intervention Needed:</strong> {lexileData.studentsBelowGradeLevel} students are below grade-level reading ability 
                  and require targeted reading support.
                </p>
              </div>
              <div className="bg-green-50 border-l-4 border-green-400 rounded p-3">
                <p className="text-sm text-gray-700">
                  <strong>Advanced Readers:</strong> {lexileData.studentsAboveGradeLevel} students are reading above grade level 
                  and may benefit from advanced reading materials.
                </p>
              </div>
            </>
          )}
          {activeSection === 'competency' && competencyData && (
            <>
              <div className="bg-red-50 border-l-4 border-red-400 rounded p-3">
                <p className="text-sm text-gray-700">
                  <strong>Weakest Competency:</strong> {competencyData.lowestMastery.competency} shows the lowest mastery 
                  ({competencyData.lowestMastery.mastery}%) and requires immediate intervention.
                </p>
              </div>
              <div className="bg-yellow-50 border-l-4 border-yellow-400 rounded p-3">
                <p className="text-sm text-gray-700">
                  <strong>Competency Gaps:</strong> Several competencies show mastery below 60% across multiple grades, 
                  indicating systemic skill gaps that need curriculum review.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdvancedAnalyticsReport;
