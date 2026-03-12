import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { teacherDashboardAPI, subjectsAPI } from '../services/api';
import { Subject } from '../types';
import Navigation from '../components/Navigation';
import { 
  User, BookOpen, TrendingUp, FileText, GraduationCap,
  Filter, BarChart3
} from 'lucide-react';

const TeacherDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<number | null>(null);
  const [reports, setReports] = useState<any[]>([]);

  useEffect(() => {
    if (user?.role !== 'teacher') {
      navigate('/login');
      return;
    }
    loadDashboard();
    loadSubjects();
  }, [user, navigate]);

  const loadDashboard = async () => {
    try {
      const data = await teacherDashboardAPI.getDashboard();
      setDashboardData(data);
      if (data.assigned_grades && data.assigned_grades.length > 0) {
        setSelectedGrade(data.assigned_grades[0].id);
      }
    } catch (error) {
      console.error('Error loading dashboard:', error);
    } finally {
      setLoading(false);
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
    if (!selectedGrade) return;
    try {
      const response = await teacherDashboardAPI.getReports({
        gradeId: selectedGrade,
        subjectId: selectedSubject || undefined
      });
      setReports(response.assessments || []);
    } catch (error) {
      console.error('Error loading reports:', error);
    }
  };

  useEffect(() => {
    if (selectedGrade) {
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
  const assignedGrades = dashboardData?.assigned_grades || [];

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
            <User className="h-8 w-8 text-blue-600" />
            Teacher Dashboard
          </h1>
          <p className="mt-2 text-gray-600">
            {user?.firstName} {user?.lastName} - View reports for your assigned grades
          </p>
        </div>

        {/* Assigned Grades */}
        {assignedGrades.length > 0 && (
          <div className="bg-white rounded-lg shadow p-6 mb-8">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Your Assigned Grades</h2>
            <div className="flex flex-wrap gap-3">
              {assignedGrades.map((grade: any) => (
                <button
                  key={grade.id}
                  onClick={() => setSelectedGrade(grade.id)}
                  className={`px-4 py-2 rounded-md font-medium ${
                    selectedGrade === grade.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {grade.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Statistics Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Students</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_students || 0}</p>
              </div>
              <User className="h-8 w-8 text-blue-600" />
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
                <p className="text-sm font-medium text-gray-600">Average Growth Metric Score</p>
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
                <p className="text-sm font-medium text-gray-600">Subjects</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{stats.total_subjects || 0}</p>
              </div>
              <BookOpen className="h-8 w-8 text-orange-600" />
            </div>
          </div>
        </div>

        {/* Grade Statistics */}
        {dashboardData?.grade_statistics && dashboardData.grade_statistics.length > 0 && (
          <div className="bg-white rounded-lg shadow p-6 mb-8">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Grade Performance</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {dashboardData.grade_statistics.map((gradeStat: any) => (
                <div key={gradeStat.grade_id} className="p-4 bg-gray-50 rounded-lg">
                  <p className="font-semibold text-gray-900">{gradeStat.grade_name}</p>
                  <p className="text-sm text-gray-600 mt-1">{gradeStat.student_count} students</p>
                  <p className="text-sm text-gray-600">{gradeStat.assessment_count} assessments</p>
                  {gradeStat.average_rit && (
                    <p className="text-sm font-medium text-gray-900 mt-2">
                      Avg Growth Metric Score: {Math.round(gradeStat.average_rit)}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Reports Section */}
        {selectedGrade && (
          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold text-gray-900">Student Reports</h2>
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

            {reports.length === 0 ? (
              <p className="text-gray-500 text-center py-8">No reports available for selected filters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-4 font-semibold text-gray-700">Student</th>
                      <th className="text-left py-3 px-4 font-semibold text-gray-700">Subject</th>
                      <th className="text-center py-3 px-4 font-semibold text-gray-700">Growth Metric Score</th>
                      <th className="text-center py-3 px-4 font-semibold text-gray-700">Correct</th>
                      <th className="text-center py-3 px-4 font-semibold text-gray-700">Total</th>
                      <th className="text-center py-3 px-4 font-semibold text-gray-700">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((report) => (
                      <tr key={report.id} className="border-b hover:bg-gray-50">
                        <td className="py-3 px-4">
                          {report.student.firstName} {report.student.lastName}
                        </td>
                        <td className="py-3 px-4">{report.subject.name}</td>
                        <td className="py-3 px-4 text-center font-semibold">{report.ritScore}</td>
                        <td className="py-3 px-4 text-center">{report.correctAnswers}</td>
                        <td className="py-3 px-4 text-center">{report.totalQuestions}</td>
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
        )}

        {assignedGrades.length === 0 && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 text-center">
            <p className="text-yellow-800">
              You don't have any assigned grades yet. Please contact your school administrator.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default TeacherDashboard;
