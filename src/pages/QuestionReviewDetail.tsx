import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { reviewsAPI } from '../services/reviewsApi';
import Navigation from '../components/Navigation';
import RichTextEditor from '../components/RichTextEditor';
import { 
  CheckCircle, 
  XCircle, 
  ArrowLeft,
  Edit3,
  Save,
  Clock,
  BookOpen,
  Target,
  AlertCircle,
  Loader2,
  MessageSquare,
  X
} from 'lucide-react';
import { Question } from '../types';

const QuestionReviewDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [question, setQuestion] = useState<Question | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [editedQuestion, setEditedQuestion] = useState<Partial<Question>>({});

  useEffect(() => {
    if (id) {
      loadQuestion();
    }
  }, [id]);

  const loadQuestion = async () => {
    try {
      setLoading(true);
      const response = await reviewsAPI.getQuestionForReview(Number(id));
      setQuestion(response.question);
      setEditedQuestion(response.question);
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

  const handleSaveEdits = async () => {
    try {
      setSaving(true);
      await reviewsAPI.updateQuestionDuringReview(Number(id), editedQuestion);
      setQuestion({ ...question, ...editedQuestion } as Question);
      setIsEditing(false);
      alert('Question updated successfully');
    } catch (error) {
      console.error('Error saving edits:', error);
      alert('Failed to save edits');
    } finally {
      setSaving(false);
    }
  };

  const handleFieldChange = (field: keyof Question, value: any) => {
    setEditedQuestion(prev => ({ ...prev, [field]: value }));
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

      {/* Edit Question Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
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
            
            <div className="p-6 space-y-4">
              {/* Question Text */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Question Text</label>
                <RichTextEditor
                  value={editedQuestion.questionText || ''}
                  onChange={(value) => setEditedQuestion(prev => ({ ...prev, questionText: value }))}
                  placeholder="Enter question text..."
                />
              </div>

              {/* Options for MCQ/TrueFalse/MultipleSelect */}
              {(question?.questionType === 'MCQ' || question?.questionType === 'TrueFalse' || question?.questionType === 'MultipleSelect') && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Options</label>
                  <div className="space-y-2">
                    {(editedQuestion.options || ['', '', '', '']).map((option: string, index: number) => (
                      <div key={index} className="flex items-center space-x-2">
                        <span className="w-6 h-6 rounded-full bg-gray-200 flex items-center justify-center text-sm font-medium">
                          {String.fromCharCode(65 + index)}
                        </span>
                        <input
                          type="text"
                          value={option}
                          onChange={(e) => {
                            const newOptions = [...(editedQuestion.options || ['', '', '', ''])];
                            newOptions[index] = e.target.value;
                            setEditedQuestion(prev => ({ ...prev, options: newOptions }));
                          }}
                          className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          placeholder={`Option ${String.fromCharCode(65 + index)}`}
                        />
                        <input
                          type="radio"
                          name="correctOption"
                          checked={editedQuestion.correctOptionIndex === index}
                          onChange={() => setEditedQuestion(prev => ({ ...prev, correctOptionIndex: index }))}
                          className="text-blue-600"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              
              {/* Metadata Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Difficulty Level</label>
                  <input
                    type="number"
                    min="100"
                    max="350"
                    value={editedQuestion.difficultyLevel || ''}
                    onChange={(e) => setEditedQuestion(prev => ({ ...prev, difficultyLevel: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">DOK Level</label>
                  <select
                    value={editedQuestion.dokLevel || ''}
                    onChange={(e) => setEditedQuestion(prev => ({ ...prev, dokLevel: e.target.value ? Number(e.target.value) : undefined }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">None</option>
                    <option value="1">DOK 1 - Recall</option>
                    <option value="2">DOK 2 - Skills/Concepts</option>
                    <option value="3">DOK 3 - Strategic Thinking</option>
                    <option value="4">DOK 4 - Extended Thinking</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Standard</label>
                  <input
                    type="text"
                    value={editedQuestion.standard || ''}
                    onChange={(e) => setEditedQuestion(prev => ({ ...prev, standard: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Standard Focus</label>
                  <input
                    type="text"
                    value={editedQuestion.standardFocus || ''}
                    onChange={(e) => setEditedQuestion(prev => ({ ...prev, standardFocus: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    placeholder="e.g., evidence, inference, modeling"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Expected Time (seconds)</label>
                  <input
                    type="number"
                    min="5"
                    value={editedQuestion.expectedTimeSec || ''}
                    onChange={(e) => setEditedQuestion(prev => ({ ...prev, expectedTimeSec: Number(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Feedback */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Correct Feedback</label>
                  <textarea
                    value={editedQuestion.feedbackCorrect || ''}
                    onChange={(e) => setEditedQuestion(prev => ({ ...prev, feedbackCorrect: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    rows={2}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Incorrect Feedback</label>
                  <textarea
                    value={editedQuestion.feedbackIncorrect || ''}
                    onChange={(e) => setEditedQuestion(prev => ({ ...prev, feedbackIncorrect: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    rows={2}
                  />
                </div>
              </div>
            </div>

            <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-4 flex justify-end space-x-3">
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="px-4 py-2 text-gray-600 hover:text-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  try {
                    setSaving(true);
                    await reviewsAPI.updateQuestionDuringReview(Number(id), editedQuestion);
                    setQuestion({ ...question, ...editedQuestion } as Question);
                    setShowEditModal(false);
                    alert('Question updated successfully');
                  } catch (error) {
                    console.error('Error saving edits:', error);
                    alert('Failed to save edits');
                  } finally {
                    setSaving(false);
                  }
                }}
                disabled={saving}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuestionReviewDetail;
