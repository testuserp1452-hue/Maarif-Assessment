import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Navigation from '../components/Navigation';
import { schoolDashboardAPI } from '../services/api';
import { SchoolSidebar } from '../components/SchoolSidebar';
import Breadcrumbs from '../components/Breadcrumbs';
import {
  ArrowLeft,
  Brain,
  BarChart3,
  BookOpen,
  Trophy,
  Clock,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronRight
} from 'lucide-react';
import DifficultyProgressionChart from '../components/DifficultyProgressionChart';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar
} from 'recharts';

const bandFromPct = (pct: number) =>
  pct >= 90 ? 'Mastered' : pct >= 70 ? 'Proficient' : pct >= 50 ? 'Developing' : 'Beginning';

const bandStyles: Record<string, string> = {
  Mastered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Proficient: 'bg-blue-50 text-blue-700 border-blue-200',
  Developing: 'bg-amber-50 text-amber-700 border-amber-200',
  Beginning: 'bg-red-50 text-red-700 border-red-200'
};

type StandardsLevelNode = { item: any; children: StandardsLevelNode[] };
function buildStandardsTree(rows: any[]): StandardsLevelNode[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const byId = new Map<number, StandardsLevelNode>();
  rows.forEach((r) => byId.set(Number(r.competencyId), { item: r, children: [] }));
  const roots: StandardsLevelNode[] = [];
  rows.forEach((r) => {
    const node = byId.get(Number(r.competencyId));
    if (!node) return;
    const parentId = r.parentId ?? 0;
    if (!parentId || !byId.has(Number(parentId))) roots.push(node);
    else byId.get(Number(parentId))!.children.push(node);
  });
  const sortByCode = (nodes: StandardsLevelNode[]) =>
    nodes.sort((a, b) => (a.item.code || '').localeCompare(b.item.code || ''));
  sortByCode(roots);
  const visit = (nodes: StandardsLevelNode[]) => {
    nodes.forEach((n) => {
      if (n.children.length) {
        sortByCode(n.children);
        visit(n.children);
      }
    });
  };
  visit(roots);
  return roots;
}

const SchoolStudentResultsPage: React.FC = () => {
  const { studentId, assessmentId } = useParams<{ studentId: string; assessmentId: string }>();
  const navigate = useNavigate();
  const location = useLocation() as any;

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<any>(null);
  const [competencies, setCompetencies] = useState<any[]>([]);
  const [lexileProgression, setLexileProgression] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'assessment' | 'competency' | 'lexile'>('assessment');
  const [standardsExpanded, setStandardsExpanded] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    const load = async () => {
      if (!studentId || !assessmentId) return;
      try {
        setLoading(true);
        setError(null);
        const data = await schoolDashboardAPI.getStudentAssessmentResults(
          Number(studentId),
          Number(assessmentId)
        );
        setResults(data);
      } catch (e: any) {
        console.error('Error loading school results:', e);
        setError(e?.response?.data?.error || 'Failed to load results.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [studentId, assessmentId]);

  useEffect(() => {
    const loadExtras = async () => {
      if (!studentId || !assessmentId) return;
      try {
        const [comp, lex] = await Promise.allSettled([
          schoolDashboardAPI.getStudentAssessmentCompetencies(Number(studentId), Number(assessmentId)),
          schoolDashboardAPI.getStudentAssessmentLexileProgression(Number(studentId), Number(assessmentId))
        ]);
        if (comp.status === 'fulfilled') setCompetencies(comp.value || []);
        if (lex.status === 'fulfilled') setLexileProgression(lex.value || null);
      } catch {
        // ignore
      }
    };
    loadExtras();
  }, [studentId, assessmentId]);

  const header = results?.assessment;
  const stats = results?.statistics;
  const responses = results?.responses || [];
  const difficultyProgression = results?.difficultyProgression || [];
  const standardsLevelPerformance = results?.standardsLevelPerformance || [];
  const standardsTree = useMemo(
    () => buildStandardsTree(standardsLevelPerformance),
    [standardsLevelPerformance]
  );

  useEffect(() => {
    if (standardsTree.length > 0) {
      // expand top-level by default
      setStandardsExpanded(new Set(standardsTree.map((n) => Number(n.item.competencyId))));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standardsTree.length]);

  const studentName = header
    ? `${header?.studentName || ''}`.trim()
    : '';

  const stateStudentName = (location?.state?.breadcrumbStudentName || '').trim();
  const stateAssessmentName = (location?.state?.breadcrumbAssessmentName || '').trim();

  const breadcrumbStudentLabel =
    (stateStudentName || studentName || header?.username || '').trim() ||
    `Student #${studentId || ''}`.trim();

  const breadcrumbReportsLabel = `${breadcrumbStudentLabel} Reports`;

  const breadcrumbAssessmentName =
    (stateAssessmentName ||
      header?.assignmentName ||
      header?.assessmentName ||
      header?.name ||
      header?.subjectName ||
      'Assessment') as string;

  const breadcrumbResultLabel = `Assessment report (${breadcrumbAssessmentName})`;

  const accuracy = stats?.accuracy ?? (stats?.totalQuestions ? Math.round((stats.correctAnswers / stats.totalQuestions) * 100) : 0);
  const band = bandFromPct(accuracy);

  const dokBars = useMemo(() => {
    const base = [1, 2, 3, 4].map((d) => ({ level: `DOK ${d}`, total: 0, correct: 0, accuracy: 0 }));
    for (const r of responses) {
      const level = Number(r.dokLevel);
      if (![1, 2, 3, 4].includes(level)) continue;
      base[level - 1].total += 1;
      if (r.isCorrect === 1 || r.isCorrect === true) base[level - 1].correct += 1;
    }
    return base.map((x) => ({ ...x, accuracy: x.total ? Math.round((x.correct / x.total) * 100) : 0 }));
  }, [responses]);

  const lexileLine = useMemo(() => {
    const prog = lexileProgression?.progression || [];
    return prog.map((p: any) => ({
      q: p.questionOrder,
      lexile: p.lexileAfter
    }));
  }, [lexileProgression]);

  const competencyBars = useMemo(() => {
    return (competencies || [])
      .map((c: any) => ({
        name: (c.competencyName || c.name || c.code || '').slice(0, 18),
        pct: Number(c.finalScore ?? c.scorePct ?? 0)
      }))
      .sort((a: any, b: any) => b.pct - a.pct)
      .slice(0, 10);
  }, [competencies]);

  return (
    <div style={{ background: 'var(--bg)', fontFamily: "'DM Sans', sans-serif" }}>
      <Navigation />
      <div className="h-screen flex flex-col overflow-hidden">
        <div className="flex-1 flex overflow-hidden">
          <SchoolSidebar
            activeTab="students"
            isCollapsed={isSidebarCollapsed}
            onToggleCollapsed={setIsSidebarCollapsed}
          />

          <main className="flex-1 overflow-y-auto hide-scrollbar px-4 md:px-8 lg:px-10 2xl:px-14 py-12">
            <div className="w-full max-w-[1800px] mx-auto bg-white rounded-2xl p-8" style={{ boxShadow: 'var(--shadow-lg)', marginTop: '2.5rem' }}>
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <Breadcrumbs
                    items={[
                      { label: 'School Dashboard', onClick: () => navigate('/school?tab=overview') },
                      { label: 'Students', onClick: () => navigate('/school?tab=students') },
                      { label: breadcrumbReportsLabel, onClick: () => navigate(`/school/students/${studentId}/reports`) },
                      { label: breadcrumbResultLabel }
                    ]}
                  />
                  <div className="text-xs text-gray-500 uppercase tracking-wide">
                    {header?.subjectName} — {header?.period} {header?.year}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-4xl font-bold text-gray-900">
                      {stats?.currentRIT ?? '—'}
                    </div>
                    <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border ${bandStyles[band] || 'bg-gray-50 text-gray-700 border-gray-200'}`}>
                      {band}
                    </span>
                  </div>
                  <div className="text-sm text-gray-600">
                    Student: <span className="font-semibold text-gray-800">{studentName || header?.username || '—'}</span>
                  </div>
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
                <div className="py-10 text-center text-gray-500 text-sm">Loading report…</div>
              ) : error ? (
                <div className="py-10 text-center text-red-500 text-sm">{error}</div>
              ) : (
                <>
                  {/* KPI cards (like Results page) */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-6">
                    <div className="bg-emerald-50 rounded-xl border border-emerald-100 p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs uppercase text-emerald-700 font-semibold">Correct answers</p>
                          <p className="text-2xl font-bold text-emerald-900">{stats?.correctAnswers ?? '—'}</p>
                        </div>
                        <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                      </div>
                    </div>
                    <div className="bg-red-50 rounded-xl border border-red-100 p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs uppercase text-red-700 font-semibold">Incorrect answers</p>
                          <p className="text-2xl font-bold text-red-900">{stats?.incorrectAnswers ?? '—'}</p>
                        </div>
                        <XCircle className="h-6 w-6 text-red-600" />
                      </div>
                    </div>
                    <div className="bg-amber-50 rounded-xl border border-amber-100 p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs uppercase text-amber-700 font-semibold">Total questions</p>
                          <p className="text-2xl font-bold text-amber-900">{stats?.totalQuestions ?? '—'}</p>
                        </div>
                        <Trophy className="h-6 w-6 text-amber-600" />
                      </div>
                    </div>
                    <div className="bg-purple-50 rounded-xl border border-purple-100 p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs uppercase text-purple-700 font-semibold">Time taken</p>
                          <p className="text-2xl font-bold text-purple-900">{header?.duration ?? stats?.duration ?? header?.durationMinutes ? `${header?.durationMinutes || header?.duration}m` : '—'}</p>
                        </div>
                        <Clock className="h-6 w-6 text-purple-600" />
                      </div>
                    </div>
                  </div>

                  {/* Tabs (Assessment / Competency / Lexile) */}
                  <div className="mt-6 bg-gray-50 border border-gray-200 rounded-xl p-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('assessment')}
                      className={`flex-1 px-4 py-2 rounded-lg text-sm font-semibold ${activeTab === 'assessment' ? 'bg-emerald-100 text-emerald-800' : 'text-gray-700 hover:bg-white'}`}
                    >
                      <div className="inline-flex items-center gap-2 justify-center">
                        <BarChart3 className="h-4 w-4" /> Assessment Report
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('competency')}
                      className={`flex-1 px-4 py-2 rounded-lg text-sm font-semibold ${activeTab === 'competency' ? 'bg-emerald-100 text-emerald-800' : 'text-gray-700 hover:bg-white'}`}
                    >
                      <div className="inline-flex items-center gap-2 justify-center">
                        <Brain className="h-4 w-4" /> Competency Analysis
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('lexile')}
                      className={`flex-1 px-4 py-2 rounded-lg text-sm font-semibold ${activeTab === 'lexile' ? 'bg-emerald-100 text-emerald-800' : 'text-gray-700 hover:bg-white'}`}
                    >
                      <div className="inline-flex items-center gap-2 justify-center">
                        <BookOpen className="h-4 w-4" /> Lexile Report
                      </div>
                    </button>
                  </div>

                  {activeTab === 'assessment' && (
                    <div className="mt-6 space-y-6">
                      {/* DOK Breakdown */}
                      <div className="bg-white rounded-xl border border-gray-200 p-6">
                        <h3 className="text-lg font-semibold text-gray-900 mb-1">Depth of Knowledge (DOK) Breakdown</h3>
                        <div className="h-44 mt-4">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={dokBars} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} />
                              <XAxis dataKey="level" tick={{ fontSize: 11 }} />
                              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                              <Tooltip />
                              <Bar dataKey="total" fill="#5DADE2" radius={[6, 6, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                        <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2 text-xs text-gray-600">
                          {dokBars.map((d) => (
                            <div key={d.level} className="flex items-center justify-between">
                              <span className="font-semibold">{d.level}</span>
                              <span>{d.accuracy}%</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Difficulty Progression */}
                      {Array.isArray(difficultyProgression) && difficultyProgression.length > 0 && (
                        <DifficultyProgressionChart
                          data={difficultyProgression as any}
                          currentRIT={stats?.currentRIT || 0}
                          previousRIT={stats?.previousRIT || null}
                          mode={header?.mode || 'Adaptive'}
                        />
                      )}

                      {/* Standards-level performance */}
                      <div className="bg-white rounded-xl border border-gray-200 p-6">
                        <h3 className="text-lg font-semibold text-gray-900 mb-3">Standards-level Performance</h3>
                        {standardsTree.length === 0 ? (
                          <div className="text-sm text-gray-500">No standards performance available.</div>
                        ) : (
                          <div className="overflow-x-auto rounded-lg border border-gray-200">
                            <table className="w-full min-w-[980px] table-fixed text-sm">
                              <thead className="bg-gray-50">
                                <tr className="border-b border-gray-200">
                                  <th className="px-4 py-3 text-left font-semibold text-gray-700 w-[46%]">Competency</th>
                                  <th className="px-4 py-3 text-center font-semibold text-gray-700 w-[10%]">Attempted</th>
                                  <th className="px-4 py-3 text-center font-semibold text-gray-700 w-[10%]">Score</th>
                                  <th className="px-4 py-3 text-center font-semibold text-gray-700 w-[12%]">Band</th>
                                  <th className="px-4 py-3 text-left font-semibold text-gray-700 w-[22%]">Suggested action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(() => {
                                  const rows: any[] = [];
                                  const pushNode = (node: StandardsLevelNode, depth: number) => {
                                    const item = node.item;
                                    const id = Number(item.competencyId);
                                    const isExpanded = standardsExpanded.has(id);
                                    const hasChildren = node.children.length > 0;
                                    rows.push(
                                      <tr key={id} className="border-b border-gray-100 hover:bg-gray-50">
                                        <td className="px-4 py-3">
                                          <div className="flex items-start gap-2" style={{ paddingLeft: depth * 14 }}>
                                            {hasChildren ? (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setStandardsExpanded((prev) => {
                                                    const next = new Set(prev);
                                                    if (next.has(id)) next.delete(id);
                                                    else next.add(id);
                                                    return next;
                                                  });
                                                }}
                                                className="mt-0.5 text-gray-500 hover:text-gray-800"
                                                aria-label={isExpanded ? 'Collapse' : 'Expand'}
                                              >
                                                {isExpanded ? (
                                                  <ChevronDown className="h-4 w-4" />
                                                ) : (
                                                  <ChevronRight className="h-4 w-4" />
                                                )}
                                              </button>
                                            ) : (
                                              <span className="w-4" />
                                            )}

                                            <div>
                                              <div className={`text-gray-900 ${depth === 0 ? 'font-semibold' : 'font-medium'}`}>
                                                {item.name}
                                              </div>
                                              <div className="text-xs text-gray-500">{item.code}</div>
                                            </div>
                                          </div>
                                        </td>
                                        <td className="px-4 py-3 text-center whitespace-nowrap">{item.attempted}</td>
                                        <td className="px-4 py-3 text-center font-semibold whitespace-nowrap">{item.pct}%</td>
                                        <td className="px-4 py-3 text-center">
                                          <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-700">
                                            {item.band}
                                          </span>
                                        </td>
                                        <td className="px-4 py-3 text-gray-700">{item.suggestedAction}</td>
                                      </tr>
                                    );
                                    if (hasChildren && isExpanded) {
                                      node.children.forEach((c) => pushNode(c, depth + 1));
                                    }
                                  };
                                  standardsTree.forEach((n) => pushNode(n, 0));
                                  return rows;
                                })()}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {activeTab === 'competency' && (
                    <div className="mt-6 space-y-6">
                      <div className="bg-white rounded-xl border border-gray-200 p-6">
                        <h3 className="text-lg font-semibold text-gray-900 mb-3">Competency Report</h3>
                        {competencyBars.length === 0 ? (
                          <div className="text-sm text-gray-500">No competency data available.</div>
                        ) : (
                          <div className="h-80">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={competencyBars} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                                <YAxis tick={{ fontSize: 11 }} domain={[0, 100]} />
                                <Tooltip />
                                <Bar dataKey="pct" fill="#E6B800" radius={[6, 6, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {activeTab === 'lexile' && (
                    <div className="mt-6 space-y-6">
                      <div className="bg-white rounded-xl border border-gray-200 p-6">
                        <h3 className="text-lg font-semibold text-gray-900 mb-1">Estimated Lexile</h3>
                        <div className="text-3xl font-bold text-blue-700">
                          {stats?.estimatedLexile ? `${stats.estimatedLexile}L` : '—'}
                        </div>
                        <div className="text-sm text-gray-600 mt-1">
                          Range: {stats?.estimatedLexileLow ?? '—'}L – {stats?.estimatedLexileHigh ?? '—'}L
                        </div>
                      </div>

                      <div className="bg-white rounded-xl border border-gray-200 p-6">
                        <h3 className="text-lg font-semibold text-gray-900 mb-3">Lexile After Each Question</h3>
                        {lexileLine.length === 0 ? (
                          <div className="text-sm text-gray-500">Lexile progression not available.</div>
                        ) : (
                          <div className="h-80">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={lexileLine} margin={{ top: 10, right: 16, left: -8, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                <XAxis dataKey="q" tick={{ fontSize: 11 }} />
                                <YAxis tick={{ fontSize: 11 }} />
                                <Tooltip />
                                <Line type="monotone" dataKey="lexile" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};

export default SchoolStudentResultsPage;

