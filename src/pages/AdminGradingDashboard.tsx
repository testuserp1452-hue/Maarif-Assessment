import React, { useState, useEffect } from 'react';
import { adminAPI, subjectsAPI } from '../services/api';
import { AssessmentSubmission } from '../types';
import Navigation from '../components/Navigation';
import { 
  Search, 
  Eye, 
  Edit3, 
  CheckCircle, 
  XCircle, 
  Save, 
  X, 
  AlertTriangle,
  RefreshCw,
  BarChart3
} from 'lucide-react';

interface QuestionResponse {
  questionNumber: number;
  questionId: number;
  isCorrect: number;
  difficulty: number;
  questionText: string;
  questionType: string;
  options: string[];
  questionMetadata: any;
  selectedAnswer: any;
  formattedSelectedAnswer: string;
  correctAnswer: string;
  formattedCorrectAnswer: string;
  aiGradingResult?: {
    correct: number;
    reason: string;
  };
}

interface DetailedSubmission {
  assessment: {
    id: number;
    studentId: number;
    subjectId: number;
    subjectName: string;
    period: string;
    year: number;
    dateTaken: string;
    duration: number;
    mode: string;
    studentName: string;
  };
  statistics: {
    totalQuestions: number;
    correctAnswers: number;
    incorrectAnswers: number;
    previousRIT: number;
    currentRIT: number;
    accuracy: number;
  };
  responses: QuestionResponse[];
  difficultyProgression: Array<{
    questionNumber: number;
    difficulty: number;
    isCorrect: number;
  }>;
  previousAssessment?: {
    ritScore: number;
    dateTaken: string;
    period: string;
    year: number;
  };
}

const SubmissionsManagement: React.FC = () => {
  const [submissions, setSubmissions] = useState<AssessmentSubmission[]>([]);
  const [selectedSubmission, setSelectedSubmission] = useState<DetailedSubmission | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedStudent, setSelectedStudent] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [editingResponse, setEditingResponse] = useState<QuestionResponse | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [subjects, setSubjects] = useState<Array<{id: number, name: string}>>([]);
  const itemsPerPage = 10;

  useEffect(() => {
    fetchSubmissions();
    fetchSubjects();
  }, [currentPage, searchTerm, selectedSubject, selectedStudent]);

  const fetchSubmissions = async () => {
    try {
      setLoading(true);
      
      const data = await adminAPI.getSubmissions({
        page: currentPage,
        limit: itemsPerPage,
        subject: selectedSubject !== 'all' ? selectedSubject : undefined,
        student: selectedStudent !== 'all' ? selectedStudent : undefined,
        search: searchTerm || undefined
      });

      setSubmissions(data.submissions);
      setTotalPages(data.pagination.totalPages);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching submissions:', error);
      setLoading(false);
    }
  };

  const fetchSubjects = async () => {
    try {
      const subjectsData = await subjectsAPI.getAll();
      setSubjects(subjectsData);
    } catch (error) {
      console.error('Error fetching subjects:', error);
    }
  };

  const viewSubmissionDetails = async (assessmentId: number) => {
    try {
      setLoading(true);
      const data = await adminAPI.getAssessmentResponses(assessmentId);
      setSelectedSubmission(data);
      setShowDetailsModal(true);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching submission details:', error);
      setLoading(false);
    }
  };

  const overrideGrade = async (response: QuestionResponse) => {
    if (!overrideReason.trim()) {
      alert('Please provide a reason for grade override');
      return;
    }

    if (!selectedSubmission) {
      alert('No submission selected');
      return;
    }

    try {
      setSaving(true);
      
      // Get the correct question ID from the response data
      // The response object now has both questionNumber (order) and questionId (actual ID)
      const questionId = response.questionId;
      
      await adminAPI.overrideGrade(
        selectedSubmission.assessment.id,
        questionId,
        {
          isCorrect: !response.isCorrect,
          overrideReason: overrideReason
        }
      );

      alert('Grade override successful!');
      setEditingResponse(null);
      setOverrideReason('');
      setSaving(false);
      
      // Refresh the submission details to show updated scores
      if (selectedSubmission) {
        await viewSubmissionDetails(selectedSubmission.assessment.id);
      }
    } catch (error) {
      console.error('Error overriding grade:', error);
      alert('Failed to override grade');
      setSaving(false);
    }
  };

  const paginatedSubmissions = submissions;

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      
      <div className="pt-16 pb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900">Submissions Management</h1>
            <p className="text-gray-600 mt-2">Review and manage all student submissions, override grades, and handle edge cases</p>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mt-4">
              <p className="text-sm text-blue-800">
                <strong>Note:</strong> Only Standard assessments are shown here. Adaptive assessments are locked once completed and cannot be regraded.
              </p>
            </div>
          </div>

          {/* Filters */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Search Students</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search by name or username..."
                    className="pl-10 pr-4 py-2 w-full border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Subject</label>
                <select
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="all">All Subjects</option>
                  {subjects.map(subject => (
                    <option key={subject.id} value={subject.name}>{subject.name}</option>
                  ))}
                </select>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Student</label>
                <select
                  value={selectedStudent}
                  onChange={(e) => setSelectedStudent(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="all">All Students</option>
                </select>
              </div>
              
              <div className="flex items-end">
                <button
                  onClick={() => {
                    setCurrentPage(1);
                    fetchSubmissions();
                  }}
                  className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center justify-center"
                >
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Refresh
                </button>
              </div>
            </div>
          </div>

          {/* Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center">
                <div className="p-3 bg-blue-100 rounded-lg">
                  <BarChart3 className="h-6 w-6 text-blue-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600">Total Submissions</p>
                  <p className="text-2xl font-bold text-gray-900">{submissions.length}</p>
                </div>
              </div>
            </div>
            
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center">
                <div className="p-3 bg-green-100 rounded-lg">
                  <CheckCircle className="h-6 w-6 text-green-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600">Correct Answers</p>
                  <p className="text-2xl font-bold text-gray-900">
                    {submissions.reduce((sum: number, s: AssessmentSubmission) => sum + s.correct_answers, 0)}
                  </p>
                </div>
              </div>
            </div>
            
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center">
                <div className="p-3 bg-red-100 rounded-lg">
                  <XCircle className="h-6 w-6 text-red-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600">Incorrect Answers</p>
                  <p className="text-2xl font-bold text-gray-900">
                    {submissions.reduce((sum: number, s: AssessmentSubmission) => sum + (s.total_questions - s.correct_answers), 0)}
                  </p>
                </div>
              </div>
            </div>
            
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center">
                <div className="p-3 bg-yellow-100 rounded-lg">
                  <AlertTriangle className="h-6 w-6 text-yellow-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-600">Avg Growth Metric Score</p>
                  <p className="text-2xl font-bold text-gray-900">
                    {submissions.length > 0 
                      ? Math.round(submissions.reduce((sum: number, s: AssessmentSubmission) => sum + s.rit_score, 0) / submissions.length)
                      : 0
                    }
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Submissions Table */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900">Recent Submissions</h2>
            </div>
            
            {loading ? (
              <div className="p-8 text-center">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                <p className="mt-4 text-gray-600">Loading submissions...</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Student</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Subject</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Score</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Growth Metric Score</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {paginatedSubmissions.map((submission) => {
                      const scorePercentage = Math.round((submission.correct_answers / submission.total_questions) * 100);
                      return (
                        <tr key={submission.id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div>
                              <div className="text-sm font-medium text-gray-900">
                                {submission.first_name} {submission.last_name}
                              </div>
                              <div className="text-sm text-gray-500">@{submission.username}</div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-blue-100 text-blue-800">
                              {submission.subject_name}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <span className={`text-sm font-medium ${
                                scorePercentage >= 80 ? 'text-green-600' : 
                                scorePercentage >= 60 ? 'text-yellow-600' : 
                                'text-red-600'
                              }`}>
                                {submission.correct_answers}/{submission.total_questions} ({scorePercentage}%)
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className="text-sm text-gray-900">{submission.rit_score}</span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="text-sm text-gray-900">
                              {new Date(submission.date_taken).toLocaleDateString()}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                            <button
                              onClick={() => viewSubmissionDetails(submission.id)}
                              className="text-blue-600 hover:text-blue-900 mr-3"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {!loading && totalPages > 1 && (
              <div className="bg-white px-4 py-3 flex items-center justify-between border-t border-gray-200 sm:px-6">
                <div className="flex-1 flex justify-between sm:hidden">
                  <button
                    onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                    className="relative inline-flex items-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage === totalPages}
                    className="ml-3 relative inline-flex items-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
                <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm text-gray-700">
                      Showing page <span className="font-medium">{currentPage}</span> of{' '}
                      <span className="font-medium">{totalPages}</span>
                    </p>
                  </div>
                  <div>
                    <nav className="relative z-0 inline-flex rounded-md shadow-sm -space-x-px" aria-label="Pagination">
                      <button
                        onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                        disabled={currentPage === 1}
                        className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-gray-300 bg-white text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                      >
                        Previous
                      </button>
                      <button
                        onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                        disabled={currentPage === totalPages}
                        className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-gray-300 bg-white text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                      >
                        Next
                      </button>
                    </nav>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Submission Details Modal */}
      {showDetailsModal && selectedSubmission && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-6xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">
                  Submission Details - {selectedSubmission.assessment.studentName}
                </h3>
                <p className="text-sm text-gray-600">
                  {selectedSubmission.assessment.subjectName} • {new Date(selectedSubmission.assessment.dateTaken).toLocaleDateString()}
                </p>
              </div>
              <button
                onClick={() => {
                  setShowDetailsModal(false);
                  setSelectedSubmission(null);
                  setEditingResponse(null);
                  setOverrideReason('');
                }}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-6 w-6" />
              </button>
            </div>
            
            <div className="p-6">
              <div className="space-y-6">
                {selectedSubmission.responses.map((response) => (
                  <div key={response.questionNumber} className="bg-white border border-gray-200 rounded-lg p-6">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <div className="flex items-center mb-2">
                          <span className="text-sm font-medium text-gray-700 mr-3">
                            Question {response.questionNumber}
                          </span>
                          <span className="px-2 py-1 text-xs font-medium rounded bg-blue-100 text-blue-800 mr-2">
                            {response.questionType}
                          </span>
                          <span className="px-2 py-1 text-xs font-medium rounded bg-yellow-100 text-yellow-800 mr-2">
                            Difficulty: {response.difficulty}
                          </span>
                          {response.isCorrect === 1 ? (
                            <span className="px-2 py-1 text-xs font-medium rounded bg-green-100 text-green-800">
                              <CheckCircle className="h-3 w-3 inline mr-1" />
                              Correct
                            </span>
                          ) : (
                            <span className="px-2 py-1 text-xs font-medium rounded bg-red-100 text-red-800">
                              <XCircle className="h-3 w-3 inline mr-1" />
                              Incorrect
                            </span>
                          )}
                        </div>
                        
                        <div className="prose prose-sm max-w-none mb-3">
                          <div dangerouslySetInnerHTML={{ __html: response.questionText }} />
                        </div>
                        
                        {/* Options for MCQ/TrueFalse */}
                        {(response.questionType === 'MCQ' || response.questionType === 'TrueFalse' || response.questionType === 'MultipleSelect') && response.options && (
                          <div className="space-y-2">
                            {response.options.map((option, optIndex) => (
                              <div 
                                key={optIndex}
                                className={`p-3 rounded-lg border ${
                                  optIndex === 0 && response.correctAnswer === 'true'
                                    ? 'border-green-300 bg-green-50'
                                    : optIndex === parseInt(response.selectedAnswer)
                                    ? 'border-blue-300 bg-blue-50'
                                    : 'border-gray-200 bg-white'
                                }`}
                              >
                                <div className="flex items-center">
                                  <span className="w-6 h-6 rounded-full bg-gray-200 flex items-center justify-center text-sm font-medium mr-3">
                                    {String.fromCharCode(65 + optIndex)}
                                  </span>
                                  <span className="flex-1">{option}</span>
                                  {optIndex === 0 && response.correctAnswer === 'true' && (
                                    <span className="text-green-600 text-sm font-medium">Correct Answer</span>
                                  )}
                                  {optIndex === parseInt(response.selectedAnswer) && optIndex !== 0 && response.correctAnswer === 'true' && (
                                    <span className="text-blue-600 text-sm font-medium">Student Answer</span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        
                        {/* Student Answer for Short Answer/Essay */}
                        {(response.questionType === 'ShortAnswer' || response.questionType === 'Essay') && (
                          <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                            <p className="text-sm font-medium text-gray-700 mb-2">Student Answer:</p>
                            <div className="bg-white p-3 rounded border border-gray-300">
                              <p className="text-gray-900 whitespace-pre-wrap">
                                {response.selectedAnswer}
                              </p>
                            </div>
                          </div>
                        )}
                        
                        {/* AI Grading Result */}
                        {response.aiGradingResult && (
                          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                            <div className="flex items-start justify-between mb-2">
                              <p className="text-sm font-medium text-gray-700">AI Grading Result:</p>
                              <button
                                onClick={() => setEditingResponse(response)}
                                className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                              >
                                <Edit3 className="h-4 w-4 inline mr-1" />
                                Override Grade
                              </button>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div>
                                <p className="text-sm font-medium text-gray-600">AI Decision:</p>
                                <p className={`font-medium ${response.aiGradingResult.correct === 1 ? 'text-green-600' : 'text-red-600'}`}>
                                  {response.aiGradingResult.correct === 1 ? 'Correct' : 'Incorrect'}
                                </p>
                              </div>
                              <div>
                                <p className="text-sm font-medium text-gray-600">AI Reason:</p>
                                <p className="text-sm text-gray-700">{response.aiGradingResult.reason}</p>
                              </div>
                            </div>
                          </div>
                        )}
                        
                        {/* Override Grade for Non-AI Questions */}
                        {!response.aiGradingResult && (
                          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                            <div className="flex items-start justify-between">
                              <p className="text-sm font-medium text-gray-700">Current Grade:</p>
                              <button
                                onClick={() => setEditingResponse(response)}
                                className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                              >
                                <Edit3 className="h-4 w-4 inline mr-1" />
                                Override Grade
                              </button>
                            </div>
                            <div className="mt-2">
                              <p className={`font-medium ${response.isCorrect === 1 ? 'text-green-600' : 'text-red-600'}`}>
                                {response.isCorrect === 1 ? 'Correct' : 'Incorrect'}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Grade Override Modal */}
      {editingResponse && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full">
            <div className="border-b border-gray-200 px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">Override Grade</h3>
              <button
                onClick={() => {
                  setEditingResponse(null);
                  setOverrideReason('');
                }}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            
            <div className="p-6">
              <div className="mb-6">
                <h4 className="text-md font-medium text-gray-900 mb-3">Question {editingResponse.questionNumber}</h4>
                <div className="prose prose-sm max-w-none mb-4">
                  <div dangerouslySetInnerHTML={{ __html: editingResponse.questionText }} />
                </div>
                
                <div className="bg-gray-50 p-4 rounded-lg">
                  <p className="text-sm font-medium text-gray-700 mb-2">Current Grade:</p>
                  <p className={`font-medium ${editingResponse.isCorrect === 1 ? 'text-green-600' : 'text-red-600'}`}>
                    {editingResponse.isCorrect === 1 ? 'Correct' : 'Incorrect'}
                  </p>
                  {editingResponse.aiGradingResult && (
                    <p className="text-sm text-gray-600 mt-1">AI Reason: {editingResponse.aiGradingResult.reason}</p>
                  )}
                </div>
              </div>
              
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">New Grade:</label>
                <div className="flex space-x-4">
                  <label className="flex items-center">
                    <input
                      type="radio"
                      name="overrideGrade"
                      value="correct"
                      checked={editingResponse.isCorrect === 0}
                      onChange={() => setEditingResponse({...editingResponse, isCorrect: 1})}
                      className="mr-2"
                    />
                    <span className="text-green-600 font-medium">Mark as Correct</span>
                  </label>
                  <label className="flex items-center">
                    <input
                      type="radio"
                      name="overrideGrade"
                      value="incorrect"
                      checked={editingResponse.isCorrect === 1}
                      onChange={() => setEditingResponse({...editingResponse, isCorrect: 0})}
                      className="mr-2"
                    />
                    <span className="text-red-600 font-medium">Mark as Incorrect</span>
                  </label>
                </div>
              </div>
              
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">Override Reason (Required):</label>
                <textarea
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Explain why you are overriding this grade (e.g., 'Question was confusing', 'Student answer is valid', 'Question had multiple correct answers')..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  rows={3}
                />
              </div>
              
              <div className="flex justify-end space-x-3">
                <button
                  onClick={() => {
                    setEditingResponse(null);
                    setOverrideReason('');
                  }}
                  className="px-4 py-2 text-gray-600 hover:text-gray-800"
                >
                  Cancel
                </button>
                <button
                  onClick={() => overrideGrade(editingResponse)}
                  disabled={saving || !overrideReason.trim()}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center"
                >
                  {saving ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4 mr-2" />
                      Save Override
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SubmissionsManagement;
