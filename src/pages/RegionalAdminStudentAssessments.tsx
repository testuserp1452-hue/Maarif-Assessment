import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI } from '../services/api';
import { 
  FileText, ArrowLeft, Calendar, BookOpen, GraduationCap, TrendingUp, 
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
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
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
    const matchesSearch = !searchTerm || 
      `${assessment.student?.firstName || ''} ${assessment.student?.lastName || ''}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (assessment.subject?.name || '').toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesSubject = !selectedSubjectId || assessment.subject_id === parseInt(selectedSubjectId);
    const matchesPeriod = !selectedPeriod || assessment.assessment_period === selectedPeriod;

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
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
                    <div className="flex items-end">
                      {(searchTerm || selectedPeriod) && (
                        <button
                          onClick={() => {
                            setSearchTerm('');
                            setSelectedPeriod('');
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
                    <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
                      <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                        <FileText className="h-5 w-5 text-blue-600" />
                        Assessments ({filteredAssessments.length})
                      </h2>
                    </div>
                    <div className="divide-y divide-gray-200">
                      {filteredAssessments.map((assessment) => (
                        <div
                          key={assessment.id}
                          className="px-6 py-4 hover:bg-gray-50 transition-colors"
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-3 mb-2">
                                <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
                                  <FileText className="h-5 w-5 text-blue-600" />
                                </div>
                                <div>
                                  <p className="text-sm font-semibold text-gray-900">
                                    {assessment.subject?.name || 'N/A'}
                                  </p>
                                  <p className="text-xs text-gray-500">
                                    Assessment #{assessment.id}
                                  </p>
                                </div>
                              </div>
                              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-3">
                                <div className="flex items-center gap-2">
                                  <TrendingUp className="h-4 w-4 text-gray-400" />
                                  <div>
                                    <p className="text-xs text-gray-500">RIT Score</p>
                                    <p className="text-sm font-medium text-gray-900">
                                      {assessment.ritScore?.toFixed(1) || assessment.rit_score?.toFixed(1) || 'N/A'}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Calendar className="h-4 w-4 text-gray-400" />
                                  <div>
                                    <p className="text-xs text-gray-500">Date</p>
                                    <p className="text-sm font-medium text-gray-900">
                                      {assessment.dateTaken 
                                        ? new Date(assessment.dateTaken).toLocaleDateString()
                                        : assessment.date_taken
                                        ? new Date(assessment.date_taken).toLocaleDateString()
                                        : 'N/A'}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <BookOpen className="h-4 w-4 text-gray-400" />
                                  <div>
                                    <p className="text-xs text-gray-500">Score</p>
                                    <p className="text-sm font-medium text-gray-900">
                                      {assessment.correctAnswers !== undefined && assessment.totalQuestions !== undefined
                                        ? `${assessment.correctAnswers}/${assessment.totalQuestions}`
                                        : assessment.correct_answers !== undefined && assessment.total_questions !== undefined
                                        ? `${assessment.correct_answers}/${assessment.total_questions}`
                                        : 'N/A'}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <GraduationCap className="h-4 w-4 text-gray-400" />
                                  <div>
                                    <p className="text-xs text-gray-500">Period</p>
                                    <p className="text-sm font-medium text-gray-900">
                                      {assessment.assessmentPeriod || assessment.assessment_period || 'N/A'} {assessment.year || ''}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>
                            <div className="ml-4">
                              <button
                                onClick={() => viewAssessmentDetails(assessment.id)}
                                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium flex items-center gap-2 transition-colors"
                              >
                                <Eye className="h-4 w-4" />
                                View Details
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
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
