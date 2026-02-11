import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import Navigation from '../components/Navigation';
import StudentSidebar from '../components/StudentSidebar';
import { studentAPI } from '../services/api';
import { 
  ChevronLeft,
  Calculator,
  BookOpen,
  Globe,
  Beaker,
  TrendingUp,
  Target,
  AlertCircle,
  CheckCircle,
  BarChart3
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';

interface SubjectData {
  subjectId: number;
  subjectName: string;
  latestScore: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  totalAssessments: number;
  assessments: any[];
  competencies: any[];
  icon: any;
  color: string;
  bgColor: string;
}

const SubjectReportPage: React.FC = () => {
  const { subjectId } = useParams<{ subjectId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [subjectData, setSubjectData] = useState<SubjectData | null>(null);
  const [growthData, setGrowthData] = useState<any[]>([]);
  const [competencyData, setCompetencyData] = useState<any[]>([]);
  const [aiInsights, setAiInsights] = useState<{
    strengthAnalysis: string;
    focusAreas: string;
    recommendations: string[];
  } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    if (subjectId) {
      loadSubjectReport(parseInt(subjectId));
    }
  }, [subjectId]);

  const loadSubjectReport = async (id: number) => {
    try {
      setLoading(true);
      
      // Fetch dashboard data to get subject assessments
      const dashboardData = await studentAPI.getDashboardData();
      const subjectInfo = dashboardData.find((s: any) => s.subjectId === id);
      
      if (!subjectInfo) {
        console.error('Subject not found');
        navigate('/reports');
        return;
      }

      // Get icon and colors
      const subjectIcons: any = {
        'Mathematics': { icon: Calculator, color: 'text-blue-600', bgColor: 'bg-blue-500' },
        'Reading': { icon: BookOpen, color: 'text-green-600', bgColor: 'bg-green-500' },
        'Language Usage': { icon: Globe, color: 'text-red-600', bgColor: 'bg-red-500' },
        'Science': { icon: Beaker, color: 'text-yellow-600', bgColor: 'bg-yellow-500' },
        'English': { icon: BookOpen, color: 'text-gray-600', bgColor: 'bg-gray-500' }
      };
      
      const iconData = subjectIcons[subjectInfo.subjectName] || { icon: BookOpen, color: 'text-gray-600', bgColor: 'bg-gray-500' };
      
      // Sort assessments by date
      const sortedAssessments = [...(subjectInfo.assessments || [])].sort((a: any, b: any) => 
        new Date(b.date_taken || b.dateTaken).getTime() - new Date(a.date_taken || a.dateTaken).getTime()
      );
      
      // Calculate statistics - handle both snake_case and camelCase
      const scores = sortedAssessments.map((a: any) => a.rit_score || a.ritScore || 0);
      const latestScore = scores[0] || 0;
      const averageScore = scores.length > 0 ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length) : 0;
      const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
      const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;
      
      const data: SubjectData = {
        subjectId: id,
        subjectName: subjectInfo.subjectName,
        latestScore,
        averageScore,
        highestScore,
        lowestScore,
        totalAssessments: sortedAssessments.length,
        assessments: sortedAssessments,
        competencies: [],
        icon: iconData.icon,
        color: iconData.color,
        bgColor: iconData.bgColor
      };
      
      setSubjectData(data);
      
      // Prepare growth data for chart - handle both field name formats
      const growth = sortedAssessments.map((assessment: any) => ({
        date: new Date(assessment.date_taken || assessment.dateTaken).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        score: assessment.rit_score || assessment.ritScore || 0,
        period: assessment.assessment_period || assessment.assessmentPeriod || 'Unknown'
      })).reverse(); // Reverse to show chronological order
      
      setGrowthData(growth);
      
      // Load competencies from the latest assessment
      if (sortedAssessments.length > 0) {
        try {
          const latestAssessmentId = sortedAssessments[0].id;
          const competencies = await studentAPI.getCompetencyScores(latestAssessmentId);
          
          // Sort by score (lowest first for focus areas)
          const sortedCompetencies = competencies.sort((a: any, b: any) => {
            const scoreA = a.finalScore || a.score || 0;
            const scoreB = b.finalScore || b.score || 0;
            return scoreA - scoreB;
          });
          
          setCompetencyData(sortedCompetencies);
          data.competencies = sortedCompetencies;
          
          // Generate AI insights
          generateAIInsights(data, sortedCompetencies);
        } catch (error) {
          console.error('Failed to load competencies:', error);
        }
      }
      
    } catch (error) {
      console.error('Failed to load subject report:', error);
    } finally {
      setLoading(false);
    }
  };

  const generateAIInsights = async (data: SubjectData, competencies: any[]) => {
    setAiLoading(true);
    try {
      // Calculate growth - handle both field name formats
      const assessments = data.assessments as any[];
      const growth = assessments.length >= 2
        ? (assessments[0].rit_score || assessments[0].ritScore || 0) - 
          (assessments[assessments.length - 1].rit_score || assessments[assessments.length - 1].ritScore || 0)
        : 0;
      
      // Identify weak and strong competencies
      const weakCompetencies = competencies.filter(c => (c.finalScore || c.score || 0) < 60).slice(0, 3);
      const strongCompetencies = competencies.filter(c => (c.finalScore || c.score || 0) >= 70).slice(0, 3);
      
      // Generate insights
      let strengthAnalysis = '';
      if (data.latestScore >= 260) {
        strengthAnalysis = `Outstanding performance in ${data.subjectName}! Your latest score of ${data.latestScore} demonstrates advanced mastery. You're excelling in this subject and consistently performing at a high level.`;
      } else if (data.latestScore >= 240) {
        strengthAnalysis = `Strong performance in ${data.subjectName} with a score of ${data.latestScore}. You have a solid grasp of the material and are performing above proficiency level. ${strongCompetencies.length > 0 ? `You're particularly strong in ${strongCompetencies[0].competencyName}.` : ''}`;
      } else if (data.latestScore >= 220) {
        strengthAnalysis = `Good foundation in ${data.subjectName}. Your score of ${data.latestScore} shows you understand the basics. With focused practice on key areas, you can reach proficiency level.`;
      } else {
        strengthAnalysis = `You're building your skills in ${data.subjectName}. Your current score of ${data.latestScore} shows progress. Keep practicing and don't hesitate to ask for help when needed.`;
      }
      
      // Focus areas
      let focusAreas = '';
      if (weakCompetencies.length > 0) {
        focusAreas = `Priority areas for improvement: ${weakCompetencies.map(c => `${c.competencyName} (${Math.round(c.finalScore || c.score || 0)}%)`).join(', ')}. These competencies need additional practice and review to strengthen your overall understanding.`;
      } else if (data.latestScore < 240) {
        focusAreas = `Focus on consistent practice across all competency areas. Review questions you answered incorrectly and work on understanding the underlying concepts.`;
      } else {
        focusAreas = `Maintain your strong performance by continuing to practice regularly. Challenge yourself with more advanced problems to further develop your skills.`;
      }
      
      // Recommendations
      const recommendations = [
        growth > 0 
          ? `Excellent progress! You've improved by ${growth} points. Keep up this momentum with regular practice.`
          : growth < 0
          ? `Your scores have decreased by ${Math.abs(growth)} points. Review recent material and identify areas where you're struggling.`
          : `Your scores are stable. Challenge yourself with harder problems to continue growing.`,
        
        data.totalAssessments < 5
          ? `Complete more assessments (currently ${data.totalAssessments}) to better track your progress and identify patterns.`
          : `You've completed ${data.totalAssessments} assessments. Use this data to identify your strengths and areas for improvement.`,
        
        weakCompetencies.length > 0
          ? `Dedicate extra study time to ${weakCompetencies[0].competencyName}. This is your biggest opportunity for improvement.`
          : `Continue practicing all competency areas to maintain your strong performance.`,
        
        data.latestScore >= 240
          ? `You're performing well! Consider helping classmates or exploring advanced topics in ${data.subjectName}.`
          : `Set a goal to improve your score by 10-15 points in the next assessment. Break this down into specific competency goals.`
      ];
      
      setAiInsights({
        strengthAnalysis,
        focusAreas,
        recommendations
      });
    } catch (error) {
      console.error('Failed to generate AI insights:', error);
    } finally {
      setAiLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white">
        <Navigation />
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-yellow-500"></div>
        </div>
      </div>
    );
  }

  if (!subjectData) {
    return (
      <div className="min-h-screen bg-white">
        <Navigation />
        <div className="flex items-center justify-center h-64">
          <p className="text-gray-500">Subject not found</p>
        </div>
      </div>
    );
  }

  const SubjectIcon = subjectData.icon;

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      
      <div className="flex pt-16">
        <StudentSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        
        <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'}`}>
          <div className="w-full px-6 py-6">
            
            {/* Header with Back Button */}
            <div className="mb-6">
              <button
                onClick={() => navigate('/reports')}
                className="flex items-center space-x-2 text-gray-600 hover:text-gray-900 transition-colors"
              >
                <ChevronLeft className="h-5 w-5" />
                <span className="text-sm font-medium">Back to Reports</span>
              </button>
            </div>

            {/* Subject Header */}
            <div className={`${subjectData.bgColor} rounded-xl p-8 text-white mb-6`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-6">
                  <div className="bg-white bg-opacity-20 p-4 rounded-xl">
                    <SubjectIcon className="h-12 w-12" />
                  </div>
                  <div>
                    <h1 className="text-3xl font-bold mb-2">{subjectData.subjectName}</h1>
                    <p className="text-sm opacity-90">Detailed Performance Report</p>
                    <p className="text-xs opacity-75 mt-1">
                      {user?.firstName} {user?.lastName} • {user?.grade?.display_name}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm opacity-90 mb-2">Latest Score</p>
                  <p className="text-6xl font-bold">{subjectData.latestScore}</p>
                  <p className="text-sm opacity-90 mt-2">Growth Metric Score</p>
                </div>
              </div>
            </div>

            {/* Statistics Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="flex items-center justify-between mb-2">
                  <BarChart3 className="h-5 w-5 text-blue-600" />
                  <span className="text-xs text-gray-500">Average</span>
                </div>
                <p className="text-3xl font-bold text-gray-900">{subjectData.averageScore}</p>
                <p className="text-xs text-gray-600 mt-1">Across all assessments</p>
              </div>

              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="flex items-center justify-between mb-2">
                  <TrendingUp className="h-5 w-5 text-green-600" />
                  <span className="text-xs text-gray-500">Highest</span>
                </div>
                <p className="text-3xl font-bold text-gray-900">{subjectData.highestScore}</p>
                <p className="text-xs text-gray-600 mt-1">Best performance</p>
              </div>

              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="flex items-center justify-between mb-2">
                  <Target className="h-5 w-5 text-orange-600" />
                  <span className="text-xs text-gray-500">Lowest</span>
                </div>
                <p className="text-3xl font-bold text-gray-900">{subjectData.lowestScore}</p>
                <p className="text-xs text-gray-600 mt-1">Room for growth</p>
              </div>

              <div className="bg-white rounded-xl border border-gray-200 p-5">
                <div className="flex items-center justify-between mb-2">
                  <CheckCircle className="h-5 w-5 text-purple-600" />
                  <span className="text-xs text-gray-500">Total</span>
                </div>
                <p className="text-3xl font-bold text-gray-900">{subjectData.totalAssessments}</p>
                <p className="text-xs text-gray-600 mt-1">Assessments completed</p>
              </div>
            </div>

            {/* AI Insights Section */}
            <div className="bg-blue-50 rounded-xl border border-blue-200 p-6 mb-6">
              <div className="flex items-start space-x-3">
                <AlertCircle className="h-6 w-6 text-blue-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h3 className="text-lg font-bold text-gray-900 mb-3">AI-Powered Performance Analysis</h3>
                  
                  {aiLoading ? (
                    <div className="flex items-center space-x-2">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                      <span className="text-sm text-gray-600">Analyzing your performance...</span>
                    </div>
                  ) : aiInsights ? (
                    <>
                      <div className="mb-4">
                        <div className="flex items-start space-x-2 mb-1">
                          <TrendingUp className="h-4 w-4 text-green-600 flex-shrink-0 mt-0.5" />
                          <p className="text-sm font-semibold text-gray-700">Performance Strength:</p>
                        </div>
                        <p className="text-sm text-gray-600 ml-6">{aiInsights.strengthAnalysis}</p>
                      </div>
                      
                      <div className="mb-4">
                        <div className="flex items-start space-x-2 mb-1">
                          <Target className="h-4 w-4 text-orange-600 flex-shrink-0 mt-0.5" />
                          <p className="text-sm font-semibold text-gray-700">Focus Areas:</p>
                        </div>
                        <p className="text-sm text-gray-600 ml-6">{aiInsights.focusAreas}</p>
                      </div>
                      
                      <div className="p-4 bg-white rounded-lg border border-blue-200">
                        <div className="flex items-start space-x-2 mb-2">
                          <AlertCircle className="h-4 w-4 text-blue-600 flex-shrink-0 mt-0.5" />
                          <p className="text-sm font-semibold text-gray-700">Personalized Recommendations:</p>
                        </div>
                        <ul className="space-y-2 ml-6">
                          {aiInsights.recommendations.map((rec, idx) => (
                            <li key={idx} className="text-sm text-gray-600 flex items-start space-x-2">
                              <CheckCircle className="h-3.5 w-3.5 text-blue-500 flex-shrink-0 mt-0.5" />
                              <span>{rec}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-gray-600">Complete more assessments to see detailed AI analysis.</p>
                  )}
                </div>
              </div>
            </div>

            {/* Growth Over Time Chart */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
              <h3 className="text-lg font-bold text-gray-900 mb-4">Growth Over Time</h3>
              {growthData.length > 0 ? (
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={growthData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis 
                        dataKey="date" 
                        tick={{ fontSize: 12 }}
                        stroke="#666"
                      />
                      <YAxis 
                        domain={[Math.max(0, subjectData.lowestScore - 20), subjectData.highestScore + 20]}
                        tick={{ fontSize: 12 }}
                        stroke="#666"
                      />
                      <Tooltip 
                        contentStyle={{ 
                          backgroundColor: 'rgba(0, 0, 0, 0.8)', 
                          border: 'none',
                          borderRadius: '8px',
                          color: '#fff'
                        }}
                      />
                      <Legend />
                      <ReferenceLine 
                        y={subjectData.averageScore} 
                        stroke="#eab308" 
                        strokeDasharray="5 5" 
                        label={{ value: 'Average', position: 'right', fill: '#eab308' }}
                      />
                      <Line 
                        type="monotone" 
                        dataKey="score" 
                        stroke="#3b82f6" 
                        strokeWidth={3}
                        dot={{ fill: '#3b82f6', r: 6 }}
                        activeDot={{ r: 8 }}
                        name="Growth Metric Score"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-center text-gray-500 py-8">No growth data available</p>
              )}
            </div>

            {/* Competency Performance */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
              <h3 className="text-lg font-bold text-gray-900 mb-4">Competency Performance</h3>
              {competencyData.length > 0 ? (
                <div className="space-y-3">
                  {competencyData.map((comp, index) => {
                    const score = comp.finalScore || comp.score || 0;
                    return (
                      <div key={index} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                        <div className="flex-1">
                          <div className="flex items-center justify-between mb-2">
                            <h4 className="text-sm font-semibold text-gray-900">{comp.competencyName}</h4>
                            <span className="text-2xl font-bold text-gray-900">{Math.round(score)}%</span>
                          </div>
                          <p className="text-xs text-gray-600 mb-2">{comp.competencyCode}</p>
                          
                          {/* Progress Bar */}
                          <div className="w-full bg-gray-200 rounded-full h-2">
                            <div 
                              className={`h-2 rounded-full ${
                                score >= 70 ? 'bg-green-500' :
                                score >= 60 ? 'bg-blue-500' :
                                score >= 40 ? 'bg-yellow-500' :
                                'bg-red-500'
                              }`}
                              style={{ width: `${Math.min(100, score)}%` }}
                            ></div>
                          </div>
                          
                          {/* Feedback Badge */}
                          <div className="mt-2">
                            {score >= 70 && (
                              <span className="inline-flex items-center space-x-1 text-xs text-green-600 font-medium">
                                <TrendingUp className="h-3 w-3" />
                                <span>Strength</span>
                              </span>
                            )}
                            {score >= 60 && score < 70 && (
                              <span className="inline-flex items-center space-x-1 text-xs text-blue-600 font-medium">
                                <Target className="h-3 w-3" />
                                <span>Developing</span>
                              </span>
                            )}
                            {score < 60 && (
                              <span className="inline-flex items-center space-x-1 text-xs text-orange-600 font-medium">
                                <Target className="h-3 w-3" />
                                <span>Needs Focus</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-center text-gray-500 py-8">No competency data available</p>
              )}
            </div>

            {/* Assessment History */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-4">Assessment History</h3>
              {subjectData.assessments.length > 0 ? (
                <div className="space-y-3">
                  {subjectData.assessments.map((assessment: any, index) => (
                    <div key={index} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                      <div className="flex items-center space-x-4">
                        <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                          (assessment.rit_score || assessment.ritScore || 0) >= subjectData.averageScore
                            ? 'bg-green-100'
                            : 'bg-orange-100'
                        }`}>
                          {(assessment.rit_score || assessment.ritScore || 0) >= subjectData.averageScore ? (
                            <CheckCircle className="h-6 w-6 text-green-600" />
                          ) : (
                            <Target className="h-6 w-6 text-orange-600" />
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-gray-900">
                            {assessment.assignment_name || assessment.assignmentName || `${subjectData.subjectName} Assessment`}
                          </p>
                          <p className="text-xs text-gray-600">
                            {new Date(assessment.date_taken || assessment.dateTaken).toLocaleDateString('en-US', { 
                              month: 'long', 
                              day: 'numeric', 
                              year: 'numeric' 
                            })}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-bold text-gray-900">
                          {assessment.rit_score || assessment.ritScore || 0}
                        </p>
                        <p className="text-xs text-gray-600">Score</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-center text-gray-500 py-8">No assessment history available</p>
              )}
            </div>

          </div>
        </main>
      </div>
    </div>
  );
};

export default SubjectReportPage;
