import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { reviewsAPI } from '../services/reviewsApi';
import { subjectsAPI, gradesAPI } from '../services/api';
import Navigation from '../components/Navigation';
import { 
  CheckCircle, 
  XCircle, 
  Clock, 
  FileText, 
  Filter,
  Search,
  ChevronRight,
  BarChart3,
  BookOpen,
  GraduationCap,
  AlertCircle,
  Loader2,
  Eye
} from 'lucide-react';

interface DraftQuestion {
  id: number;
  questionText: string;
  questionType: string;
  difficultyLevel: number;
  dokLevel?: number;
  standard?: string;
  standardFocus?: string;
  subjectName: string;
  gradeName: string;
  expectedTimeSec: number;
  createdAt: string;
}

interface ReviewStats {
  stats: {
    draftCount: number;
    operationalCount: number;
    rejectedCount: number;
  };
  pendingBySubject: Array<{
    subjectId: number;
    subjectName: string;
    pendingCount: number;
  }>;
}

const ReviewerDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [subjects, setSubjects] = useState<Array<{ id: number; name: string }>>([]);
  const [grades, setGrades] = useState<Array<{ id: number; display_name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSubject, setSelectedSubject] = useState<number | ''>('');
  const [selectedGrade, setSelectedGrade] = useState<number | ''>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedQuestions, setSelectedQuestions] = useState<number[]>([]);

  useEffect(() => {
    loadInitialData();
  }, []);

  useEffect(() => {
    loadQuestions();
  }, [selectedSubject, selectedGrade, currentPage]);

  const loadInitialData = async () => {
    try {
      const [subjectsData, gradesData, statsData] = await Promise.all([
        subjectsAPI.getAll(),
        gradesAPI.getActive(),
        reviewsAPI.getStats()
      ]);
      setSubjects(subjectsData);
      setGrades(gradesData);
      setStats(statsData);
    } catch (error) {
      console.error('Error loading initial data:', error);
    }
  };

  const loadQuestions = async () => {
    try {
      setLoading(true);
      const response = await reviewsAPI.getDraftQuestions({
        subjectId: selectedSubject || undefined,
        gradeId: selectedGrade || undefined,
        page: currentPage,
        limit: 20
      });
      setQuestions(response.questions);
      setTotalPages(response.pagination.totalPages);
    } catch (error) {
      console.error('Error loading draft questions:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleBulkApprove = async () => {
    if (selectedQuestions.length === 0) return;
    if (!confirm(`Approve ${selectedQuestions.length} selected questions?`)) return;

    try {
      await reviewsAPI.bulkApproveQuestions(selectedQuestions);
      setSelectedQuestions([]);
      loadQuestions();
      loadInitialData();
    } catch (error) {
      console.error('Error bulk approving:', error);
      alert('Failed to approve questions');
    }
  };

  const toggleQuestionSelection = (id: number) => {
    setSelectedQuestions(prev => 
      prev.includes(id) 
        ? prev.filter(qId => qId !== id)
        : [...prev, id]
    );
  };

  const getQuestionTypeIcon = (type: string) => {
    switch (type) {
      case 'MCQ': return <div className="w-2 h-2 rounded-full bg-blue-500"></div>;
      case 'TrueFalse': return <div className="w-2 h-2 rounded-full bg-green-500"></div>;
      case 'ShortAnswer': return <div className="w-2 h-2 rounded-full bg-yellow-500"></div>;
      case 'Essay': return <div className="w-2 h-2 rounded-full bg-purple-500"></div>;
      case 'Matching': return <div className="w-2 h-2 rounded-full bg-orange-500"></div>;
      case 'FillInBlank': return <div className="w-2 h-2 rounded-full bg-red-500"></div>;
      case 'MultipleSelect': return <div className="w-2 h-2 rounded-full bg-cyan-500"></div>;
      default: return <div className="w-2 h-2 rounded-full bg-gray-500"></div>;
    }
  };

  const getQuestionTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      'MCQ': 'Multiple Choice',
      'TrueFalse': 'True/False',
      'ShortAnswer': 'Short Answer',
      'Essay': 'Essay',
      'Matching': 'Matching',
      'FillInBlank': 'Fill in Blank',
      'MultipleSelect': 'Multiple Select'
    };
    return labels[type] || type;
  };

  const getDifficultyColor = (level: number) => {
    if (level >= 100 && level <= 150) return 'bg-red-100 text-red-800';
    if (level >= 151 && level <= 200) return 'bg-orange-100 text-orange-800';
    if (level >= 201 && level <= 250) return 'bg-yellow-100 text-yellow-800';
    if (level >= 251 && level <= 300) return 'bg-green-100 text-green-800';
    if (level >= 301 && level <= 350) return 'bg-blue-100 text-blue-800';
    return 'bg-gray-100 text-gray-800';
  };

  const filteredQuestions = questions.filter(q => 
    q.questionText.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (q.standard && q.standard.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      
      <div className="pt-16 pb-8">
        <div className="max-w-8xl mx-auto p-4 sm:p-6 lg:p-8 bg-white ">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900">Question Review Dashboard</h1>
            <p className="text-gray-600 mt-1">
              Review, edit, and approve AI-generated questions for the operational pool
            </p>
          </div>

          {/* Stats Cards */}
          {stats && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600">Pending Review</p>
                    <p className="text-3xl font-bold text-yellow-600">{stats.stats.draftCount}</p>
                  </div>
                  <Clock className="h-8 w-8 text-yellow-500" />
                </div>
              </div>
              
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600">Operational</p>
                    <p className="text-3xl font-bold text-green-600">{stats.stats.operationalCount}</p>
                  </div>
                  <CheckCircle className="h-8 w-8 text-green-500" />
                </div>
              </div>
              
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600">Rejected</p>
                    <p className="text-3xl font-bold text-red-600">{stats.stats.rejectedCount}</p>
                  </div>
                  <XCircle className="h-8 w-8 text-red-500" />
                </div>
              </div>
              
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600">Total Questions</p>
                    <p className="text-3xl font-bold text-blue-600">
                      {stats.stats.draftCount + stats.stats.operationalCount + stats.stats.rejectedCount}
                    </p>
                  </div>
                  <BarChart3 className="h-8 w-8 text-blue-500" />
                </div>
              </div>
            </div>
          )}

          {/* Subject Breakdown */}
          {stats && stats.pendingBySubject.length > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-8">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Pending by Subject</h3>
              <div className="flex flex-wrap gap-3">
                {stats.pendingBySubject.map(subject => (
                  <button
                    key={subject.subjectId}
                    onClick={() => setSelectedSubject(selectedSubject === subject.subjectId ? '' : subject.subjectId)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      selectedSubject === subject.subjectId
                        ? 'bg-blue-100 text-blue-800 border-2 border-blue-300'
                        : 'bg-gray-100 text-gray-700 border-2 border-transparent hover:bg-gray-200'
                    }`}
                  >
                    {subject.subjectName}
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800 text-xs">
                      {subject.pendingCount}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Filters and Bulk Actions */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-col md:flex-row gap-3">
                {/* Search */}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Search questions..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent w-64"
                  />
                </div>

                {/* Subject Filter */}
                <select
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value ? Number(e.target.value) : '')}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Subjects</option>
                  {subjects.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>

                {/* Grade Filter */}
                <select
                  value={selectedGrade}
                  onChange={(e) => setSelectedGrade(e.target.value ? Number(e.target.value) : '')}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Grades</option>
                  {grades.map(g => (
                    <option key={g.id} value={g.id}>{g.display_name}</option>
                  ))}
                </select>
              </div>

              {/* Bulk Actions */}
              {selectedQuestions.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-sm text-gray-600">{selectedQuestions.length} selected</span>
                  <button
                    onClick={handleBulkApprove}
                    className="flex items-center space-x-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                  >
                    <CheckCircle className="h-4 w-4" />
                    <span>Bulk Approve</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Questions Table */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            {loading ? (
              <div className="p-12 flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
                <span className="ml-3 text-gray-600">Loading questions...</span>
              </div>
            ) : filteredQuestions.length === 0 ? (
              <div className="p-12 text-center">
                <AlertCircle className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900">No pending questions</h3>
                <p className="text-gray-600 mt-1">All draft questions have been reviewed!</p>
              </div>
            ) : (
              <>
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left">
                        <input
                          type="checkbox"
                          checked={selectedQuestions.length === filteredQuestions.length && filteredQuestions.length > 0}
                          onChange={() => {
                            if (selectedQuestions.length === filteredQuestions.length) {
                              setSelectedQuestions([]);
                            } else {
                              setSelectedQuestions(filteredQuestions.map(q => q.id));
                            }
                          }}
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Question
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Type
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Subject / Grade
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Difficulty
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Standard
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Time
                      </th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {filteredQuestions.map((question) => (
                      <tr key={question.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4">
                          <input
                            type="checkbox"
                            checked={selectedQuestions.includes(question.id)}
                            onChange={() => toggleQuestionSelection(question.id)}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                        </td>
                        <td className="px-6 py-4">
                          <div className="max-w-md">
                            <div className="text-sm text-gray-900 line-clamp-2 prose prose-sm max-w-none">
                              <div 
                                dangerouslySetInnerHTML={{ __html: question.questionText || '' }}
                              />
                            </div>
                            {question.standardFocus && (
                              <p className="text-xs text-gray-500 mt-1">Focus: {question.standardFocus}</p>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center space-x-2">
                            {getQuestionTypeIcon(question.questionType)}
                            <span className="text-sm text-gray-600">{getQuestionTypeLabel(question.questionType)}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="text-sm text-gray-900">{question.subjectName}</div>
                          <div className="text-sm text-gray-500">{question.gradeName}</div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded-full text-xs font-medium ${getDifficultyColor(question.difficultyLevel)}`}>
                            {question.difficultyLevel}
                          </span>
                          {question.dokLevel && (
                            <span className="ml-2 text-xs text-gray-500">DOK {question.dokLevel}</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-sm text-gray-600 font-mono">{question.standard || 'N/A'}</span>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-sm text-gray-600">{Math.round((question.expectedTimeSec || 30) / 60)}m</span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button
                            onClick={() => navigate(`/reviewer/questions/${question.id}`)}
                            className="text-blue-600 hover:text-blue-800 font-medium text-sm flex items-center justify-end space-x-1"
                          >
                            <Eye className="h-4 w-4" />
                            <span>Review</span>
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-between">
                    <button
                      onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                      className="px-3 py-1 border border-gray-300 rounded-md text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                    >
                      Previous
                    </button>
                    <span className="text-sm text-gray-600">
                      Page {currentPage} of {totalPages}
                    </span>
                    <button
                      onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                      className="px-3 py-1 border border-gray-300 rounded-md text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50"
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReviewerDashboard;
