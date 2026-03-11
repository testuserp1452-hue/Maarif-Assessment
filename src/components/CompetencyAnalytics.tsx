import React, { useState, useEffect, useRef, useMemo } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { 
  Brain, 
  TrendingUp, 
  TrendingDown, 
  Target, 
  CheckCircle, 
  AlertTriangle, 
  Star,
  Award,
  Lightbulb,
  ChevronRight,
  ChevronDown
} from 'lucide-react';

type CompetencyTreeNode = { item: CompetencyScore; children: CompetencyTreeNode[] };
function buildCompetencyTree(scores: CompetencyScore[]): CompetencyTreeNode[] {
  if (scores.length === 0) return [];
  const byId = new Map<number, CompetencyTreeNode>();
  scores.forEach(s => byId.set(s.competencyId, { item: s, children: [] }));
  const roots: CompetencyTreeNode[] = [];
  scores.forEach(s => {
    const node = byId.get(s.competencyId)!;
    const parentId = s.parentId ?? 0;
    if (!parentId || !byId.has(parentId)) roots.push(node);
    else byId.get(parentId)!.children.push(node);
  });
  const sortByCode = (nodes: CompetencyTreeNode[]) => nodes.sort((a, b) => (a.item.competencyCode || '').localeCompare(b.item.competencyCode || ''));
  sortByCode(roots);
  roots.forEach(r => { if (r.children.length) sortByCode(r.children); });
  return roots;
}
import { CompetencyScore, CompetencyGrowthData } from '../types';
import { studentAPI } from '../services/api';

interface CompetencyAnalyticsProps {
  currentScores: CompetencyScore[];
  growthData?: CompetencyGrowthData[];
  assessmentId?: number;
}

interface CompetencyRecommendations {
  strengths: string[];
  studyTips: string[];
  focusAreas: string[];
  overallAnalysis?: string[];
  detailedStrengths?: Array<{
    competency: string;
    description: string;
    score: number;
  }>;
  detailedFocusAreas?: Array<{
    competency: string;
    description: string;
    score: number;
    improvementTips: string[];
  }>;
}

const CompetencyAnalytics: React.FC<CompetencyAnalyticsProps> = ({ 
  currentScores, 
  growthData, 
  assessmentId 
}) => {
  const [recommendations, setRecommendations] = useState<CompetencyRecommendations | null>(null);
  const [recommendationsLoading, setRecommendationsLoading] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const [competencyOverviewExpanded, setCompetencyOverviewExpanded] = useState<Set<number>>(() => new Set());
  const competencyExpandedInitialized = useRef(false);
  const competencyTree = useMemo(() => buildCompetencyTree(currentScores), [currentScores]);
  useEffect(() => {
    if (competencyTree.length > 0 && !competencyExpandedInitialized.current) {
      competencyExpandedInitialized.current = true;
      setCompetencyOverviewExpanded(new Set(competencyTree.map(n => n.item.competencyId)));
    }
  }, [competencyTree.length]);
  useEffect(() => {
    // Only fetch once when assessmentId is available and we have scores
    if (assessmentId && currentScores.length > 0 && !hasFetched && !recommendationsLoading) {
      fetchCompetencyRecommendations();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessmentId, currentScores.length]);

  const fetchCompetencyRecommendations = async () => {
    if (!assessmentId || hasFetched || currentScores.length === 0) {
      console.log('Skipping fetch - assessmentId:', assessmentId, 'hasFetched:', hasFetched, 'scores:', currentScores.length);
      return;
    }
    
    console.log('Starting to fetch competency recommendations for assessment:', assessmentId);
    setRecommendationsLoading(true);
    setHasFetched(true);
    
    try {
      const data = await studentAPI.getCompetencyRecommendations(assessmentId);
      console.log('Successfully received competency recommendations:', data);
      
      // Validate the response structure
      if (data && Array.isArray(data.strengths) && Array.isArray(data.studyTips) && Array.isArray(data.focusAreas)) {
        setRecommendations(data);
        console.log('Recommendations set successfully');
      } else {
        console.error('Invalid recommendations data structure:', data);
        setHasFetched(false); // Allow retry
      }
    } catch (error: any) {
      console.error('Failed to fetch competency recommendations:', error);
      console.error('Error response:', error.response?.data);
      console.error('Error message:', error.message);
      // Reset hasFetched to allow retry on next render if needed
      setHasFetched(false);
    } finally {
      setRecommendationsLoading(false);
    }
  };
  const getFeedbackIcon = (feedbackType: string) => {
    switch (feedbackType) {
      case 'strong':
        return <CheckCircle className="h-5 w-5 text-green-600" />;
      case 'neutral':
        return <Target className="h-5 w-5 text-yellow-600" />;
      case 'growth':
        return <AlertTriangle className="h-5 w-5 text-red-600" />;
      default:
        return <Target className="h-5 w-5 text-gray-600" />;
    }
  };

  const getFeedbackColor = (feedbackType: string) => {
    switch (feedbackType) {
      case 'strong':
        return 'text-green-600 bg-green-50 border-green-200';
      case 'neutral':
        return 'text-yellow-600 bg-yellow-50 border-yellow-200';
      case 'growth':
        return 'text-red-600 bg-red-50 border-red-200';
      default:
        return 'text-gray-600 bg-gray-50 border-gray-200';
    }
  };

  const getGrowthIcon = (trend: string) => {
    switch (trend) {
      case 'improving':
        return <TrendingUp className="h-4 w-4 text-green-600" />;
      case 'declining':
        return <TrendingDown className="h-4 w-4 text-red-600" />;
      case 'stable':
        return <Target className="h-4 w-4 text-blue-600" />;
      default:
        return <Target className="h-4 w-4 text-gray-600" />;
    }
  };

  const getDerivedScoreForNode = (n: CompetencyTreeNode): number => {
    if (n.children.length > 0) {
      const sum = n.children.reduce((acc, child) => acc + getDerivedScoreForNode(child), 0);
      return Math.round(sum / n.children.length);
    }
    return Number(n.item.finalScore) ?? 0;
  };
  const derivedScoreByCompetencyId = useMemo(() => {
    const map = new Map<number, number>();
    const visit = (nodes: CompetencyTreeNode[]) => {
      nodes.forEach((n) => {
        map.set(n.item.competencyId, getDerivedScoreForNode(n));
        visit(n.children);
      });
    };
    visit(competencyTree);
    return map;
  }, [competencyTree]);
  const sorted = [...currentScores].sort((a, b) => (derivedScoreByCompetencyId.get(b.competencyId) ?? (Number(b.finalScore) || 0)) - (derivedScoreByCompetencyId.get(a.competencyId) ?? (Number(a.finalScore) || 0)));
  const top3 = sorted.slice(0, 3);
  const bottom3 = sorted.slice(-3).reverse();
  const byId = [...currentScores].sort((a, b) => a.competencyId - b.competencyId);
  const truncate = (str: string, max: number) => (str.length > max ? str.slice(0, max) + '...' : str);
  const barData = byId.map((s, i) => {
    const pct = derivedScoreByCompetencyId.get(s.competencyId) ?? (Number(s.finalScore) || 0);
    const fullName = s.competencyName || s.competencyCode || `C${i + 1}`;
    const barColor = pct >= 75 ? '#5DADE2' : pct >= 50 ? '#E6B800' : '#FF6B81';
    return {
      code: s.competencyCode || `C${i + 1}`,
      name: truncate(fullName, 15),
      fullName,
      pct,
      fill: barColor
    };
  });

  return (
    <div className="space-y-6">
      {/* Competency Report — bar chart + Top 3 / Bottom 3 (screenshot style) */}
      {currentScores.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4">Competency Report</h3>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 min-w-0">
              <h4 className="text-base font-semibold text-gray-900 mb-3">Competency Bar Chart</h4>
              <div className="h-[520px]" style={{ contain: 'layout paint' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData} margin={{ top: 20, right: 12, left: 12, bottom: 64 }} barCategoryGap="2%">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={true} vertical={false} />
                    <XAxis dataKey="name" height={72} interval={0} tick={{ fontSize: 9 }} angle={-90} textAnchor="end" tickMargin={4} />
                    <YAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} width={32} />
                    <Bar dataKey="pct" radius={[4, 4, 0, 0]} barSize={36} isAnimationActive={false} label={{ position: 'top', fontSize: 11, fontWeight: 'bold', fill: '#374151', formatter: (v: unknown) => `${v != null ? v : 0}%` }}>
                      {barData.map((d, i) => (
                        <Cell key={i} fill={d.fill} />
                      ))}
                    </Bar>
                    <Tooltip formatter={(v: number) => [`${v}%`, 'Score']} contentStyle={{ borderRadius: 8 }} labelFormatter={(_, payload) => (payload?.[0]?.payload?.fullName ?? _)} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="space-y-5">
              <div className="bg-gray-100/80 rounded-xl p-5 border border-gray-200">
                <h4 className="text-base font-bold text-gray-900 mb-4">Top 3 Competencies</h4>
                <div className="grid grid-cols-3 gap-4 items-start">
                  {top3.map((s) => {
                    const pct = derivedScoreByCompetencyId.get(s.competencyId) ?? Number(s.finalScore) ?? 0;
                    return (
                    <div key={s.competencyId} className="flex flex-col items-center text-center min-w-0">
                      <div className="relative w-20 h-20 mb-3 flex-shrink-0">
                        <svg className="w-20 h-20 -rotate-90" viewBox="0 0 36 36">
                          <path className="text-gray-200" stroke="currentColor" strokeWidth="4" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                          <path className="text-emerald-500" stroke="currentColor" strokeWidth="4" strokeDasharray={`${pct}, ${100 - pct}`} fill="none" strokeLinecap="round" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                        </svg>
                        <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-gray-900">{pct}%</span>
                      </div>
                      <span className="text-xs text-gray-600 leading-tight mb-0.5">{s.competencyName}</span>
                      <span className="text-[10px] font-semibold text-gray-700">{s.competencyCode || `C${s.competencyId}`}</span>
                    </div>
                  ); })}
                </div>
              </div>
              <div className="bg-gray-100/80 rounded-xl p-5 border border-gray-200">
                <h4 className="text-base font-bold text-gray-900 mb-4">Bottom 3 Competencies</h4>
                <div className="grid grid-cols-3 gap-4 items-start">
                  {bottom3.map((s) => {
                    const pct = derivedScoreByCompetencyId.get(s.competencyId) ?? Number(s.finalScore) ?? 0;
                    return (
                    <div key={s.competencyId} className="flex flex-col items-center text-center min-w-0">
                      <div className="relative w-20 h-20 mb-3 flex-shrink-0">
                        <svg className="w-20 h-20 -rotate-90" viewBox="0 0 36 36">
                          <path className="text-gray-200" stroke="currentColor" strokeWidth="4" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                          <path className="text-red-500" stroke="currentColor" strokeWidth="4" strokeDasharray={`${pct}, ${100 - pct}`} fill="none" strokeLinecap="round" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                        </svg>
                        <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-gray-900">{pct}%</span>
                      </div>
                      <span className="text-xs text-gray-600 leading-tight mb-0.5">{s.competencyName}</span>
                      <span className="text-[10px] font-semibold text-gray-700">{s.competencyCode || `C${s.competencyId}`}</span>
                    </div>
                  ); })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Competency Overview — tabular format (screenshot style) */}
      {currentScores.length > 0 && competencyTree.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <h3 className="text-lg font-bold text-gray-900 p-4 pb-2">Competency Overview</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-600 text-white">
                  <th className="text-left py-3 px-4 font-semibold">Competency</th>
                  <th className="text-center py-3 px-4 font-semibold">Score %</th>
                  <th className="text-left py-3 px-4 font-semibold">Interpretation</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const toggleExpanded = (id: number) => {
                    setCompetencyOverviewExpanded(prev => {
                      const next = new Set(prev);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    });
                  };
                  const renderRow = (node: CompetencyTreeNode, depth: number, rowIndex: { current: number }): React.ReactNode => {
                    const s = node.item;
                    const score = getDerivedScoreForNode(node);
                    const scoreBg = score >= 75 ? 'bg-green-600 text-white' : score >= 50 ? 'bg-amber-500 text-white' : 'bg-rose-400 text-white';
                    const hasChildren = node.children.length > 0;
                    const isExpanded = competencyOverviewExpanded.has(s.competencyId);
                    const isEven = rowIndex.current++ % 2 === 0;
                    return (
                      <React.Fragment key={s.competencyId}>
                        <tr className={isEven ? 'bg-white' : 'bg-gray-50/50'} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td className="py-3 px-4 text-gray-800 align-middle">
                            <div className="flex items-center gap-1" style={{ paddingLeft: depth * 20 }}>
                              {hasChildren ? (
                                <button type="button" onClick={() => toggleExpanded(s.competencyId)} className="p-0.5 rounded hover:bg-gray-200 text-gray-600" aria-label={isExpanded ? 'Collapse' : 'Expand'}>
                                  {isExpanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                                </button>
                              ) : (
                                <span className="w-5 inline-block" />
                              )}
                              <span className="font-medium text-gray-900">{s.competencyName}</span>
                              {' '}
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-200 text-gray-700">
                                {s.competencyCode || `C${s.competencyId}`}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center align-middle">
                            <span className={`inline-block px-3 py-1 rounded-full font-medium ${scoreBg}`}>
                              {score}%
                            </span>
                          </td>
                          <td className="py-3 px-4 text-gray-700 align-middle">{s.feedbackText || '—'}</td>
                        </tr>
                        {hasChildren && isExpanded && node.children.map(child => renderRow(child, depth + 1, rowIndex))}
                      </React.Fragment>
                    );
                  };
                  const rowIndex = { current: 0 };
                  return competencyTree.map(node => renderRow(node, 0, rowIndex));
                })()}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recommendations */}
      <div className="bg-gradient-to-r from-blue-50 to-purple-50 rounded-xl border border-blue-200 p-6">
        <h4 className="text-lg font-semibold text-gray-900 mb-4 flex items-center space-x-2">
          <Award className="h-5 w-5 text-blue-600" />
          <span>Personalized Recommendations</span>
        </h4>
        
        {recommendationsLoading ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
            <span className="ml-3 text-gray-600">Generating AI-powered recommendations...</span>
          </div>
        ) : recommendations ? (
          <div className="space-y-4">
            {/* Overall Analysis */}
            {recommendations.overallAnalysis && recommendations.overallAnalysis.length > 0 && (
              <div className="bg-white bg-opacity-90 p-5 rounded-lg border border-blue-300 shadow-sm">
                <div className="flex items-center space-x-2 mb-3">
                  <Brain className="h-5 w-5 text-blue-600" />
                  <span className="font-semibold text-blue-900">Overall Performance Analysis</span>
                </div>
                <ul className="space-y-2">
                  {recommendations.overallAnalysis.map((point, index) => (
                    <li key={index} className="text-sm text-gray-700 flex items-start space-x-2">
                      <span className="text-blue-600 font-bold mt-0.5">•</span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Detailed Strengths */}
            {recommendations.detailedStrengths && recommendations.detailedStrengths.length > 0 ? (
              <div className="bg-white bg-opacity-90 p-5 rounded-lg border border-green-300 shadow-sm">
                <div className="flex items-center space-x-2 mb-3">
                  <CheckCircle className="h-5 w-5 text-green-600" />
                  <span className="font-semibold text-green-800">Your Strengths</span>
                </div>
                <div className="space-y-3">
                  {recommendations.detailedStrengths.map((strength, index) => (
                    <div key={index} className="bg-green-50 p-3 rounded-lg border border-green-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-semibold text-green-900">{strength.competency}</span>
                        <span className="text-sm font-bold text-green-700">{strength.score}%</span>
                      </div>
                      <p className="text-sm text-gray-700 leading-relaxed">{strength.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : recommendations.strengths.length > 0 && (
              <div className="bg-white bg-opacity-70 p-4 rounded-lg border border-green-200">
                <div className="flex items-center space-x-2 mb-2">
                  <CheckCircle className="h-5 w-5 text-green-600" />
                  <span className="font-medium text-green-800">Your Strengths</span>
                </div>
                <p className="text-sm text-gray-700">
                  You're excelling in: {recommendations.strengths.join(', ')}. Continue building on these strong foundations!
                </p>
              </div>
            )}

            {/* Detailed Focus Areas */}
            {recommendations.detailedFocusAreas && recommendations.detailedFocusAreas.length > 0 ? (
              <div className="bg-white bg-opacity-90 p-5 rounded-lg border border-amber-300 shadow-sm">
                <div className="flex items-center space-x-2 mb-3">
                  <Target className="h-5 w-5 text-amber-600" />
                  <span className="font-semibold text-amber-800">Focus Areas</span>
                </div>
                <div className="space-y-4">
                  {recommendations.detailedFocusAreas.map((area, index) => (
                    <div key={index} className="bg-amber-50 p-4 rounded-lg border border-amber-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-semibold text-amber-900">{area.competency}</span>
                        <span className="text-sm font-bold text-amber-700">{area.score}%</span>
                      </div>
                      <p className="text-sm text-gray-700 leading-relaxed mb-3">{area.description}</p>
                      {area.improvementTips && area.improvementTips.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-amber-200">
                          <p className="text-xs font-semibold text-amber-800 mb-2">Improvement Tips:</p>
                          <ul className="space-y-1">
                            {area.improvementTips.map((tip, tipIndex) => (
                              <li key={tipIndex} className="text-xs text-gray-700 flex items-start space-x-2">
                                <span className="text-amber-600 font-bold mt-0.5">→</span>
                                <span>{tip}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : recommendations.focusAreas.length > 0 && (
              <div className="bg-white bg-opacity-70 p-4 rounded-lg border border-amber-200">
                <div className="flex items-center space-x-2 mb-2">
                  <Target className="h-5 w-5 text-amber-600" />
                  <span className="font-medium text-amber-800">Focus Areas</span>
                </div>
                <p className="text-sm text-gray-700">
                  Consider spending more time on: {recommendations.focusAreas.join(', ')}. These areas offer great opportunities for improvement.
                </p>
              </div>
            )}

            {/* Study Tips */}
            {recommendations.studyTips && recommendations.studyTips.length > 0 && (
              <div className="bg-white bg-opacity-90 p-5 rounded-lg border border-purple-300 shadow-sm">
                <div className="flex items-center space-x-2 mb-3">
                  <Lightbulb className="h-5 w-5 text-purple-600" />
                  <span className="font-semibold text-purple-800">Study Tips</span>
                </div>
                <ul className="space-y-2">
                  {recommendations.studyTips.map((tip, index) => (
                    <li key={index} className="text-sm text-gray-700 flex items-start space-x-2">
                      <span className="text-purple-600 font-bold mt-0.5">•</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Fallback - use existing logic */}
            {currentScores.filter(s => s.feedbackType === 'strong').length > 0 && (
              <div className="bg-white bg-opacity-70 p-4 rounded-lg border border-green-200">
                <div className="flex items-center space-x-2 mb-2">
                  <CheckCircle className="h-5 w-5 text-green-600" />
                  <span className="font-medium text-green-800">Your Strengths</span>
                </div>
                <p className="text-sm text-gray-700">
                  You're excelling in: {currentScores.filter(s => s.feedbackType === 'strong').map(s => s.competencyName).join(', ')}. 
                  Continue building on these strong foundations!
                </p>
              </div>
            )}

            {currentScores.filter(s => s.feedbackType === 'growth').length > 0 && (
              <div className="bg-white bg-opacity-70 p-4 rounded-lg border border-red-200">
                <div className="flex items-center space-x-2 mb-2">
                  <AlertTriangle className="h-5 w-5 text-red-600" />
                  <span className="font-medium text-red-800">Focus Areas</span>
                </div>
                <p className="text-sm text-gray-700">
                  Consider spending more time on: {currentScores.filter(s => s.feedbackType === 'growth').map(s => s.competencyName).join(', ')}. 
                  These areas offer great opportunities for improvement.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default CompetencyAnalytics;
