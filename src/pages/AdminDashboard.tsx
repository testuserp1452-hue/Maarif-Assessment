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
import { Plus, BookOpen, Users, FileQuestion, BarChart3, TrendingUp, User, Settings, Building, GraduationCap, Clock, Target, Brain, Upload, Database, Activity, Zap, Key, FileText, ChevronDown, ChevronRight, AlertTriangle, ArrowDownRight, CheckCircle, Menu, ArrowLeft } from 'lucide-react';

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
  const getInitialTab = (): 'dashboard' | 'config' | 'reports' | 'students' | 'questions' | 'growth' | 'subjects' | 'schools' | 'grades' | 'teachers' | 'school-admins' | 'configs' | 'competencies' | 'performance' | 'competency-analytics' | 'sso' => {
    const tabFromUrl = searchParams.get('tab');
    const tabFromState = (location.state as any)?.activeTab;
    const validTabs = ['dashboard', 'config', 'reports', 'students', 'questions', 'growth', 'subjects', 'schools', 'grades', 'teachers', 'school-admins', 'configs', 'competencies', 'performance', 'competency-analytics', 'sso'];
    if (tabFromUrl && validTabs.includes(tabFromUrl)) {
      return tabFromUrl as any;
    }
    if (tabFromState && validTabs.includes(tabFromState)) {
      return tabFromState as any;
    }
    return 'dashboard';
  };
  
  const [activeTab, setActiveTab] = useState<'dashboard' | 'config' | 'reports' | 'students' | 'questions' | 'growth' | 'subjects' | 'schools' | 'grades' | 'teachers' | 'school-admins' | 'configs' | 'competencies' | 'performance' | 'competency-analytics' | 'sso'>(
    getInitialTab()
  );

  // Sidebar: when on Detailed Reports (reports tab) always collapsed (icons only); otherwise user can toggle
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const sidebarCollapsed = activeTab === 'reports' ? true : !sidebarOpen;
  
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
    if (['students', 'teachers', 'school-admins'].includes(activeTab)) {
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

  // Update active tab when location state changes (for programmatic navigation)
  useEffect(() => {
    if ((location.state as any)?.activeTab) {
      const newTab = (location.state as any).activeTab;
      const validTabs = ['dashboard', 'config', 'reports', 'students', 'questions', 'growth', 'subjects', 'schools', 'grades', 'teachers', 'configs', 'competencies', 'performance', 'competency-analytics', 'sso'];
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
    <div className="min-h-screen bg-gray-50">
      {/* Fixed Navigation */}
      <div className="fixed top-0 left-0 right-0 z-50">
        <Navigation />
      </div>
      
      <div className="flex pt-16">
        {/* Sidebar: collapsed (icons only) when on Detailed Reports; otherwise toggleable like students */}
        <aside className={`fixed left-0 top-16 h-[calc(100vh-4rem)] bg-white border-r border-gray-200 shadow-sm overflow-y-auto z-40 transition-all duration-300 ${sidebarCollapsed ? 'w-20' : 'w-64'}`}>
          <div className={sidebarCollapsed ? 'px-2 py-4 pt-6' : 'px-4 py-4 pt-8'}>
            {/* Toggle: only when not on Detailed Reports */}
            {activeTab !== 'reports' && (
              <button
                type="button"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="w-full flex items-center justify-end p-2 mb-4 text-gray-600 rounded-lg hover:bg-gray-50 transition-colors"
                aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              >
                {sidebarOpen ? <ArrowLeft className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            )}
            <nav className="space-y-1">
            {/* Dashboard */}
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-3' : 'space-x-3 px-4 py-3'} rounded-lg transition-all ${
                activeTab === 'dashboard'
                  ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold'
                  : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
              } ${sidebarCollapsed ? 'border-l-0' : ''}`}
            >
              <BarChart3 className="h-5 w-5 flex-shrink-0" />
              {!sidebarCollapsed && <span className="text-sm font-medium">DASHBOARD</span>}
            </button>

            {/* Config: when collapsed go to schools; when expanded show dropdown */}
            <div>
              <button
                onClick={() => sidebarCollapsed ? setActiveTab('schools') : setIsConfigOpen(!isConfigOpen)}
                className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-3' : 'justify-between px-4 py-3'} rounded-lg transition-all ${
                  ['schools', 'grades', 'subjects', 'competencies'].includes(activeTab)
                    ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                } ${sidebarCollapsed ? 'border-l-0' : ''}`}
              >
                <div className={`flex items-center ${sidebarCollapsed ? '' : 'space-x-3'}`}>
                  <Settings className="h-5 w-5 flex-shrink-0" />
                  {!sidebarCollapsed && <span className="text-sm font-medium">CONFIG</span>}
                </div>
                {!sidebarCollapsed && (isConfigOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />)}
              </button>
              
              {!sidebarCollapsed && isConfigOpen && (
                <div className="ml-4 mt-1 space-y-1 border-l-2 border-gray-200 pl-2">
                  <button onClick={() => setActiveTab('schools')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-all ${activeTab === 'schools' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Building className="h-4 w-4" />
                    <span className="text-sm font-medium">SCHOOLS</span>
                  </button>
                  <button onClick={() => setActiveTab('grades')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-all ${activeTab === 'grades' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <GraduationCap className="h-4 w-4" />
                    <span className="text-sm font-medium">GRADES</span>
                  </button>
                  <button onClick={() => setActiveTab('subjects')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-all ${activeTab === 'subjects' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <BookOpen className="h-4 w-4" />
                    <span className="text-sm font-medium">SUBJECTS</span>
                  </button>
                  <button onClick={() => setActiveTab('competencies')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-all ${activeTab === 'competencies' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Target className="h-4 w-4" />
                    <span className="text-sm font-medium">COMPETENCIES</span>
                  </button>
                </div>
              )}
            </div>

            {/* User Management: when collapsed go to students; when expanded show dropdown */}
            <div>
              <button
                onClick={() => sidebarCollapsed ? setActiveTab('students') : setIsUserManagementOpen(!isUserManagementOpen)}
                className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-3' : 'justify-between px-4 py-3'} rounded-lg transition-all ${
                  ['students', 'teachers', 'school-admins'].includes(activeTab)
                    ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                } ${sidebarCollapsed ? 'border-l-0' : ''}`}
              >
                <div className={`flex items-center ${sidebarCollapsed ? '' : 'space-x-3'}`}>
                  <Users className="h-5 w-5 flex-shrink-0" />
                  {!sidebarCollapsed && <span className="text-sm font-medium">USER MANAGEMENT</span>}
                </div>
                {!sidebarCollapsed && (isUserManagementOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />)}
              </button>

              {!sidebarCollapsed && isUserManagementOpen && (
                <div className="ml-4 mt-1 space-y-1 border-l-2 border-gray-200 pl-2">
                  <button onClick={() => setActiveTab('students')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-all ${activeTab === 'students' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Users className="h-4 w-4" />
                    <span className="text-sm font-medium">STUDENTS</span>
                  </button>
                  <button onClick={() => setActiveTab('teachers')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-all ${activeTab === 'teachers' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <User className="h-4 w-4" />
                    <span className="text-sm font-medium">TEACHERS</span>
                  </button>
                  <button onClick={() => setActiveTab('school-admins')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-all ${activeTab === 'school-admins' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Building className="h-4 w-4" />
                    <span className="text-sm font-medium">SCHOOL ADMIN</span>
                  </button>
                </div>
              )}
            </div>

            <button
              onClick={() => setActiveTab('questions')}
              className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-3' : 'space-x-3 px-4 py-3'} rounded-lg transition-all ${
                activeTab === 'questions' ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
              } ${sidebarCollapsed ? 'border-l-0' : ''}`}
            >
              <FileQuestion className="h-5 w-5 flex-shrink-0" />
              {!sidebarCollapsed && <span className="text-sm font-medium">QUESTIONS</span>}
            </button>

            <button
              onClick={() => setActiveTab('configs')}
              className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-3' : 'space-x-3 px-4 py-3'} rounded-lg transition-all ${
                activeTab === 'configs' ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
              } ${sidebarCollapsed ? 'border-l-0' : ''}`}
            >
              <Clock className="h-5 w-5 flex-shrink-0" />
              {!sidebarCollapsed && <span className="text-sm font-medium">ASSESSMENTS</span>}
            </button>

            {/* Reports: when collapsed go to reports (Detailed); when expanded show dropdown */}
            <div>
              <button
                onClick={() => sidebarCollapsed ? setActiveTab('reports') : setIsReportsOpen(!isReportsOpen)}
                className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-3' : 'justify-between px-4 py-3'} rounded-lg transition-all ${
                  ['reports', 'growth', 'performance', 'competency-analytics'].includes(activeTab)
                    ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold'
                    : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                } ${sidebarCollapsed ? 'border-l-0' : ''}`}
              >
                <div className={`flex items-center ${sidebarCollapsed ? '' : 'space-x-3'}`}>
                  <FileText className="h-5 w-5 flex-shrink-0" />
                  {!sidebarCollapsed && <span className="text-sm font-medium">REPORTS</span>}
                </div>
                {!sidebarCollapsed && (isReportsOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />)}
              </button>
              
              {!sidebarCollapsed && isReportsOpen && (
                <div className="ml-4 mt-1 space-y-1 border-l-2 border-gray-200 pl-2">
                  <button onClick={() => setActiveTab('reports')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-all ${activeTab === 'reports' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <FileText className="h-4 w-4" />
                    <span className="text-sm font-medium">DETAILED REPORTS</span>
                  </button>
                  <button onClick={() => setActiveTab('growth')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-all ${activeTab === 'growth' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <TrendingUp className="h-4 w-4" />
                    <span className="text-sm font-medium">GROWTH</span>
                  </button>
                  <button onClick={() => setActiveTab('competency-analytics')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-all ${activeTab === 'competency-analytics' ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'}`}>
                    <Brain className="h-4 w-4" />
                    <span className="text-sm font-medium">COMPETENCIES</span>
                  </button>
                </div>
              )}
            </div>

            <div className="border-t border-gray-200 my-2"></div>

            <button
              onClick={() => setActiveTab('sso')}
              className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0 py-3' : 'space-x-3 px-4 py-3'} rounded-lg transition-all ${
                activeTab === 'sso' ? 'bg-blue-50 text-blue-700 border-l-4 border-blue-600 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
              } ${sidebarCollapsed ? 'border-l-0' : ''}`}
            >
              <Key className="h-5 w-5 flex-shrink-0" />
              {!sidebarCollapsed && <span className="text-sm font-medium">SSO SETTINGS</span>}
            </button>
          </nav>
        </div>
      </aside>

      {/* Main Content Area */}
        <main className={`flex-1 min-h-[calc(100vh-4rem)] bg-gray-50 transition-all duration-300 ${sidebarCollapsed ? 'ml-20' : 'ml-64'}`}>
          <div className="w-full px-3 py-6">
            {/* Dashboard Tab Content */}
            {activeTab === 'dashboard' && (
              <div className="space-y-6 animate-fadeIn">
                {stats && (
                  <div className="space-y-6">
                    {/* Overview Cards - Single Line */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                      {/* Schools Overview Card */}
                      <div 
                        onClick={() => setActiveTab('schools')}
                        className="group relative bg-gradient-to-r from-blue-50/40 to-blue-50/20 rounded-xl shadow-lg border border-blue-200/20 p-6 hover:shadow-xl hover:border-blue-200/30 transition-all duration-300 cursor-pointer overflow-hidden"
                      >
                        <div className="absolute inset-0 bg-gradient-to-r from-blue-300/3 to-blue-200/2 group-hover:from-blue-300/5 group-hover:to-blue-200/3 transition-all duration-300"></div>
                        <div className="relative flex items-start justify-between">
                          <div className="flex items-center gap-4">
                            <div className="p-3 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl shadow-md group-hover:shadow-lg transition-all duration-300">
                              <Building className="h-7 w-7 text-white" />
                            </div>
                            <div>
                              <p className="text-2xl font-black text-gray-900 mb-1">{schools.length || 0}</p>
                              <p className="text-sm font-semibold text-gray-700">Schools</p>
                              {stats.trends?.schools ? (
                                <p className={`text-xs mt-1 font-medium flex items-center gap-1 ${
                                  stats.trends.schools.direction === 'up' ? 'text-green-600' : 'text-blue-600'
                                }`}>
                                  {stats.trends.schools.direction === 'up' ? (
                                    <TrendingUp className="h-3 w-3" />
                                  ) : (
                                    <TrendingUp className="h-3 w-3 rotate-180" />
                                  )}
                                  <span>
                                    {stats.trends.schools.direction === 'up' ? '↑' : '↓'} {Math.abs(stats.trends.schools.percentage).toFixed(1)}% vs last month
                                  </span>
                                </p>
                              ) : (
                                <p className="text-xs text-blue-600 mt-1 font-medium flex items-center gap-1">
                                  <TrendingUp className="h-3 w-3 rotate-180" />
                                  <span>No trend data</span>
                                </p>
                              )}
                            </div>
                          </div>
                          <ArrowDownRight className="h-5 w-5 text-blue-400 group-hover:text-blue-600 transition-all duration-300" />
                        </div>
                      </div>

                      {/* Students Overview Card */}
                      <div 
                        onClick={() => setActiveTab('students')}
                        className="group relative bg-gradient-to-r from-blue-50/40 to-blue-50/20 rounded-xl shadow-lg border border-blue-200/20 p-6 hover:shadow-xl hover:border-blue-200/30 transition-all duration-300 cursor-pointer overflow-hidden"
                      >
                        <div className="absolute inset-0 bg-gradient-to-r from-blue-300/3 to-blue-200/2 group-hover:from-blue-300/5 group-hover:to-blue-200/3 transition-all duration-300"></div>
                        <div className="relative flex items-start justify-between">
                          <div className="flex items-center gap-4">
                            <div className="p-3 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl shadow-md group-hover:shadow-lg transition-all duration-300">
                              <Users className="h-7 w-7 text-white" />
                            </div>
                            <div>
                              <p className="text-2xl font-black text-gray-900 mb-1">{stats.totalStudents || 0}</p>
                              <p className="text-sm font-semibold text-gray-700">Students</p>
                              {stats.trends?.students ? (
                                <p className={`text-xs mt-1 font-medium flex items-center gap-1 ${
                                  stats.trends.students.direction === 'up' ? 'text-green-600' : 'text-blue-600'
                                }`}>
                                  {stats.trends.students.direction === 'up' ? (
                                    <TrendingUp className="h-3 w-3" />
                                  ) : (
                                    <TrendingUp className="h-3 w-3 rotate-180" />
                                  )}
                                  <span>
                                    {stats.trends.students.direction === 'up' ? '↑' : '↓'} {Math.abs(stats.trends.students.percentage).toFixed(1)}% vs last month
                                  </span>
                                </p>
                              ) : (
                                <p className="text-xs text-blue-600 mt-1 font-medium flex items-center gap-1">
                                  <TrendingUp className="h-3 w-3 rotate-180" />
                                  <span>No trend data</span>
                                </p>
                              )}
                            </div>
                          </div>
                          <ArrowDownRight className="h-5 w-5 text-blue-400 group-hover:text-blue-600 transition-all duration-300" />
                        </div>
                      </div>

                      {/* Assessments Overview Card */}
                      <div 
                        onClick={() => setActiveTab('configs')}
                        className="group relative bg-gradient-to-r from-blue-50/40 to-blue-50/20 rounded-xl shadow-lg border border-blue-200/20 p-6 hover:shadow-xl hover:border-blue-200/30 transition-all duration-300 cursor-pointer overflow-hidden"
                      >
                        <div className="absolute inset-0 bg-gradient-to-r from-blue-300/3 to-blue-200/2 group-hover:from-blue-300/5 group-hover:to-blue-200/3 transition-all duration-300"></div>
                        <div className="relative flex items-start justify-between">
                          <div className="flex items-center gap-4">
                            <div className="p-3 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl shadow-md group-hover:shadow-lg transition-all duration-300">
                              <BarChart3 className="h-7 w-7 text-white" />
                            </div>
                            <div>
                              <p className="text-2xl font-black text-gray-900 mb-1">{stats.totalAssessments || 0}</p>
                              <p className="text-sm font-semibold text-gray-700">Assessments</p>
                              {stats.trends?.assessments ? (
                                <p className={`text-xs mt-1 font-medium flex items-center gap-1 ${
                                  stats.trends.assessments.direction === 'up' ? 'text-green-600' : 'text-blue-600'
                                }`}>
                                  {stats.trends.assessments.direction === 'up' ? (
                                    <TrendingUp className="h-3 w-3" />
                                  ) : (
                                    <TrendingUp className="h-3 w-3 rotate-180" />
                                  )}
                                  <span>
                                    {stats.trends.assessments.direction === 'up' ? '↑' : '↓'} {Math.abs(stats.trends.assessments.percentage).toFixed(1)}% vs last month
                                  </span>
                                </p>
                              ) : (
                                <p className="text-xs text-blue-600 mt-1 font-medium flex items-center gap-1">
                                  <TrendingUp className="h-3 w-3 rotate-180" />
                                  <span>No trend data</span>
                                </p>
                              )}
                            </div>
                          </div>
                          <ArrowDownRight className="h-5 w-5 text-blue-400 group-hover:text-blue-600 transition-all duration-300" />
                        </div>
                      </div>

                      {/* Questions Overview Card */}
                      <div 
                        onClick={() => setActiveTab('questions')}
                        className="group relative bg-gradient-to-r from-blue-50/40 to-blue-50/20 rounded-xl shadow-lg border border-blue-200/20 p-6 hover:shadow-xl hover:border-blue-200/30 transition-all duration-300 cursor-pointer overflow-hidden"
                      >
                        <div className="absolute inset-0 bg-gradient-to-r from-blue-300/3 to-blue-200/2 group-hover:from-blue-300/5 group-hover:to-blue-200/3 transition-all duration-300"></div>
                        <div className="relative flex items-start justify-between">
                          <div className="flex items-center gap-4">
                            <div className="p-3 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl shadow-md group-hover:shadow-lg transition-all duration-300">
                              <FileQuestion className="h-7 w-7 text-white" />
                            </div>
                            <div>
                              <p className="text-2xl font-black text-gray-900 mb-1">{stats.totalQuestions || 0}</p>
                              <p className="text-sm font-semibold text-gray-700">Questions</p>
                              <div className="flex items-center gap-2 mt-2">
                                {stats.subjectDistribution?.slice(0, 3).map((subject: any, idx: number) => (
                                  <div key={idx} className="px-2 py-0.5 bg-blue-200/60 rounded-md border border-blue-300/30">
                                    <p className="text-[10px] font-semibold text-blue-700">{subject.question_count || 0} {subject.name.substring(0, 3)}</p>
                                  </div>
                                ))}
                              </div>
                              {stats.trends?.questions ? (
                                <p className={`text-xs mt-1 font-medium flex items-center gap-1 ${
                                  stats.trends.questions.direction === 'up' ? 'text-green-600' : 'text-blue-600'
                                }`}>
                                  {stats.trends.questions.direction === 'up' ? (
                                    <TrendingUp className="h-3 w-3" />
                                  ) : (
                                    <TrendingUp className="h-3 w-3 rotate-180" />
                                  )}
                                  <span>
                                    {stats.trends.questions.direction === 'up' ? '↑' : '↓'} {Math.abs(stats.trends.questions.percentage).toFixed(1)}% vs last month
                                  </span>
                                </p>
                              ) : (
                                <p className="text-xs text-blue-600 mt-1 font-medium flex items-center gap-1">
                                  <TrendingUp className="h-3 w-3 rotate-180" />
                                  <span>No trend data</span>
                                </p>
                              )}
                            </div>
                          </div>
                          <ArrowDownRight className="h-5 w-5 text-blue-400 group-hover:text-blue-600 transition-all duration-300" />
                        </div>
                      </div>
                    </div>

                    {/* Schools Overview and Top Performing Schools - Side by Side */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
                      {/* Schools Overview - 2/3 width */}
                      <div className="lg:col-span-2 relative bg-white rounded-xl shadow-lg border-2 border-gray-200 p-4 hover:shadow-xl transition-all duration-300 overflow-hidden flex flex-col h-full">
                        <div className="relative flex flex-col h-full">
                          <div className="flex items-center justify-between mb-2 flex-shrink-0">
                            <div>
                              <h3 className="text-xl font-bold text-gray-900 mb-1 flex items-center gap-2">
                                <Building className="h-5 w-5 text-blue-600" />
                                Schools Overview
                              </h3>
                              <p className="text-xs text-gray-600">
                                Manage all schools in the Maarif Assessment system. Monitor performance across different institutions.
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
                      <div className="lg:col-span-1 relative bg-white rounded-xl shadow-lg border-2 border-gray-200 p-4 overflow-hidden flex flex-col h-full hover:shadow-xl transition-all duration-300">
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
  );
};

export default AdminDashboard;