import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { schoolDashboardAPI, teachersAPI, gradesAPI, subjectsAPI } from '../services/api';
import { Grade, Subject, Teacher } from '../types';
import Navigation from '../components/Navigation';
import { 
  Building2, Users, BookOpen, TrendingUp, BarChart3, 
  GraduationCap, FileText, Plus, Edit, Trash2, UserPlus,
  Filter, Download
} from 'lucide-react';

const SchoolDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [showTeacherForm, setShowTeacherForm] = useState(false);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<number | null>(null);
  const [reports, setReports] = useState<any[]>([]);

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
      setGrades(response.grades || []);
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

  useEffect(() => {
    if (selectedGrade !== null || selectedSubject !== null) {
      loadReports();
    }
  }, [selectedGrade, selectedSubject]);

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

  const stats = dashboardData?.statistics || {};

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
            <Building2 className="h-8 w-8 text-blue-600" />
            {user?.school?.name || 'School'} Dashboard
          </h1>
          <p className="mt-2 text-gray-600">Manage your school, teachers, and view reports</p>
        </div>

        {/* Statistics Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Students</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_students || 0}</p>
              </div>
              <Users className="h-8 w-8 text-blue-600" />
            </div>
          </div>

          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Assessments</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_assessments || 0}</p>
              </div>
              <FileText className="h-8 w-8 text-green-600" />
            </div>
          </div>

          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Average RIT Score</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">
                  {stats.average_rit_score ? Math.round(stats.average_rit_score) : 'N/A'}
                </p>
              </div>
              <TrendingUp className="h-8 w-8 text-purple-600" />
            </div>
          </div>

          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Grades</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_grades || 0}</p>
              </div>
              <GraduationCap className="h-8 w-8 text-orange-600" />
            </div>
          </div>
        </div>

        {/* Grade Distribution */}
        {dashboardData?.grade_distribution && dashboardData.grade_distribution.length > 0 && (
          <div className="bg-white rounded-lg shadow p-6 mb-8">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Grade Distribution</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {dashboardData.grade_distribution.map((grade: any) => (
                <div key={grade.grade_id} className="text-center p-4 bg-gray-50 rounded-lg">
                  <p className="font-semibold text-gray-900">{grade.grade_name}</p>
                  <p className="text-sm text-gray-600 mt-1">{grade.student_count} students</p>
                  {grade.average_rit && (
                    <p className="text-xs text-gray-500 mt-1">Avg RIT: {Math.round(grade.average_rit)}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Teachers Management */}
        <div className="bg-white rounded-lg shadow p-6 mb-8">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-bold text-gray-900">Teachers</h2>
            <button
              onClick={() => setShowTeacherForm(true)}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
            >
              <UserPlus className="h-4 w-4" />
              Add Teacher
            </button>
          </div>

          {teachers.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No teachers yet. Add your first teacher.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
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
                            <span key={grade.id} className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-sm">
                              {grade.name}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button className="text-blue-600 hover:text-blue-800 mr-3">
                          <Edit className="h-4 w-4 inline" />
                        </button>
                        <button className="text-red-600 hover:text-red-800">
                          <Trash2 className="h-4 w-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Reports Section */}
        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-bold text-gray-900">Reports</h2>
            <div className="flex items-center gap-4">
              <select
                value={selectedGrade || ''}
                onChange={(e) => setSelectedGrade(e.target.value ? parseInt(e.target.value) : null)}
                className="px-3 py-2 border border-gray-300 rounded-md"
              >
                <option value="">All Grades</option>
                {grades.map((grade) => (
                  <option key={grade.id} value={grade.id}>{grade.display_name}</option>
                ))}
              </select>
              <select
                value={selectedSubject || ''}
                onChange={(e) => setSelectedSubject(e.target.value ? parseInt(e.target.value) : null)}
                className="px-3 py-2 border border-gray-300 rounded-md"
              >
                <option value="">All Subjects</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>{subject.name}</option>
                ))}
              </select>
            </div>
          </div>

          {reports.length === 0 ? (
            <p className="text-gray-500 text-center py-8">No reports available. Select filters to view reports.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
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
          )}
        </div>
      </div>
    </div>
  );
};

export default SchoolDashboard;
