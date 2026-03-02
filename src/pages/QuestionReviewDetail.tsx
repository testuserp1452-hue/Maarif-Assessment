import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { reviewsAPI } from '../services/reviewsApi';
import { subjectsAPI } from '../services/api';
import Navigation from '../components/Navigation';
import QuestionForm from '../components/QuestionForm';
import { 
  CheckCircle, 
  XCircle, 
  ArrowLeft,
  Edit3,
  Clock,
  BookOpen,
  Target,
  AlertCircle,
  Loader2,
  MessageSquare,
  X,
  RefreshCw
} from 'lucide-react';
import { Question, Subject } from '../types';

const QuestionReviewDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [question, setQuestion] = useState<Question | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  
  const [alignmentChecking, setAlignmentChecking] = useState(false);
  const [applyingSuggestion, setApplyingSuggestion] = useState<string | null>(null);
  const [remediationLoading, setRemediationLoading] = useState(false);
  const [remediationResult, setRemediationResult] = useState<{
    remediatedQuestionText: string;
    remediatedOptions?: string[] | null;
    remediatedCorrectAnswer?: string | null;
    remediatedFeedbackCorrect?: string | null;
    remediatedFeedbackIncorrect?: string | null;
  } | null>(null);
  const [showRemediationModal, setShowRemediationModal] = useState(false);
  const [applyingRemediation, setApplyingRemediation] = useState(false);
  useEffect(() => {
    if (id) {
      loadQuestion();
    }
  }, [id]);

  useEffect(() => {
    // Load subjects and grades data for QuestionForm
    const loadData = async () => {
      try {
        const [subjectsData] = await Promise.all([
          subjectsAPI.getAll()
        ]);
        setSubjects(subjectsData);
      } catch (error) {
        console.error('Error loading data:', error);
      }
    };
    loadData();
  }, []);

  const loadQuestion = async () => {
    try {
      setLoading(true);
      const response = await reviewsAPI.getQuestionForReview(Number(id));
      setQuestion(response.question);
    } catch (error) {
      console.error('Error loading question:', error);
      alert('Failed to load question');
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!confirm('Are you sure you want to approve this question? It will be moved to the Operational pool.')) {
      return;
    }

    try {
      setSaving(true);
      await reviewsAPI.approveQuestion(Number(id), reviewNotes);
      navigate('/reviewer');
    } catch (error) {
      console.error('Error approving question:', error);
      alert('Failed to approve question');
      setSaving(false);
    }
  };

  const handleReject = async () => {
    if (!rejectionReason.trim()) {
      alert('Please provide a reason for rejection');
      return;
    }

    try {
      setSaving(true);
      await reviewsAPI.rejectQuestion(Number(id), rejectionReason);
      navigate('/reviewer');
    } catch (error) {
      console.error('Error rejecting question:', error);
      alert('Failed to reject question');
      setSaving(false);
    }
  };

  const handleRunAlignmentCheck = async () => {
    if (!question?.id) return;
    try {
      setAlignmentChecking(true);
      await reviewsAPI.checkQuestionAlignmentBatch([question.id]);
      await loadQuestion();
    } catch (error: any) {
      console.error('Alignment check failed:', error);
      alert(error.response?.data?.error || 'Alignment check failed. Please try again.');
    } finally {
      setAlignmentChecking(false);
    }
  };

  const handleApplySuggestedGrade = async () => {
    if (!question?.id || question.alignmentSuggestedGradeId == null) return;
    try {
      setApplyingSuggestion('grade');
      await reviewsAPI.updateQuestionDuringReview(question.id, { grade_id: question.alignmentSuggestedGradeId });
      await loadQuestion();
    } catch (e: any) {
      alert(e.response?.data?.error || 'Failed to apply suggested grade');
    } finally {
      setApplyingSuggestion(null);
    }
  };

  const handleApplySuggestedDifficulty = async () => {
    if (!question?.id || question.alignmentSuggestedDifficulty == null) return;
    try {
      setApplyingSuggestion('difficulty');
      await reviewsAPI.updateQuestionDuringReview(question.id, { difficulty_level: question.alignmentSuggestedDifficulty });
      await loadQuestion();
    } catch (e: any) {
      alert(e.response?.data?.error || 'Failed to apply suggested difficulty');
    } finally {
      setApplyingSuggestion(null);
    }
  };

  const handleApplySuggestedDok = async () => {
    if (!question?.id || question.alignmentSuggestedDok == null) return;
    try {
      setApplyingSuggestion('dok');
      await reviewsAPI.updateQuestionDuringReview(question.id, { dok_level: question.alignmentSuggestedDok });
      await loadQuestion();
    } catch (e: any) {
      alert(e.response?.data?.error || 'Failed to apply suggested DOK');
    } finally {
      setApplyingSuggestion(null);
    }
  };

  const handleApplySuggestedLexile = async () => {
    if (!question?.id || question.alignmentSuggestedLexile == null) return;
    try {
      setApplyingSuggestion('lexile');
      await reviewsAPI.updateQuestionDuringReview(question.id, { lexile: question.alignmentSuggestedLexile });
      await loadQuestion();
    } catch (e: any) {
      alert(e.response?.data?.error || 'Failed to apply suggested Lexile');
    } finally {
      setApplyingSuggestion(null);
    }
  };

  const handleGetRemediation = async () => {
    if (!question?.id) return;
    try {
      setRemediationLoading(true);
      setRemediationResult(null);
      const data = await reviewsAPI.remediateQuestion(question.id);
      if (data && (data as { canRefactor?: boolean }).canRefactor === false && (data as { reason?: string }).reason) {
        alert((data as { reason: string }).reason + '\n\nPlease apply the alignment suggestions (Grade, Difficulty, DOK, Lexile) instead.');
        return;
      }
      setRemediationResult(data);
      setShowRemediationModal(true);
    } catch (e: any) {
      alert(e.response?.data?.error || e.message || 'Failed to get AI remediation');
    } finally {
      setRemediationLoading(false);
    }
  };

  const handleApplyRemediation = async () => {
    if (!question?.id || !remediationResult) return;
    try {
      setApplyingRemediation(true);
      const payload: Record<string, unknown> = {
        question_text: remediationResult.remediatedQuestionText,
        feedback_correct: remediationResult.remediatedFeedbackCorrect ?? question.feedbackCorrect,
        feedback_incorrect: remediationResult.remediatedFeedbackIncorrect ?? question.feedbackIncorrect
      };
      if (remediationResult.remediatedOptions != null) payload.options = remediationResult.remediatedOptions;
      if (remediationResult.remediatedCorrectAnswer != null) payload.correct_answer = remediationResult.remediatedCorrectAnswer;
      await reviewsAPI.updateQuestionDuringReview(question.id, payload);
      setShowRemediationModal(false);
      setRemediationResult(null);
      await loadQuestion();
    } catch (e: any) {
      alert(e.response?.data?.error || 'Failed to apply remediation');
    } finally {
      setApplyingRemediation(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navigation />
        <div className="pt-16 flex items-center justify-center min-h-screen">
          <div className="flex items-center space-x-3">
            <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
            <span className="text-lg text-gray-600">Loading question...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!question) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navigation />
        <div className="pt-16 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-gray-900">Question not found</h2>
            <button
              onClick={() => navigate('/reviewer')}
              className="mt-4 text-blue-600 hover:text-blue-800 font-medium"
            >
              Back to Review Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  const getQuestionTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      'MCQ': 'Multiple Choice',
      'TrueFalse': 'True/False',
      'ShortAnswer': 'Short Answer',
      'Essay': 'Essay',
      'Matching': 'Matching',
      'FillInBlank': 'Fill in Blank'
    };
    return labels[type] || type;
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      
      <div className="pt-16 pb-12">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Header */}
          <div className="mb-6">
            <button
              onClick={() => navigate('/reviewer')}
              className="flex items-center text-gray-600 hover:text-gray-900 mb-4"
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Review Dashboard
            </button>
            
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Review Question</h1>
                <p className="text-gray-600 mt-1">ID: {question.id} • Created: {new Date(question.createdAt || '').toLocaleDateString()}</p>
              </div>
              
              <div className="flex items-center space-x-3">
                <button
                  onClick={() => setShowEditModal(true)}
                  className="flex items-center space-x-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  <Edit3 className="h-4 w-4" />
                  <span>Edit</span>
                </button>
                
                <button
                  onClick={() => setShowRejectModal(true)}
                  disabled={saving}
                  className="flex items-center space-x-2 px-4 py-2 bg-red-100 text-red-700 rounded-lg hover:bg-red-200 transition-colors"
                >
                  <XCircle className="h-4 w-4" />
                  <span>Reject</span>
                </button>
                
                <button
                  onClick={handleApprove}
                  disabled={saving}
                  className="flex items-center space-x-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50"
                >
                  <CheckCircle className="h-4 w-4" />
                  <span>{saving ? 'Processing...' : 'Approve'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Question Preview Card */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mb-6">
            <div className="bg-gray-50 px-6 py-4 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900">Question Preview</h2>
            </div>
            
            <div className="p-6">
              {/* Question Text */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">Question Text</label>
                <div className="bg-gray-50 p-4 rounded-lg prose prose-sm max-w-none">
                  <div 
                    dangerouslySetInnerHTML={{ __html: question.questionText || '' }}
                  />
                </div>
              </div>

              {/* Options (for MCQ/TrueFalse/MultipleSelect) */}
              {(question.questionType === 'MCQ' || question.questionType === 'TrueFalse' || question.questionType === 'MultipleSelect') && question.options && (
                <div className="mb-6">
                  <label className="block text-sm font-medium text-gray-700 mb-2">Options</label>
                  <div className="space-y-2">
                    {question.options.map((option, index) => (
                      <div 
                        key={index}
                        className={`flex items-center p-3 rounded-lg border ${
                          index === question.correctOptionIndex 
                            ? 'border-green-300 bg-green-50' 
                            : 'border-gray-200 bg-white'
                        }`}
                      >
                        <span className={`w-6 h-6 rounded-full flex items-center justify-center text-sm font-medium mr-3 ${
                          index === question.correctOptionIndex
                            ? 'bg-green-500 text-white'
                            : 'bg-gray-200 text-gray-700'
                        }`}>
                          {String.fromCharCode(65 + index)}
                        </span>
                        <span className="text-gray-900">{option}</span>
                        {index === question.correctOptionIndex && (
                          <span className="ml-auto text-green-600 text-sm font-medium">Correct Answer</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Correct Answer (for ShortAnswer/Essay) */}
              {(question.questionType === 'ShortAnswer' || question.questionType === 'Essay') && (
                <div className="mb-6">
                  <label className="block text-sm font-medium text-gray-700 mb-2">Model Answer / Rubric</label>
                  <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-200">
                    <p className="text-gray-900">{question.correctAnswer || 'No model answer provided'}</p>
                  </div>
                </div>
              )}

              {/* Feedback */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Correct Feedback</label>
                  <div className="bg-green-50 p-3 rounded-lg">
                    <p className="text-sm text-green-800">{question.feedbackCorrect || 'Great job!'}</p>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Incorrect Feedback</label>
                  <div className="bg-red-50 p-3 rounded-lg">
                    <p className="text-sm text-red-800">{question.feedbackIncorrect || 'Try again!'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Metadata Card */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mb-6">
            <div className="bg-gray-50 px-6 py-4 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900">Question Metadata</h2>
            </div>
            
            <div className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Subject & Grade */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    <BookOpen className="h-4 w-4 inline mr-1" />
                    Subject / Grade
                  </label>
                  <p className="text-gray-900">{question.subjectName}</p>
                  <p className="text-gray-600">{question.gradeName}</p>
                </div>

                {/* Question Type */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Question Type</label>
                  <p className="text-gray-900">{getQuestionTypeLabel(question.questionType || '')}</p>
                </div>

                {/* Difficulty */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Difficulty Level</label>
                  <p className="text-gray-900">{question.difficultyLevel}</p>
                </div>

                {/* DOK Level */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">DOK Level</label>
                  <p className="text-gray-900">{question.dokLevel ? `DOK ${question.dokLevel}` : 'Not specified'}</p>
                </div>

                {/* Standard */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Standard</label>
                  <p className="text-gray-900">{question.standard || 'Not specified'}</p>
                </div>

                {/* Standard Focus */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    <Target className="h-4 w-4 inline mr-1" />
                    Standard Focus
                  </label>
                  <p className="text-gray-900">{question.standardFocus || 'N/A'}</p>
                </div>

                {/* Expected Time */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    <Clock className="h-4 w-4 inline mr-1" />
                    Expected Time
                  </label>
                  <p className="text-gray-900">{Math.round((question.expectedTimeSec || 30) / 60)} minutes</p>
                </div>
              </div>
            </div>
          </div>

          {/* Alignment check */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden mb-6">
            <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">Alignment check</h2>
              <button
                type="button"
                onClick={handleRunAlignmentCheck}
                disabled={alignmentChecking}
                className="px-3 py-1.5 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
              >
                {alignmentChecking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Checking...</span>
                  </>
                ) : (question.alignmentCheckedAt ? (
                  <span>Re-run check</span>
                ) : (
                  <span>Run alignment check</span>
                ))}
              </button>
            </div>
            <div className="p-6">
              {!question.alignmentCheckedAt && !question.alignmentStatus && (
                <p className="text-gray-500 text-sm">Alignment not checked. Run the check to see if this question&apos;s content matches its grade, difficulty, and DOK (and Lexile for English).</p>
              )}
              {question.alignmentStatus && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-medium px-2 py-1 rounded ${
                      question.alignmentStatus === 'aligned' ? 'bg-green-100 text-green-800' :
                      question.alignmentStatus === 'warning' ? 'bg-amber-100 text-amber-800' :
                      question.alignmentStatus === 'misaligned' ? 'bg-red-100 text-red-800' :
                      'bg-gray-100 text-gray-800'
                    }`}>
                      {question.alignmentStatus === 'aligned' ? 'Aligned' :
                       question.alignmentStatus === 'warning' ? 'Warning' :
                       question.alignmentStatus === 'misaligned' ? 'Misaligned' : question.alignmentStatus}
                    </span>
                    {question.alignmentCheckedAt && (
                      <span className="text-xs text-gray-500">Checked {new Date(question.alignmentCheckedAt).toLocaleString()}</span>
                    )}
                  </div>
                  {question.alignmentReason && (
                    <p className="text-sm text-gray-700">{question.alignmentReason}</p>
                  )}
                  {(question.alignmentSuggestedGradeName != null || question.alignmentSuggestedDifficulty != null || question.alignmentSuggestedDok != null || question.alignmentSuggestedLexile != null) && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-3 text-sm">
                        {question.alignmentSuggestedGradeName != null && (
                          <span className="text-gray-600">Suggested grade: <strong>{question.alignmentSuggestedGradeName}</strong></span>
                        )}
                        {question.alignmentSuggestedDifficulty != null && (
                          <span className="text-gray-600">Suggested difficulty: <strong>{question.alignmentSuggestedDifficulty}</strong></span>
                        )}
                        {question.alignmentSuggestedDok != null && (
                          <span className="text-gray-600">Suggested DOK: <strong>{question.alignmentSuggestedDok}</strong></span>
                        )}
                        {question.alignmentSuggestedLexile != null && (
                          <span className="text-gray-600">Suggested Lexile: <strong>{question.alignmentSuggestedLexile}L</strong></span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {question.alignmentSuggestedGradeId != null && (
                          <button
                            type="button"
                            onClick={handleApplySuggestedGrade}
                            disabled={!!applyingSuggestion}
                            className="px-3 py-1.5 text-sm font-medium rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-50"
                          >
                            {applyingSuggestion === 'grade' ? 'Applying...' : 'Apply suggested grade'}
                          </button>
                        )}
                        {question.alignmentSuggestedDifficulty != null && (
                          <button
                            type="button"
                            onClick={handleApplySuggestedDifficulty}
                            disabled={!!applyingSuggestion}
                            className="px-3 py-1.5 text-sm font-medium rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-50"
                          >
                            {applyingSuggestion === 'difficulty' ? 'Applying...' : 'Apply suggested difficulty'}
                          </button>
                        )}
                        {question.alignmentSuggestedDok != null && (
                          <button
                            type="button"
                            onClick={handleApplySuggestedDok}
                            disabled={!!applyingSuggestion}
                            className="px-3 py-1.5 text-sm font-medium rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-50"
                          >
                            {applyingSuggestion === 'dok' ? 'Applying...' : 'Apply suggested DOK'}
                          </button>
                        )}
                        {question.alignmentSuggestedLexile != null && (
                          <button
                            type="button"
                            onClick={handleApplySuggestedLexile}
                            disabled={!!applyingSuggestion}
                            className="px-3 py-1.5 text-sm font-medium rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-50"
                          >
                            {applyingSuggestion === 'lexile' ? 'Applying...' : 'Apply suggested Lexile'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {(question.alignmentStatus === 'misaligned' || question.alignmentStatus === 'warning') && (
                    <div className="pt-2 border-t border-gray-200">
                      <button
                        type="button"
                        onClick={handleGetRemediation}
                        disabled={remediationLoading}
                        className="px-3 py-1.5 text-sm font-medium rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 disabled:opacity-50 flex items-center gap-2"
                      >
                        {remediationLoading ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Generating...</span>
                          </>
                        ) : (
                          <>
                            <RefreshCw className="h-4 w-4" />
                            <span>Refactor question (AI remediation)</span>
                          </>
                        )}
                      </button>
                      <p className="text-xs text-gray-500 mt-1">Get a refactored question aligned to this question&apos;s intended grade, DOK, and difficulty (context may change to fit the target).</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Review Notes */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              <MessageSquare className="h-5 w-5 inline mr-2" />
              Review Notes (Optional)
            </h3>
            <textarea
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="Add any notes about this review (visible in approval log)..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              rows={3}
            />
          </div>
        </div>
      </div>

      {/* Remediation modal */}
      {showRemediationModal && remediationResult && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <h2 className="text-lg font-semibold text-gray-900">Refactored question</h2>
              <button
                type="button"
                onClick={() => { setShowRemediationModal(false); setRemediationResult(null); }}
                className="p-1 text-gray-500 hover:text-gray-700 rounded"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              <div>
                <p className="text-xs font-medium text-gray-500 uppercase mb-1">Refactored question text</p>
                <div className="bg-gray-50 p-4 rounded-lg prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: remediationResult.remediatedQuestionText }} />
              </div>
              {remediationResult.remediatedOptions && remediationResult.remediatedOptions.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-gray-500 uppercase mb-1">Options</p>
                  <ul className="space-y-1">
                    {remediationResult.remediatedOptions.map((opt, i) => (
                      <li key={i} className="p-2 rounded bg-gray-50 text-gray-900">{opt}</li>
                    ))}
                  </ul>
                </div>
              )}
              {(remediationResult.remediatedCorrectAnswer != null && remediationResult.remediatedCorrectAnswer !== '') && (
                <div>
                  <p className="text-xs font-medium text-gray-500 uppercase mb-1">Model answer</p>
                  <p className="text-gray-900 bg-yellow-50 p-3 rounded-lg">{remediationResult.remediatedCorrectAnswer}</p>
                </div>
              )}
              {(remediationResult.remediatedFeedbackCorrect != null || remediationResult.remediatedFeedbackIncorrect != null) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {remediationResult.remediatedFeedbackCorrect != null && (
                    <div>
                      <p className="text-xs font-medium text-gray-500 uppercase mb-1">Correct feedback</p>
                      <p className="text-sm text-green-800 bg-green-50 p-2 rounded">{remediationResult.remediatedFeedbackCorrect}</p>
                    </div>
                  )}
                  {remediationResult.remediatedFeedbackIncorrect != null && (
                    <div>
                      <p className="text-xs font-medium text-gray-500 uppercase mb-1">Incorrect feedback</p>
                      <p className="text-sm text-red-800 bg-red-50 p-2 rounded">{remediationResult.remediatedFeedbackIncorrect}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setShowRemediationModal(false); setRemediationResult(null); }}
                className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyRemediation}
                disabled={applyingRemediation}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 flex items-center gap-2"
              >
                {applyingRemediation ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Apply remediation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rejection Modal */}
      {showRejectModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full mx-4 p-6">
            <h3 className="text-xl font-bold text-gray-900 mb-4">Reject Question</h3>
            <p className="text-gray-600 mb-4">
              Please provide a reason for rejecting this question. This helps improve future AI generation.
            </p>
            <textarea
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g., Incorrect answer key, inappropriate content, unclear wording..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent mb-4"
              rows={4}
            />
            <div className="flex justify-end space-x-3">
              <button
                onClick={() => setShowRejectModal(false)}
                className="px-4 py-2 text-gray-600 hover:text-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={handleReject}
                disabled={saving || !rejectionReason.trim()}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                {saving ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Question Modal - Using comprehensive QuestionForm */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-6xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">Edit Question</h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            
            <div className="p-6">
              <QuestionForm
                subjects={subjects}
                selectedSubject={subjects.find(s => s.id === question?.subjectId) || subjects[0]}
                editingQuestion={question}
                onQuestionCreated={() => {}} // Not used in edit mode
                onQuestionUpdated={() => {
                  setShowEditModal(false);
                  loadQuestion(); // Reload question to show updated data
                }}
                onCancel={() => setShowEditModal(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuestionReviewDetail;
