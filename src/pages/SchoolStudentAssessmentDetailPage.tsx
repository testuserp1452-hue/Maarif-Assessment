import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Navigation from '../components/Navigation';
import { schoolDashboardAPI } from '../services/api';
import { SchoolSidebar } from '../components/SchoolSidebar';
import Breadcrumbs from '../components/Breadcrumbs';
import { ArrowLeft } from 'lucide-react';
import DifficultyProgressionChart from '../components/DifficultyProgressionChart';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip
} from 'recharts';

interface AssessmentSummary {
  id: number;
  student: {
    id: number;
    firstName?: string;
    lastName?: string;
    username: string;
  };
  subject: {
    id: number;
    name: string;
  };
  assessmentPeriod?: string;
  year?: number;
  dateTaken?: string;
  durationMinutes?: number | null;
  totalQuestions: number;
  correctAnswers: number;
  growthMetricScore?: number | null;
  assessmentMode?: string;
}

interface AssessmentResponse {
  questionOrder: number;
  questionId: number;
  questionText: string;
  questionType: string;
  options: any[];
  isCorrect: number | boolean;
  difficulty?: number | null;
  dokLevel?: number | null;
  selectedAnswer: number | null;
  correctAnswer: number | null;
}

const SchoolStudentAssessmentDetailPage: React.FC = () => {
  const { studentId, assessmentId } = useParams<{
    studentId: string;
    assessmentId: string;
  }>();
  const navigate = useNavigate();

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [assessment, setAssessment] = useState<AssessmentSummary | null>(null);
  const [responses, setResponses] = useState<AssessmentResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      if (!studentId || !assessmentId) return;
      try {
        setLoading(true);
        setError(null);
        const data = await schoolDashboardAPI.getDetailedReport(
          Number(assessmentId),
          Number(studentId)
        );
        setAssessment(data.assessment);
        setResponses(data.responses || []);
      } catch (err: any) {
        console.error('Error loading school assessment detail:', err);
        setError(
          err?.response?.data?.error ||
            'Failed to load detailed assessment report.'
        );
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [studentId, assessmentId]);

  const studentName =
    assessment?.student?.firstName || assessment?.student?.lastName
      ? `${assessment?.student?.firstName || ''} ${
          assessment?.student?.lastName || ''
        }`.trim()
      : assessment?.student?.username || 'Student';

  const title = assessment
    ? `${assessment.subject?.name || 'Assessment'}${
        assessment.assessmentMode ? ` (${assessment.assessmentMode})` : ''
      }${
        assessment.assessmentPeriod || assessment.year
          ? ` — ${assessment.assessmentPeriod || ''}${assessment.assessmentPeriod && assessment.year ? ' ' : ''}${assessment.year || ''}`.trim()
          : ''
      }`
    : 'Assessment Report';

  const difficultyProgression = useMemo(() => {
    return responses
      .filter((r) => typeof r.difficulty === 'number')
      .map((r) => ({
        questionNumber: r.questionOrder,
        difficulty: r.difficulty as number,
        isCorrect:
          typeof r.isCorrect === 'boolean' ? r.isCorrect : r.isCorrect === 1
      }));
  }, [responses]);

  const dokDistribution = useMemo(() => {
    const base = [1, 2, 3, 4].map((level) => ({
      level: `DOK ${level}`,
      total: 0,
      correct: 0
    }));
    for (const r of responses) {
      const dok = r.dokLevel;
      if (![1, 2, 3, 4].includes(Number(dok))) continue;
      const idx = Number(dok) - 1;
      base[idx].total += 1;
      const isCorrect =
        typeof r.isCorrect === 'boolean' ? r.isCorrect : r.isCorrect === 1;
      if (isCorrect) base[idx].correct += 1;
    }
    return base.map((d) => ({
      ...d,
      accuracy: d.total ? Math.round((d.correct / d.total) * 100) : 0
    }));
  }, [responses]);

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
            activeTab="students"
            isCollapsed={isSidebarCollapsed}
            onToggleCollapsed={setIsSidebarCollapsed}
          />

          <main className="flex-1 overflow-y-auto hide-scrollbar px-4 md:px-8 lg:px-10 2xl:px-14 py-12">
            <div
              className="w-full max-w-[1800px] mx-auto bg-white rounded-2xl p-8"
              style={{ boxShadow: 'var(--shadow-lg)', marginTop: '2.5rem' }}
            >
              <div className="flex items-center justify-between gap-4 mb-6">
                <div>
                  <Breadcrumbs
                    items={[
                      { label: 'School Dashboard', onClick: () => navigate('/school?tab=overview') },
                      { label: 'Students', onClick: () => navigate('/school?tab=students') },
                      { label: studentName, onClick: () => navigate(`/school/students/${studentId}/reports`) },
                      { label: 'Student Reports' },
                      { label: title }
                    ]}
                  />
                  <h1 className="text-2xl font-semibold text-gray-900">
                    {title}
                  </h1>
                  {assessment && (
                    <div className="mt-2 space-y-1 text-sm text-gray-600">
                      <div className="flex flex-wrap gap-2 items-center">
                        <span className="font-semibold">Student:</span>
                        <span>{studentName}</span>
                        {assessment.subject?.name && (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                            {assessment.subject.name}
                          </span>
                        )}
                        {assessment.assessmentMode && (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-purple-50 text-purple-700 border border-purple-100">
                            {assessment.assessmentMode}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500">
                        {assessment.dateTaken &&
                          `Taken on ${new Date(
                            assessment.dateTaken
                          ).toLocaleDateString('en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric'
                          })}`}
                      </div>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/school/students/${studentId}/reports`)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm border border-gray-300 rounded-full text-gray-700 hover:bg-gray-50 shadow-sm"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
              </div>

              {loading ? (
                <div className="py-10 text-center text-gray-500 text-sm">
                  Loading detailed assessment report...
                </div>
              ) : error ? (
                <div className="py-10 text-center text-red-500 text-sm">
                  {error}
                </div>
              ) : !assessment ? (
                <div className="py-10 text-center text-gray-500 text-sm">
                  No report data available.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Score
                      </p>
                      <p className="text-2xl font-semibold text-gray-900">
                        {assessment.growthMetricScore ?? '—'}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">
                        Correct {assessment.correctAnswers} of{' '}
                        {assessment.totalQuestions} questions
                      </p>
                    </div>
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Total Questions
                      </p>
                      <p className="text-2xl font-semibold text-gray-900">
                        {assessment.totalQuestions}
                      </p>
                    </div>
                    <div className="bg-gray-50 rounded-xl px-4 py-3">
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">
                        Duration
                      </p>
                      <p className="text-2xl font-semibold text-gray-900">
                        {assessment.durationMinutes
                          ? `${assessment.durationMinutes} min`
                          : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Charts (like the Results report page) */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
                    <div className="bg-gray-50 rounded-2xl border border-gray-200 p-5">
                      {difficultyProgression.length === 0 || !assessment.growthMetricScore ? (
                        <div className="h-80 flex items-center justify-center text-sm text-gray-500">
                          Difficulty progression not available.
                        </div>
                      ) : (
                        <DifficultyProgressionChart
                          data={difficultyProgression as any}
                          currentRIT={assessment.growthMetricScore || 0}
                          mode={(assessment.assessmentMode as any) || 'Standard'}
                        />
                      )}
                    </div>

                    <div className="bg-gray-50 rounded-2xl border border-gray-200 p-5">
                      <div className="mb-3">
                        <h3 className="text-lg font-semibold text-gray-900">
                          DOK Level Distribution
                        </h3>
                        <p className="text-sm text-gray-600">
                          Total questions per DOK level (with accuracy).
                        </p>
                      </div>
                      <div className="h-80">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={dokDistribution}
                            margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="level" tick={{ fontSize: 11 }} />
                            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                            <RechartsTooltip
                              formatter={(value: any, name: any, props: any) => {
                                if (name === 'total') return [`${value} questions`, 'Total'];
                                if (name === 'accuracy') return [`${value}%`, 'Accuracy'];
                                return [value, name];
                              }}
                            />
                            <Bar dataKey="total" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-gray-600">
                        {dokDistribution.map((d) => (
                          <div key={d.level} className="flex items-center justify-between">
                            <span className="font-medium">{d.level}</span>
                            <span>{d.accuracy}% accuracy</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {responses.length === 0 ? (
                      <div className="py-10 text-center text-gray-500 text-sm border border-dashed border-gray-200 rounded-2xl bg-gray-50">
                        No responses recorded for this assessment.
                      </div>
                    ) : (
                      responses.map((r) => {
                      const isCorrect =
                        typeof r.isCorrect === 'boolean'
                          ? r.isCorrect
                          : r.isCorrect === 1;
                      const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

                      return (
                        <div
                          key={r.questionId}
                          className="border border-gray-200 rounded-2xl shadow-sm overflow-hidden"
                        >
                          <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between gap-3">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-800">
                              Question #{r.questionOrder}
                            </span>
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                                isCorrect
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                  : 'bg-red-50 text-red-700 border border-red-100'
                              }`}
                            >
                              {isCorrect ? 'Correct' : 'Incorrect'}
                            </span>
                          </div>

                          <div className="px-5 py-4 space-y-4">
                            <div className="text-sm text-gray-900">
                              {r.questionText ? (
                                <div
                                  className="school-question-html"
                                  dangerouslySetInnerHTML={{
                                    __html: r.questionText
                                  }}
                                />
                              ) : (
                                '—'
                              )}
                            </div>

                            {Array.isArray(r.options) && r.options.length > 0 && (
                              <div className="space-y-2">
                                {r.options.map((opt: any, idx: number) => {
                                  const text =
                                    typeof opt === 'string'
                                      ? opt
                                      : opt?.text ?? '';
                                  const isSelected = r.selectedAnswer === idx;
                                  const isAnswer = r.correctAnswer === idx;

                                  return (
                                    <div
                                      key={idx}
                                      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2 text-sm ${
                                        isAnswer
                                          ? 'border-emerald-200 bg-emerald-50'
                                          : isSelected
                                          ? 'border-blue-200 bg-blue-50'
                                          : 'border-gray-200 bg-white'
                                      }`}
                                    >
                                      <div className="flex items-center gap-3">
                                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold bg-gray-100 text-gray-700">
                                          {letters[idx] || '?'}
                                        </span>
                                        <span className="text-gray-900">
                                          {text || '—'}
                                        </span>
                                      </div>
                                      {isAnswer && (
                                        <span className="text-xs font-semibold text-emerald-700">
                                          Correct Answer
                                        </span>
                                      )}
                                      {isSelected && !isAnswer && (
                                        <span className="text-xs font-semibold text-blue-600">
                                          Student Choice
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                    )}
                  </div>
                </>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};

export default SchoolStudentAssessmentDetailPage;

