import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Subject, Question, AdminStats, School, Grade, Competency } from '../types';
import { subjectsAPI, adminAPI, schoolsAPI, gradesAPI, studentsAPI } from '../services/api';
import QuestionForm from '../components/QuestionForm';
import QuestionList from '../components/QuestionList';
import SubjectForm from '../components/SubjectForm';
import SubjectList from '../components/SubjectList';
import SchoolList from '../components/SchoolList';
import GradeList from '../components/GradeList';
import StudentList from '../components/StudentList';
import AdminStatsCard from '../components/AdminStatsCard';
import GrowthOverTimeChart from '../components/GrowthOverTimeChart';
import Navigation from '../components/Navigation';
import AssessmentConfigList from '../components/AssessmentConfigList';
import CompetencyList from '../components/CompetencyList';
import SubjectPerformanceDashboard from '../components/SubjectPerformanceDashboard';
import CompetencyMasteryDashboard from '../components/CompetencyMasteryDashboard';
import CompetencyForm from '../components/CompetencyForm';
import CompetencyAnalytics from '../components/CompetencyAnalytics';
import AdminReportsHub from '../components/AdminReportsHub';
import CSVImportModal from '../components/CSVImportModal';
import QuestionCSVImportModal from '../components/QuestionCSVImportModal';
import SSOSettings from '../components/SSOSettings';
import SaudiArabiaMap from '../components/SaudiArabiaMap';
import TopPerformingSchools from '../components/TopPerformingSchools';
import SchoolComparison from '../components/SchoolComparison';
import SubjectWiseQuestionReport from '../components/SubjectWiseQuestionReport';
import StudentDistributionByGrade from '../components/StudentDistributionByGrade';
import GradeWisePerformanceChart from '../components/GradeWisePerformanceChart';
import AssessmentCompletionByGrade from '../components/AssessmentCompletionByGrade';
import CompletionRateBySchoolType from '../components/CompletionRateBySchoolType';
import DistributionCharts from '../components/DistributionCharts';
import GradeWisePerformance from '../components/GradeWisePerformance';
import MonthlyTrends from '../components/MonthlyTrends';
import GradeDistribution from '../components/GradeDistribution';
import SubjectDistributionCard from '../components/SubjectDistributionCard';
import TeacherConfigPanel from '../components/TeacherConfigPanel';
import SchoolAdminConfigPanel from '../components/SchoolAdminConfigPanel';
import RegionalAdminConfigPanel from '../components/RegionalAdminConfigPanel';
import SuperintendentAdminConfigPanel from '../components/SuperintendentAdminConfigPanel';
import { Plus, BookOpen, Users, FileQuestion, BarChart3, TrendingUp, User, Settings, Building, GraduationCap, Clock, Target, Brain, Upload, Database, Activity, Zap, Key, FileText, ChevronDown, ChevronRight, AlertTriangle, ArrowDownRight, CheckCircle, Menu, ArrowLeft } from 'lucide-react';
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
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell
} from 'recharts';

const AdminDashboard: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [allQuestions, setAllQuestions] = useState<Question[]>([]); // Store all questions when filters are active
  const [showQuestionForm, setShowQuestionForm] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  
  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<number | null>(null);
  
  // Growth chart states
  // Get activeTab from URL params, location state, or default to 'dashboard'
  const getInitialTab = (): 'dashboard' | 'config' | 'reports' | 'students' | 'questions' | 'growth' | 'subjects' | 'schools' | 'grades' | 'teachers' | 'school-admins' | 'regional-admins' | 'superintendent-admins' | 'configs' | 'competencies' | 'performance' | 'competency-analytics' | 'sso' => {
    const tabFromUrl = searchParams.get('tab');
    const tabFromState = (location.state as any)?.activeTab;
    const validTabs = ['dashboard', 'config', 'reports', 'students', 'questions', 'growth', 'subjects', 'schools', 'grades', 'teachers', 'school-admins', 'regional-admins', 'superintendent-admins', 'configs', 'competencies', 'performance', 'competency-analytics', 'sso'];
    if (tabFromUrl && validTabs.includes(tabFromUrl)) {
      return tabFromUrl as any;
    }
    if (tabFromState && validTabs.includes(tabFromState)) {
      return tabFromState as any;
    }
    return 'dashboard';
  };
  
  const [activeTab, setActiveTab] = useState<'dashboard' | 'config' | 'reports' | 'students' | 'questions' | 'growth' | 'subjects' | 'schools' | 'grades' | 'teachers' | 'school-admins' | 'regional-admins' | 'superintendent-admins' | 'configs' | 'competencies' | 'performance' | 'competency-analytics' | 'sso'>(
    getInitialTab()
  );

  // Sidebar: user can toggle collapse/expand
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const sidebarCollapsed = !sidebarOpen;
  
  // Update URL when activeTab changes (but not on initial mount to avoid conflicts)
  useEffect(() => {
    const currentTab = searchParams.get('tab');
    if (currentTab !== activeTab) {
      setSearchParams({ tab: activeTab }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);
  const [, setStudents] = useState<Array<{id: number, username: string, firstName?: string, lastName?: string}>>([]);
  const [selectedStudent, setSelectedStudent] = useState<number | null>(null);
  const [growthData, setGrowthData] = useState<any>(null);
  const [growthLoading, setGrowthLoading] = useState(false);
  const [growthSubTab, setGrowthSubTab] = useState<'growth' | 'competency' | 'performance'>('performance');
  const [competencyScores, setCompetencyScores] = useState<any[]>([]);
  const [competencyGrowthData, setCompetencyGrowthData] = useState<any[]>([]);
  const [competencyLoading, setCompetencyLoading] = useState(false);

  // Question update success popup state
  const [questionUpdateChanges, setQuestionUpdateChanges] = useState<Array<{ label: string; before: string; after: string }>>([]);
  const [showQuestionUpdatePopup, setShowQuestionUpdatePopup] = useState(false);

  // Cascading filter states for growth analysis
  const [schools, setSchools] = useState<School[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [filteredStudents, setFilteredStudents] = useState<Array<{id: number, username: string, firstName?: string, lastName?: string, schoolName?: string, gradeName?: string}>>([]);
  const [selectedSchool, setSelectedSchool] = useState<number | null>(null);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);

  // Subjects management states
  const [showSubjectForm, setShowSubjectForm] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);

  // Schools management states - kept for potential future use
  // const [showSchoolForm, setShowSchoolForm] = useState(false);
  // const [editingSchool, setEditingSchool] = useState<School | null>(null);
  // const [schoolsLoading, setSchoolsLoading] = useState(false);

  // Grades management states - kept for potential future use
  // const [showGradeForm, setShowGradeForm] = useState(false);
  // const [editingGrade, setEditingGrade] = useState<Grade | null>(null);
  // const [gradesLoading, setGradesLoading] = useState(false);

  // Competencies management states
  const [showCompetencyForm, setShowCompetencyForm] = useState(false);
  const [editingCompetency, setEditingCompetency] = useState<Competency | null>(null);
  const [competencyRefreshTrigger, setCompetencyRefreshTrigger] = useState(0);

  // CSV Import states
  const [showCSVImportModal, setShowCSVImportModal] = useState(false);
  const [showQuestionCSVImportModal, setShowQuestionCSVImportModal] = useState(false);
  const [studentRefreshTrigger, setStudentRefreshTrigger] = useState(0);

  // Config dropdown state
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  // User Management dropdown state
  const [isUserManagementOpen, setIsUserManagementOpen] = useState(false);
  // Reports dropdown state
  const [isReportsOpen, setIsReportsOpen] = useState(false);

  // Auto-expand config dropdown if one of its children is active
  useEffect(() => {
    if (['schools', 'grades', 'subjects', 'competencies'].includes(activeTab)) {
      setIsConfigOpen(true);
    }
  }, [activeTab]);

  // Auto-expand User Management dropdown if one of its children is active
  useEffect(() => {
    if (['students', 'teachers', 'school-admins', 'regional-admins', 'superintendent-admins'].includes(activeTab)) {
      setIsUserManagementOpen(true);
    }
  }, [activeTab]);

  // Auto-expand reports dropdown if one of its children is active
  useEffect(() => {
    if (['growth', 'performance', 'competency-analytics'].includes(activeTab)) {
      setIsReportsOpen(true);
    }
  }, [activeTab]);

  useEffect(() => {
    loadInitialData();
  }, []);

  // Load fonts - must be before any early returns
  useEffect(() => {
    const link = document.createElement('link');
    link.href = 'https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,300&family=DM+Serif+Display:ital@0;1&display=swap';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
    return () => {
      if (document.head.contains(link)) {
        document.head.removeChild(link);
      }
    };
  }, []);

  // Update active tab when location state changes (for programmatic navigation)
  useEffect(() => {
    if ((location.state as any)?.activeTab) {
      const newTab = (location.state as any).activeTab;
      const validTabs = ['dashboard', 'config', 'reports', 'students', 'questions', 'growth', 'subjects', 'schools', 'grades', 'teachers', 'school-admins', 'regional-admins', 'superintendent-admins', 'configs', 'competencies', 'performance', 'competency-analytics', 'sso'];
      if (validTabs.includes(newTab)) {
        setActiveTab(newTab);
      }
    }
  }, [location.state]);
  
  // Ensure URL is set on initial mount if not present
  useEffect(() => {
    const tabFromUrl = searchParams.get('tab');
    if (!tabFromUrl) {
      // If no tab in URL, set it to current activeTab
      setSearchParams({ tab: activeTab }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedSubject) {
      setSelectedGradeFilter(null); // Reset grade filter when subject changes
      loadQuestions(selectedSubject.id, 1);
    }
  }, [selectedSubject]);



  // Load growth data when student and subject are selected
  useEffect(() => {
    if (activeTab === 'growth' && selectedStudent && selectedSubject) {
      setGrowthLoading(true);
      setGrowthData(null);
      adminAPI.getStudentGrowth(selectedStudent, selectedSubject.id)
        .then(data => {
          setGrowthData(data);
          setGrowthLoading(false);
        })
        .catch(error => {
          console.error('Error fetching growth data:', error);
          setGrowthLoading(false);
        });
    }
  }, [activeTab, selectedStudent, selectedSubject]);

  // Load competency data when student and subject are selected
  useEffect(() => {
    if (activeTab === 'growth' && selectedStudent && selectedSubject && growthSubTab === 'competency') {
      setCompetencyLoading(true);
      
      // Import the API function
      import('../services/api').then(({ competenciesAPI }) => {
        const promises = [];
        
        // Get latest competency scores for the student
        promises.push(
          competenciesAPI.getStudentCompetencyScores(selectedStudent)
            .then(data => setCompetencyScores(data))
            .catch(error => {
              console.error('Error fetching competency scores:', error);
              setCompetencyScores([]);
            })
        );
        
        // Get competency growth data
        promises.push(
          competenciesAPI.getStudentCompetencyGrowth(selectedStudent, selectedSubject.id)
            .then(data => setCompetencyGrowthData(data))
            .catch(error => {
              console.error('Error fetching competency growth:', error);
              setCompetencyGrowthData([]);
            })
        );
        
        Promise.all(promises).finally(() => {
          setCompetencyLoading(false);
        });
      });
    }
  }, [activeTab, selectedStudent, selectedSubject, growthSubTab]);

  // Cascading filter logic
  useEffect(() => {
    if (selectedSchool && selectedGrade) {
      // Load students for selected school and grade
      studentsAPI.getBySchoolAndGrade(selectedSchool, selectedGrade)
        .then(data => {
          setFilteredStudents(data);
          setSelectedStudent(null); // Reset student selection
        })
        .catch(error => {
          console.error('Error fetching students by school and grade:', error);
          setFilteredStudents([]);
        });
    } else {
      setFilteredStudents([]);
      setSelectedStudent(null);
    }
  }, [selectedSchool, selectedGrade]);

  // Reset filters when school changes
  useEffect(() => {
    if (selectedSchool === null) {
      setSelectedGrade(null);
      setSelectedStudent(null);
      setFilteredStudents([]);
    }
  }, [selectedSchool]);

  const loadInitialData = async () => {
    try {
      const [subjectsData, statsData, studentsData, schoolsData, gradesData] = await Promise.all([
        subjectsAPI.getAll(),
        adminAPI.getStats(),
        adminAPI.getStudents(),
        schoolsAPI.getAll(1, 1000), // Load all schools for the map (use high limit)
        gradesAPI.getActive()
      ]);
      setSubjects(subjectsData);
      setStats(statsData);
      setStudents(studentsData);
      // schoolsAPI.getAll() returns { schools: [...], pagination: {...} }
      setSchools(schoolsData.schools || (Array.isArray(schoolsData) ? schoolsData : []));
      setGrades(gradesData);
      if (subjectsData.length > 0) {
        setSelectedSubject(subjectsData[0]);
      }
    } catch (error) {
      console.error('Failed to load initial data:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadQuestions = async (subjectId: number, page: number = 1) => {
    return loadQuestionsWithGrade(subjectId, page, selectedGradeFilter);
  };

  const handlePageChange = (page: number) => {
    if (selectedSubject) {
      loadQuestions(selectedSubject.id, page);
    }
  };

  const handleGradeChange = (gradeId: number | null) => {
    setSelectedGradeFilter(gradeId);
    if (selectedSubject) {
      // Pass the gradeId directly instead of relying on state
      loadQuestionsWithGrade(selectedSubject.id, 1, gradeId);
    }
  };

  const loadQuestionsWithGrade = async (subjectId: number, page: number = 1, gradeId: number | null = null) => {
    try {
      const response = await adminAPI.getQuestions(subjectId, page, 20, gradeId);
      
      // If current page is empty and we're not on page 1, go to page 1
      if (response.questions.length === 0 && page > 1) {
        return loadQuestionsWithGrade(subjectId, 1, gradeId);
      }
      
      setQuestions(response.questions);
      setCurrentPage(response.pagination.currentPage);
      setTotalPages(response.pagination.totalPages);
      setTotalQuestions(response.pagination.totalQuestions || 0);
    } catch (error) {
      console.error('Failed to load questions:', error);
    }
  };

  const handleQuestionCreated = async () => {
    setShowQuestionForm(false);
    if (selectedSubject) {
      // Load questions for current page to maintain pagination state
      await loadQuestionsWithGrade(selectedSubject.id, currentPage, selectedGradeFilter);
    }
    // Also refresh initial data to update stats
    loadInitialData();
  };

  // Helper function to strip HTML tags and decode entities
  const stripHtmlTags = (html: string | null | undefined): string => {
    if (!html || typeof html !== 'string') return '—';
    // Create a temporary div element to parse HTML
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    // Get text content and clean up whitespace
    return tmp.textContent || tmp.innerText || html.replace(/<[^>]*>/g, '').trim() || '—';
  };

  // Helper function to format value for display (strip HTML for text fields)
  const formatValueForDisplay = (value: any, key: string): string => {
    if (value === undefined || value === null || value === '') return '—';
    
    // Fields that may contain HTML
    const htmlFields = ['questionText', 'feedbackCorrect', 'feedbackIncorrect', 'contentFocus'];
    
    if (htmlFields.includes(key) && typeof value === 'string') {
      return stripHtmlTags(value);
    }
    
    return String(value);
  };

  const handleQuestionUpdated = async (updatedQuestion?: Question) => {
    if (updatedQuestion && editingQuestion) {
      const before = editingQuestion;
      const after = updatedQuestion;

      // Fields to compare for change summary (only simple scalar fields)
      const fields: Array<{ key: keyof Question; label: string }> = [
        { key: 'questionText', label: 'Question Text' },
        { key: 'questionType', label: 'Question Type' },
        { key: 'gradeId', label: 'Grade' },
        { key: 'difficultyLevel', label: 'Growth Metric Score' },
        { key: 'dokLevel', label: 'DOK Level' },
        { key: 'standard', label: 'Standard' },
        { key: 'standardFocus', label: 'Standard Focus' },
        { key: 'contentFocus', label: 'Content Focus' },
        { key: 'feedbackCorrect', label: 'Feedback (Correct)' },
        { key: 'feedbackIncorrect', label: 'Feedback (Incorrect)' },
        { key: 'status', label: 'Status' },
        { key: 'lexile', label: 'Lexile' },
        { key: 'expectedTimeSec', label: 'Expected Time (sec)' },
      ];

      const changes: Array<{ label: string; before: string; after: string }> = [];

      fields.forEach(({ key, label }) => {
        const beforeVal = (before as any)[key];
        const afterVal = (after as any)[key];
        if (beforeVal !== afterVal) {
          changes.push({
            label,
            before: formatValueForDisplay(beforeVal, key as string),
            after: formatValueForDisplay(afterVal, key as string),
          });
        }
      });

      if (changes.length > 0) {
        setQuestionUpdateChanges(changes);
        setShowQuestionUpdatePopup(true);
      }

      // Optimistically update the question in the current list so UI reflects changes immediately
      setQuestions(prev =>
        prev.map(q => (q.id === after.id ? after : q))
      );
    } else if (selectedSubject) {
      // Fallback: reload from server if we didn't get the updated payload
      await loadQuestionsWithGrade(selectedSubject.id, currentPage, selectedGradeFilter);
    }

    setEditingQuestion(null);
    setShowQuestionForm(false);
    // Refresh stats in the background
    loadInitialData();
  };

  const handleQuestionDeleted = async () => {
    if (selectedSubject) {
      // Load questions for the current page, but if current page becomes empty, go to page 1
      await loadQuestionsWithGrade(selectedSubject.id, currentPage, selectedGradeFilter);
    }
    // Also refresh initial data to update stats
    loadInitialData();
  };

  // Subjects management functions
  const handleSubjectCreated = (newSubject: Subject) => {
    setSubjects(prev => [...prev, newSubject]);
    setShowSubjectForm(false);
    setEditingSubject(null);
    loadInitialData(); // Refresh stats
  };

  const handleSubjectUpdated = (updatedSubject: Subject) => {
    setSubjects(prev => prev.map(s => s.id === updatedSubject.id ? updatedSubject : s));
    setShowSubjectForm(false);
    setEditingSubject(null);
    loadInitialData(); // Refresh stats
  };

  const handleSubjectDeleted = async (subjectId: number) => {
    try {
      await subjectsAPI.delete(subjectId);
      setSubjects(prev => prev.filter(s => s.id !== subjectId));
      
      // If the deleted subject was selected, select the first available subject
      if (selectedSubject?.id === subjectId) {
        const remainingSubjects = subjects.filter(s => s.id !== subjectId);
        if (remainingSubjects.length > 0) {
          setSelectedSubject(remainingSubjects[0]);
        } else {
          setSelectedSubject(null);
        }
      }
      
      loadInitialData(); // Refresh stats
    } catch (error) {
      console.error('Failed to delete subject:', error);
    }
  };

  const handleEditSubject = (subject: Subject) => {
    setEditingSubject(subject);
    setShowSubjectForm(true);
  };

  const handleAddSubject = () => {
    setEditingSubject(null);
    setShowSubjectForm(true);
  };

  const handleEditQuestion = async (question: Question) => {
    try {
      const freshQuestion = await adminAPI.getQuestion(question.id);
      setEditingQuestion(freshQuestion);
      setShowQuestionForm(true);
    } catch (error) {
      console.error('Failed to fetch question for editing:', error);
      setEditingQuestion(question);
      setShowQuestionForm(true);
    }
  };

  const handleCancelEdit = () => {
    setEditingQuestion(null);
    setShowQuestionForm(false);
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
  

  return (
    <>
      <style>{`
        :root {
          --bg: #f5f4f0;
          --surface: #ffffff;
          --surface-2: #f9f8f5;
          --border: #e8e5de;
          --text-primary: #1a1814;
          --text-secondary: #6b6459;
          --text-muted: #9e9589;
          --accent: #1e3a5f;
          --accent-light: #e8eef5;
          --green: #2d6a4f;
          --green-light: #e8f4ee;
          --amber: #b45309;
          --amber-light: #fef3cd;
          --rose: #9f1239;
          --rose-light: #fde8ec;
          --teal: #0f766e;
          --teal-light: #e6f4f3;
          --gold: #c9a227;
          --shadow-sm: 0 1px 3px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.06);
          --shadow: 0 4px 16px rgba(0,0,0,0.06), 0 1px 4px rgba(0,0,0,0.04);
          --shadow-lg: 0 12px 40px rgba(0,0,0,0.08), 0 4px 12px rgba(0,0,0,0.05);
          --radius: 14px;
          --radius-sm: 8px;
        }
        * { font-family: 'DM Sans', sans-serif; }
        .font-serif { font-family: 'DM Serif Display', serif; }
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    <div className="h-screen flex flex-col overflow-hidden" style={{ background: 'var(--bg)', fontFamily: "'DM Sans', sans-serif" }}>
      <Navigation />
      <div className="flex-1 flex overflow-hidden">
        {/* Sidebar: White Design */}
        <aside 
          className={`flex flex-col transition-all duration-300 overflow-y-auto hide-scrollbar z-40 bg-white border-r`}
          style={{ 
            width: sidebarCollapsed ? '90px' : '280px',
            height: '100%',
            borderColor: '#e5e7eb',
            fontFamily: "'DM Sans', sans-serif"
          }}
        >
          <div className="px-5 pt-6 pb-5 border-b mt-10" style={{ borderColor: '#e5e7eb' }}>
            <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between'} mb-3`}>
              {!sidebarCollapsed && (
                <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-gray-100">
                  <BarChart3 className="h-5 w-5 text-gray-700" />
                </div>
              )}
              {sidebarCollapsed && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(!sidebarOpen)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center bg-gray-100 hover:bg-gray-200 transition-colors"
                  title="Expand sidebar"
                >
                  <Menu className="h-5 w-5 text-gray-700" />
                </button>
              )}
              {!sidebarCollapsed && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(!sidebarOpen)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-gray-100 transition-colors"
                  title="Collapse sidebar"
                >
                  <ArrowLeft className="h-4 w-4 text-gray-600" />
                </button>
              )}
            </div>
            {!sidebarCollapsed && (
              <>
                <div className="font-serif text-gray-900 text-[18px] leading-tight mb-1">Admin Dashboard</div>
                <div className="text-[13px] text-gray-500 uppercase tracking-wider mt-1">System Portal</div>
              </>
            )}
          </div>
          <nav className="flex-1 overflow-y-auto hide-scrollbar px-3 py-4">
            <div className="mb-6">
              {!sidebarCollapsed && <div className="text-[12px] text-gray-500 uppercase tracking-widest px-2 mb-2">Overview</div>}
              <button
                onClick={() => setActiveTab('dashboard')}
                className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-start gap-2.5'} px-2.5 py-2 rounded-lg text-[15px] transition-all mb-0.5 ${
                  activeTab === 'dashboard'
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                <BarChart3 className="h-4 w-4 flex-shrink-0" />
                {!sidebarCollapsed && <span>Dashboard</span>}
              </button>

            </div>
            <div className="mb-6">
              {!sidebarCollapsed && <div className="text-[12px] text-gray-500 uppercase tracking-widest px-2 mb-2">Configuration</div>}
              <button
                onClick={() => sidebarCollapsed ? setActiveTab('schools') : setIsConfigOpen(!isConfigOpen)}
                className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between gap-2.5'} px-2.5 py-2 rounded-lg text-[15px] transition-all mb-0.5 ${
                  ['schools', 'grades', 'subjects', 'competencies'].includes(activeTab)
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Settings className="h-4 w-4 flex-shrink-0" />
                  {!sidebarCollapsed && <span>Config</span>}
                </div>
                {!sidebarCollapsed && (isConfigOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />)}
              </button>
              
              {!sidebarCollapsed && isConfigOpen && (
                <div className="ml-4 mt-1 space-y-0.5">
                  <button onClick={() => setActiveTab('schools')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'schools' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Building className="h-3.5 w-3.5" />
                    <span>Schools</span>
                  </button>
                  <button onClick={() => setActiveTab('grades')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'grades' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <GraduationCap className="h-3.5 w-3.5" />
                    <span>Grades</span>
                  </button>
                  <button onClick={() => setActiveTab('subjects')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'subjects' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Subjects</span>
                  </button>
                  <button onClick={() => setActiveTab('competencies')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'competencies' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Target className="h-3.5 w-3.5" />
                    <span>Competencies</span>
                  </button>
                </div>
              )}
            </div>

            <div className="mb-6">
              {!sidebarCollapsed && <div className="text-[12px] text-gray-500 uppercase tracking-widest px-2 mb-2">User Management</div>}
              <button
                onClick={() => sidebarCollapsed ? setActiveTab('students') : setIsUserManagementOpen(!isUserManagementOpen)}
                className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between gap-2.5'} px-2.5 py-2 rounded-lg text-[15px] transition-all mb-0.5 ${
                  ['students', 'teachers', 'school-admins', 'regional-admins', 'superintendent-admins'].includes(activeTab)
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Users className="h-4 w-4 flex-shrink-0" />
                  {!sidebarCollapsed && <span>User Management</span>}
                </div>
                {!sidebarCollapsed && (isUserManagementOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />)}
              </button>

              {!sidebarCollapsed && isUserManagementOpen && (
                <div className="ml-4 mt-1 space-y-0.5">
                  <button onClick={() => setActiveTab('students')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'students' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Users className="h-3.5 w-3.5" />
                    <span>Students</span>
                  </button>
                  <button onClick={() => setActiveTab('teachers')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'teachers' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <User className="h-3.5 w-3.5" />
                    <span>Teachers</span>
                  </button>
                  <button onClick={() => setActiveTab('school-admins')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'school-admins' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Building className="h-3.5 w-3.5" />
                    <span>School Admin</span>
                  </button>
                  <button onClick={() => setActiveTab('regional-admins')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'regional-admins' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Building className="h-3.5 w-3.5" />
                    <span>Regional Admin</span>
                  </button>
                  <button onClick={() => setActiveTab('superintendent-admins')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'superintendent-admins' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Building className="h-3.5 w-3.5" />
                    <span>Superintendent Admin</span>
                  </button>
                </div>
              )}
            </div>

            <div className="mb-6">
              {!sidebarCollapsed && <div className="text-[12px] text-gray-500 uppercase tracking-widest px-2 mb-2">Content</div>}
              <button
                onClick={() => setActiveTab('questions')}
                className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-start gap-2.5'} px-2.5 py-2 rounded-lg text-[15px] transition-all mb-0.5 ${
                  activeTab === 'questions' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                <FileQuestion className="h-4 w-4 flex-shrink-0" />
                {!sidebarCollapsed && <span>Questions</span>}
              </button>

              <button
                onClick={() => setActiveTab('configs')}
                className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-start gap-2.5'} px-2.5 py-2 rounded-lg text-[15px] transition-all mb-0.5 ${
                  activeTab === 'configs' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                <Clock className="h-4 w-4 flex-shrink-0" />
                {!sidebarCollapsed && <span>Assessments</span>}
              </button>
            </div>

            <div className="mb-6">
              {!sidebarCollapsed && <div className="text-[12px] text-gray-500 uppercase tracking-widest px-2 mb-2">Reports</div>}
              <button
                onClick={() => sidebarCollapsed ? setActiveTab('reports') : setIsReportsOpen(!isReportsOpen)}
                className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between gap-2.5'} px-2.5 py-2 rounded-lg text-[15px] transition-all mb-0.5 ${
                  ['reports', 'growth', 'performance', 'competency-analytics'].includes(activeTab)
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FileText className="h-4 w-4 flex-shrink-0" />
                  {!sidebarCollapsed && <span>Reports</span>}
                </div>
                {!sidebarCollapsed && (isReportsOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />)}
              </button>
              
              {!sidebarCollapsed && isReportsOpen && (
                <div className="ml-4 mt-1 space-y-0.5">
                  <button onClick={() => setActiveTab('reports')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'reports' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <FileText className="h-3.5 w-3.5" />
                    <span>Detailed Reports</span>
                  </button>
                  <button onClick={() => setActiveTab('growth')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'growth' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span>Growth</span>
                  </button>
                  <button onClick={() => setActiveTab('competency-analytics')} className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[14px] transition-all ${activeTab === 'competency-analytics' ? 'bg-gray-100 text-gray-900' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Brain className="h-3.5 w-3.5" />
                    <span>Competencies</span>
                  </button>
                </div>
              )}
            </div>
          </nav>
          <div className="px-3 py-4 border-t" style={{ borderColor: '#e5e7eb' }}>
            <div className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg ${sidebarCollapsed ? 'justify-center' : ''}`}>
              <div className="w-8 h-8 rounded-full flex items-center justify-center text-[13px] font-semibold text-gray-700 bg-gray-100">
                A
              </div>
              {!sidebarCollapsed && (
                <div>
                  <div className="text-[15px] font-medium text-gray-900">Admin</div>
                  <div className="text-[13px] text-gray-500">System Admin</div>
                </div>
              )}
            </div>
          </div>
        </aside>

      {/* Main Content Area */}
        <main className="flex-1 h-full overflow-y-auto hide-scrollbar">
          {/* Topbar */}
          <header className="sticky top-0 z-40 border-b bg-white" style={{ borderColor: 'var(--border)', height: '60px', padding: '0 32px' }}>
            <div className="flex items-center justify-between h-full">
              <div>
                <div className="font-serif text-lg" style={{ color: 'var(--text-primary)' }}>
                  {activeTab === 'dashboard' ? 'Admin Overview' : 
                   activeTab === 'config' ? 'Configuration' :
                   activeTab === 'reports' ? 'Reports' :
                   activeTab === 'students' ? 'Student Management' :
                   activeTab === 'questions' ? 'Questions' :
                   activeTab === 'growth' ? 'Growth Analysis' :
                   activeTab === 'subjects' ? 'Subjects' :
                   activeTab === 'schools' ? 'Schools' :
                   activeTab === 'grades' ? 'Grades' :
                   activeTab === 'teachers' ? 'Teachers' :
                   activeTab === 'school-admins' ? 'School Admins' :
                   activeTab === 'regional-admins' ? 'Regional Admins' :
                   activeTab === 'superintendent-admins' ? 'Superintendent Admins' :
                   activeTab === 'configs' ? 'Assessments' :
                   activeTab === 'competencies' ? 'Competencies' :
                   activeTab === 'performance' ? 'Performance' :
                   activeTab === 'competency-analytics' ? 'Competency Analytics' :
                   activeTab === 'sso' ? 'SSO Settings' :
                   'Admin Dashboard'}
                </div>
                <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  Admin Portal &rsaquo; {activeTab === 'dashboard' ? 'Dashboard' : activeTab}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium" style={{ background: 'var(--accent-light)', color: 'var(--accent)' }}>
                  <div className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--green)' }}></div>
                  Term 2, 2024–25
                </div>
              </div>
            </div>
          </header>

          {/* Content */}
          <div className="p-7">
            {/* Dashboard Tab Content */}
            {activeTab === 'dashboard' && (
              <div className="space-y-6 animate-fadeIn">
                {stats && (
                  <div className="space-y-6">
                    {/* Overview Cards - Matching SchoolDashboard Design */}
                    <div className="grid grid-cols-4 gap-4 mb-6">
                      {/* Schools Overview Card */}
                      <div 
                        onClick={() => setActiveTab('schools')}
                        className="bg-white rounded-[14px] p-5 border flex items-center gap-4 cursor-pointer transition-all hover:shadow-md"
                        style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
                      >
                        <div className="w-11 h-11 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: 'var(--accent-light)', color: 'var(--accent)' }}>
                          <Building className="h-5 w-5" />
                        </div>
                        <div className="flex-1">
                          <div className="text-[11.5px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Total Schools</div>
                          <div className="font-serif text-[28px] leading-none" style={{ color: 'var(--text-primary)' }}>{schools.length || 0}</div>
                          <div className="text-[11.5px] mt-1" style={{ color: 'var(--green)' }}>Active institutions</div>
                        </div>
                      </div>

                      {/* Students Overview Card */}
                      <div 
                        onClick={() => setActiveTab('students')}
                        className="bg-white rounded-[14px] p-5 border flex items-center gap-4 cursor-pointer transition-all hover:shadow-md"
                        style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
                      >
                        <div className="w-11 h-11 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: 'var(--green-light)', color: 'var(--green)' }}>
                          <Users className="h-5 w-5" />
                        </div>
                        <div className="flex-1">
                          <div className="text-[11.5px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Total Students</div>
                          <div className="font-serif text-[28px] leading-none" style={{ color: 'var(--text-primary)' }}>{stats.totalStudents || 0}</div>
                          <div className="text-[11.5px] mt-1" style={{ color: 'var(--green)' }}>+{stats.trends?.students?.percentage ? Math.abs(stats.trends.students.percentage).toFixed(1) : '0'}% vs last month</div>
                        </div>
                      </div>

                      {/* Assessments Overview Card */}
                      <div 
                        onClick={() => setActiveTab('configs')}
                        className="bg-white rounded-[14px] p-5 border flex items-center gap-4 cursor-pointer transition-all hover:shadow-md"
                        style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
                      >
                        <div className="w-11 h-11 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: 'var(--amber-light)', color: 'var(--amber)' }}>
                          <BarChart3 className="h-5 w-5" />
                        </div>
                        <div className="flex-1">
                          <div className="text-[11.5px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Total Assessments</div>
                          <div className="font-serif text-[28px] leading-none" style={{ color: 'var(--text-primary)' }}>{stats.totalAssessments || 0}</div>
                          <div className="text-[11.5px] mt-1" style={{ color: 'var(--green)' }}>+{stats.trends?.assessments?.percentage ? Math.abs(stats.trends.assessments.percentage).toFixed(1) : '0'}% vs last month</div>
                        </div>
                      </div>

                      {/* Questions Overview Card */}
                      <div 
                        onClick={() => setActiveTab('questions')}
                        className="bg-white rounded-[14px] p-5 border flex items-center gap-4 cursor-pointer transition-all hover:shadow-md"
                        style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}
                      >
                        <div className="w-11 h-11 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: 'var(--teal-light)', color: 'var(--teal)' }}>
                          <FileQuestion className="h-5 w-5" />
                        </div>
                        <div className="flex-1">
                          <div className="text-[11.5px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Total Questions</div>
                          <div className="font-serif text-[28px] leading-none" style={{ color: 'var(--text-primary)' }}>{stats.totalQuestions || 0}</div>
                          <div className="text-[11.5px] mt-1" style={{ color: 'var(--green)' }}>+{stats.trends?.questions?.percentage ? Math.abs(stats.trends.questions.percentage).toFixed(1) : '0'}% vs last month</div>
                        </div>
                      </div>
                    </div>

                    {/* Schools Overview and Top Performing Schools - Side by Side */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
                      {/* Schools Overview - 2/3 width */}
                      <div className="lg:col-span-2 bg-white rounded-[14px] p-5 border flex flex-col h-full" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                        <div className="relative flex flex-col h-full">
                          <div className="flex items-center justify-between mb-2 flex-shrink-0">
                            <div>
                              <h3 className="text-xl font-bold text-gray-900 mb-1 flex items-center gap-2">
                                <Building className="h-5 w-5 text-blue-600" />
                                Schools Overview
                              </h3>
                              <p className="text-xs text-gray-600">
                                Manage all schools in the Metronome Assessment system. Monitor performance across different institutions.
                              </p>
                            </div>
                          </div>
                          {/* Saudi Arabia Map with School Locations and Filters */}
                          <div className="w-full flex-1 overflow-hidden rounded-lg min-h-0">
                            <SaudiArabiaMap schools={schools} />
                          </div>
                        </div>
                      </div>

                      {/* Top Performing Schools - 1/3 width */}
                      <div className="lg:col-span-1 bg-white rounded-[14px] p-5 border flex flex-col h-full" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                        <div className="relative flex flex-col h-full">
                          <div className="flex items-center gap-2 mb-2">
                            <TrendingUp className="h-5 w-5 text-indigo-600" />
                            <h3 className="text-base font-bold text-gray-900">Top Performing Schools</h3>
                            <span className="h-2 w-2 bg-green-500 rounded-full ml-auto"></span>
                          </div>
                          <p className="text-xs text-gray-600 mb-3">Schools ranked by average student performance</p>
                          <div className="flex-1 overflow-y-auto">
                            <TopPerformingSchools />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* School Comparison Section */}
                    <SchoolComparison />

                    {/* Subject-wise Question Report Section */}
                    <SubjectWiseQuestionReport />

                  </div>
                )}
              </div>
            )}

            {/* Config Tab Content */}
            {activeTab === 'config' && (
              <div className="space-y-6">
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                  <h2 className="text-2xl font-bold text-gray-900 mb-2">Configuration</h2>
                  <p className="text-gray-600">Manage system settings and configurations</p>
                </div>
              </div>
            )}

            {/* Reports Tab Content — Detailed Reports Hub (School / Class / Student / Comparison) */}
            {activeTab === 'reports' && (
              <AdminReportsHub schools={schools} grades={grades} />
            )}

            {/* Dashboard Header - Only show when on dashboard view */}
            {activeTab === 'configs' && (
              <>
                {/* Enhanced Stats Cards */}
                {stats && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-all duration-200">
                      <div className="flex items-center space-x-4">
                        <div className="p-3 bg-blue-100 rounded-xl flex-shrink-0">
                          <FileQuestion className="h-8 w-8 text-blue-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-3xl font-bold text-gray-900">{stats.totalQuestions}</p>
                          <p className="text-gray-600 text-sm font-medium">Total Questions</p>
                          <div className="flex items-center space-x-1 mt-2">
                            <Database className="h-4 w-4 text-blue-500" />
                            <span className="text-xs text-gray-500">Active</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-all duration-200">
                      <div className="flex items-center space-x-4">
                        <div className="p-3 bg-green-100 rounded-xl flex-shrink-0">
                          <Users className="h-8 w-8 text-green-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-3xl font-bold text-gray-900">{stats.totalStudents}</p>
                          <p className="text-gray-600 text-sm font-medium">Active Students</p>
                          <div className="flex items-center space-x-1 mt-2">
                            <Activity className="h-4 w-4 text-green-500" />
                            <span className="text-xs text-gray-500">Enrolled Users</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-all duration-200">
                      <div className="flex items-center space-x-4">
                        <div className="p-3 bg-purple-100 rounded-xl flex-shrink-0">
                          <Target className="h-8 w-8 text-purple-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-3xl font-bold text-gray-900">{stats.totalAssessments}</p>
                          <p className="text-gray-600 text-sm font-medium">Assessments Taken</p>
                          <div className="flex items-center space-x-1 mt-2">
                            <Zap className="h-4 w-4 text-purple-500" />
                            <span className="text-xs text-gray-500">Completed Tests</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

        {/* Questions Management Tab Content */}
        {activeTab === 'questions' && (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            {/* Enhanced Subjects Sidebar */}
            <div className="lg:col-span-1">
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <h2 className="text-xl font-bold text-gray-900 mb-6 flex items-center space-x-3">
                  <BookOpen className="h-6 w-6 text-blue-600" />
                  <span>Subjects</span>
                </h2>
                <div className="space-y-3 mb-6">
                  {subjects.map((subject) => (
                    <button
                      key={subject.id}
                      onClick={() => setSelectedSubject(subject)}
                      className={`w-full text-left px-4 py-4 rounded-xl transition-all duration-300 ${
                        selectedSubject?.id === subject.id
                          ? 'bg-blue-100 text-blue-800 border-2 border-blue-300 shadow-sm'
                          : 'text-gray-700 hover:bg-gray-50 border-2 border-transparent hover:border-gray-200'
                      }`}
                    >
                      <div className="font-medium">{subject.name}</div>
                    </button>
                  ))}
                </div>

                {/* Questions by Subject Chart - Inside Subjects Container */}
                {stats && stats.subjectDistribution && stats.subjectDistribution.length > 0 && (
                  <div className="border-t border-gray-200 pt-6">
                    <h3 className="text-sm font-semibold text-gray-700 mb-4">Questions by Subject</h3>
                    <SubjectDistributionCard stats={stats} />
                  </div>
                )}
              </div>

              {stats && <AdminStatsCard stats={stats} subjectName={selectedSubject?.name} subjectId={selectedSubject?.id || null} />}
            </div>

            {/* Enhanced Main Content */}
            <div className="lg:col-span-3">
              {selectedSubject && (
                <>
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 mb-6">
                    <div className="p-6 border-b border-gray-200">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-2xl font-bold text-gray-900 flex items-center space-x-3">
                            <Brain className="h-7 w-7 text-blue-600" />
                            <span>{selectedSubject.name} Questions</span>
                          </h2>
                          <p className="text-gray-600 mt-2">
                            Manage adaptive assessment questions for {selectedSubject.name}
                          </p>
                        </div>
                        <div className="flex space-x-3">
                          <button
                            onClick={() => setShowQuestionCSVImportModal(true)}
                            className="flex items-center space-x-2 bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors duration-200"
                          >
                            <Upload className="h-5 w-5" />
                            <span>Import CSV</span>
                          </button>
                          <button
                            onClick={() => setShowQuestionForm(true)}
                            className="flex items-center space-x-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors duration-200"
                          >
                            <Plus className="h-5 w-5" />
                            <span>Add Question</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {showQuestionForm && (
                      <div className="p-6 border-b border-gray-200 bg-gray-50">
                        <QuestionForm
                          subjects={subjects}
                          selectedSubject={selectedSubject}
                          editingQuestion={editingQuestion}
                          onQuestionCreated={handleQuestionCreated}
                          onQuestionUpdated={handleQuestionUpdated}
                          onCancel={handleCancelEdit}
                        />
                      </div>
                    )}
                  </div>

                  <QuestionList
                    questions={questions}
                    onEdit={handleEditQuestion}
                    onDelete={handleQuestionDeleted}
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalQuestions={totalQuestions}
                    onPageChange={handlePageChange}
                    selectedGrade={selectedGradeFilter}
                    onGradeChange={handleGradeChange}
                    subjectId={selectedSubject?.id}
                    subjectName={selectedSubject?.name}
                  />
                </>
              )}
            </div>
          </div>
        )}

        {/* Student Growth Tab Content - Redirected to Performance (Consolidated) */}
        {activeTab === 'growth' && (
          <div className="space-y-6">
            <SubjectPerformanceDashboard 
              schools={schools}
              grades={grades}
            />
          </div>
        )}

        {/* Students Management Tab Content */}
        {activeTab === 'students' && (
          <div className="space-y-6">
            <StudentList 
              refreshTrigger={studentRefreshTrigger}
              onImportCSV={() => setShowCSVImportModal(true)}
            />
          </div>
        )}

        {/* Teachers Management Tab Content (Admin Config) */}
        {activeTab === 'teachers' && (
          <div className="space-y-6">
            <TeacherConfigPanel initialSchools={schools} initialGrades={grades} />
          </div>
        )}

        {/* School Admins Management Tab Content */}
        {activeTab === 'school-admins' && (
          <div className="space-y-6">
            <SchoolAdminConfigPanel initialSchools={schools} />
          </div>
        )}

        {/* Regional Admins Management Tab Content */}
        {activeTab === 'regional-admins' && (
          <div className="space-y-6">
            <RegionalAdminConfigPanel />
          </div>
        )}
        {activeTab === 'superintendent-admins' && (
          <div className="space-y-6">
            <SuperintendentAdminConfigPanel />
          </div>
        )}

        {/* Subjects Management Tab Content */}
        {activeTab === 'subjects' && (
          <div className="space-y-6">
            <SubjectList
              subjects={subjects}
              onEdit={handleEditSubject}
              onDelete={handleSubjectDeleted}
              onAddNew={handleAddSubject}
              loading={false}
            />
          </div>
        )}

        {/* Schools Management Tab Content */}
        {activeTab === 'schools' && (
          <div className="space-y-6">
            <SchoolList />
          </div>
        )}

        {/* Grades Management Tab Content */}
        {activeTab === 'grades' && (
          <div className="space-y-6">
            <GradeList />
          </div>
        )}

        {/* Assessment Configurations Tab Content */}
        {activeTab === 'configs' && (
          <div className="space-y-6">
            <AssessmentConfigList />
          </div>
        )}
        {activeTab === 'competencies' && (
          <div className="space-y-6">
            <CompetencyList
              onEditCompetency={(competency) => {
                setEditingCompetency(competency);
                setShowCompetencyForm(true);
              }}
              onAddCompetency={() => {
                setEditingCompetency(null);
                setShowCompetencyForm(true);
              }}
              refreshTrigger={competencyRefreshTrigger}
            />
          </div>
        )}

        {/* Performance Analytics Tab Content - Consolidated Growth & Performance */}
        {activeTab === 'performance' && (
          <div className="space-y-6">
            <SubjectPerformanceDashboard 
              schools={schools}
              grades={grades}
            />
          </div>
        )}

        {/* Competency Analytics Tab Content */}
        {activeTab === 'competency-analytics' && (
          <div className="space-y-6">
            <CompetencyMasteryDashboard 
              schools={schools}
              grades={grades}
              subjects={subjects}
            />
          </div>
        )}

        {/* SSO Settings Tab Content */}
        {activeTab === 'sso' && (
          <div className="space-y-6">
            <SSOSettings />
          </div>
        )}

        {/* Subject Form Modal */}
        {showSubjectForm && (
          <SubjectForm
            subject={editingSubject}
            onClose={() => {
              setShowSubjectForm(false);
              setEditingSubject(null);
            }}
            onSubjectCreated={handleSubjectCreated}
            onSubjectUpdated={handleSubjectUpdated}
          />
        )}

        {/* Question Form Modal */}
        {showQuestionForm && selectedSubject && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 w-full max-w-4xl mx-4 max-h-[90vh] overflow-y-auto">
              <QuestionForm
                subjects={subjects}
                selectedSubject={selectedSubject}
                editingQuestion={editingQuestion}
                onQuestionCreated={handleQuestionCreated}
                onQuestionUpdated={handleQuestionUpdated}
                onCancel={handleCancelEdit}
              />
            </div>
          </div>
        )}

        {/* Competency Form Modal */}
        {showCompetencyForm && (
          <CompetencyForm
            editingCompetency={editingCompetency}
            onCompetencyCreated={() => {
              setShowCompetencyForm(false);
              setEditingCompetency(null);
              setCompetencyRefreshTrigger(prev => prev + 1);
            }}
            onCompetencyUpdated={() => {
              setShowCompetencyForm(false);
              setEditingCompetency(null);
              setCompetencyRefreshTrigger(prev => prev + 1);
            }}
            onCancel={() => {
              setShowCompetencyForm(false);
              setEditingCompetency(null);
            }}
          />
        )}

        {/* CSV Import Modal */}
        <CSVImportModal
          isOpen={showCSVImportModal}
          onClose={() => setShowCSVImportModal(false)}
          onImportComplete={() => {
            setStudentRefreshTrigger(prev => prev + 1);
          }}
        />

        {/* Question CSV Import Modal */}
        <QuestionCSVImportModal
          isOpen={showQuestionCSVImportModal}
          onClose={() => setShowQuestionCSVImportModal(false)}
          onImportComplete={() => {
            // Refresh questions for current subject
            if (selectedSubject) {
              loadQuestions(selectedSubject.id, 1);
            }
            loadInitialData(); // Refresh stats
          }}
        />

        {/* Question Update Success Popup */}
        {showQuestionUpdatePopup && (
          <div className="fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center z-50">
            <div className="bg-white rounded-xl shadow-xl p-6 max-w-lg w-full mx-4">
              <div className="flex items-center mb-4">
                <div className="p-2 bg-green-100 rounded-full mr-3">
                  <CheckCircle className="h-5 w-5 text-green-600" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">
                    Question Updated Successfully
                  </h3>
                  <p className="text-sm text-gray-600">
                    The following fields were changed:
                  </p>
                </div>
              </div>
              <div className="max-h-64 overflow-y-auto mb-4">
                <ul className="space-y-3 text-sm text-gray-800">
                  {questionUpdateChanges.map((change, idx) => (
                    <li key={idx} className="border-b border-gray-100 pb-2 last:border-b-0">
                      <div className="font-semibold text-gray-900 mb-1">{change.label}:</div>
                      <div className="flex flex-col gap-1 pl-2">
                        <div className="flex items-start gap-2">
                          <span className="text-xs text-gray-400">Old:</span>
                          <span className="text-gray-500 line-through text-xs flex-1 break-words">
                            {change.before.length > 100 ? `${change.before.substring(0, 100)}...` : change.before}
                          </span>
                        </div>
                        <div className="flex items-start gap-2">
                          <span className="text-xs text-gray-400">New:</span>
                          <span className="text-green-700 font-medium text-xs flex-1 break-words">
                            {change.after.length > 100 ? `${change.after.substring(0, 100)}...` : change.after}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex justify-end">
                <button
                  onClick={() => setShowQuestionUpdatePopup(false)}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        )}
          </div>
        </main>
      </div>
    </div>
    </>
  );
};

export default AdminDashboard;