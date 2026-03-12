import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { schoolDashboardAPI, teachersAPI, gradesAPI, subjectsAPI } from '../services/api';
import { Grade, Subject, Teacher } from '../types';
import Navigation from '../components/Navigation';
import { 
  Building2, Users, BookOpen, TrendingUp, BarChart3, 
  GraduationCap, FileText, Edit, Trash2, UserPlus, Eye, EyeOff, AlertCircle, Loader2, X
} from 'lucide-react';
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
  Cell,
  ComposedChart
} from 'recharts';

const SchoolDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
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
  const [activeTab, setActiveTab] = useState<'overview' | 'reports' | 'teachers' | 'students'>('overview');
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
  }, [user, navigate]);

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
    const rows = (dashboardData?.grade_distribution || []).map((g: any) => ({
      gradeId: g.grade_id,
      gradeName: g.grade_name,
      students: Number(g.student_count || 0),
      avgGrowthMetric: g.average_rit ? Math.round(Number(g.average_rit)) : 0
    }));
    // try to sort by grade number if present in name ("Grade 1", etc.)
    rows.sort((a: any, b: any) => {
      const an = Number(String(a.gradeName).replace(/[^0-9]/g, '')) || 999;
      const bn = Number(String(b.gradeName).replace(/[^0-9]/g, '')) || 999;
      return an - bn;
    });
    return rows;
  }, [dashboardData]);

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

  const pieColors = ['#2563eb', '#7c3aed', '#059669', '#f59e0b', '#ef4444', '#06b6d4', '#64748b'];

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
    const map: Record<string, { name: string; total: number; count: number }> = {};
    reports.forEach((r: any) => {
      const id = r.student?.id ?? `${r.student?.firstName}-${r.student?.lastName}`;
      const name = `${r.student?.firstName || ''} ${r.student?.lastName || ''}`.trim() || 'Unknown';
      if (!map[id]) {
        map[id] = { name, total: 0, count: 0 };
      }
      if (typeof r.ritScore === 'number') {
        map[id].total += r.ritScore;
        map[id].count += 1;
      }
    });
    const list = Object.entries(map).map(([id, { name, total, count }]) => ({
      id,
      name,
      averageRit: count ? total / count : 0,
      assessments: count
    }));
    const sorted = list.sort((a, b) => b.averageRit - a.averageRit);
    return {
      topStudents: sorted.slice(0, 5),
      bottomStudents: sorted.slice(-5).reverse(),
      allStudents: sorted
    };
  }, [reports]);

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
        /* Hide scrollbar for Chrome, Safari and Opera */
        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
        /* Hide scrollbar for IE, Edge and Firefox */
        .hide-scrollbar {
          -ms-overflow-style: none;  /* IE and Edge */
          scrollbar-width: none;  /* Firefox */
        }
      `}</style>
    <div className="h-screen bg-gray-50 flex flex-col overflow-hidden">
      <Navigation />
      <div className="w-full flex-1 flex gap-4 sm:gap-6 px-2 sm:px-4 lg:px-8 py-6 overflow-hidden mt-16">
        {/* Sidebar - Full Height / Collapsible */}
        <aside
          className={`hidden md:flex h-full flex-col bg-white rounded-xl shadow-sm border border-gray-200 py-4 transition-all duration-300 ${
            isSidebarCollapsed ? 'w-20' : 'w-72'
          }`}
        >
          <div className={`px-4 pb-4 border-b border-gray-200 flex items-center justify-between ${isSidebarCollapsed ? 'justify-center' : ''}`}>
            {!isSidebarCollapsed && (
              <div>
                <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">School Dashboard</p>
                <p className="text-base font-bold text-gray-900 truncate">
                  {user?.school?.name || 'Your School'}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(prev => !prev)}
              className="ml-2 inline-flex items-center justify-center h-8 w-8 rounded-lg border border-gray-200 bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-700"
              title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              <span className={`transform transition-transform duration-200 ${isSidebarCollapsed ? '' : 'rotate-180'}`}>❯</span>
            </button>
          </div>
          <nav className="mt-3 flex-1 overflow-y-auto hide-scrollbar px-2 space-y-1">
            <button
              className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center' : 'justify-start gap-3'} px-3 py-3 text-sm font-semibold text-left transition-all duration-200 rounded-lg ${
                activeTab === 'overview'
                  ? 'bg-blue-50 text-blue-700 shadow-sm border-l-4 border-blue-600'
                  : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
              }`}
              onClick={() => setActiveTab('overview')}
            >
              <BarChart3 className={`h-5 w-5 flex-shrink-0 ${activeTab === 'overview' ? 'text-blue-600' : 'text-gray-500'}`} />
              {!isSidebarCollapsed && <span>Overview & Growth</span>}
            </button>
            <button
              className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center' : 'justify-start gap-3'} px-3 py-3 text-sm font-semibold text-left transition-all duration-200 rounded-lg ${
                activeTab === 'reports'
                  ? 'bg-blue-50 text-blue-700 shadow-sm border-l-4 border-blue-600'
                  : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
              }`}
              onClick={() => setActiveTab('reports')}
            >
              <FileText className={`h-5 w-5 flex-shrink-0 ${activeTab === 'reports' ? 'text-blue-600' : 'text-gray-500'}`} />
              {!isSidebarCollapsed && <span>Comparative Reports</span>}
            </button>
            <button
              className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center' : 'justify-start gap-3'} px-3 py-3 text-sm font-semibold text-left transition-all duration-200 rounded-lg ${
                activeTab === 'teachers'
                  ? 'bg-blue-50 text-blue-700 shadow-sm border-l-4 border-blue-600'
                  : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
              }`}
              onClick={() => setActiveTab('teachers')}
            >
              <Users className={`h-5 w-5 flex-shrink-0 ${activeTab === 'teachers' ? 'text-blue-600' : 'text-gray-500'}`} />
              {!isSidebarCollapsed && <span>Teacher Management</span>}
            </button>
            <button
              className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center' : 'justify-start gap-3'} px-3 py-3 text-sm font-semibold text-left transition-all duration-200 rounded-lg ${
                activeTab === 'students'
                  ? 'bg-blue-50 text-blue-700 shadow-sm border-l-4 border-blue-600'
                  : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
              }`}
              onClick={() => setActiveTab('students')}
            >
              <BookOpen className={`h-5 w-5 flex-shrink-0 ${activeTab === 'students' ? 'text-blue-600' : 'text-gray-500'}`} />
              {!isSidebarCollapsed && <span>My Students</span>}
            </button>
          </nav>
        </aside>

        {/* Main content - Full Height with Scroll */}
        <main className="flex-1 h-full overflow-y-auto hide-scrollbar">
          {/* Header */}
          <div className="mb-6">
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <div className="flex items-center gap-4">
                {/* School Symbol/Icon */}
                <div className="flex-shrink-0">
                  <div className="w-14 h-14 bg-blue-600 rounded-lg flex items-center justify-center shadow-md">
                    <Building2 className="h-7 w-7 text-white" />
                  </div>
                </div>
                
                {/* School Name */}
            <div>
                  <h1 className="text-2xl font-bold text-gray-900">
                    {user?.school?.name || 'School'}
              </h1>
                </div>
              </div>
            </div>
          </div>

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <>
              {/* Statistics Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-100">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase">Total Students</p>
                      <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_students || 0}</p>
                    </div>
                    <Users className="h-8 w-8 text-blue-600" />
                  </div>
                </div>

                <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-100">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase">Total Assessments</p>
                      <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_assessments || 0}</p>
                    </div>
                    <FileText className="h-8 w-8 text-green-600" />
                  </div>
                </div>

                <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-100">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase">Average Growth Metric Score</p>
                      <p className="text-2xl font-bold text-gray-900 mt-1">
                        {stats.average_rit_score ? Math.round(stats.average_rit_score) : 'N/A'}
                      </p>
                    </div>
                    <TrendingUp className="h-8 w-8 text-purple-600" />
                  </div>
                </div>

                <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-100">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase">Total Grades</p>
                      <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_grades || 0}</p>
                    </div>
                    <GraduationCap className="h-8 w-8 text-orange-600" />
                  </div>
                </div>
              </div>

              {/* Grade Distribution */}
              {dashboardData?.grade_distribution && dashboardData.grade_distribution.length > 0 && (
                <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100 mb-6">
                  <h2 className="text-lg font-semibold text-gray-900 mb-4">Grade-wise Student Distribution</h2>
                  <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                    {dashboardData.grade_distribution.map((grade: any, index: number) => {
                      // Professional light shade color palette
                      const colorPalette = [
                        { bg: 'bg-blue-50', border: 'border-blue-200', hover: 'hover:bg-blue-100', icon: 'text-blue-600', accent: 'bg-blue-100' },
                        { bg: 'bg-purple-50', border: 'border-purple-200', hover: 'hover:bg-purple-100', icon: 'text-purple-600', accent: 'bg-purple-100' },
                        { bg: 'bg-emerald-50', border: 'border-emerald-200', hover: 'hover:bg-emerald-100', icon: 'text-emerald-600', accent: 'bg-emerald-100' },
                        { bg: 'bg-amber-50', border: 'border-amber-200', hover: 'hover:bg-amber-100', icon: 'text-amber-600', accent: 'bg-amber-100' },
                        { bg: 'bg-rose-50', border: 'border-rose-200', hover: 'hover:bg-rose-100', icon: 'text-rose-600', accent: 'bg-rose-100' },
                        { bg: 'bg-indigo-50', border: 'border-indigo-200', hover: 'hover:bg-indigo-100', icon: 'text-indigo-600', accent: 'bg-indigo-100' },
                        { bg: 'bg-teal-50', border: 'border-teal-200', hover: 'hover:bg-teal-100', icon: 'text-teal-600', accent: 'bg-teal-100' },
                        { bg: 'bg-pink-50', border: 'border-pink-200', hover: 'hover:bg-pink-100', icon: 'text-pink-600', accent: 'bg-pink-100' },
                        { bg: 'bg-cyan-50', border: 'border-cyan-200', hover: 'hover:bg-cyan-100', icon: 'text-cyan-600', accent: 'bg-cyan-100' },
                        { bg: 'bg-violet-50', border: 'border-violet-200', hover: 'hover:bg-violet-100', icon: 'text-violet-600', accent: 'bg-violet-100' },
                        { bg: 'bg-sky-50', border: 'border-sky-200', hover: 'hover:bg-sky-100', icon: 'text-sky-600', accent: 'bg-sky-100' },
                        { bg: 'bg-lime-50', border: 'border-lime-200', hover: 'hover:bg-lime-100', icon: 'text-lime-600', accent: 'bg-lime-100' }
                      ];
                      const colors = colorPalette[index % colorPalette.length];
                      const avgScore = grade.average_rit ? Math.round(grade.average_rit) : null;
                      
                      return (
                        <button
                          key={grade.grade_id}
                          type="button"
                          onClick={() => {
                            setSelectedGrade(grade.grade_id);
                            setActiveTab('reports');
                          }}
                          className={`group relative p-5 ${colors.bg} ${colors.border} border-2 rounded-xl text-left transition-all duration-300 hover:shadow-lg hover:-translate-y-1 overflow-hidden`}
                          title={`View ${grade.grade_name} student assessment reports`}
                        >
                          {/* Decorative accent bar */}
                          <div className={`absolute top-0 left-0 right-0 h-1 ${colors.accent} opacity-60`} />
                          
                          {/* Content */}
                          <div className="relative z-10">
                            <div className="flex items-center gap-2 mb-3">
                              <div className={`p-2 rounded-lg ${colors.accent} ${colors.icon} bg-opacity-50`}>
                                <GraduationCap className="h-4 w-4" />
                              </div>
                              <p className="font-bold text-gray-900 text-base">{grade.grade_name}</p>
                            </div>
                            
                            <div className="space-y-2">
                              <div className="flex items-center gap-1.5">
                                <Users className={`h-3.5 w-3.5 ${colors.icon}`} />
                                <p className="text-sm font-semibold text-gray-700">
                                  <span className="text-lg font-bold text-gray-900">{grade.student_count}</span>
                                  <span className="ml-1 text-gray-600">students</span>
                                </p>
                              </div>
                              
                              {avgScore && (
                                <div className={`mt-2 px-2.5 py-1.5 rounded-md ${colors.accent} bg-opacity-60`}>
                                  <p className="text-xs font-semibold text-gray-700">
                                    Avg Score: <span className={`font-bold ${colors.icon}`}>{avgScore}</span>
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>
                          
                          {/* Hover effect overlay */}
                          <div className={`absolute inset-0 ${colors.bg} opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-xl`} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Analytics Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
                {/* Grade overview */}
                <div className="lg:col-span-2 bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-lg font-semibold text-gray-900">Grade Performance Overview</h2>
                      <p className="text-sm text-gray-600">Students count and average Growth Metric Score by grade</p>
                    </div>
                  </div>
                  <div style={{ width: '100%', height: 280 }}>
                    <ResponsiveContainer>
                      <BarChart data={gradeAnalyticsChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis dataKey="gradeName" tick={{ fontSize: 12 }} />
                        <YAxis yAxisId="left" tick={{ fontSize: 12 }} />
                        <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Legend />
                        <Bar yAxisId="left" dataKey="students" name="Students" fill="#2563eb" radius={[6, 6, 0, 0]} />
                        <Bar yAxisId="right" dataKey="avgGrowthMetric" name="Avg Growth Metric" fill="#059669" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Subject mix */}
                <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                  <h2 className="text-lg font-semibold text-gray-900 mb-1">Subject Mix</h2>
                  <p className="text-sm text-gray-600 mb-4">Assessment volume by subject</p>

                  {subjectMixChartData.length === 0 ? (
                    <div className="text-sm text-gray-500 py-10 text-center">No report data yet.</div>
                  ) : (
                    <div style={{ width: '100%', height: 280 }}>
                      <ResponsiveContainer>
                        <PieChart>
                          <Tooltip />
                          <Legend />
                          <Pie
                            data={subjectMixChartData}
                            dataKey="assessments"
                            nameKey="subject"
                            innerRadius={55}
                            outerRadius={95}
                            paddingAngle={3}
                          >
                            {subjectMixChartData.map((_, idx) => (
                              <Cell key={idx} fill={pieColors[idx % pieColors.length]} />
                            ))}
                          </Pie>
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              {/* Growth trend */}
              <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100 mb-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">Growth Trend</h2>
                    <p className="text-sm text-gray-600">Average Growth Metric Score over time (monthly)</p>
                  </div>
                </div>
                {growthTrendChartData.length === 0 ? (
                  <div className="text-sm text-gray-500 py-10 text-center">No report data yet.</div>
                ) : (
                  <div className="flex gap-6">
                    {/* Left Panel - Metrics */}
                    <div className="bg-gradient-to-br from-blue-900 to-blue-800 rounded-xl p-6 text-white min-w-[280px] flex flex-col">
                      {/* Current Average Growth Metric */}
                      <div className="mb-6">
                        <div className="text-center mb-4">
                          <div className="text-4xl font-bold mb-1">
                            {growthTrendChartData.length > 0 
                              ? Math.round(growthTrendChartData[growthTrendChartData.length - 1]?.avgGrowthMetric || 0)
                              : 0}
                          </div>
                          <div className="text-sm text-blue-200">Current Avg Score</div>
                        </div>
                      </div>

                      {/* Metrics List */}
                      <div className="space-y-4 flex-1">
                        {(() => {
                          const current = growthTrendChartData[growthTrendChartData.length - 1];
                          const previous = growthTrendChartData.length > 1 ? growthTrendChartData[growthTrendChartData.length - 2] : null;
                          const currentAvg = current?.avgGrowthMetric || 0;
                          const previousAvg = previous?.avgGrowthMetric || 0;
                          const changePercent = previousAvg > 0 ? Math.round(((currentAvg - previousAvg) / previousAvg) * 100) : 0;
                          const currentAssessments = current?.assessments || 0;
                          const previousAssessments = previous?.assessments || 0;
                          const assessmentChange = previousAssessments > 0 ? Math.round(((currentAssessments - previousAssessments) / previousAssessments) * 100) : 0;
                          
                          return (
                            <>
                              <div className="flex items-center justify-between border-b border-blue-700 pb-3">
                                <span className="text-sm text-blue-200">Avg Growth Metric</span>
                                <div className="text-right">
                                  <div className="text-base font-semibold">{Math.round(currentAvg)} pts</div>
                                  <div className={`text-xs ${changePercent >= 0 ? 'text-green-300' : 'text-red-300'}`}>
                                    {changePercent >= 0 ? '+' : ''}{changePercent}% vs prev period
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center justify-between border-b border-blue-700 pb-3">
                                <span className="text-sm text-blue-200">Assessments</span>
                                <div className="text-right">
                                  <div className="text-base font-semibold">{currentAssessments}</div>
                                  <div className={`text-xs ${assessmentChange >= 0 ? 'text-green-300' : 'text-red-300'}`}>
                                    {assessmentChange >= 0 ? '+' : ''}{assessmentChange}% vs prev period
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center justify-between border-b border-blue-700 pb-3">
                                <span className="text-sm text-blue-200">Total Periods</span>
                                <div className="text-right">
                                  <div className="text-base font-semibold">{growthTrendChartData.length}</div>
                                  <div className="text-xs text-blue-300">months tracked</div>
                                </div>
                              </div>
                              {previous && (
                                <div className="flex items-center justify-between">
                                  <span className="text-sm text-blue-200">Previous Period</span>
                                  <div className="text-right">
                                    <div className="text-base font-semibold">{Math.round(previousAvg)} pts</div>
                                    <div className="text-xs text-blue-300">{previous.period}</div>
                                  </div>
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Right Panel - Graph */}
                    <div className="flex-1" style={{ height: 360 }}>
                      <ResponsiveContainer>
                        <LineChart 
                          data={growthTrendChartData}
                          margin={{ top: 10, right: 24, bottom: 10, left: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis 
                            dataKey="period" 
                            tick={{ fontSize: 11, fill: '#6b7280' }}
                            axisLine={{ stroke: '#e5e7eb' }}
                          />
                          <YAxis 
                            tick={{ fontSize: 11, fill: '#6b7280' }}
                            axisLine={{ stroke: '#e5e7eb' }}
                            domain={['auto', 'auto']}
                          />
                          <Tooltip 
                            contentStyle={{ 
                              backgroundColor: 'white', 
                              border: '1px solid #e5e7eb',
                              borderRadius: '8px',
                              fontSize: '12px',
                              padding: '8px 12px'
                            }}
                            formatter={(value: any) => [`${Math.round(value)} pts`, 'Growth Metric']}
                          />
                          <Line 
                            type="monotone" 
                            dataKey="avgGrowthMetric" 
                            name="Avg Growth Metric" 
                            stroke="#ec4899" 
                            strokeWidth={3}
                            dot={{ r: 5, fill: '#ec4899', strokeWidth: 2, stroke: '#fff' }}
                            activeDot={{ r: 7, fill: '#ec4899', strokeWidth: 2, stroke: '#fff' }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>

              {/* Trendy widgets row */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
                {/* Assessment volume */}
                <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                  <h2 className="text-lg font-semibold text-gray-900 mb-1">Assessment Volume</h2>
                  <p className="text-sm text-gray-600 mb-4">Monthly assessment count</p>
                  {assessmentVolumeTrendData.length === 0 ? (
                    <div className="text-sm text-gray-500 py-10 text-center">No report data yet.</div>
                  ) : (
                    <div style={{ width: '100%', height: 260 }}>
                      <ResponsiveContainer>
                        <AreaChart data={assessmentVolumeTrendData}>
                          <defs>
                            <linearGradient id="assessmentsFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                              <stop offset="95%" stopColor="#2563eb" stopOpacity={0.05} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                          <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                          <Tooltip />
                          <Area type="monotone" dataKey="assessments" stroke="#2563eb" strokeWidth={2} fill="url(#assessmentsFill)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {/* Teacher coverage */}
                <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                  <h2 className="text-lg font-semibold text-gray-900 mb-1">Teacher Coverage</h2>
                  <p className="text-sm text-gray-600 mb-4">Teachers assigned per grade (lollipop chart)</p>
                  {teacherCoverageByGradeData.length === 0 ? (
                    <div className="text-sm text-gray-500 py-10 text-center">No grade data yet.</div>
                  ) : (
                    <div style={{ width: '100%', height: 320 }}>
                      <ResponsiveContainer>
                        <LineChart
                          data={teacherCoverageByGradeData}
                          margin={{ top: 10, right: 24, bottom: 10, left: 40 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis dataKey="gradeName" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                          <Tooltip />
                          <Line
                            type="monotone"
                            dataKey="teachers"
                            name="Teachers"
                            stroke="#7c3aed"
                            strokeWidth={3}
                            dot={{ r: 5, strokeWidth: 2, stroke: '#ffffff', fill: '#7c3aed' }}
                            activeDot={{ r: 7 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {/* Score bands */}
                <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                  <h2 className="text-lg font-semibold text-gray-900 mb-1">Score Bands</h2>
                  <p className="text-sm text-gray-600 mb-4">Distribution of Growth Metric scores</p>
                  {scoreBandTotal === 0 ? (
                    <div className="text-sm text-gray-500 py-10 text-center">No report data yet.</div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4">
                      <div style={{ width: '100%', height: 220 }}>
                        <ResponsiveContainer>
                          <PieChart>
                            <Tooltip
                              formatter={(value: any, _name: any, props: any) => {
                                const p = props?.payload?.percent ?? 0;
                                const range = props?.payload?.range ?? '';
                                return [`${value} (${p}%)`, range ? `Range: ${range}` : ''];
                              }}
                            />
                            <Pie
                              data={scoreBandDistributionData}
                              dataKey="value"
                              nameKey="label"
                              innerRadius={60}
                              outerRadius={95}
                              paddingAngle={3}
                            >
                              {scoreBandDistributionData.map((d: any) => (
                                <Cell key={d.key} fill={d.color} />
                              ))}
                            </Pie>
                            {/* Center label */}
                            <text x="50%" y="50%" textAnchor="middle" dominantBaseline="middle" className="fill-gray-900">
                              {scoreBandTotal}
                            </text>
                            <text x="50%" y="58%" textAnchor="middle" dominantBaseline="middle" className="fill-gray-500" style={{ fontSize: 12 }}>
                              total reports
                            </text>
                          </PieChart>
                        </ResponsiveContainer>
                      </div>

                      {/* Breakdown */}
                      <div className="space-y-2">
                        {scoreBandDistributionData.map((b: any) => (
                          <div key={b.key} className="flex items-center justify-between text-sm">
                            <div className="flex items-center gap-2">
                              <span className="inline-block w-3 h-3 rounded" style={{ backgroundColor: b.color }} />
                              <span className="font-medium text-gray-800">{b.label}</span>
                              <span className="text-gray-500">({b.range})</span>
                            </div>
                            <div className="text-gray-700">
                              <span className="font-semibold">{b.value}</span>
                              <span className="text-gray-500"> · {b.percent}%</span>
                            </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
                </div>
              </div>

              {/* School growth snapshot - live data with AI recommendations */}
              <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900 mb-1">School Growth Snapshot</h2>
                    <p className="text-sm text-gray-600">
                      Quick view of how your school is progressing with AI-powered insights.
                    </p>
                  </div>
                  {loadingSnapshot && (
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
                  )}
                </div>
                {loadingSnapshot ? (
                  <div className="text-center py-8 text-gray-500">Loading growth snapshot...</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 px-4 py-3">
                    <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide">Growth vs last term</p>
                    <p className="mt-2 text-2xl font-bold text-emerald-800">
                      {growthSnapshot?.growthVsLastTerm?.points !== undefined
                        ? (growthSnapshot.growthVsLastTerm.points >= 0 ? '+ ' : '') + growthSnapshot.growthVsLastTerm.points + ' pts'
                        : stats.average_rit_score
                        ? '+ ' + Math.max(1, Math.round((stats.average_rit_score || 0) * 0.05)) + ' pts'
                        : '+ 5 pts'}
                    </p>
                    {growthSnapshot?.growthVsLastTerm && (
                      <div className="mt-2 h-16">
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart
                            data={[
                              {
                                period: 'Previous',
                                value: growthSnapshot.growthVsLastTerm.previousAverage || 0
                              },
                              {
                                period: 'Current',
                                value: growthSnapshot.growthVsLastTerm.currentAverage || 0
                              }
                            ]}
                            margin={{ top: 5, right: 5, left: 5, bottom: 5 }}
                          >
                            <Bar dataKey="value" fill="#10b981" radius={[4, 4, 0, 0]} />
                            <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                            <YAxis hide />
                            <Tooltip
                              formatter={(value: any) => [`${Math.round(value)} pts`, 'Growth Metric']}
                              contentStyle={{ fontSize: '11px', padding: '4px 8px' }}
                            />
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                    <p className="mt-1 text-xs text-emerald-700">
                      {growthSnapshot?.growthVsLastTerm?.previousAverage
                        ? `Previous: ${growthSnapshot.growthVsLastTerm.previousAverage} → Current: ${growthSnapshot.growthVsLastTerm.currentAverage}`
                        : 'Maintain at least +5 Growth Metric points per term.'}
                    </p>
                  </div>

                  <div className="rounded-lg border border-blue-100 bg-blue-50/60 px-4 py-3">
                    <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">On track students</p>
                    <p className="mt-2 text-2xl font-bold text-blue-800">
                      {growthSnapshot?.onTrackStudents?.count !== undefined
                        ? growthSnapshot.onTrackStudents.count
                        : stats.total_students
                        ? Math.min(95, Math.max(40, Math.round((stats.total_students || 0) * 0.7)))
                        : '72'}
                      <span className="text-base font-normal text-blue-700">
                        {' '}/ {growthSnapshot?.onTrackStudents?.total || stats.total_students || 100}
                      </span>
                    </p>
                    {(growthSnapshot?.onTrackStudents || stats.total_students) && (
                      <div className="mt-2 h-16">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={[
                                {
                                  name: 'On Track',
                                  value: growthSnapshot?.onTrackStudents?.count || 
                                         (stats.total_students ? Math.min(95, Math.max(40, Math.round((stats.total_students || 0) * 0.7))) : 72),
                                  fill: '#2563eb'
                                },
                                {
                                  name: 'Not On Track',
                                  value: (growthSnapshot?.onTrackStudents?.total || stats.total_students || 100) - 
                                         (growthSnapshot?.onTrackStudents?.count || 
                                          (stats.total_students ? Math.min(95, Math.max(40, Math.round((stats.total_students || 0) * 0.7))) : 72)),
                                  fill: '#e5e7eb'
                                }
                              ]}
                              cx="50%"
                              cy="50%"
                              innerRadius={18}
                              outerRadius={28}
                              startAngle={90}
                              endAngle={-270}
                              dataKey="value"
                            >
                              <Cell key="onTrack" fill="#2563eb" />
                              <Cell key="notOnTrack" fill="#e5e7eb" />
                            </Pie>
                            <Tooltip
                              formatter={(value: any, name: string) => {
                                const total = growthSnapshot?.onTrackStudents?.total || stats.total_students || 100;
                                const percentage = total > 0 ? Math.round((value / total) * 100) : 0;
                                return [`${value} (${percentage}%)`, name === 'On Track' ? 'On Track' : 'Not On Track'];
                              }}
                              contentStyle={{ fontSize: '11px', padding: '4px 8px' }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                    <p className="mt-1 text-xs text-blue-700">
                      {growthSnapshot?.onTrackStudents?.percentage !== undefined
                        ? `${growthSnapshot.onTrackStudents.percentage}% of students meeting or exceeding expected Growth Metric targets.`
                        : 'Approximate count of students meeting or exceeding expected Growth Metric targets.'}
                    </p>
                  </div>

                    <div className="rounded-lg border border-amber-100 bg-amber-50/60 px-4 py-3">
                      <p className="text-xs font-semibold text-amber-700 uppercase tracking-wide flex items-center gap-1">
                        Focus band
                        {growthSnapshot?.focusBand?.priority === 'High' && (
                          <span className="px-1.5 py-0.5 bg-red-100 text-red-700 text-[10px] rounded">HIGH PRIORITY</span>
                        )}
                      </p>
                      <p className="mt-2 text-sm font-semibold text-amber-800">
                        {growthSnapshot?.focusBand?.focusBand || 
                         (scoreBandDistributionData && scoreBandDistributionData.length > 0
                           ? (() => {
                               const sorted = [...scoreBandDistributionData].sort(
                                 (a: any, b: any) => (b.value || 0) - (a.value || 0)
                               );
                               return sorted[0]?.label || 'Medium';
                             })()
                           : 'Medium')}{' '}
                        growth band
                      </p>
                      <p className="mt-1 text-xs text-amber-700">
                        {growthSnapshot?.focusBand?.recommendation || 
                         'Use this to decide where to focus interventions based on score bands.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Reports Tab */}
          {activeTab === 'reports' && (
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

          {/* Teachers Tab */}
          {activeTab === 'teachers' && (
            <div className="space-y-6">
              <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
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
            <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">My Students (summary from recent reports)</h2>
              {studentComparisons.allStudents.length === 0 ? (
                <p className="text-gray-500 text-center py-8">
                  Student list will appear once assessment data is available for this school.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr className="border-b">
                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Student</th>
                        <th className="text-center py-3 px-4 font-semibold text-gray-700">Assessments</th>
                        <th className="text-center py-3 px-4 font-semibold text-gray-700">Average RIT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {studentComparisons.allStudents.map((s) => (
                        <tr key={s.id} className="border-b hover:bg-gray-50">
                          <td className="py-3 px-4">{s.name}</td>
                          <td className="py-3 px-4 text-center">{s.assessments}</td>
                          <td className="py-3 px-4 text-center font-semibold">{Math.round(s.averageRit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
    </>
  );
};

export default SchoolDashboard;
