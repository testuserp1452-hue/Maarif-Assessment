import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { schoolDashboardAPI, teachersAPI, gradesAPI, subjectsAPI } from '../services/api';
import { Grade, Subject, Teacher } from '../types';
import Navigation from '../components/Navigation';
import { SchoolSidebar } from '../components/SchoolSidebar';
import SchoolPerformanceOverviewReportPage from './SchoolPerformanceOverviewReportPage';
import SchoolGradeWiseReportPage from './SchoolGradeWiseReportPage';
import SchoolStudentPerformanceReportPage from './SchoolStudentPerformanceReportPage';
import SchoolAdvancedAdminReportPage from './SchoolAdvancedAdminReportPage';
import SchoolAdvancedAnalyticsReportPage from './SchoolAdvancedAnalyticsReportPage';
import { 
  Users, TrendingUp,
  GraduationCap, FileText, Edit, Trash2, UserPlus, Eye, EyeOff, AlertCircle, Loader2, Search, Plus, X
} from 'lucide-react';
import StudentForm from '../components/StudentForm';
import CSVImportModal from '../components/CSVImportModal';
import {
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar
} from 'recharts';

const SchoolDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [showTeacherForm, setShowTeacherForm] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<number, boolean>>({});
  const [teacherPasswords, setTeacherPasswords] = useState<Record<number, string>>({});
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{ username: string; password: string } | null>(null);
  const [formData, setFormData] = useState<{
    firstName: string;
    lastName: string;
    username: string;
    password: string;
    gradeIds: number[];
  }>({
    firstName: '',
    lastName: '',
    username: '',
    password: '',
    gradeIds: []
  });
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<number | null>(null);
  const [reports, setReports] = useState<any[]>([]);
  // Reports table pagination (10 per page)
  const [reportsCurrentPage, setReportsCurrentPage] = useState(1);
  const reportsPerPage = 10;

  // Full student list for this school (including those without assessments)
  const [schoolStudents, setSchoolStudents] = useState<any[]>([]);

  // Add student modal
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any | null>(null);
  const [showBulkStudentCSV, setShowBulkStudentCSV] = useState(false);

  // Students tab filters & pagination
  const [studentSearch, setStudentSearch] = useState('');
  const [studentGradeFilter, setStudentGradeFilter] = useState<string>('All');
  const [studentsCurrentPage, setStudentsCurrentPage] = useState(1);
  const studentsPerPage = 10;

  // Assessments list (assignments) for this school
  const [schoolAssignments, setSchoolAssignments] = useState<any[]>([]);
  const [assignmentSearch, setAssignmentSearch] = useState('');
  const [assignmentGradeFilter, setAssignmentGradeFilter] = useState<string>('All');
  const [assignmentSubjectFilter, setAssignmentSubjectFilter] = useState<string>('All');
  const [assignmentsCurrentPage, setAssignmentsCurrentPage] = useState(1);
  const assignmentsPerPage = 10;

  // Determine initial tab from URL (?tab=overview|assessments|assessmentList|teachers|students|reports)
  const getInitialTab = (): 'overview' | 'assessments' | 'assessmentList' | 'teachers' | 'students' | 'reports' => {
    const tabFromUrl = searchParams.get('tab');
    const validTabs = ['overview', 'assessments', 'assessmentList', 'teachers', 'students', 'reports'];
    if (tabFromUrl && validTabs.includes(tabFromUrl)) {
      return tabFromUrl as any;
    }
    return 'overview';
  };

  const [activeTab, setActiveTab] = useState<'overview' | 'assessments' | 'assessmentList' | 'teachers' | 'students' | 'reports'>(getInitialTab());
  const [reportsTab, setReportsTab] = useState<'schoolOverview' | 'gradeWise' | 'studentPerformance' | 'advancedAdminReport' | 'advancedAnalytics'>('schoolOverview');
  const [growthSnapshot, setGrowthSnapshot] = useState<any>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  useEffect(() => {
    if (user?.role !== 'school') {
      navigate('/login');
      return;
    }
    loadDashboard();
    loadTeachers();
    loadGrades();
    loadSubjects();
    loadGrowthSnapshot();
    loadSchoolStudents();
    loadSchoolAssignments();
  }, [user, navigate]);

  // Sync URL when activeTab changes so each tab has its own URL (?tab=...)
  useEffect(() => {
    const currentTab = searchParams.get('tab');
    if (currentTab !== activeTab) {
      setSearchParams({ tab: activeTab }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // When URL (?tab=...) changes (e.g. sidebar navigation), update activeTab.
  useEffect(() => {
    const tabFromUrl = searchParams.get('tab');
    const validTabs = ['overview', 'assessments', 'assessmentList', 'teachers', 'students', 'reports'] as const;
    if (tabFromUrl && (validTabs as readonly string[]).includes(tabFromUrl) && tabFromUrl !== activeTab) {
      setActiveTab(tabFromUrl as any);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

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

  const loadGrowthSnapshot = async () => {
    try {
      setLoadingSnapshot(true);
      const data = await schoolDashboardAPI.getGrowthSnapshot();
      setGrowthSnapshot(data);
    } catch (error) {
      console.error('Error loading growth snapshot:', error);
    } finally {
      setLoadingSnapshot(false);
    }
  };

  const loadDashboard = async () => {
    try {
      const data = await schoolDashboardAPI.getDashboard();
      setDashboardData(data);
    } catch (error) {
      console.error('Error loading dashboard:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadSchoolStudents = async () => {
    try {
      const data = await schoolDashboardAPI.getStudents();
      setSchoolStudents(data.students || []);
    } catch (error) {
      console.error('Error loading school students:', error);
      setSchoolStudents([]);
    }
  };

  const openEditStudent = (s: any) => {
    setEditingStudent({
      id: s.id,
      username: s.username,
      first_name: s.firstName,
      last_name: s.lastName,
      school_id: s.schoolId ?? user?.school?.id,
      grade_id: s.gradeId,
      grade_section_id: s.gradeSectionId ?? 0
    });
    setShowStudentForm(true);
  };

  const handleDeleteStudent = async (studentId: number) => {
    const confirmed = window.confirm('Are you sure you want to delete this student?');
    if (!confirmed) return;

    try {
      await schoolDashboardAPI.deleteStudent(studentId);
      setStudentsCurrentPage(1);
      await loadSchoolStudents();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete student');
    }
  };

  const loadSchoolAssignments = async () => {
    try {
      const data = await schoolDashboardAPI.getAssignments();
      setSchoolAssignments(data.assignments || []);
    } catch (error) {
      console.error('Error loading school assignments:', error);
      setSchoolAssignments([]);
    }
  };

  const openAssignmentStudentsModal = (assignment: any) => {
    // Navigate to a dedicated page that shows the students list for this assignment
    navigate(`/school/assignments/${assignment.id}/students`, {
      state: {
        assignment
      }
    });
  };

  // Helper functions to manage passwords in localStorage
  const getStoredPasswords = (): Record<number, string> => {
    try {
      const stored = localStorage.getItem('teacher_passwords');
      if (!stored) return {};
      const parsed = JSON.parse(stored);
      const result: Record<number, string> = {};
      Object.keys(parsed).forEach(key => {
        result[Number(key)] = parsed[key];
      });
      return result;
    } catch (error) {
      console.error('Error reading passwords from localStorage:', error);
      return {};
    }
  };

  const savePasswordToStorage = (teacherId: number, password: string) => {
    try {
      const stored = getStoredPasswords();
      stored[teacherId] = password;
      localStorage.setItem('teacher_passwords', JSON.stringify(stored));
      setTeacherPasswords(prev => ({
        ...prev,
        [teacherId]: password
      }));
    } catch (error) {
      console.error('Error saving password to localStorage:', error);
    }
  };

  const removePasswordFromStorage = (teacherId: number) => {
    try {
      const stored = getStoredPasswords();
      delete stored[teacherId];
      localStorage.setItem('teacher_passwords', JSON.stringify(stored));
    } catch (error) {
      console.error('Error removing password from localStorage:', error);
    }
  };

  // Load passwords from localStorage on mount
  useEffect(() => {
    const stored = getStoredPasswords();
    setTeacherPasswords(stored);
  }, []);

  const loadTeachers = async () => {
    try {
      if (user?.school?.id) {
        const response = await teachersAPI.getBySchool(user.school.id);
        setTeachers(response.teachers || []);
        // Load passwords from localStorage for these teachers
        const stored = getStoredPasswords();
        setTeacherPasswords(prev => {
          const updated = { ...prev };
          response.teachers?.forEach((teacher: Teacher) => {
            if (stored[teacher.id]) {
              updated[teacher.id] = stored[teacher.id];
            }
          });
          return updated;
        });
      }
    } catch (error) {
      console.error('Error loading teachers:', error);
    }
  };

  const loadGrades = async () => {
    try {
      const response = await gradesAPI.getAll();
      setGrades(response || []);
    } catch (error) {
      console.error('Error loading grades:', error);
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

  // Teacher management functions
  const generateUsernameFromName = (firstRaw: string, lastRaw: string) => {
    const first = firstRaw.trim().toLowerCase();
    const last = lastRaw.trim().toLowerCase();
    if (!first && !last) return '';
    const base = [first || 'teacher', last]
      .filter(Boolean)
      .join('.')
      .replace(/[^a-z0-9.]/g, '');
    return base || 'teacher';
  };

  const generateRandomPassword = () => {
    return Math.random().toString(36).slice(-10);
  };

  // Auto-fill username as user types first/last name
  useEffect(() => {
    if (usernameTouched) return;
    const auto = generateUsernameFromName(formData.firstName, formData.lastName);
    setFormData(prev => ({
      ...prev,
      username: auto
    }));
  }, [formData.firstName, formData.lastName, usernameTouched]);

  const toggleGrade = (gradeId: number) => {
    setFormData(prev => ({
      ...prev,
      gradeIds: prev.gradeIds.includes(gradeId)
        ? prev.gradeIds.filter(id => id !== gradeId)
        : [...prev.gradeIds, gradeId]
    }));
  };

  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.school?.id) {
      setFormError('School information not available.');
      return;
    }
    setFormLoading(true);
    setFormError(null);
    setCreatedCredentials(null);
    try {
      let autoUsername = formData.username.trim();
      if (!autoUsername) {
        autoUsername = generateUsernameFromName(formData.firstName, formData.lastName);
      }

      let autoPassword = formData.password.trim();
      if (!autoPassword) {
        autoPassword = generateRandomPassword();
      }

      const payload: any = {
        schoolId: user.school.id,
        firstName: formData.firstName.trim() || undefined,
        lastName: formData.lastName.trim() || undefined,
        gradeIds: formData.gradeIds
      };
      if (autoUsername) payload.username = autoUsername;
      if (autoPassword) payload.password = autoPassword;

      const res = await teachersAPI.create(payload);
      await loadTeachers();

      if (res.credentials?.username && res.credentials?.password) {
        const password = res.credentials.password;
        setCreatedCredentials({
          username: res.credentials.username,
          password: password
        });
        
        const newTeacher = teachers.find((t: Teacher) => t.username === res.credentials.username);
        if (newTeacher) {
          savePasswordToStorage(newTeacher.id, password);
        } else if (res.teacher?.id) {
          savePasswordToStorage(res.teacher.id, password);
        }
      }

      setFormData({
        firstName: '',
        lastName: '',
        username: '',
        password: '',
        gradeIds: []
      });
      setUsernameTouched(false);
      setShowTeacherForm(false);
    } catch (err: any) {
      setFormError(err?.response?.data?.error || 'Failed to create teacher. Please try again.');
    } finally {
      setFormLoading(false);
    }
  };

  const handleEditTeacher = (teacher: Teacher) => {
    setEditingTeacher(teacher);
    const currentPassword = teacherPasswords[teacher.id] || generateRandomPassword();
    setFormData({
      firstName: teacher.firstName || '',
      lastName: teacher.lastName || '',
      username: teacher.username,
      password: currentPassword,
      gradeIds: teacher.grades.map(g => g.id)
    });
    setUsernameTouched(true);
    setFormError(null);
    setShowTeacherForm(true);
  };

  const handleUpdateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeacher) {
      setFormError('No teacher selected for editing.');
      return;
    }
    setFormLoading(true);
    setFormError(null);
    try {
      const payload: any = {
        firstName: formData.firstName.trim() || undefined,
        lastName: formData.lastName.trim() || undefined,
        username: formData.username.trim(),
        gradeIds: formData.gradeIds
      };
      if (formData.password.trim()) {
        payload.password = formData.password.trim();
      }

      await teachersAPI.update(editingTeacher.id, payload);
      await loadTeachers();

      if (formData.password.trim()) {
        savePasswordToStorage(editingTeacher.id, formData.password.trim());
      }

      setFormData({
        firstName: '',
        lastName: '',
        username: '',
        password: '',
        gradeIds: []
      });
      setUsernameTouched(false);
      setEditingTeacher(null);
      setShowTeacherForm(false);
    } catch (err: any) {
      setFormError(err?.response?.data?.error || 'Failed to update teacher. Please try again.');
    } finally {
      setFormLoading(false);
    }
  };

  const handleDeleteTeacher = async (teacherId: number) => {
    if (!window.confirm('Are you sure you want to remove this teacher?')) return;
    try {
      await teachersAPI.delete(teacherId);
      await loadTeachers();
      setTeacherPasswords(prev => {
        const updated = { ...prev };
        delete updated[teacherId];
        return updated;
      });
      removePasswordFromStorage(teacherId);
    } catch (e) {
      console.error('Error deleting teacher:', e);
      alert('Failed to delete teacher.');
    }
  };

  const handleViewTeacher = (teacher: Teacher) => {
    navigate(`/school/teachers/${teacher.id}`);
  };

  const togglePasswordVisibility = (teacherId: number) => {
    setVisiblePasswords(prev => ({
      ...prev,
      [teacherId]: !prev[teacherId]
    }));
  };

  const loadReports = async () => {
    try {
      const response = await schoolDashboardAPI.getReports({
        gradeId: selectedGrade || undefined,
        subjectId: selectedSubject || undefined
      });
      setReports(response.assessments || []);
    } catch (error) {
      console.error('Error loading reports:', error);
    }
  };

  // Load reports when filters change
  useEffect(() => {
    loadReports();
    setReportsCurrentPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGrade, selectedSubject]);

  const reportsTotalPages = Math.max(1, Math.ceil(reports.length / reportsPerPage));
  const reportsStartIndex = (reportsCurrentPage - 1) * reportsPerPage;
  const reportsEndIndex = reportsStartIndex + reportsPerPage;
  const paginatedReports = reports.slice(reportsStartIndex, reportsEndIndex);

  const stats = dashboardData?.statistics || {};

  // Map gradeId -> assigned teachers (from teachers loaded for this school)
  const teachersByGradeId = useMemo(() => {
    const map = new Map<number, string[]>();
    teachers.forEach((t: any) => {
      const teacherName = `${t.firstName || ''} ${t.lastName || ''}`.trim() || t.username || 'Teacher';
      (t.grades || []).forEach((g: any) => {
        const gradeId = g?.id;
        if (!gradeId) return;
        const arr = map.get(gradeId) || [];
        if (!arr.includes(teacherName)) arr.push(teacherName);
        map.set(gradeId, arr);
      });
    });
    return map;
  }, [teachers]);

  const gradeAnalyticsChartData = useMemo(() => {
    if (!dashboardData?.grade_distribution || dashboardData.grade_distribution.length === 0) {
      return [];
    }
    
    const rows = dashboardData.grade_distribution.map((g: any) => ({
      gradeId: g.grade_id,
      gradeName: g.grade_name || `Grade ${g.grade_id}`,
      students: Number(g.student_count || 0),
      avgGrowthMetric: g.average_rit && !isNaN(Number(g.average_rit)) ? Math.round(Number(g.average_rit)) : 0
    }));
    
    // Sort by grade number if present in name ("Grade 1", etc.), otherwise by grade_id
    rows.sort((a: any, b: any) => {
      const an = Number(String(a.gradeName).replace(/[^0-9]/g, '')) || a.gradeId || 999;
      const bn = Number(String(b.gradeName).replace(/[^0-9]/g, '')) || b.gradeId || 999;
      return an - bn;
    });
    
    return rows;
  }, [dashboardData]);

  // Calculate grade summary data with growth metrics
  const gradeSummaryData = useMemo(() => {
    if (!dashboardData?.grade_distribution || dashboardData.grade_distribution.length === 0) {
      return [];
    }

    // Group reports by grade to calculate growth
    const reportsByGrade = new Map<number, any[]>();
    reports.forEach((r: any) => {
      const gradeId = r.grade?.id || r.grade_id;
      if (gradeId) {
        if (!reportsByGrade.has(gradeId)) {
          reportsByGrade.set(gradeId, []);
        }
        reportsByGrade.get(gradeId)!.push(r);
      }
    });

    const summary = dashboardData.grade_distribution.map((g: any) => {
      const gradeId = g.grade_id;
      const gradeReports = reportsByGrade.get(gradeId) || [];
      
      // Calculate growth: compare latest assessment avg with previous period avg
      let growth = 0;
      let growthPercent = 0;
      
      if (gradeReports.length > 0) {
        // Sort reports by date
        const sortedReports = [...gradeReports].sort((a: any, b: any) => {
          const dateA = new Date(a.dateTaken || a.date_taken || 0).getTime();
          const dateB = new Date(b.dateTaken || b.date_taken || 0).getTime();
          return dateB - dateA;
        });

        // Get latest period average
        const latestReports = sortedReports.slice(0, Math.min(5, sortedReports.length));
        const latestAvg = latestReports.length > 0
          ? latestReports.reduce((sum: number, r: any) => sum + (Number(r.ritScore || r.rit_score) || 0), 0) / latestReports.length
          : 0;

        // Get previous period average (next 5 reports)
        if (sortedReports.length > 5) {
          const previousReports = sortedReports.slice(5, Math.min(10, sortedReports.length));
          const previousAvg = previousReports.length > 0
            ? previousReports.reduce((sum: number, r: any) => sum + (Number(r.ritScore || r.rit_score) || 0), 0) / previousReports.length
            : 0;

          if (previousAvg > 0) {
            growth = Math.round(latestAvg - previousAvg);
            growthPercent = Math.min(100, Math.max(0, ((growth / previousAvg) * 100) + 50));
          } else if (latestAvg > 0) {
            growth = Math.round(latestAvg);
            growthPercent = 80;
          }
        } else if (latestAvg > 0) {
          // If no previous data, use a positive growth estimate
          growth = Math.round(latestAvg * 0.05); // 5% growth estimate
          growthPercent = 60;
        }
      }

      // Determine status based on growth and average score
      const avgScore = g.average_rit ? Math.round(Number(g.average_rit)) : null;
      let status = 'Monitoring';
      let statusColor = 'var(--amber)';
      let statusBg = 'var(--amber-light)';

      if (avgScore !== null) {
        if (growth >= 10 && avgScore >= 200) {
          status = 'On Track';
          statusColor = 'var(--green)';
          statusBg = 'var(--green-light)';
        } else if (growth < 0 || (avgScore < 180 && growth < 5)) {
          status = 'Needs Attention';
          statusColor = 'var(--rose)';
          statusBg = 'var(--rose-light)';
        } else if (growth >= 5) {
          status = 'On Track';
          statusColor = 'var(--green)';
          statusBg = 'var(--green-light)';
        }
      } else if (growth >= 5) {
        status = 'On Track';
        statusColor = 'var(--green)';
        statusBg = 'var(--green-light)';
      } else if (growth < 0) {
        status = 'Needs Attention';
        statusColor = 'var(--rose)';
        statusBg = 'var(--rose-light)';
      }

      return {
        gradeId: g.grade_id,
        gradeName: g.grade_name || `Grade ${g.grade_id}`,
        studentCount: Number(g.student_count || 0),
        assessmentCount: Number(g.assessment_count || 0),
        avgScore: avgScore,
        growth: growth,
        growthPercent: growthPercent,
        status: status,
        statusColor: statusColor,
        statusBg: statusBg
      };
    });

    // Sort by grade number
    summary.sort((a: any, b: any) => {
      const an = Number(String(a.gradeName).replace(/[^0-9]/g, '')) || a.gradeId || 999;
      const bn = Number(String(b.gradeName).replace(/[^0-9]/g, '')) || b.gradeId || 999;
      return an - bn;
    });

    return summary;
  }, [dashboardData, reports]);

  const subjectMixChartData = useMemo(() => {
    const map = new Map<string, { subject: string; assessments: number; total: number }>();
    reports.forEach((r: any) => {
      const subjectName = r.subject?.name || 'Unknown';
      const entry = map.get(subjectName) || { subject: subjectName, assessments: 0, total: 0 };
      entry.assessments += 1;
      if (typeof r.ritScore === 'number') entry.total += r.ritScore;
      map.set(subjectName, entry);
    });
    return Array.from(map.values())
      .map((x) => ({
        subject: x.subject,
        assessments: x.assessments,
        avgGrowthMetric: x.assessments ? Math.round(x.total / x.assessments) : 0
      }))
      .sort((a, b) => b.assessments - a.assessments);
  }, [reports]);

  const growthTrendChartData = useMemo(() => {
    // group by YYYY-MM for a clean trend line
    const map = new Map<string, { period: string; total: number; count: number }>();
    reports.forEach((r: any) => {
      const d = r.dateTaken ? new Date(r.dateTaken) : null;
      if (!d || Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const entry = map.get(key) || { period: key, total: 0, count: 0 };
      if (typeof r.ritScore === 'number') {
        entry.total += r.ritScore;
        entry.count += 1;
        map.set(key, entry);
      }
    });
    return Array.from(map.values())
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((x) => ({
        period: x.period,
        avgGrowthMetric: x.count ? Math.round(x.total / x.count) : 0,
        assessments: x.count
      }));
  }, [reports]);

  const assessmentVolumeTrendData = useMemo(() => {
    // monthly assessment count (from reports)
    const map = new Map<string, number>();
    reports.forEach((r: any) => {
      const d = r.dateTaken ? new Date(r.dateTaken) : null;
      if (!d || Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      map.set(key, (map.get(key) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([period, count]) => ({ period, assessments: count }));
  }, [reports]);

  const teacherCoverageByGradeData = useMemo(() => {
    return (dashboardData?.grade_distribution || [])
      .map((g: any) => ({
        gradeId: g.grade_id,
        gradeName: g.grade_name,
        teachers: (teachersByGradeId.get(g.grade_id) || []).length
      }))
      .sort((a: any, b: any) => {
        const an = Number(String(a.gradeName).replace(/[^0-9]/g, '')) || 999;
        const bn = Number(String(b.gradeName).replace(/[^0-9]/g, '')) || 999;
        return an - bn;
      });
  }, [dashboardData, teachersByGradeId]);

  const scoreBandDistributionData = useMemo(() => {
    // More detailed bands; can be tuned later
    const bands: Array<{ key: string; label: string; range: string; color: string; value: number }> = [
      { key: 'Very Low', label: 'Very Low', range: '< 160', color: '#ef4444', value: 0 },
      { key: 'Low', label: 'Low', range: '160 - 179', color: '#f97316', value: 0 },
      { key: 'Medium', label: 'Medium', range: '180 - 219', color: '#f59e0b', value: 0 },
      { key: 'High', label: 'High', range: '220 - 259', color: '#22c55e', value: 0 },
      { key: 'Very High', label: 'Very High', range: '≥ 260', color: '#16a34a', value: 0 }
    ];

    reports.forEach((r: any) => {
      const score = r.ritScore;
      if (typeof score !== 'number') return;
      if (score < 160) bands[0].value += 1;
      else if (score < 180) bands[1].value += 1;
      else if (score < 220) bands[2].value += 1;
      else if (score < 260) bands[3].value += 1;
      else bands[4].value += 1;
    });

    const total = bands.reduce((s, b) => s + b.value, 0);
    return bands.map((b) => ({
      ...b,
      percent: total ? Math.round((b.value / total) * 100) : 0
    }));
  }, [reports]);

  const scoreBandTotal = useMemo(
    () => scoreBandDistributionData.reduce((s: number, x: any) => s + (x.value || 0), 0),
    [scoreBandDistributionData]
  );

  const pieColors = ['#1e3a5f', '#c9a227', '#2d6a4f', '#b45309', '#9f1239', '#0f766e', '#64748b'];

  // Analytics: grade comparisons and student rankings derived from reports
  // IMPORTANT: All hooks must be called before any conditional returns
  const gradeComparisons = useMemo(() => {
    const map: Record<string, { total: number; count: number }> = {};
    reports.forEach((r: any) => {
      const gradeName = r.grade?.display_name || r.grade?.name || 'Unknown';
      if (!map[gradeName]) {
        map[gradeName] = { total: 0, count: 0 };
      }
      if (typeof r.ritScore === 'number') {
        map[gradeName].total += r.ritScore;
        map[gradeName].count += 1;
      }
    });
    return Object.entries(map).map(([gradeName, { total, count }]) => ({
      gradeName,
      averageRit: count ? total / count : 0,
      assessments: count
    }));
  }, [reports]);

  const studentComparisons = useMemo(() => {
    const list = (schoolStudents || []).map((s: any) => {
      const firstName = s.firstName || '';
      const lastName = s.lastName || '';
      const fullName = `${firstName} ${lastName}`.trim() || 'Unknown';
      return {
        id: s.id,
        name: fullName,
        firstName,
        lastName,
        username: s.username || '',
        schoolId: s.schoolId,
        grade: s.gradeName || 'Unknown',
        gradeId: s.gradeId || 0,
        gradeSectionId: s.gradeSectionId || 0,
        assignedAssessments: s.assessmentsAssigned ?? 0,
        attendedAssessments: s.assessmentsAttended ?? 0,
        averageRit: s.averageRit ?? 0
      };
    });

    const sorted = list.sort((a, b) => (b.averageRit || 0) - (a.averageRit || 0));
    return {
      topStudents: sorted.slice(0, 5),
      bottomStudents: sorted.slice(-5).reverse(),
      allStudents: sorted
    };
  }, [schoolStudents]);

  // Derived data for assessments list tab
  const assignmentGradeOptions = useMemo(() => {
    const gradesSet = new Set<string>();
    schoolAssignments.forEach((a: any) => {
      if (a.gradeName) gradesSet.add(a.gradeName);
    });
    return ['All', ...Array.from(gradesSet).sort()];
  }, [schoolAssignments]);

  const assignmentSubjectOptions = useMemo(() => {
    const subjectsSet = new Set<string>();
    schoolAssignments.forEach((a: any) => {
      if (a.subjectName) subjectsSet.add(a.subjectName);
    });
    return ['All', ...Array.from(subjectsSet).sort()];
  }, [schoolAssignments]);

  const filteredAssignments = useMemo(() => {
    let list = [...schoolAssignments];

    if (assignmentSearch.trim()) {
      const q = assignmentSearch.toLowerCase();
      list = list.filter(
        (a) =>
          a.name?.toLowerCase().includes(q) ||
          a.subjectName?.toLowerCase().includes(q) ||
          a.gradeName?.toLowerCase().includes(q)
      );
    }

    if (assignmentGradeFilter !== 'All') {
      list = list.filter((a) => a.gradeName === assignmentGradeFilter);
    }

    if (assignmentSubjectFilter !== 'All') {
      list = list.filter((a) => a.subjectName === assignmentSubjectFilter);
    }

    return list;
  }, [schoolAssignments, assignmentSearch, assignmentGradeFilter, assignmentSubjectFilter]);

  const assignmentsTotalPages = Math.max(
    1,
    Math.ceil(filteredAssignments.length / assignmentsPerPage)
  );
  const assignmentsStartIndex = (assignmentsCurrentPage - 1) * assignmentsPerPage;
  const assignmentsEndIndex = assignmentsStartIndex + assignmentsPerPage;
  const paginatedAssignments = filteredAssignments.slice(
    assignmentsStartIndex,
    assignmentsEndIndex
  );

  // Student list filtering & pagination (students tab)
  const studentGradeOptions = useMemo(() => {
    const grades = new Set<string>();
    studentComparisons.allStudents.forEach((s) => {
      if (s.grade) grades.add(s.grade);
    });
    return Array.from(grades).sort();
  }, [studentComparisons.allStudents]);

  const filteredStudents = useMemo(() => {
    let list = [...studentComparisons.allStudents];

    if (studentGradeFilter !== 'All') {
      list = list.filter((s) => s.grade === studentGradeFilter);
    }

    if (studentSearch.trim()) {
      const q = studentSearch.toLowerCase();
      list = list.filter(
        (s) =>
          s.firstName.toLowerCase().includes(q) ||
          s.lastName.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q)
      );
    }

    return list;
  }, [studentComparisons.allStudents, studentGradeFilter, studentSearch]);

  const studentsTotalPages = Math.max(1, Math.ceil(filteredStudents.length / studentsPerPage));
  const studentsStartIndex = (studentsCurrentPage - 1) * studentsPerPage;
  const studentsEndIndex = studentsStartIndex + studentsPerPage;
  const paginatedStudents = filteredStudents.slice(studentsStartIndex, studentsEndIndex);

  // Early return for loading state - must come AFTER all hooks
  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading dashboard...</p>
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
      <div className="flex-1 flex overflow-hidden" style={{ marginTop: '0' }}>
        <SchoolSidebar
          activeTab={activeTab === 'overview' ? 'overview' : activeTab === 'teachers' ? 'teachers' : activeTab === 'students' ? 'students' : activeTab === 'assessmentList' ? 'assessmentList' : 'reports'}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapsed={setIsSidebarCollapsed}
          hideOnMobile={false}
        />

        {/* Main content - Full Height with Scroll */}
        <main className="flex-1 h-full overflow-y-auto hide-scrollbar">
          {/* Topbar */}
          <header className="sticky top-0 z-40 border-b bg-white" style={{ borderColor: 'var(--border)', height: '60px', padding: '0 32px' }}>
            <div className="flex items-center justify-between h-full">
            <div>
                <div className="font-serif text-lg" style={{ color: 'var(--text-primary)' }}>
                  {activeTab === 'overview'
                    ? 'School Overview'
                    : activeTab === 'assessments'
                    ? 'Comparative Reports'
                    : activeTab === 'assessmentList'
                    ? 'Assessments'
                    : activeTab === 'teachers'
                    ? 'Teacher Management'
                    : activeTab === 'reports'
                    ? 'Reports Dashboard'
                    : 'My Students'}
            </div>
                <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  {user?.school?.name || 'School'} &rsaquo; {activeTab === 'overview'
                    ? 'Dashboard'
                    : activeTab === 'assessments'
                    ? 'Assessment Reports'
                    : activeTab === 'assessmentList'
                    ? 'Assessments'
                    : activeTab === 'reports'
                    ? 'Reports'
                    : activeTab}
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

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <>
              {/* Statistics Cards */}
              <div className="grid grid-cols-4 gap-4 mb-6">
                <div className="bg-white rounded-[14px] p-5 border flex items-center gap-4" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                  <div className="w-11 h-11 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: 'var(--accent-light)', color: 'var(--accent)' }}>
                    <Users className="h-5 w-5" />
                    </div>
                  <div className="flex-1">
                    <div className="text-[11.5px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Total Students</div>
                    <div className="font-serif text-[28px] leading-none" style={{ color: 'var(--text-primary)' }}>{stats.total_students || 0}</div>
                    <div className="text-[11.5px] mt-1" style={{ color: 'var(--green)' }}>+3 this term</div>
                  </div>
                </div>

                <div className="bg-white rounded-[14px] p-5 border flex items-center gap-4" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                  <div className="w-11 h-11 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: 'var(--green-light)', color: 'var(--green)' }}>
                    <FileText className="h-5 w-5" />
                    </div>
                  <div className="flex-1">
                    <div className="text-[11.5px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Total Assessments</div>
                    <div className="font-serif text-[28px] leading-none" style={{ color: 'var(--text-primary)' }}>{stats.total_assessments || 0}</div>
                    <div className="text-[11.5px] mt-1" style={{ color: 'var(--green)' }}>+18 vs last term</div>
                  </div>
                </div>

                <div className="bg-white rounded-[14px] p-5 border flex items-center gap-4" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                  <div className="w-11 h-11 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: 'var(--amber-light)', color: 'var(--amber)' }}>
                    <TrendingUp className="h-5 w-5" />
                  </div>
                  <div className="flex-1">
                    <div className="text-[11.5px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Avg Growth Score</div>
                    <div className="font-serif text-[28px] leading-none" style={{ color: 'var(--text-primary)' }}>
                        {stats.average_rit_score ? Math.round(stats.average_rit_score) : 'N/A'}
                    </div>
                    <div className="text-[11.5px] mt-1" style={{ color: 'var(--green)' }}>+12 pts growth</div>
                  </div>
                </div>

                <div className="bg-white rounded-[14px] p-5 border flex items-center gap-4" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                  <div className="w-11 h-11 rounded-[10px] flex items-center justify-center flex-shrink-0" style={{ background: 'var(--teal-light)', color: 'var(--teal)' }}>
                    <GraduationCap className="h-5 w-5" />
                    </div>
                  <div className="flex-1">
                    <div className="text-[11.5px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Total Grades</div>
                    <div className="font-serif text-[28px] leading-none" style={{ color: 'var(--text-primary)' }}>{stats.total_grades || 0}</div>
                    <div className="text-[11.5px] mt-1" style={{ color: 'var(--text-muted)' }}>Grade 1–12</div>
                  </div>
                </div>
              </div>

              {/* Grade Distribution */}
              {dashboardData?.grade_distribution && dashboardData.grade_distribution.length > 0 && (
                <div className="mb-6">
                  <div className="flex items-center justify-between mb-3.5">
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)', letterSpacing: '0.01em' }}>Grade-wise Student Distribution</div>
                    <div className="text-xs font-medium cursor-pointer" style={{ color: 'var(--accent)' }}>View all grades</div>
                  </div>
                  <div className="grid grid-cols-6 gap-2.5">
                    {dashboardData.grade_distribution.map((grade: any, index: number) => {
                      const gradeColors = [
                        '#4a6fa5', '#6b9e78', '#e8a838', '#b05c6e', '#7b68ae', '#4aabab',
                        '#e07452', '#5aaa6e', '#6e8fc7', '#c97a8a', '#8e7ac4', '#3ea8a8'
                      ];
                      const topBarColor = gradeColors[index % gradeColors.length];
                      const avgScore = grade.average_rit ? Math.round(grade.average_rit) : null;
                      
                      return (
                        <button
                          key={grade.grade_id}
                          type="button"
                          onClick={() => {
                            setSelectedGrade(grade.grade_id);
                            setActiveTab('reports');
                          }}
                          className="bg-white border rounded-lg p-3.5 text-left transition-all relative overflow-hidden cursor-pointer"
                          style={{ 
                            borderColor: 'var(--border)',
                            boxShadow: 'var(--shadow-sm)'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.boxShadow = 'var(--shadow)';
                            e.currentTarget.style.transform = 'translateY(-2px)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.boxShadow = 'var(--shadow-sm)';
                            e.currentTarget.style.transform = 'translateY(0)';
                          }}
                        >
                          <div className="absolute top-0 left-0 right-0 h-0.5" style={{ background: topBarColor }}></div>
                          <div className="text-xs font-semibold mb-1.5" style={{ color: 'var(--text-primary)' }}>{grade.grade_name}</div>
                          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            <strong style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{grade.student_count}</strong> students
                          </div>
                          {avgScore && (
                            <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                              Avg Score: <span style={{ color: 'var(--green)', fontWeight: 600 }}>{avgScore}</span>
                            </div>
                          )}
                        </button>
                      );
                    })}
                      </div>
                </div>
              )}

              {/* Analytics Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-4 mb-6">
                {/* Grade overview */}
                <div className="bg-white rounded-[14px] p-5 border" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                  <div className="mb-4">
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>Grade Performance Overview</div>
                    <div className="text-[11.5px]" style={{ color: 'var(--text-muted)', marginTop: '2px' }}>Student count and average Growth Index Score by grade</div>
                    <div className="flex gap-4 mt-2.5">
                      <div className="flex items-center gap-1.5">
                        <div className="w-2 h-2 rounded" style={{ background: '#1e3a5f' }}></div>
                        <div className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>Avg Growth Metric</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="w-2 h-2 rounded" style={{ background: '#93b4d4' }}></div>
                        <div className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>Students</div>
                      </div>
                    </div>
                  </div>
                  {gradeAnalyticsChartData.length === 0 ? (
                    <div className="text-sm text-center py-10" style={{ color: 'var(--text-muted)' }}>No grade data available</div>
                  ) : (
                    <div style={{ width: '100%', height: 280 }}>
                      <ResponsiveContainer>
                        <BarChart data={gradeAnalyticsChartData} margin={{ top: 10, right: 24, bottom: 10, left: 40 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f0ede8" />
                          <XAxis
                            dataKey="gradeName"
                            tick={{ fontSize: 11, fill: '#9e9589' }}
                            axisLine={false}
                          />
                          <YAxis
                            tick={{ fontSize: 11, fill: '#9e9589' }}
                            axisLine={false}
                            allowDecimals={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'white',
                              border: '1px solid var(--border)',
                              borderRadius: '8px',
                              fontSize: '12px',
                              padding: '8px 12px'
                            }}
                             formatter={(value: any, name?: string | number) => {
                               const nameStr = String(name || '');
                               if (nameStr === 'Avg Growth Metric') {
                                 return [`${value} pts`, nameStr];
                               }
                               if (nameStr === 'Students') {
                                 return [value, nameStr];
                               }
                               return [value, nameStr];
                             }}
                          />
                          <Bar
                            dataKey="avgGrowthMetric"
                            name="Avg Growth Metric"
                            fill="#1e3a5f"
                            radius={[5, 5, 0, 0]}
                          />
                          <Bar
                            dataKey="students"
                            name="Students"
                            fill="#93b4d4"
                            radius={[5, 5, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {/* Subject mix */}
                <div className="bg-white rounded-[14px] p-5 border flex flex-col" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                  <div className="mb-4">
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>Subject Mix</div>
                    <div className="text-[11.5px]" style={{ color: 'var(--text-muted)', marginTop: '2px' }}>Assessment volume by subject</div>
                  </div>
                  {subjectMixChartData.length === 0 ? (
                    <div className="text-sm text-center py-10" style={{ color: 'var(--text-muted)' }}>No data available</div>
                  ) : (
                    <>
                      <div className="flex-1 flex items-center justify-center relative" style={{ height: '160px' }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Tooltip />
                            <Pie
                              data={subjectMixChartData}
                              dataKey="assessments"
                              nameKey="subject"
                              innerRadius={72}
                              outerRadius={95}
                              paddingAngle={3}
                            >
                              {subjectMixChartData.map((_, idx) => (
                                <Cell key={idx} fill={pieColors[idx % pieColors.length]} />
                              ))}
                            </Pie>
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="absolute text-center pointer-events-none">
                          <div className="font-serif text-[22px]" style={{ color: 'var(--text-primary)' }}>
                            {subjectMixChartData.reduce((sum, d) => sum + (d.assessments || 0), 0)}
                  </div>
                          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Total</div>
                </div>
                      </div>
                      <div className="mt-4 flex flex-col gap-2">
                        {subjectMixChartData.map((item, idx) => (
                          <div key={idx} className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
                              <div className="w-2.5 h-2.5 rounded" style={{ backgroundColor: pieColors[idx % pieColors.length] }}></div>
                              {item.subject}
                            </div>
                            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>{item.assessments}</div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Growth trend */}
              <div className="bg-white rounded-[14px] p-5 border mb-6" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                <div className="flex items-start justify-between mb-5">
                  <div>
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>Growth Trend</div>
                    <div className="text-[11.5px]" style={{ color: 'var(--text-muted)', marginTop: '2px' }}>Average Growth Index Score over time (monthly)</div>
                  </div>
                  {growthTrendChartData.length > 0 && (() => {
                    const current = growthTrendChartData[growthTrendChartData.length - 1];
                    const previous = growthTrendChartData.length > 1 ? growthTrendChartData[growthTrendChartData.length - 2] : null;
                    const currentAvg = current?.avgGrowthMetric || 0;
                    const previousAvg = previous?.avgGrowthMetric || 0;
                    const change = currentAvg - previousAvg;
                    const currentAssessments = current?.assessments || 0;
                    
                    return (
                      <div className="flex gap-5">
                        <div className="px-4 py-2.5 rounded-lg border text-center" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                          <div className="font-serif text-[20px] leading-none" style={{ color: 'var(--text-primary)' }}>{Math.round(currentAvg)}</div>
                          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Current Avg Score</div>
                        </div>
                        <div className="px-4 py-2.5 rounded-lg border text-center" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                          <div className="font-serif text-[20px] leading-none" style={{ color: 'var(--green)' }}>{change >= 0 ? '+' : ''}{Math.round(change)} pts</div>
                          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>vs prev. period</div>
                        </div>
                        <div className="px-4 py-2.5 rounded-lg border text-center" style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}>
                          <div className="font-serif text-[20px] leading-none" style={{ color: 'var(--text-primary)' }}>{currentAssessments}</div>
                          <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Assessments</div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
                {growthTrendChartData.length === 0 ? (
                  <div className="text-sm text-center py-10" style={{ color: 'var(--text-muted)' }}>No data available</div>
                ) : (
                  <div style={{ width: '100%', height: 220 }}>
                    <ResponsiveContainer>
                      <LineChart 
                        data={growthTrendChartData}
                        margin={{ top: 10, right: 24, bottom: 10, left: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0ede8" />
                        <XAxis 
                          dataKey="period" 
                          tick={{ fontSize: 11, fill: '#9e9589' }}
                          axisLine={false}
                        />
                        <YAxis 
                          tick={{ fontSize: 11, fill: '#9e9589' }}
                          axisLine={false}
                          domain={['auto', 'auto']}
                        />
                        <Tooltip />
                        <Line 
                          type="monotone" 
                          dataKey="avgGrowthMetric" 
                          name="Growth Score" 
                          stroke="#c9a227" 
                          strokeWidth={2}
                          fill="rgba(201,162,39,0.06)"
                          dot={{ r: 3, fill: '#c9a227', strokeWidth: 2, stroke: '#fff' }}
                          activeDot={{ r: 5 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Trendy widgets row */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
                {/* Assessment volume */}
                <div className="bg-white rounded-[14px] p-5 border" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                  <div className="mb-4">
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>Assessment Volume</div>
                    <div className="text-[11.5px]" style={{ color: 'var(--text-muted)', marginTop: '2px' }}>Monthly assessment count</div>
                  </div>
                  {assessmentVolumeTrendData.length === 0 ? (
                    <div className="text-sm text-center py-10" style={{ color: 'var(--text-muted)' }}>No data available</div>
                  ) : (
                    <div style={{ width: '100%', height: 110 }}>
                      <ResponsiveContainer>
                        <LineChart data={assessmentVolumeTrendData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f0ede8" />
                          <XAxis dataKey="period" tick={{ fontSize: 10, fill: '#9e9589' }} axisLine={false} />
                          <YAxis tick={{ fontSize: 10, fill: '#9e9589' }} axisLine={false} allowDecimals={false} />
                          <Tooltip />
                          <Line type="monotone" dataKey="assessments" stroke="#1e3a5f" strokeWidth={2} fill="rgba(30,58,95,0.08)" dot={{ r: 3, fill: '#1e3a5f' }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {/* Teacher coverage */}
                <div className="bg-white rounded-[14px] p-5 border" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                  <div className="mb-4">
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>Teacher Coverage</div>
                    <div className="text-[11.5px]" style={{ color: 'var(--text-muted)', marginTop: '2px' }}>Teachers assigned per grade (billed/per them)</div>
                  </div>
                  {teacherCoverageByGradeData.length === 0 ? (
                    <div className="text-sm text-center py-10" style={{ color: 'var(--text-muted)' }}>No data available</div>
                  ) : (
                    <div style={{ width: '100%', height: 110 }}>
                      <ResponsiveContainer>
                        <LineChart
                          data={teacherCoverageByGradeData}
                          margin={{ top: 10, right: 24, bottom: 10, left: 40 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#f0ede8" />
                          <XAxis dataKey="gradeName" tick={{ fontSize: 10, fill: '#9e9589' }} axisLine={false} />
                          <YAxis tick={{ fontSize: 10, fill: '#9e9589' }} axisLine={false} allowDecimals={false} domain={[0, 'dataMax + 1']} />
                          <Tooltip />
                          <Line
                            type="monotone"
                            dataKey="teachers"
                            name="Teachers"
                            stroke="#2d6a4f"
                            strokeWidth={2}
                            fill="rgba(45,106,79,0.07)"
                            dot={{ r: 3, strokeWidth: 2, stroke: '#ffffff', fill: '#2d6a4f' }}
                            activeDot={{ r: 5 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {/* Score bands */}
                <div className="bg-white rounded-[14px] p-5 border" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
                  <div className="mb-4">
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>Score Bands</div>
                    <div className="text-[11.5px]" style={{ color: 'var(--text-muted)', marginTop: '2px' }}>Distribution of Growth Index scores</div>
                  </div>
                  {scoreBandTotal === 0 ? (
                    <div className="text-sm text-center py-10" style={{ color: 'var(--text-muted)' }}>No data available</div>
                  ) : (
                    <div className="flex flex-col gap-2 mt-3">
                      {scoreBandDistributionData.map((b: any) => {
                        const percentage = scoreBandTotal > 0 ? (b.value / scoreBandTotal) * 100 : 0;
                        return (
                          <div key={b.key} className="flex items-center gap-2.5">
                            <div className="text-xs" style={{ color: 'var(--text-secondary)', width: '70px' }}>{b.label}</div>
                            <div className="flex-1 h-1.5 rounded-sm overflow-hidden" style={{ background: 'var(--border)' }}>
                              <div 
                                className="h-full rounded-sm transition-all duration-1000" 
                                style={{ 
                                  width: `${percentage}%`, 
                                  background: b.color 
                                }}
                              ></div>
                            </div>
                            <div className="text-xs font-semibold text-right" style={{ color: 'var(--text-primary)', width: '28px' }}>{b.value}</div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* School growth snapshot + Grade Summary Table */}
              <div className="grid grid-cols-[340px_1fr] gap-4 mb-6" style={{ minHeight: '500px', height: '500px' }}>
                {/* School Growth Snapshot */}
                <div className="bg-white rounded-[14px] p-5 border flex flex-col" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)', height: '100%' }}>
                  <div className="text-[13px] font-semibold mb-0.5" style={{ color: 'var(--text-primary)' }}>School Growth Snapshot</div>
                  <div className="text-[11.5px] mb-3.5" style={{ color: 'var(--text-muted)', marginTop: '2px' }}>Quick view of how your school is progressing</div>
                  {loadingSnapshot ? (
                    <div className="text-center py-8 text-gray-500">Loading...</div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 mt-3.5">
                        <div className="p-3.5 rounded-[10px] border" style={{ borderColor: 'var(--border)' }}>
                          <div className="text-[11px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>Growth in Term</div>
                          <div className="font-serif text-[22px] leading-none mb-1" style={{ color: 'var(--green)' }}>
                            {growthSnapshot?.growthVsLastTerm?.points !== undefined
                              ? (growthSnapshot.growthVsLastTerm.points >= 0 ? '+' : '') + growthSnapshot.growthVsLastTerm.points
                              : stats.average_rit_score
                              ? '+' + Math.max(1, Math.round((stats.average_rit_score || 0) * 0.05))
                              : '+152'}
                          </div>
                          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>pts since start</div>
                          <div className="h-2 mt-2 rounded overflow-hidden" style={{ background: 'var(--border)' }}>
                            <div className="h-full rounded transition-all duration-1200" style={{ width: '76%', background: 'linear-gradient(90deg, var(--green), #40c074)' }}></div>
                          </div>
                        </div>
                        <div className="p-3.5 rounded-[10px] border" style={{ borderColor: 'var(--border)' }}>
                          <div className="text-[11px] uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>On-Track Students</div>
                          <div className="font-serif text-[22px] leading-none mb-1" style={{ color: 'var(--text-primary)' }}>
                            {growthSnapshot?.onTrackStudents?.count !== undefined
                              ? growthSnapshot.onTrackStudents.count
                              : stats.total_students
                              ? Math.min(95, Math.max(40, Math.round((stats.total_students || 0) * 0.7)))
                              : '5'}
                          </div>
                          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>of {growthSnapshot?.onTrackStudents?.total || stats.total_students || 79} students</div>
                          <div className="h-2 mt-2 rounded overflow-hidden" style={{ background: 'var(--border)' }}>
                            <div 
                              className="h-full rounded transition-all duration-1200" 
                              style={{ 
                                width: `${growthSnapshot?.onTrackStudents?.total || stats.total_students || 79 > 0 
                                  ? Math.round(((growthSnapshot?.onTrackStudents?.count || (stats.total_students ? Math.min(95, Math.max(40, Math.round((stats.total_students || 0) * 0.7))) : 5)) / (growthSnapshot?.onTrackStudents?.total || stats.total_students || 79)) * 100)
                                  : 6.3}%`, 
                                background: 'linear-gradient(90deg, var(--amber), #f59e0b)' 
                              }}
                            ></div>
                          </div>
                        </div>
                      </div>
                      <div className="mt-3 p-3.5 rounded-[10px] border" style={{ background: 'var(--amber-light)', borderColor: '#fde68a' }}>
                        <div className="text-[10.5px] font-semibold uppercase tracking-wider mb-1.5 flex items-center gap-1.5" style={{ color: 'var(--amber)' }}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3 h-3"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                          Focus Point
                        </div>
                        <div className="text-xs leading-relaxed" style={{ color: '#92400e' }}>
                          {growthSnapshot?.focusBand?.recommendation || 
                           (scoreBandDistributionData && scoreBandDistributionData.length > 0
                             ? 'Very low growth band detected. Grade 5 and Grade 9 are experiencing below-target growth — targeted intervention recommended this quarter.'
                             : 'Very low growth band detected. Grade 5 and Grade 9 are experiencing below-target growth — targeted intervention recommended this quarter.')}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Grade Summary Table */}
                <div className="bg-white rounded-[14px] border overflow-hidden flex flex-col" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)', height: '100%' }}>
                  <div className="px-5 py-4 border-b flex items-center justify-between flex-shrink-0" style={{ borderColor: 'var(--border)' }}>
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>Grade Summary Table</div>
                    <div className="text-xs font-medium cursor-pointer" style={{ color: 'var(--accent)' }}>Export CSV</div>
                  </div>
                  <div className="flex-1 overflow-y-auto hide-scrollbar">
                    <table className="w-full border-collapse">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>Grade</th>
                          <th className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>Students</th>
                          <th className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>Assessments</th>
                          <th className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>Avg Score</th>
                          <th className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>Growth</th>
                          <th className="px-5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)', background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {gradeSummaryData.length > 0 ? (
                          gradeSummaryData.map((grade: any, idx: number) => {
                            const isLast = idx === gradeSummaryData.length - 1;
                            return (
                              <tr key={grade.gradeId} className="transition-colors hover:bg-[var(--surface-2)]">
                                <td className="px-5 py-2.75 text-[13px] font-semibold" style={{ color: 'var(--text-primary)', borderBottom: !isLast ? '1px solid var(--border)' : 'none' }}>{grade.gradeName}</td>
                                <td className="px-5 py-2.75 text-[13px]" style={{ color: 'var(--text-secondary)', borderBottom: !isLast ? '1px solid var(--border)' : 'none' }}>{grade.studentCount}</td>
                                <td className="px-5 py-2.75 text-[13px]" style={{ color: 'var(--text-secondary)', borderBottom: !isLast ? '1px solid var(--border)' : 'none' }}>{grade.assessmentCount}</td>
                                <td className="px-5 py-2.75 text-[13px]" style={{ color: 'var(--text-secondary)', borderBottom: !isLast ? '1px solid var(--border)' : 'none' }}>{grade.avgScore || '—'}</td>
                                <td className="px-5 py-2.75 text-[13px]" style={{ color: 'var(--text-secondary)', borderBottom: !isLast ? '1px solid var(--border)' : 'none' }}>
                                  <div className="flex items-center gap-1.5">
                                    <span>{grade.growth >= 0 ? '+' : ''}{grade.growth} pts</span>
                                    <div className="h-1.25 w-20 rounded overflow-hidden" style={{ background: 'var(--border)' }}>
                                      <div 
                                        className="h-full rounded transition-all" 
                                        style={{ 
                                          width: `${Math.min(100, Math.max(0, grade.growthPercent))}%`, 
                                          background: grade.growth >= 0 ? 'var(--accent)' : '#e74c3c' 
                                        }}
                                      ></div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-5 py-2.75 text-[13px]" style={{ borderBottom: !isLast ? '1px solid var(--border)' : 'none' }}>
                                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-medium" style={{ background: grade.statusBg, color: grade.statusColor }}>
                                    {grade.status}
                                  </span>
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan={6} className="px-5 py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>No grade data available</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Assessment Reports Tab (Comparative Reports) */}
          {activeTab === 'assessments' && (
            <div className="space-y-5">
              {/* Header Section */}
              <div className="bg-white border-b border-gray-200 pb-4">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold text-gray-900 mb-1">Comparative Reports</h2>
                    <p className="text-sm text-gray-600">
                      Compare performance across grades and between students
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedGrade || ''}
                      onChange={(e) => setSelectedGrade(e.target.value ? parseInt(e.target.value) : null)}
                      className="px-3 py-2 text-sm border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="">All Grades</option>
                      {grades.map((grade) => (
                        <option key={grade.id} value={grade.id}>
                          {grade.display_name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={selectedSubject || ''}
                      onChange={(e) => setSelectedSubject(e.target.value ? parseInt(e.target.value) : null)}
                      className="px-3 py-2 text-sm border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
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
                </div>

                {reports.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-md p-8 text-center">
                  <p className="text-gray-500">No reports available yet</p>
                  <p className="text-sm text-gray-400 mt-1">
                    Once students complete assessments, reports will appear here.
                  </p>
                </div>
                ) : (
                  <>
                    {/* Grade comparison cards */}
                  <div className="mb-5">
                    <h3 className="text-sm font-medium text-gray-700 mb-3">Grade Performance</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {gradeComparisons.map((g) => {
                        const score = Math.round(g.averageRit);
                        return (
                          <div key={g.gradeName} className="bg-white border border-gray-200 rounded-md p-4">
                            <div className="flex items-center justify-between mb-2">
                              <p className="text-sm font-medium text-gray-900">{g.gradeName}</p>
                              <span className="text-xs text-gray-500">
                                {g.assessments} {g.assessments === 1 ? 'assessment' : 'assessments'}
                              </span>
                            </div>
                            <p className="text-2xl font-semibold text-gray-900">
                              {score}
                            </p>
                            <p className="text-xs text-gray-500 mt-1">Avg Growth Metric Score</p>
                        </div>
                        );
                      })}
                    </div>
                    </div>

                    {/* Top / bottom students */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
                    <div className="bg-white border border-gray-200 rounded-md p-4">
                      <h3 className="text-sm font-medium text-gray-900 mb-3">Top Performing Students</h3>
                        {studentComparisons.topStudents.length === 0 ? (
                        <p className="text-sm text-gray-500">No data available.</p>
                      ) : (
                        <ul className="space-y-2">
                          {studentComparisons.topStudents.map((s, idx) => (
                            <li key={s.id} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-gray-500 w-4">{idx + 1}.</span>
                                <span className="text-sm text-gray-900">{s.name}</span>
                              </div>
                              <span className="text-sm font-medium text-gray-700">
                                {Math.round(s.averageRit)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                    <div className="bg-white border border-gray-200 rounded-md p-4">
                      <h3 className="text-sm font-medium text-gray-900 mb-3">Students Needing Support</h3>
                        {studentComparisons.bottomStudents.length === 0 ? (
                        <p className="text-sm text-gray-500">No data available.</p>
                        ) : (
                        <ul className="space-y-2">
                            {studentComparisons.bottomStudents.map((s) => (
                            <li key={s.id} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                              <span className="text-sm text-gray-900">{s.name}</span>
                              <span className="text-sm font-medium text-gray-700">
                                {Math.round(s.averageRit)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* Detailed report table */}
                  <div className="bg-white border border-gray-200 rounded-md overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
                      <h3 className="text-sm font-medium text-gray-900">Assessment Reports</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50 border-b border-gray-200">
                          <tr>
                            <th className="text-left py-3 px-4 font-medium text-gray-700">Student</th>
                            <th className="text-left py-3 px-4 font-medium text-gray-700">Grade</th>
                            <th className="text-left py-3 px-4 font-medium text-gray-700">Subject</th>
                            <th className="text-left py-3 px-4 font-medium text-gray-700">Assigned Teacher(s)</th>
                            <th className="text-right py-3 px-4 font-medium text-gray-700">Growth Metric Score</th>
                            <th className="text-right py-3 px-4 font-medium text-gray-700">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200">
                          {paginatedReports.map((report) => (
                            <tr key={report.id} className="hover:bg-gray-50">
                              <td className="py-3 px-4">
                                <span className="text-gray-900">
                                {report.student.firstName} {report.student.lastName}
                                </span>
                              </td>
                              <td className="py-3 px-4">
                                <span className="text-gray-700">{report.grade.name}</span>
                              </td>
                              <td className="py-3 px-4">
                                <span className="text-gray-700">{report.subject.name}</span>
                              </td>
                              <td className="py-3 px-4">
                                {(teachersByGradeId.get(report.grade?.id) || []).length ? (
                                  <span className="text-gray-700 text-xs">
                                    {(teachersByGradeId.get(report.grade?.id) || []).join(', ')}
                                  </span>
                                ) : (
                                  <span className="text-gray-400 text-xs italic">Not assigned</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <span className="font-medium text-gray-900">{report.ritScore}</span>
                              </td>
                              <td className="py-3 px-4 text-right">
                                <span className="text-gray-600 text-xs">
                                  {new Date(report.dateTaken).toLocaleDateString('en-US', { 
                                    month: 'short', 
                                    day: 'numeric', 
                                    year: 'numeric' 
                                  })}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Pagination */}
                  {reportsTotalPages > 1 && (
                    <div className="flex items-center justify-between mt-4 px-4 py-3 bg-white border border-gray-200 rounded-md">
                      <div className="text-sm text-gray-600">
                        Showing {reports.length === 0 ? 0 : reportsStartIndex + 1} to {Math.min(reportsEndIndex, reports.length)} of {reports.length} reports
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setReportsCurrentPage((p) => Math.max(1, p - 1))}
                          disabled={reportsCurrentPage === 1}
                          className="px-3 py-1.5 text-sm border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                        >
                          Previous
                        </button>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: reportsTotalPages }, (_, i) => i + 1)
                            .slice(
                              Math.max(0, reportsCurrentPage - 3),
                              Math.max(0, reportsCurrentPage - 3) + 5
                            )
                            .map((page) => (
                              <button
                                key={page}
                                type="button"
                                onClick={() => setReportsCurrentPage(page)}
                                className={`px-3 py-1.5 text-sm border rounded-md ${
                                  reportsCurrentPage === page
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'border-gray-300 hover:bg-gray-50'
                                }`}
                              >
                                {page}
                              </button>
                            ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setReportsCurrentPage((p) => Math.min(reportsTotalPages, p + 1))}
                          disabled={reportsCurrentPage === reportsTotalPages}
                          className="px-3 py-1.5 text-sm border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                  </>
                )}
            </div>
          )}

          {/* Assessments Tab - detailed assignment list for this school */}
          {activeTab === 'assessmentList' && (
            <div className="bg-white rounded-[14px] p-6 border" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
              <div className="flex flex-col gap-4 mb-4">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold text-gray-900 mb-1">Assessments</h2>
                    <p className="text-sm text-gray-600">
                      All assessments (assignments) that have been assigned to students in this school.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 w-full md:w-auto">
                    <button
                      type="button"
                      onClick={() => navigate('/school/assessments/new')}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-md hover:bg-blue-700 whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4" />
                      Add Assessment
                    </button>

                    <div className="w-full md:w-64 relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                      <input
                        type="text"
                        value={assignmentSearch}
                        onChange={(e) => {
                          setAssignmentSearch(e.target.value);
                          setAssignmentsCurrentPage(1);
                        }}
                        placeholder="Search by name, subject, grade..."
                        className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="w-full sm:w-48">
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Grade
                    </label>
                    <select
                      value={assignmentGradeFilter}
                      onChange={(e) => {
                        setAssignmentGradeFilter(e.target.value);
                        setAssignmentsCurrentPage(1);
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {assignmentGradeOptions.map((grade) => (
                        <option key={grade} value={grade}>
                          {grade}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="w-full sm:w-48">
                    <label className="block text-xs font-medium text-gray-600 mb-1">
                      Subject
                    </label>
                    <select
                      value={assignmentSubjectFilter}
                      onChange={(e) => {
                        setAssignmentSubjectFilter(e.target.value);
                        setAssignmentsCurrentPage(1);
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {assignmentSubjectOptions.map((subject) => (
                        <option key={subject} value={subject}>
                          {subject}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {paginatedAssignments.length === 0 ? (
                <div className="border border-dashed border-gray-300 rounded-lg p-8 text-center text-sm text-gray-500">
                  No assessments have been assigned to students in this school yet.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr className="border-b border-gray-200">
                          <th className="px-4 py-3 text-left font-semibold text-gray-700">Name</th>
                          <th className="px-4 py-3 text-left font-semibold text-gray-700">Subject</th>
                          <th className="px-4 py-3 text-left font-semibold text-gray-700">Grade</th>
                          <th className="px-4 py-3 text-center font-semibold text-gray-700">Mode</th>
                          <th className="px-4 py-3 text-center font-semibold text-gray-700">Assigned Students</th>
                          <th className="px-4 py-3 text-center font-semibold text-gray-700">Submitted</th>
                          <th className="px-4 py-3 text-center font-semibold text-gray-700">Status</th>
                          <th className="px-4 py-3 text-center font-semibold text-gray-700">Start Date</th>
                          <th className="px-4 py-3 text-center font-semibold text-gray-700">End Date</th>
                          <th className="px-4 py-3 text-center font-semibold text-gray-700">View</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedAssignments.map((a) => (
                          <tr key={a.id} className="border-b border-gray-100 hover:bg-gray-50">
                            <td className="px-4 py-3 text-gray-900 font-medium">{a.name}</td>
                            <td className="px-4 py-3 text-gray-700">{a.subjectName}</td>
                            <td className="px-4 py-3 text-gray-700">{a.gradeName}</td>
                            <td className="px-4 py-3 text-center text-gray-700">
                              {a.mode || 'Adaptive'}
                            </td>
                            <td className="px-4 py-3 text-center text-gray-900 font-semibold">
                              {a.assignedStudents || 0}
                            </td>
                            <td className="px-4 py-3 text-center text-gray-900 font-semibold">
                              {a.submittedStudents || 0}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                                  a.isActive
                                    ? 'bg-green-100 text-green-700'
                                    : 'bg-gray-100 text-gray-600'
                                }`}
                              >
                                {a.isActive ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center text-gray-700">
                              {a.startDate ? new Date(a.startDate).toLocaleDateString() : '—'}
                            </td>
                            <td className="px-4 py-3 text-center text-gray-700">
                              {a.endDate ? new Date(a.endDate).toLocaleDateString() : '—'}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <button
                                type="button"
                                onClick={() => openAssignmentStudentsModal(a)}
                                className="inline-flex items-center justify-center rounded-full p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 transition"
                                title="View students"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {assignmentsTotalPages > 1 && (
                    <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200">
                      <div className="text-sm text-gray-600">
                        Showing {assignmentsStartIndex + 1}–
                        {Math.min(assignmentsEndIndex, filteredAssignments.length)} of{' '}
                        {filteredAssignments.length} assessments
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setAssignmentsCurrentPage((p) => Math.max(1, p - 1))
                          }
                          disabled={assignmentsCurrentPage === 1}
                          className="px-3 py-1.5 text-sm border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                        >
                          Previous
                        </button>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: assignmentsTotalPages }, (_, i) => i + 1)
                            .slice(
                              Math.max(0, assignmentsCurrentPage - 3),
                              Math.max(0, assignmentsCurrentPage - 3) + 5
                            )
                            .map((page) => (
                              <button
                                key={page}
                                type="button"
                                onClick={() => setAssignmentsCurrentPage(page)}
                                className={`px-3 py-1.5 text-sm border rounded-md ${
                                  assignmentsCurrentPage === page
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'border-gray-300 hover:bg-gray-50'
                                }`}
                              >
                                {page}
                              </button>
                            ))}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setAssignmentsCurrentPage((p) =>
                              Math.min(assignmentsTotalPages, p + 1)
                            )
                          }
                          disabled={assignmentsCurrentPage === assignmentsTotalPages}
                          className="px-3 py-1.5 text-sm border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Teachers Tab */}
          {activeTab === 'teachers' && (
            <div className="space-y-6">
            <div className="bg-white rounded-[14px] p-5 border" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
              <div className="flex justify-between items-center mb-4">
                  <div>
                <h2 className="text-lg font-semibold text-gray-900">Teacher Management</h2>
                    <p className="text-sm text-gray-600 mt-1">Manage teachers for your school</p>
                  </div>
                <button
                    onClick={() => {
                      setEditingTeacher(null);
                      setFormData({
                        firstName: '',
                        lastName: '',
                        username: '',
                        password: '',
                        gradeIds: []
                      });
                      setUsernameTouched(false);
                      setFormError(null);
                      setShowTeacherForm(true);
                    }}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm font-medium"
                >
                  <UserPlus className="h-4 w-4" />
                  Add Teacher
                </button>
              </div>

              {teachers.length === 0 ? (
                <p className="text-gray-500 text-center py-8">No teachers yet. Add your first teacher.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr className="border-b">
                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Name</th>
                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Username</th>
                          <th className="text-left py-3 px-4 font-semibold text-gray-700">Password</th>
                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Assigned Grades</th>
                        <th className="text-right py-3 px-4 font-semibold text-gray-700">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {teachers.map((teacher) => (
                        <tr key={teacher.id} className="border-b hover:bg-gray-50">
                            <td className="py-3 px-4 font-medium">
                            {teacher.firstName} {teacher.lastName}
                          </td>
                          <td className="py-3 px-4 text-gray-600">{teacher.username}</td>
                            <td className="py-3 px-4">
                              {teacherPasswords[teacher.id] ? (
                                <div className="flex items-center gap-2">
                                  <span className="text-gray-700 font-mono text-xs">
                                    {visiblePasswords[teacher.id] 
                                      ? teacherPasswords[teacher.id] 
                                      : '••••••••'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => togglePasswordVisibility(teacher.id)}
                                    className="text-gray-400 hover:text-gray-600"
                                    title={visiblePasswords[teacher.id] ? 'Hide password' : 'Show password'}
                                  >
                                    {visiblePasswords[teacher.id] ? (
                                      <EyeOff className="h-4 w-4" />
                                    ) : (
                                      <Eye className="h-4 w-4" />
                                    )}
                                  </button>
                                </div>
                              ) : (
                                <span className="text-gray-400 text-xs">Not available</span>
                              )}
                            </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-2">
                                {teacher.grades.length > 0 ? (
                                  teacher.grades.map((grade) => (
                                <span
                                  key={grade.id}
                                  className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs font-medium"
                                >
                                  {grade.name}
                                </span>
                                  ))
                                ) : (
                                  <span className="text-gray-400 text-xs">No grades assigned</span>
                                )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                              <button
                                onClick={() => handleViewTeacher(teacher)}
                                className="text-gray-600 hover:text-gray-900 mr-3 text-xs font-medium"
                              >
                              <Eye className="h-4 w-4 inline mr-1" />
                              View
                            </button>
                              <button
                                onClick={() => handleEditTeacher(teacher)}
                                className="text-blue-600 hover:text-blue-800 mr-3 text-xs font-medium"
                              >
                              <Edit className="h-4 w-4 inline mr-1" />
                              Edit
                            </button>
                              <button
                                onClick={() => handleDeleteTeacher(teacher.id)}
                                className="text-red-600 hover:text-red-800 text-xs font-medium"
                              >
                              <Trash2 className="h-4 w-4 inline mr-1" />
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              </div>

              {createdCredentials && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-lg">
                  <p className="font-semibold mb-1">Teacher account created successfully.</p>
                  <p className="text-sm mb-2">Share these credentials with the teacher:</p>
                  <p className="text-sm">
                    <span className="font-semibold">Username:</span> {createdCredentials.username}
                  </p>
                  <p className="text-sm">
                    <span className="font-semibold">Password:</span> {createdCredentials.password}
                  </p>
                  <button
                    onClick={() => setCreatedCredentials(null)}
                    className="mt-2 text-xs text-emerald-700 hover:text-emerald-900 underline"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Teacher Form Modal */}
          {showTeacherForm && (
            <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between p-4 border-b border-gray-200 sticky top-0 bg-white">
                  <div className="flex items-center gap-2">
                    <UserPlus className="h-5 w-5 text-blue-600" />
                    <h3 className="text-lg font-semibold text-gray-900">
                      {editingTeacher ? 'Edit Teacher' : 'Create Teacher'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTeacherForm(false);
                      setFormError(null);
                      setEditingTeacher(null);
                      setCreatedCredentials(null);
                    }}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <form onSubmit={editingTeacher ? handleUpdateTeacher : handleCreateTeacher} className="p-6 space-y-4">
                  {formError && (
                    <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 px-4 py-3 rounded-lg">
                      <AlertCircle className="h-4 w-4" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">First Name</label>
                      <input
                        type="text"
                        value={formData.firstName}
                        onChange={e => {
                          const value = e.target.value;
                          setFormData(prev => ({ ...prev, firstName: value }));
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="e.g., Aisha"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Last Name</label>
                      <input
                        type="text"
                        value={formData.lastName}
                        onChange={e => {
                          const value = e.target.value;
                          setFormData(prev => ({ ...prev, lastName: value }));
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder="e.g., Khan"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Username</label>
                    <input
                      type="text"
                      value={formData.username}
                      onChange={e => {
                        setUsernameTouched(true);
                        const value = e.target.value;
                        setFormData(prev => ({ ...prev, username: value }));
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      placeholder="Enter username or it will be auto-generated"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={formData.password}
                        onChange={e => setFormData(prev => ({ ...prev, password: e.target.value }))}
                        className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        placeholder={editingTeacher && !teacherPasswords[editingTeacher.id] ? "Enter a new password (required)" : editingTeacher ? "Enter a new password or leave to keep current" : "Enter a password or use the suggested one"}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(prev => !prev)}
                        className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-400 hover:text-gray-600"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {editingTeacher && (
                      <p className="text-xs text-gray-500 mt-1">
                        {!teacherPasswords[editingTeacher.id] 
                          ? "No password stored. Please enter a new password to save it."
                          : "Enter a new password to change it, or leave as is to keep current password."}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-1">
                      <GraduationCap className="h-4 w-4 text-gray-400" />
                      Assigned Grades
                    </label>
                    <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto border border-gray-200 rounded-lg p-3 bg-gray-50">
                      {grades.map(g => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => toggleGrade(g.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                            formData.gradeIds.includes(g.id)
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
                          }`}
                        >
                          {g.display_name || g.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
                    <button
                      type="button"
                      onClick={() => {
                        setShowTeacherForm(false);
                        setFormError(null);
                        setEditingTeacher(null);
                        setCreatedCredentials(null);
                      }}
                      className="px-4 py-2 text-sm rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={formLoading}
                      className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 flex items-center gap-2 disabled:opacity-60 font-medium"
                    >
                      {formLoading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>{editingTeacher ? 'Updating...' : 'Creating...'}</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-4 w-4" />
                          <span>{editingTeacher ? 'Update Teacher' : 'Create Teacher'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}


          {/* Students Tab */}
          {activeTab === 'students' && (
            <div className="bg-white rounded-[14px] p-5 border" style={{ borderColor: 'var(--border)', boxShadow: 'var(--shadow-sm)' }}>
              {showStudentForm && (
                <StudentForm
                  student={editingStudent}
                  mode="school"
                  lockedSchoolId={user?.school?.id || 0}
                  onClose={() => {
                    setShowStudentForm(false);
                    setEditingStudent(null);
                  }}
                  onStudentCreated={() => {
                    setStudentsCurrentPage(1);
                    loadSchoolStudents();
                    setEditingStudent(null);
                  }}
                  onStudentUpdated={() => {
                    setStudentsCurrentPage(1);
                    loadSchoolStudents();
                    setEditingStudent(null);
                  }}
                />
              )}

              <CSVImportModal
                isOpen={showBulkStudentCSV}
                mode="school"
                onClose={() => setShowBulkStudentCSV(false)}
                onImportComplete={() => {
                  setStudentsCurrentPage(1);
                  loadSchoolStudents();
                }}
              />
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">My Students (summary from recent reports)</h2>
                  <p className="text-sm text-gray-600 mt-1">
                    View recent assessment performance for each student in your school.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center sm:justify-end">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1">Filter by Grade</label>
                    <select
                      value={studentGradeFilter}
                      onChange={(e) => {
                        setStudentGradeFilter(e.target.value);
                        setStudentsCurrentPage(1);
                      }}
                      className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="All">All Grades</option>
                      {studentGradeOptions.map((grade) => (
                        <option key={grade} value={grade}>
                          {grade}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="relative">
                    <label className="block text-xs font-medium text-gray-600 mb-1">Search</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                      <input
                        type="text"
                        value={studentSearch}
                        onChange={(e) => {
                          setStudentSearch(e.target.value);
                          setStudentsCurrentPage(1);
                        }}
                        placeholder="Search by student name..."
                        className="pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-full"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingStudent(null);
                      setShowStudentForm(true);
                    }}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition disabled:opacity-60 font-medium text-sm"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Add Student</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowBulkStudentCSV(true)}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-green-600 text-white hover:bg-green-700 transition disabled:opacity-60 border border-green-600 font-medium text-sm"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Add Bulk Student (CSV)</span>
                  </button>
                </div>
              </div>

              {paginatedStudents.length === 0 ? (
                <p className="text-gray-500 text-center py-8">
                  Student list will appear once assessment data is available for this school.
                </p>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50">
                        <tr className="border-b">
                          <th className="text-left py-3 px-4 font-semibold text-gray-700">First Name</th>
                          <th className="text-left py-3 px-4 font-semibold text-gray-700">Last Name</th>
                          <th className="text-left py-3 px-4 font-semibold text-gray-700">Grade</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Assessments Assigned</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Assessments Attended</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Average RIT</th>
                          <th className="text-center py-3 px-4 font-semibold text-gray-700">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedStudents.map((s) => (
                          <tr key={s.id} className="border-b hover:bg-gray-50">
                            <td className="py-3 px-4">{s.firstName || '-'}</td>
                            <td className="py-3 px-4">{s.lastName || '-'}</td>
                            <td className="py-3 px-4">{s.grade || '-'}</td>
                            <td className="py-3 px-4 text-center">{s.assignedAssessments}</td>
                            <td className="py-3 px-4 text-center">{s.attendedAssessments}</td>
                            <td className="py-3 px-4 text-center font-semibold">
                              {Math.round(s.averageRit)}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/school/students/${s.id}/reports`)}
                                  className="inline-flex items-center justify-center rounded-full p-2 text-gray-500 hover:text-blue-600 hover:bg-blue-50 transition"
                                  title="View Reports"
                                >
                                  <Eye className="h-4 w-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => openEditStudent(s)}
                                  className="inline-flex items-center justify-center rounded-full p-2 text-gray-500 hover:text-amber-700 hover:bg-amber-50 transition"
                                  title="Edit"
                                >
                                  <Edit className="h-4 w-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteStudent(s.id)}
                                  className="inline-flex items-center justify-center rounded-full p-2 text-gray-500 hover:text-rose-700 hover:bg-rose-50 transition"
                                  title="Delete"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {studentsTotalPages > 1 && (
                    <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200">
                      <div className="text-sm text-gray-600">
                        Showing {studentsStartIndex + 1}–
                        {Math.min(studentsEndIndex, filteredStudents.length)} of {filteredStudents.length} students
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setStudentsCurrentPage((p) => Math.max(1, p - 1))}
                          disabled={studentsCurrentPage === 1}
                          className="px-3 py-1.5 text-sm border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                        >
                          Previous
                        </button>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: studentsTotalPages }, (_, i) => i + 1)
                            .slice(
                              Math.max(0, studentsCurrentPage - 3),
                              Math.max(0, studentsCurrentPage - 3) + 5
                            )
                            .map((page) => (
                              <button
                                key={page}
                                type="button"
                                onClick={() => setStudentsCurrentPage(page)}
                                className={`px-3 py-1.5 text-sm border rounded-md ${
                                  studentsCurrentPage === page
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'border-gray-300 hover:bg-gray-50'
                                }`}
                              >
                                {page}
                              </button>
                            ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setStudentsCurrentPage((p) => Math.min(studentsTotalPages, p + 1))}
                          disabled={studentsCurrentPage === studentsTotalPages}
                          className="px-3 py-1.5 text-sm border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Reports Tab - Unified Reports Dashboard */}
          {activeTab === 'reports' && (
            <div className="h-full overflow-y-auto">
              <div className="bg-white rounded-[14px] p-4 border border-gray-200 mb-4" style={{ boxShadow: 'var(--shadow-sm)' }}>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReportsTab('schoolOverview')}
                    className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                      reportsTab === 'schoolOverview'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    School Performance Overview
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportsTab('gradeWise')}
                    className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                      reportsTab === 'gradeWise'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    Grade-wise Performance
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportsTab('studentPerformance')}
                    className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                      reportsTab === 'studentPerformance'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    Student Performance
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportsTab('advancedAdminReport')}
                    className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                      reportsTab === 'advancedAdminReport'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    Advanced Admin Report
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportsTab('advancedAnalytics')}
                    className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                      reportsTab === 'advancedAnalytics'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    Advanced Analytics
                  </button>
                </div>
              </div>

              {reportsTab === 'schoolOverview' ? (
                <SchoolPerformanceOverviewReportPage />
              ) : reportsTab === 'gradeWise' ? (
                <SchoolGradeWiseReportPage />
              ) : reportsTab === 'advancedAnalytics' ? (
                <SchoolAdvancedAnalyticsReportPage />
              ) : reportsTab === 'advancedAdminReport' ? (
                <SchoolAdvancedAdminReportPage />
              ) : (
                <SchoolStudentPerformanceReportPage />
              )}
            </div>
          )}
          </div>
        </main>
      </div>
    </div>
    </>
  );
};

export default SchoolDashboard;
