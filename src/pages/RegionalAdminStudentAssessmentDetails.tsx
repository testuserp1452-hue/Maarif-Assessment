import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI } from '../services/api';
import { ArrowLeft, FileText, GraduationCap, Calendar, CheckCircle2, XCircle, Brain } from 'lucide-react';

interface AssessmentResponse {
  questionOrder: number;
  isCorrect: boolean;
  questionText: string;
  options: string[];
  selectedIndex: number | null;
  correctIndex: number | null;
  selectedLabel: string | null;
  correctLabel: string | null;
  questionType?: string;
  aiGradingResult?: { correct: number; reason: string };
  feedbackCorrect?: string | null;
  feedbackIncorrect?: string | null;
}

const RegionalAdminStudentAssessmentDetails: React.FC = () => {
  const { studentId, assessmentId } = useParams<{ studentId: string; assessmentId: string }>();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [student, setStudent] = useState<any>(null);
  const [assessment, setAssessment] = useState<any>(null);
  const [responses, setResponses] = useState<AssessmentResponse[]>([]);

  useEffect(() => {
    const loadDetails = async () => {
      if (!studentId || !assessmentId) {
        setError('Missing student or assessment ID.');
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);
        const data = await regionsAPI.getMyRegionStudentAssessmentResult(
          parseInt(studentId, 10),
          parseInt(assessmentId, 10)
        );
        setStudent(data.student);
        setAssessment(data.assessment);
        setResponses(data.responses || []);
      } catch (err: any) {
        console.error('Error loading regional student assessment result:', err);
        setError(
          err?.response?.data?.error ||
            'Failed to load assessment details. Please try again later.'
        );
      } finally {
        setLoading(false);
      }
    };

    loadDetails();
  }, [studentId, assessmentId]);

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />

      <div className="flex pt-16">
        <RegionalAdminSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

        <main
          className={`flex-1 transition-all duration-300 ${
            sidebarOpen ? 'ml-64' : 'ml-20'
          } h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden`}
        >
          <div className="w-full px-6 py-6">
            <button
              onClick={() => navigate(-1)}
              className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"
            >
              <ArrowLeft className="h-5 w-5" />
              <span className="font-medium">Back to Student Assessments</span>
            </button>

            {loading ? (
              <div className="flex items-center justify-center h-[calc(100vh-20rem)]">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                  <span className="text-lg">Loading assessment details…</span>
                </div>
              </div>
            ) : error ? (
              <div className="bg-red-50 border border-red-200 rounded-xl p-8 text-center">
                <XCircle className="h-12 w-12 text-red-400 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-red-800 mb-2">Unable to load results</h3>
                <p className="text-red-600">{error}</p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Header / Summary */}
                {student && assessment && (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center">
                          <FileText className="h-6 w-6 text-blue-600" />
                        </div>
                        <div>
                          <h1 className="text-xl font-bold text-gray-900">
                            {assessment.subjectName} – {assessment.assessmentPeriod}{' '}
                            {assessment.year}
                          </h1>
                          <p className="text-sm text-gray-600">
                            {student.firstName} {student.lastName}{' '}
                            {student.schoolName ? `· ${student.schoolName}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-4">
                        <div className="text-center">
                          <div className="text-xs uppercase text-gray-500">
                            Growth Metric Score
                          </div>
                          <div className="text-2xl font-bold text-blue-700">
                            {assessment.ritScore ?? 'N/A'}
                          </div>
                        </div>
                        <div className="text-center">
                          <div className="text-xs uppercase text-gray-500">Score</div>
                          <div className="text-sm font-semibold text-gray-900">
                            {assessment.correctAnswers !== undefined &&
                            assessment.totalQuestions !== undefined
                              ? `${assessment.correctAnswers}/${assessment.totalQuestions}`
                              : 'N/A'}
                          </div>
                        </div>
                        <div className="text-center">
                          <div className="text-xs uppercase text-gray-500">Date</div>
                          <div className="text-sm font-medium text-gray-900 flex items-center gap-1 justify-center">
                            <Calendar className="h-4 w-4 text-gray-400" />
                            {assessment.dateTaken
                              ? new Date(assessment.dateTaken).toLocaleDateString()
                              : 'N/A'}
                          </div>
                        </div>
                        {student.gradeName && (
                          <div className="text-center">
                            <div className="text-xs uppercase text-gray-500">Grade</div>
                            <div className="text-sm font-medium text-gray-900 flex items-center gap-1 justify-center">
                              <GraduationCap className="h-4 w-4 text-gray-400" />
                              {student.gradeName}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Question-by-question responses */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="px-6 py-4 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-gray-900">Student Responses</h2>
                    {assessment && (
                      <p className="text-sm text-gray-500">
                        {assessment.totalQuestions ?? responses.length} questions
                      </p>
                    )}
                  </div>
                  {responses.length === 0 ? (
                    <div className="p-8 text-center text-sm text-gray-500">
                      No responses recorded for this assessment.
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-200">
                      {responses.map((r) => (
                        <div key={r.questionOrder} className="px-6 py-4">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="text-xs font-mono text-gray-500">
                                  Q{r.questionOrder}
                                </span>
                                {r.isCorrect ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200">
                                    <CheckCircle2 className="h-3 w-3" /> Correct
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 border border-red-200">
                                    <XCircle className="h-3 w-3" /> Incorrect
                                  </span>
                                )}
                              </div>
                              <div
                                className="text-sm text-gray-900 mb-2 leading-relaxed break-words"
                                dangerouslySetInnerHTML={{ __html: r.questionText }}
                              />

                              <div className="mt-1 space-y-1 text-xs">
                                <p className="text-gray-600">
                                  <span className="font-semibold text-gray-700">
                                    Student answer:
                                  </span>{' '}
                                  {r.selectedLabel ?? 'No answer'}
                                </p>
                                <p className="text-gray-600">
                                  <span className="font-semibold text-gray-700">
                                    Correct answer:
                                  </span>{' '}
                                  {r.correctLabel ?? 'N/A'}
                                </p>
                              </div>

                              {/* AI grading feedback for Short Answer / Essay */}
                              {(r.questionType === 'ShortAnswer' || r.questionType === 'Essay') &&
                                r.aiGradingResult && (
                                  <div
                                    className={`mt-3 p-3 rounded-lg border ${
                                      r.isCorrect
                                        ? 'bg-emerald-50 border-emerald-200'
                                        : 'bg-red-50 border-red-200'
                                    }`}
                                  >
                                    <div className="flex items-start gap-2">
                                      <Brain
                                        className={`h-4 w-4 mt-0.5 ${
                                          r.isCorrect ? 'text-emerald-600' : 'text-red-600'
                                        }`}
                                      />
                                      <div className="text-xs text-gray-700 space-y-1">
                                        <p
                                          className={`font-semibold ${
                                            r.isCorrect ? 'text-emerald-800' : 'text-red-800'
                                          }`}
                                        >
                                          AI feedback
                                        </p>
                                        <p className="leading-relaxed">
                                          {r.aiGradingResult.reason}
                                        </p>
                                      </div>
                                    </div>
                                  </div>
                                )}

                              {/* Author feedback for other question types */}
                              {r.questionType !== 'ShortAnswer' &&
                                r.questionType !== 'Essay' &&
                                (r.feedbackCorrect || r.feedbackIncorrect) && (
                                  <div className="mt-3 p-3 rounded-lg border bg-gray-50 border-gray-200 text-xs text-gray-700">
                                    <p className="font-semibold text-gray-800 mb-1">Feedback</p>
                                    <p className="leading-relaxed">
                                      {r.isCorrect
                                        ? r.feedbackCorrect || r.feedbackIncorrect
                                        : r.feedbackIncorrect || r.feedbackCorrect}
                                    </p>
                                  </div>
                                )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default RegionalAdminStudentAssessmentDetails;
