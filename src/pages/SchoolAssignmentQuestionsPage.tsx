import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Navigation from '../components/Navigation';
import { schoolDashboardAPI } from '../services/api';
import { SchoolSidebar } from '../components/SchoolSidebar';
import Breadcrumbs from '../components/Breadcrumbs';
import { X } from 'lucide-react';

interface AssignmentMeta {
  id: number;
  name: string;
  gradeName?: string;
  subjectName?: string;
  mode?: string;
}

interface AssignmentQuestion {
  id: number;
  order: number;
  text: string;
  type: string;
  dokLevel: string | null;
  standard: string | null;
  difficultyLevel: number | null;
  optionsJson?: string | null;
  correctOptionIndex?: number | null;
}

const SchoolAssignmentQuestionsPage: React.FC = () => {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [assignment] = useState<AssignmentMeta | null>(
    (location.state as any)?.assignment || null
  );
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [questions, setQuestions] = useState<AssignmentQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadQuestions = async () => {
      if (!assignmentId) return;
      try {
        setLoading(true);
        setError(null);
        const data = await schoolDashboardAPI.getAssignmentQuestions(Number(assignmentId));
        setQuestions(data.questions || []);
      } catch (err: any) {
        console.error('Error loading assignment questions:', err);
        setError(err?.response?.data?.error || 'Failed to load assessment questions.');
        setQuestions([]);
      } finally {
        setLoading(false);
      }
    };

    loadQuestions();
  }, [assignmentId]);

  const title = assignment?.name || 'Assessment Questions';

  return (
    <div style={{ background: 'var(--bg)', fontFamily: "'DM Sans', sans-serif" }}>
      <style>{`
        .school-question-html img {
          max-width: 100%;
          height: auto;
          max-height: 320px;
          object-fit: contain;
          display: block;
          margin: 10px auto;
        }
      `}</style>
      <Navigation />
      <div className="h-screen flex flex-col overflow-hidden">
        <div className="flex-1 flex overflow-hidden">
          <SchoolSidebar
            activeTab="assessmentList"
            isCollapsed={isSidebarCollapsed}
            onToggleCollapsed={setIsSidebarCollapsed}
          />

          <main className="flex-1 overflow-y-auto hide-scrollbar px-4 md:px-10 lg:px-16 py-12">
            <div
              className="w-full max-w-[1500px] mx-auto bg-white rounded-2xl p-8"
              style={{
                boxShadow: 'var(--shadow-lg)',
                marginTop: '2.5rem'
              }}
            >
              <div className="flex items-center justify-between gap-4 mb-6">
                <div>
                  <Breadcrumbs
                    items={[
                      { label: 'School Dashboard', onClick: () => navigate('/school?tab=overview') },
                      { label: 'Assessment', onClick: () => navigate('/school?tab=assessmentList') },
                      { label: assignment?.name || 'Assessment' }
                    ]}
                  />
                  <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
                  {assignment && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {assignment.gradeName && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                          {assignment.gradeName}
                        </span>
                      )}
                      {assignment.subjectName && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-100">
                          {assignment.subjectName}
                        </span>
                      )}
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-purple-50 text-purple-700 border border-purple-100">
                        {assignment.mode || 'Standard'}
                      </span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      assignment
                        ? `/school/assignments/${assignment.id}/students`
                        : '/school?tab=assessmentList',
                      assignment
                        ? { state: { assignment } }
                        : undefined
                    )
                  }
                  className="inline-flex items-center gap-1 px-4 py-2 text-sm border border-gray-300 rounded-full text-gray-700 hover:bg-gray-50 shadow-sm"
                >
                  <X className="h-4 w-4" />
                  Back
                </button>
              </div>

              {loading ? (
                <div className="py-10 text-center text-gray-500 text-sm">
                  Loading assessment questions...
                </div>
              ) : error ? (
                <div className="py-10 text-center text-red-500 text-sm">
                  {error}
                </div>
              ) : questions.length === 0 ? (
                <div className="py-10 text-center text-gray-500 text-sm">
                  No questions have been configured for this assessment yet.
                </div>
              ) : (
                <div className="space-y-6">
                  {questions.map((q) => {
                    let options: string[] = [];
                    let matchingPairs: Array<{ left: string; right: string }> = [];
                    let rawStructured: any = null;

                    if (q.optionsJson) {
                      try {
                        const parsed = JSON.parse(q.optionsJson);
                        if (Array.isArray(parsed)) {
                          // Simple array of strings or { text }
                          options = parsed.map((opt: any) =>
                            typeof opt === 'string' ? opt : opt?.text ?? ''
                          );
                        } else if (parsed && typeof parsed === 'object') {
                          // Common patterns for more complex question types
                          if (Array.isArray((parsed as any).options)) {
                            options = (parsed as any).options.map((opt: any) =>
                              typeof opt === 'string' ? opt : opt?.text ?? ''
                            );
                          } else if (Array.isArray((parsed as any).answers)) {
                            options = (parsed as any).answers.map((opt: any) =>
                              typeof opt === 'string' ? opt : opt?.text ?? ''
                            );
                          } else if (Array.isArray((parsed as any).pairs)) {
                            matchingPairs = (parsed as any).pairs.map((p: any) => ({
                              left: p?.left ?? '',
                              right: p?.right ?? ''
                            }));
                          } else {
                            rawStructured = parsed;
                          }
                        }
                      } catch {
                        // ignore JSON parse errors
                      }
                    }

                    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

                    return (
                      <div
                        key={q.id}
                        className="border border-gray-200 rounded-2xl shadow-sm overflow-hidden"
                      >
                        <div className="px-5 py-3 border-b border-gray-100 flex flex-wrap items-center gap-3">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-800">
                            Question #{q.order}
                          </span>
                          {q.difficultyLevel !== null && (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-green-50 text-green-700 border border-green-100">
                              Difficulty: {q.difficultyLevel}
                            </span>
                          )}
                          {q.type && (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
                              {q.type}
                            </span>
                          )}
                          {q.dokLevel && (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-100">
                              DOK {q.dokLevel}
                            </span>
                          )}
                          {q.standard && (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-100">
                              {q.standard}
                            </span>
                          )}
                        </div>

                        <div className="px-5 py-4 space-y-4">
                          <div className="text-sm text-gray-900">
                            {q.text ? (
                              <div
                                className="school-question-html"
                                dangerouslySetInnerHTML={{ __html: q.text }}
                              />
                            ) : (
                              '—'
                            )}
                          </div>

                          {/* Standard options (MCQ / TrueFalse / simple lists) */}
                          {options.length > 0 && (
                            <div className="space-y-2">
                              {options.map((opt, idx) => {
                                const isCorrect =
                                  typeof q.correctOptionIndex === 'number' &&
                                  q.correctOptionIndex === idx;
                                return (
                                  <div
                                    key={idx}
                                    className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2 text-sm ${
                                      isCorrect
                                        ? 'border-emerald-200 bg-emerald-50'
                                        : 'border-gray-200 bg-white'
                                    }`}
                                  >
                                    <div className="flex items-center gap-3">
                                      <span
                                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                                          isCorrect
                                            ? 'bg-emerald-500 text-white'
                                            : 'bg-gray-100 text-gray-700'
                                        }`}
                                      >
                                        {letters[idx] || '?'}
                                      </span>
                                      <span className="text-gray-900">
                                        {opt || '—'}
                                      </span>
                                    </div>
                                    {isCorrect && (
                                      <span className="text-xs font-semibold text-emerald-700">
                                        Correct Answer
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Matching questions: show left ↔ right pairs if available */}
                          {matchingPairs.length > 0 && (
                            <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                              {matchingPairs.map((pair, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-2"
                                >
                                  <span className="text-gray-900 font-medium">
                                    {pair.left || '—'}
                                  </span>
                                  <span className="text-gray-400 text-xs">↔</span>
                                  <span className="text-gray-700">
                                    {pair.right || '—'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Fallback: if we have structured data but couldn't recognise it, show JSON preview */}
                          {rawStructured && options.length === 0 && matchingPairs.length === 0 && (
                            <div className="mt-2 rounded-lg bg-gray-50 border border-gray-200 p-3">
                              <p className="text-xs font-medium text-gray-500 mb-1">
                                Question configuration
                              </p>
                              <pre className="text-[11px] text-gray-700 whitespace-pre-wrap break-all">
                                {JSON.stringify(rawStructured, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};

export default SchoolAssignmentQuestionsPage;

