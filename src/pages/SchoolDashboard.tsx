import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { schoolDashboardAPI, teachersAPI, gradesAPI, subjectsAPI } from '../services/api';
import { Grade, Subject, Teacher } from '../types';
import Navigation from '../components/Navigation';
import { 
  Building2, Users, BookOpen, TrendingUp, BarChart3, 
  GraduationCap, FileText, Edit, Trash2, UserPlus
} from 'lucide-react';

const SchoolDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [, setShowTeacherForm] = useState(false);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<number | null>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'reports' | 'teachers' | 'students'>('overview');

  useEffect(() => {
    if (user?.role !== 'school') {
      navigate('/login');
      return;
    }
    loadDashboard();
    loadTeachers();
    loadGrades();
    loadSubjects();
  }, [user, navigate]);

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

  const loadTeachers = async () => {
    try {
      if (user?.school?.id) {
        const response = await teachersAPI.getBySchool(user.school.id);
        setTeachers(response.teachers || []);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGrade, selectedSubject]);

  const stats = dashboardData?.statistics || {};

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
    <div className="h-screen bg-gray-50 flex flex-col overflow-hidden">
      <Navigation />
      <div className="w-full flex-1 flex gap-6 px-4 sm:px-6 lg:px-8 py-6 overflow-hidden mt-16">
        {/* Sidebar - Full Height */}
        <aside className="w-64 bg-white rounded-xl shadow-sm border border-gray-100 py-4 hidden md:block h-full flex flex-col">
          <div className="px-4 pb-4 border-b border-gray-100">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">School Dashboard</p>
            <p className="mt-1 text-sm font-medium text-gray-900 truncate">
              {user?.school?.name || 'Your School'}
            </p>
          </div>
          <nav className="mt-2 flex-1 overflow-y-auto">
            <button
              className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-left transition ${
                activeTab === 'overview'
                  ? 'bg-blue-50 text-blue-700 border-r-4 border-blue-500'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
              onClick={() => setActiveTab('overview')}
            >
              <BarChart3 className="h-4 w-4" />
              Overview & Growth
            </button>
            <button
              className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-left transition ${
                activeTab === 'reports'
                  ? 'bg-blue-50 text-blue-700 border-r-4 border-blue-500'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
              onClick={() => setActiveTab('reports')}
            >
              <FileText className="h-4 w-4" />
              Comparative Reports
            </button>
            <button
              className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-left transition ${
                activeTab === 'teachers'
                  ? 'bg-blue-50 text-blue-700 border-r-4 border-blue-500'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
              onClick={() => setActiveTab('teachers')}
            >
              <Users className="h-4 w-4" />
              Teacher Management
            </button>
            <button
              className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-left transition ${
                activeTab === 'students'
                  ? 'bg-blue-50 text-blue-700 border-r-4 border-blue-500'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
              onClick={() => setActiveTab('students')}
            >
              <BookOpen className="h-4 w-4" />
              My Students
            </button>
          </nav>
        </aside>

        {/* Main content - Full Height with Scroll */}
        <main className="flex-1 h-full overflow-y-auto">
          {/* Header */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-3">
                <Building2 className="h-7 w-7 text-blue-600" />
                {user?.school?.name || 'School'} Analytics Dashboard
              </h1>
              <p className="mt-1 text-sm text-gray-600">
                Monitor school performance, compare grades and students, and manage your teachers.
              </p>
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
                    {dashboardData.grade_distribution.map((grade: any) => (
                      <div key={grade.grade_id} className="p-4 bg-gray-50 rounded-lg">
                        <p className="font-semibold text-gray-900">{grade.grade_name}</p>
                        <p className="text-sm text-gray-600 mt-1">{grade.student_count} students</p>
                        {grade.average_rit && (
                          <p className="text-xs text-gray-500 mt-1">Avg Growth Metric Score: {Math.round(grade.average_rit)}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Simple growth summary placeholder */}
              <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                <h2 className="text-lg font-semibold text-gray-900 mb-2">School Growth Snapshot</h2>
                <p className="text-sm text-gray-600 mb-4">
                  Growth trends will update automatically as more assessments are completed. You can track changes
                  in average Growth Metric Score scores and student performance over time from the Comparative Reports tab.
                </p>
              </div>
            </>
          )}

          {/* Reports Tab */}
          {activeTab === 'reports' && (
            <div className="space-y-6">
              <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">Comparative Reports</h2>
                    <p className="text-sm text-gray-600">
                      Compare performance across grades and between students. Use filters to focus on specific groups.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <select
                      value={selectedGrade || ''}
                      onChange={(e) => setSelectedGrade(e.target.value ? parseInt(e.target.value) : null)}
                      className="px-3 py-2 border border-gray-300 rounded-md text-sm"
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
                      className="px-3 py-2 border border-gray-300 rounded-md text-sm"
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

                {reports.length === 0 ? (
                  <p className="text-gray-500 text-center py-8">
                    No reports available yet. Once students complete assessments, comparative analytics will appear
                    here.
                  </p>
                ) : (
                  <>
                    {/* Grade comparison cards */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                      {gradeComparisons.map((g) => (
                        <div key={g.gradeName} className="p-4 bg-gray-50 rounded-lg border border-gray-100">
                          <p className="text-sm font-semibold text-gray-700">{g.gradeName}</p>
                          <p className="mt-1 text-xs text-gray-500">{g.assessments} assessments</p>
                          <p className="mt-2 text-xl font-bold text-gray-900">
                            {Math.round(g.averageRit)} <span className="text-sm font-normal text-gray-500">Avg Growth Metric Score</span>
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Top / bottom students */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
                      <div className="bg-gray-50 rounded-lg p-4 border border-gray-100">
                        <h3 className="text-sm font-semibold text-gray-800 mb-3">Top Performing Students</h3>
                        {studentComparisons.topStudents.length === 0 ? (
                          <p className="text-xs text-gray-500">No data available.</p>
                        ) : (
                          <ul className="space-y-2 text-sm">
                            {studentComparisons.topStudents.map((s) => (
                              <li key={s.id} className="flex items-center justify-between">
                                <span className="text-gray-800">{s.name}</span>
                                <span className="font-semibold text-green-700">
                                  {Math.round(s.averageRit)} Growth Metric Score
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="bg-gray-50 rounded-lg p-4 border border-gray-100">
                        <h3 className="text-sm font-semibold text-gray-800 mb-3">Students Needing Support</h3>
                        {studentComparisons.bottomStudents.length === 0 ? (
                          <p className="text-xs text-gray-500">No data available.</p>
                        ) : (
                          <ul className="space-y-2 text-sm">
                            {studentComparisons.bottomStudents.map((s) => (
                              <li key={s.id} className="flex items-center justify-between">
                                <span className="text-gray-800">{s.name}</span>
                                <span className="font-semibold text-red-700">
                                  {Math.round(s.averageRit)} RIT
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* Detailed report table */}
                    <div className="overflow-x-auto border border-gray-100 rounded-lg">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50">
                          <tr className="border-b">
                            <th className="text-left py-3 px-4 font-semibold text-gray-700">Student</th>
                            <th className="text-left py-3 px-4 font-semibold text-gray-700">Grade</th>
                            <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                            <th className="text-center py-3 px-4 font-semibold text-gray-700">RIT Score</th>
                            <th className="text-center py-3 px-4 font-semibold text-gray-700">Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reports.map((report) => (
                            <tr key={report.id} className="border-b hover:bg-gray-50">
                              <td className="py-3 px-4">
                                {report.student.firstName} {report.student.lastName}
                              </td>
                              <td className="py-3 px-4">{report.grade.name}</td>
                              <td className="py-3 px-4">{report.subject.name}</td>
                              <td className="py-3 px-4 text-center font-semibold">{report.ritScore}</td>
                              <td className="py-3 px-4 text-center text-gray-600">
                                {new Date(report.dateTaken).toLocaleDateString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Teachers Tab */}
          {activeTab === 'teachers' && (
            <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-lg font-semibold text-gray-900">Teacher Management</h2>
                <button
                  onClick={() => setShowTeacherForm(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm"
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
                        <th className="text-left py-3 px-4 font-semibold text-gray-700">Assigned Grades</th>
                        <th className="text-right py-3 px-4 font-semibold text-gray-700">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {teachers.map((teacher) => (
                        <tr key={teacher.id} className="border-b hover:bg-gray-50">
                          <td className="py-3 px-4">
                            {teacher.firstName} {teacher.lastName}
                          </td>
                          <td className="py-3 px-4 text-gray-600">{teacher.username}</td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap gap-2">
                              {teacher.grades.map((grade) => (
                                <span
                                  key={grade.id}
                                  className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs font-medium"
                                >
                                  {grade.name}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button className="text-blue-600 hover:text-blue-800 mr-3 text-xs font-medium">
                              <Edit className="h-4 w-4 inline mr-1" />
                              Edit
                            </button>
                            <button className="text-red-600 hover:text-red-800 text-xs font-medium">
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
  );
};

export default SchoolDashboard;
