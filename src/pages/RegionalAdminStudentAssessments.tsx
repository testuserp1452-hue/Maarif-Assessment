import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI } from '../services/api';
import { 
  FileText, ArrowLeft, Calendar, GraduationCap, TrendingUp, 
  Search, X, Shield, Eye
} from 'lucide-react';

const RegionalAdminStudentAssessments: React.FC = () => {
  const { studentId } = useParams<{ studentId: string }>();
  const navigate = useNavigate();
  const [assessments, setAssessments] = useState<any[]>([]);
  const [student, setStudent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');

  useEffect(() => {
    const loadStudentAssessments = async () => {
      if (!studentId) {
        setError('Student ID is required');
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);

        // Fetch student's assessments using the dedicated endpoint
        const data = await regionsAPI.getMyRegionStudentAssessments(parseInt(studentId));
        setStudent(data.student);
        setAssessments(data.assessments || []);
      } catch (error: any) {
        console.error('Error loading student assessments:', error);
        setError(error.response?.data?.error || 'Failed to load student assessments. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    loadStudentAssessments();
  }, [studentId]);

  // Filter assessments
  const filteredAssessments = assessments.filter((assessment) => {
    const subjectName = (assessment.subject?.name || '').toLowerCase();

    const matchesSearch =
      !searchTerm || subjectName.includes(searchTerm.toLowerCase());

    const matchesSubject =
      selectedSubject === 'all' ||
      subjectName === selectedSubject.toLowerCase();

    const matchesPeriod =
      !selectedPeriod || assessment.assessment_period === selectedPeriod;

    return matchesSearch && matchesSubject && matchesPeriod;
  });

  const viewAssessmentDetails = async (assessmentId: number) => {
    try {
      // Navigate to results page with assessment ID
      navigate(`/regional_admin_dashbord/student/${studentId}/assessment/${assessmentId}`);
    } catch (error) {
      console.error('Error navigating to assessment:', error);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      
      {/* Main Layout with Sidebar */}
      <div className="flex pt-16">
        {/* Sidebar */}
        <RegionalAdminSidebar
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
        />

        {/* Main Content Area */}
        <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'} h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden`}>
          <div className="w-full px-6 py-6">
            {/* Header */}
            <div className="mb-6">
              <button
                onClick={() => navigate('/regional_admin_dashbord/reports')}
                className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"
              >
                <ArrowLeft className="h-5 w-5" />
                <span className="font-medium">Back to Reports</span>
              </button>

              <div className="flex items-center justify-between mb-2">
                <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
                  <FileText className="h-8 w-8 text-blue-600" />
                  Student Assessments
                </h1>
              </div>
              {student && (
                <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl shadow-sm border border-blue-200 p-6 mb-4">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-xl bg-blue-100 flex items-center justify-center">
                      <FileText className="h-8 w-8 text-blue-600" />
                    </div>
                    <div className="flex-1">
                      <h2 className="text-2xl font-bold text-gray-900 mb-1">
                        {student.first_name || student.firstName || ''} {student.last_name || student.lastName || ''}
                        {(!student.first_name && !student.firstName && !student.last_name && !student.lastName) && (
                          <span className="text-gray-400">No name</span>
                        )}
                      </h2>
                      <p className="text-sm text-gray-600 font-mono">
                        {student.username}
                      </p>
                      {student.grade_name && (
                        <p className="text-sm text-gray-600 flex items-center gap-2 mt-1">
                          <GraduationCap className="h-4 w-4" />
                          {student.grade_name}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-[calc(100vh-20rem)]">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                  <span className="text-lg">Loading assessments…</span>
                </div>
              </div>
            ) : error ? (
              <div className="bg-red-50 border border-red-200 rounded-xl p-8 text-center">
                <Shield className="h-12 w-12 text-red-400 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-red-800 mb-2">
                  Access Restricted
                </h3>
                <p className="text-red-600">{error}</p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Filters */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                  <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Search className="h-5 w-5 text-blue-600" />
                    Filters
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Search
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          placeholder="Search by subject..."
                          className="w-full px-4 py-2 pl-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                        />
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
                        {searchTerm && (
                          <button
                            onClick={() => setSearchTerm('')}
                            className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                          >
                            <X className="h-5 w-5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Period
                      </label>
                      <select
                        value={selectedPeriod}
                        onChange={(e) => setSelectedPeriod(e.target.value)}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                      >
                        <option value="">All Periods</option>
                        <option value="BOY">BOY</option>
                        <option value="EOY">EOY</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Subject
                      </label>
                      <select
                        value={selectedSubject}
                        onChange={(e) => setSelectedSubject(e.target.value)}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                      >
                        <option value="all">All Subjects</option>
                        {Array.from(
                          new Set(
                            assessments
                              .map((a: any) => a.subject?.name)
                              .filter(Boolean)
                          )
                        ).map((name: any) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-end">
                      {(searchTerm || selectedPeriod || selectedSubject !== 'all') && (
                        <button
                          onClick={() => {
                            setSearchTerm('');
                            setSelectedPeriod('');
                            setSelectedSubject('all');
                          }}
                          className="w-full px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-medium text-gray-700"
                        >
                          Clear Filters
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Assessments List */}
                {filteredAssessments.length === 0 ? (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
                    <FileText className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                    <h3 className="text-lg font-semibold text-gray-700 mb-2">
                      No assessments found
                    </h3>
                    <p className="text-gray-500">
                      {searchTerm || selectedPeriod
                        ? 'Try adjusting your filters to see more results.'
                        : 'This student has not completed any assessments yet.'}
                    </p>
                  </div>
                ) : (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                    <div className="px-6 py-4 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
                      <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                        <FileText className="h-5 w-5 text-blue-600" />
                        Assessments ({filteredAssessments.length})
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200 text-sm">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-6 py-3 text-left font-semibold text-gray-700">
                              Assessment
                            </th>
                            <th className="px-6 py-3 text-left font-semibold text-gray-700">
                              Growth Metric Score
                            </th>
                            <th className="px-6 py-3 text-left font-semibold text-gray-700">Period</th>
                            <th className="px-6 py-3 text-left font-semibold text-gray-700">Date</th>
                            <th className="px-6 py-3 text-right font-semibold text-gray-700">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {filteredAssessments.map((assessment) => (
                            <tr
                              key={assessment.id}
                              className="hover:bg-gray-50 transition-colors"
                            >
                              <td className="px-6 py-3 align-top">
                                <div className="flex items-center gap-3">
                                  <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                                    <FileText className="h-4 w-4 text-blue-600" />
                                  </div>
                                  <div>
                                    <div className="font-semibold text-gray-900">
                                      {assessment.subject?.name || 'N/A'}
                                    </div>
                                    <div className="text-xs text-gray-500">
                                      Assessment #{assessment.id}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-6 py-3 align-top">
                                <div className="flex items-center gap-2 text-gray-800">
                                  <TrendingUp className="h-4 w-4 text-gray-400" />
                                  <span>
                                    {assessment.ritScore?.toFixed(1) ||
                                      assessment.rit_score?.toFixed(1) ||
                                      'N/A'}
                                  </span>
                                </div>
                              </td>
                              <td className="px-6 py-3 align-top">
                                <div className="flex items-center gap-2 text-gray-800">
                                  <GraduationCap className="h-4 w-4 text-gray-400" />
                                  <span>
                                    {assessment.assessmentPeriod ||
                                      assessment.assessment_period ||
                                      'N/A'}{' '}
                                    {assessment.year || ''}
                                  </span>
                                </div>
                              </td>
                              <td className="px-6 py-3 align-top">
                                <div className="flex items-center gap-2 text-gray-800">
                                  <Calendar className="h-4 w-4 text-gray-400" />
                                  <span>
                                    {assessment.dateTaken
                                      ? new Date(
                                          assessment.dateTaken
                                        ).toLocaleDateString()
                                      : assessment.date_taken
                                      ? new Date(
                                          assessment.date_taken
                                        ).toLocaleDateString()
                                      : 'N/A'}
                                  </span>
                                </div>
                              </td>
                              <td className="px-6 py-3 align-top text-right">
                                <button
                                  onClick={() => viewAssessmentDetails(assessment.id)}
                                  className="inline-flex items-center px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium shadow-sm transition-colors"
                                >
                                  <Eye className="h-3.5 w-3.5 mr-1.5" />
                                  View Details
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default RegionalAdminStudentAssessments;
