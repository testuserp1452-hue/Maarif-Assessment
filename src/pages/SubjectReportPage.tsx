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
  CheckCircle,
  BarChart3,
  ChevronDown,
  ChevronUp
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
  const [comparisonData, setComparisonData] = useState<{
    percentile: number;
    gradeAverage: number;
    schoolAverage: number;
    nationalAverage: number;
  }>({
    percentile: 0,
    gradeAverage: 0,
    schoolAverage: 0,
    nationalAverage: 0
  });
  const [expandedCompetencies, setExpandedCompetencies] = useState<Set<string>>(new Set());
  const [isAssessmentHistoryExpanded, setIsAssessmentHistoryExpanded] = useState<boolean>(true);
  const [lexileData, setLexileData] = useState<{
    assessments: Array<{
      id: number;
      assessment_period: string;
      year: number;
      date_taken: string;
      estimated_lexile: number;
      estimated_lexile_low: number | null;
      estimated_lexile_high: number | null;
      rit_score: number;
    }>;
    benchmarkLexile: number;
    gradeLevel: number;
  } | null>(null);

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
      
      // Fetch subject-specific comparison data
      try {
        const comparisonDataFromAPI = await studentAPI.getSubjectComparisonData(id);
        setComparisonData({
          percentile: comparisonDataFromAPI.percentile || 0,
          gradeAverage: comparisonDataFromAPI.gradeAverage || 0,
          schoolAverage: comparisonDataFromAPI.schoolAverage || 0,
          nationalAverage: comparisonDataFromAPI.nationalAverage || 0
        });
      } catch (error) {
        console.error('Failed to load comparison data:', error);
      }
      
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

      // Load Lexile history for English subject
      if (subjectInfo.subjectName === 'English' || subjectInfo.subjectName.toLowerCase().includes('english')) {
        try {
          const lexileHistory = await studentAPI.getLexileHistory(id);
          setLexileData(lexileHistory);
        } catch (error) {
          console.error('Failed to load Lexile history:', error);
        }
      }
      
    } catch (error) {
      console.error('Failed to load subject report:', error);
    } finally {
      setLoading(false);
    }
  };

  // Helper function for band classification
  const getBandFromScore = (score: number): { label: string; color: string; bgColor: string } => {
    if (score >= 300) return { label: 'Advanced', color: '#ab47bc', bgColor: 'rgba(171,71,188,0.15)' };
    if (score >= 250) return { label: 'Proficient', color: '#81c784', bgColor: 'rgba(129,199,132,0.15)' };
    if (score >= 200) return { label: 'Approaching', color: '#4fc3f7', bgColor: 'rgba(79,195,247,0.15)' };
    if (score >= 150) return { label: 'Developing', color: '#ffb74d', bgColor: 'rgba(255,183,77,0.15)' };
    return { label: 'Beginning', color: '#f06292', bgColor: 'rgba(240,98,146,0.15)' };
  };

  const toggleCompetency = (code: string) => {
    const newExpanded = new Set(expandedCompetencies);
    if (newExpanded.has(code)) {
      newExpanded.delete(code);
    } else {
      newExpanded.add(code);
    }
    setExpandedCompetencies(newExpanded);
  };

  const expandAllCompetencies = () => {
    const allCodes = new Set<string>();
    competencyData.forEach(c => {
      if (c.competencyCode) allCodes.add(c.competencyCode);
    });
    setExpandedCompetencies(allCodes);
  };

  const collapseAllCompetencies = () => {
    setExpandedCompetencies(new Set());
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
            <div 
              className="bg-white rounded-xl p-8 mb-6 relative overflow-hidden border border-gray-200 shadow-sm"
            >
              {/* Top border accent - matches subject card color from ReportsPage */}
              <div 
                className="absolute top-0 left-0 right-0 h-1"
                style={{ 
                  background: subjectData.subjectName === 'English' ? '#4fc3f7' : 
                              (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? '#81c784' : 
                              subjectData.subjectName === 'Science' ? '#ffb74d' : '#6b7280'
                }}
              />
              
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-6">
                  <div 
                    className="p-4 rounded-xl border-2 shadow-sm"
                    style={{ 
                      backgroundColor: subjectData.subjectName === 'English' ? 'rgba(79, 195, 247, 0.1)' : 
                                    (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? 'rgba(129, 199, 132, 0.1)' : 
                                    subjectData.subjectName === 'Science' ? 'rgba(255, 183, 77, 0.1)' : 'rgba(107, 114, 128, 0.1)',
                      borderColor: subjectData.subjectName === 'English' ? '#4fc3f7' : 
                                  (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? '#81c784' : 
                                  subjectData.subjectName === 'Science' ? '#ffb74d' : '#6b7280'
                    }}
                  >
                    <SubjectIcon 
                      className="h-12 w-12" 
                      style={{ 
                        color: subjectData.subjectName === 'English' ? '#4fc3f7' : 
                               (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? '#81c784' : 
                               subjectData.subjectName === 'Science' ? '#ffb74d' : '#6b7280'
                      }} 
                    />
                  </div>
                  <div>
                    <h1 
                      className="text-3xl font-bold mb-2"
                      style={{ 
                        color: subjectData.subjectName === 'English' ? '#4fc3f7' : 
                               (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? '#81c784' : 
                               subjectData.subjectName === 'Science' ? '#ffb74d' : '#6b7280'
                      }}
                    >
                      {subjectData.subjectName}
                    </h1>
                    <p className="text-sm text-gray-600">Detailed Performance Report</p>
                    <p className="text-xs text-gray-500 mt-1">
                      {user?.firstName} {user?.lastName} • {user?.grade?.display_name}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm text-gray-600 mb-2">Latest Score</p>
                  <p 
                    className="text-6xl font-bold"
                    style={{ 
                      color: subjectData.subjectName === 'English' ? '#4fc3f7' : 
                             (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? '#81c784' : 
                             subjectData.subjectName === 'Science' ? '#ffb74d' : '#6b7280'
                    }}
                  >
                    {subjectData.latestScore}
                  </p>
                  <p className="text-sm text-gray-600 mt-2">Growth Metric Score</p>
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

            {/* Growth Over Time and How You Compare - Side by Side */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
              {/* Growth Over Time Chart */}
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
                <h3 className="text-xs font-semibold uppercase mb-4 tracking-wider text-gray-600">
                  Growth Over Time — {subjectData.subjectName}
                </h3>
                {growthData.length > 0 ? (
                  <div className="h-80">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={growthData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis 
                          dataKey="date" 
                          tick={{ fontSize: 11, fill: '#6b7280' }}
                          stroke="#d1d5db"
                        />
                        <YAxis 
                          domain={[Math.max(0, subjectData.lowestScore - 20), subjectData.highestScore + 20]}
                          tick={{ fontSize: 11, fill: '#6b7280' }}
                          stroke="#d1d5db"
                        />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: 'rgba(255, 255, 255, 0.98)', 
                            border: '1px solid #e5e7eb',
                            borderRadius: '8px',
                            color: '#111827',
                            fontSize: '12px',
                            padding: '8px 12px'
                          }}
                        />
                        <Legend 
                          wrapperStyle={{ paddingTop: '20px', color: '#6b7280' }}
                          iconType="circle"
                        />
                        <ReferenceLine 
                          y={subjectData.averageScore} 
                          stroke="#eab308" 
                          strokeDasharray="5 5" 
                          label={{ value: 'Average', position: 'right', fill: '#eab308', fontSize: 11 }}
                        />
                        <Line 
                          type="monotone" 
                          dataKey="score" 
                          stroke={subjectData.subjectName === 'English' ? '#4fc3f7' : 
                                  (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? '#81c784' : 
                                  subjectData.subjectName === 'Science' ? '#ffb74d' : '#6b7280'}
                          strokeWidth={3}
                          dot={{ 
                            fill: subjectData.subjectName === 'English' ? '#4fc3f7' : 
                                  (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? '#81c784' : 
                                  subjectData.subjectName === 'Science' ? '#ffb74d' : '#6b7280',
                            r: 5, 
                            stroke: '#ffffff', 
                            strokeWidth: 2 
                          }}
                          activeDot={{ r: 7 }}
                          name="You"
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-center text-gray-500 py-8 text-sm">No growth data available</p>
                )}
              </div>

              {/* How You Compare */}
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 h-full flex flex-col">
                <div 
                  className="text-xs font-bold uppercase mb-4 tracking-wider"
                  style={{ 
                    color: subjectData.subjectName === 'English' ? '#4fc3f7' : 
                           (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? '#81c784' : 
                           subjectData.subjectName === 'Science' ? '#ffb74d' : '#6b7280'
                  }}
                >
                  {subjectData.subjectName}
                </div>
                
                {/* Percentile Rank Section */}
                <div className="mb-6">
                  <div className="text-xs mb-1.5 text-gray-600">Percentile rank</div>
                  {comparisonData.percentile > 0 ? (
                    <>
                      <div className="flex items-baseline gap-2 mb-2">
                        <span className="text-4xl font-serif text-gray-900">
                          {comparisonData.percentile}th
                        </span>
                        <span className="text-sm text-gray-600">percentile</span>
                      </div>
                      <div className="relative h-2 rounded-full mb-1 bg-gray-200">
                        <div 
                          className="absolute h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(100, comparisonData.percentile)}%`,
                            background: `linear-gradient(to right, #d1d5db, ${
                              subjectData.subjectName === 'English' ? '#4fc3f7' : 
                              (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? '#81c784' : 
                              subjectData.subjectName === 'Science' ? '#ffb74d' : '#6b7280'
                            })`
                          }}
                        />
                        <div
                          className="absolute -top-1 w-4 h-4 rounded-full border-2 shadow-sm"
                          style={{
                            left: `${Math.min(100, comparisonData.percentile)}%`,
                            background: subjectData.subjectName === 'English' ? '#4fc3f7' : 
                                        (subjectData.subjectName === 'Mathematics' || subjectData.subjectName === 'Maths') ? '#81c784' : 
                                        subjectData.subjectName === 'Science' ? '#ffb74d' : '#6b7280',
                            borderColor: '#ffffff',
                            transform: 'translateX(-50%)'
                          }}
                        />
                      </div>
                      <div className="flex justify-between text-xs text-gray-500">
                        <span>0th</span>
                        <span>50th</span>
                        <span>100th</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-baseline gap-2 mb-2">
                        <span className="text-4xl font-serif text-gray-900">oth</span>
                        <span className="text-sm text-gray-600">percentile</span>
                      </div>
                      <div className="text-xs text-gray-500 mt-2">Percentile data not available</div>
                    </>
                  )}
                </div>
                
                {/* Comparative Graph Section - Horizontal Bars */}
                <div className="flex-1 min-h-0">
                  <div className="text-xs mb-3 text-gray-600 font-semibold">Score Comparison</div>
                  <div className="space-y-3">
                    {subjectData.latestScore > 0 ? (
                      <>
                        {/* Your Score */}
                        <div className="flex items-center gap-3">
                          <div className="w-24 text-xs text-gray-600 flex-shrink-0">Your score</div>
                          <div className="flex-1 relative">
                            <div className="h-6 rounded overflow-hidden bg-gray-200">
                              <div 
                                className="h-full rounded transition-all duration-500"
                                style={{ 
                                  width: `${Math.min(100, (subjectData.latestScore / 350) * 100)}%`,
                                  backgroundColor: '#4fc3f7'
                                }}
                              />
                            </div>
                          </div>
                          <div className="w-12 text-right font-mono text-xs font-semibold text-gray-900">{subjectData.latestScore}</div>
                        </div>

                        {/* Grade Avg */}
                        {comparisonData.gradeAverage > 0 && (
                          <div className="flex items-center gap-3">
                            <div className="w-24 text-xs text-gray-600 flex-shrink-0">Grade avg</div>
                            <div className="flex-1 relative">
                              <div className="h-6 rounded overflow-hidden bg-gray-200">
                                <div 
                                  className="h-full rounded transition-all duration-500"
                                  style={{ 
                                    width: `${Math.min(100, (comparisonData.gradeAverage / 350) * 100)}%`,
                                    backgroundColor: '#9ca3af'
                                  }}
                                />
                              </div>
                            </div>
                            <div className="w-12 text-right font-mono text-xs font-semibold text-gray-900">{comparisonData.gradeAverage}</div>
                          </div>
                        )}

                        {/* School Avg */}
                        {comparisonData.schoolAverage > 0 && (
                          <div className="flex items-center gap-3">
                            <div className="w-24 text-xs text-gray-600 flex-shrink-0">School avg</div>
                            <div className="flex-1 relative">
                              <div className="h-6 rounded overflow-hidden bg-gray-200">
                                <div 
                                  className="h-full rounded transition-all duration-500"
                                  style={{ 
                                    width: `${Math.min(100, (comparisonData.schoolAverage / 350) * 100)}%`,
                                    backgroundColor: '#6b7280'
                                  }}
                                />
                              </div>
                            </div>
                            <div className="w-12 text-right font-mono text-xs font-semibold text-gray-900">{comparisonData.schoolAverage}</div>
                          </div>
                        )}

                        {/* National Avg */}
                        {comparisonData.nationalAverage > 0 && (
                          <div className="flex items-center gap-3">
                            <div className="w-24 text-xs text-gray-600 flex-shrink-0">National avg</div>
                            <div className="flex-1 relative">
                              <div className="h-6 rounded overflow-hidden bg-gray-200">
                                <div 
                                  className="h-full rounded transition-all duration-500"
                                  style={{ 
                                    width: `${Math.min(100, (comparisonData.nationalAverage / 350) * 100)}%`,
                                    backgroundColor: '#4b5563'
                                  }}
                                />
                              </div>
                            </div>
                            <div className="w-12 text-right font-mono text-xs font-semibold text-gray-900">{comparisonData.nationalAverage}</div>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="flex items-center justify-center h-full text-sm text-gray-500 py-8">
                        No score data available
                      </div>
                    )}
                  </div>
                </div>
                
                {(() => {
                  const band = getBandFromScore(subjectData.latestScore);
                  return band.label === 'Proficient' && (
                    <div className="mt-4 p-2 rounded text-xs flex items-center gap-1 bg-green-50 text-green-700">
                      ✓ Your score is in the <strong>Proficient</strong> range for your grade
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Lexile Reading Level - Only for English */}
            {subjectData.subjectName === 'English' && lexileData && lexileData.assessments.length > 0 && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
                <h3 className="text-xs font-semibold uppercase mb-4 tracking-wider text-gray-600">
                  Lexile Reading Level
                </h3>
                
                {(() => {
                  const latestLexile = lexileData.assessments[lexileData.assessments.length - 1];
                  const previousLexile = lexileData.assessments.length > 1 
                    ? lexileData.assessments[lexileData.assessments.length - 2] 
                    : null;
                  const currentLexile = Math.round(latestLexile.estimated_lexile);
                  const lexileLow = latestLexile.estimated_lexile_low ? Math.round(latestLexile.estimated_lexile_low) : null;
                  const lexileHigh = latestLexile.estimated_lexile_high ? Math.round(latestLexile.estimated_lexile_high) : null;
                  const growth = previousLexile ? currentLexile - Math.round(previousLexile.estimated_lexile) : 0;
                  const isAtBenchmark = currentLexile >= lexileData.benchmarkLexile;

                  // Prepare graph data - include ALL assessments, sorted chronologically
                  const graphData = lexileData.assessments
                    .filter((assessment) => {
                      // Filter out invalid data
                      return assessment.estimated_lexile != null && 
                             assessment.estimated_lexile > 0 && 
                             assessment.date_taken != null;
                    })
                    .map((assessment) => {
                      const date = new Date(assessment.date_taken);
                      const period = assessment.assessment_period === 'BOY' ? 'BOY' : 'EOY';
                      const year = assessment.year % 100; // Last 2 digits
                      return {
                        period: `${period}'${year}`,
                        lexile: Math.round(assessment.estimated_lexile),
                        date: date.getTime(),
                        dateLabel: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                        fullDate: date
                      };
                    })
                    .sort((a, b) => a.date - b.date); // Sort chronologically
                  
                  console.log('Lexile graph data - all assessments:', {
                    totalAssessments: lexileData.assessments.length,
                    validAssessments: graphData.length,
                    dataPoints: graphData.map(d => ({ period: d.period, lexile: d.lexile, date: d.dateLabel }))
                  });

                  return (
                    <>
                      {/* Current Score */}
                      <div className="mb-4">
                        <div className="text-4xl font-bold mb-1" style={{ color: '#4fc3f7' }}>
                          {currentLexile}L
                        </div>
                        {lexileLow && lexileHigh && (
                          <div className="text-sm text-gray-600">
                            Range: {lexileLow}L – {lexileHigh}L
                          </div>
                        )}
                      </div>

                      {/* Growth and Benchmark Indicators */}
                      <div className="flex items-center gap-6 mb-6">
                        {growth !== 0 && (
                          <div className="flex items-center gap-2">
                            {growth > 0 ? (
                              <TrendingUp className="h-4 w-4 text-green-600" />
                            ) : (
                              <TrendingUp className="h-4 w-4 text-red-600 rotate-180" />
                            )}
                            <span className={`text-sm font-medium ${growth > 0 ? 'text-green-600' : 'text-red-600'}`}>
                              {growth > 0 ? '+' : ''}{growth}L since last test
                            </span>
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          {isAtBenchmark ? (
                            <CheckCircle className="h-4 w-4 text-green-600" />
                          ) : (
                            <Target className="h-4 w-4 text-orange-600" />
                          )}
                          <span className={`text-sm font-medium ${isAtBenchmark ? 'text-green-600' : 'text-orange-600'}`}>
                            {isAtBenchmark ? 'At' : 'Below'} benchmark for Grade {lexileData.gradeLevel}
                          </span>
                        </div>
                      </div>

                      {/* Growth Over Time Graph - All Assessments */}
                      {graphData.length > 0 ? (
                        <div className="h-64 mb-4">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart 
                              data={graphData}
                              margin={{ top: 10, right: 20, left: 0, bottom: 20 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                              <XAxis 
                                dataKey="period" 
                                tick={{ fontSize: 11, fill: '#6b7280' }}
                                stroke="#d1d5db"
                                angle={-15}
                                textAnchor="end"
                                height={60}
                              />
                              <YAxis 
                                domain={[
                                  Math.max(0, Math.min(...graphData.map(d => d.lexile)) - 50), 
                                  Math.max(...graphData.map(d => d.lexile)) + 50
                                ]}
                                tick={{ fontSize: 11, fill: '#6b7280' }}
                                stroke="#d1d5db"
                                label={{ value: 'Lexile', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280', fontSize: 11 } }}
                              />
                              <Tooltip 
                                contentStyle={{ 
                                  backgroundColor: 'rgba(255, 255, 255, 0.98)', 
                                  border: '1px solid #e5e7eb',
                                  borderRadius: '8px',
                                  color: '#111827',
                                  fontSize: '12px',
                                  padding: '8px 12px'
                                }}
                                formatter={(value: any, _name: any, props: any) => [
                                  `${value}L`,
                                  props.payload.dateLabel ? `Date: ${props.payload.dateLabel}` : 'Lexile'
                                ]}
                                labelFormatter={(label) => `Period: ${label}`}
                              />
                              <Line 
                                type="monotone" 
                                dataKey="lexile" 
                                stroke="#4fc3f7" 
                                strokeWidth={3}
                                dot={{ fill: '#4fc3f7', r: 6, stroke: '#ffffff', strokeWidth: 2 }}
                                activeDot={{ r: 8 }}
                                name="Lexile"
                                connectNulls={false}
                              />
                              <ReferenceLine 
                                y={lexileData.benchmarkLexile} 
                                stroke="#eab308" 
                                strokeDasharray="5 5" 
                                strokeWidth={2}
                                label={{ value: 'Benchmark', position: 'right', fill: '#eab308', fontSize: 11 }}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      ) : (
                        <div className="text-center text-gray-500 py-8 text-sm">
                          No Lexile assessment data available to display
                        </div>
                      )}

                      {/* Alignment Note */}
                      <div className="text-xs text-gray-600 flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
                        Aligned with CCSS ELA and Lexile reading measures
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* Competency Breakdown */}
            {competencyData.length > 0 && (
              <div className="rounded-xl p-6 mb-6 bg-white border border-gray-200 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <div className="text-xs font-semibold uppercase mb-1 tracking-wider text-gray-600">
                      Competency Breakdown — {subjectData.subjectName}
                      {subjectData.subjectName === 'English' ? ' (CCSS ELA)' : 
                       subjectData.subjectName === 'Mathematics' ? ' (CCSS Math)' :
                       subjectData.subjectName === 'Science' ? ' (NGSS)' : ''}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-gray-600">
                      <div className="w-1.5 h-1.5 rounded-full" style={{ background: '#4fc3f7' }}></div>
                      {subjectData.subjectName === 'English' ? 'CCSS ELA/Literacy' :
                       subjectData.subjectName === 'Mathematics' ? 'CCSS Math' :
                       subjectData.subjectName === 'Science' ? 'NGSS' : 'Standards'} · 
                      {subjectData.assessments.length > 0 && (() => {
                        const latest = subjectData.assessments[0];
                        return latest ? ` ${latest.assessment_period || latest.assessmentPeriod || 'Assessment'} ${new Date(latest.date_taken || latest.dateTaken).getFullYear()}` : '2024-25';
                      })()} · Grade {user?.grade?.display_name || '5'}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={expandAllCompetencies}
                      className="px-2.5 py-1.5 rounded text-xs bg-gray-100 border border-gray-300 text-gray-700 hover:bg-gray-200"
                    >
                      Expand all
                    </button>
                    <button
                      onClick={collapseAllCompetencies}
                      className="px-2.5 py-1.5 rounded text-xs bg-gray-100 border border-gray-300 text-gray-700 hover:bg-gray-200"
                    >
                      Collapse
                    </button>
                  </div>
                </div>
                
                <div className="space-y-1">
                  {competencyData.map((comp, index) => {
                    const score = comp.finalScore || comp.score || 0;
                    const band = getBandFromScore(score * 3.5);
                    const isExpanded = expandedCompetencies.has(comp.competencyCode);
                    
                    // Determine suggested action based on score
                    const suggestedAction = score >= 90 ? 'Enrichment' : 
                                           score >= 70 ? 'Maintain' : 
                                           score >= 50 ? 'Reinforce with practice' : 
                                           'Priority for instruction';
                    
                    return (
                      <div
                        key={index}
                        className={`rounded-lg p-2.5 transition-colors ${index === 0 ? 'bg-gray-50 border border-gray-200' : 'hover:bg-gray-50'}`}
                      >
                        <div className="flex items-center gap-2">
                          {comp.competencyCode && (
                            <button
                              onClick={() => comp.competencyCode && toggleCompetency(comp.competencyCode)}
                              className="w-4.5 h-4.5 rounded flex items-center justify-center text-xs bg-gray-100 border border-gray-300 text-gray-600 hover:bg-gray-200"
                            >
                              {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            </button>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-mono mb-0.5 text-blue-500 font-semibold">
                              {comp.competencyCode}
                            </div>
                            <div className="text-sm font-medium truncate text-gray-900">
                              {comp.competencyName}
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <div className="w-20">
                              <div className="h-1.5 rounded overflow-hidden bg-gray-200">
                                <div
                                  className="h-full rounded"
                                  style={{ 
                                    width: `${Math.min(100, score)}%`,
                                    background: band.color
                                  }}
                                />
                              </div>
                            </div>
                            <div className="w-9 text-right font-mono text-xs font-semibold" style={{ color: band.color }}>
                              {Math.round(score)}%
                            </div>
                            <span 
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold"
                              style={{ background: band.bgColor, color: band.color }}
                            >
                              {band.label}
                            </span>
                            <span className="text-xs text-gray-500 ml-2">
                              {suggestedAction}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* AI Insights Section */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mb-6">
              <h3 className="text-base font-bold text-gray-900 mb-6 pb-3 border-b border-gray-200">
                Performance Analysis
              </h3>
              
              {aiLoading ? (
                <div className="flex items-center gap-3 py-8">
                  <div className="animate-spin rounded-full h-5 w-5 border-2 border-gray-400 border-t-transparent"></div>
                  <span className="text-sm text-gray-600 font-medium">Analyzing your performance...</span>
                </div>
              ) : aiInsights ? (
                <div className="space-y-6">
                  {/* Performance Strength */}
                  <div className="border-l-4 border-green-500 pl-5 py-2">
                    <h4 className="text-sm font-bold text-gray-900 mb-2 uppercase tracking-wide">
                      Performance Strength
                    </h4>
                    <p className="text-sm leading-relaxed text-gray-700">
                      {aiInsights.strengthAnalysis}
                    </p>
                  </div>
                  
                  {/* Focus Areas */}
                  <div className="border-l-4 border-orange-500 pl-5 py-2">
                    <h4 className="text-sm font-bold text-gray-900 mb-2 uppercase tracking-wide">
                      Focus Areas
                    </h4>
                    <p className="text-sm leading-relaxed text-gray-700">
                      {aiInsights.focusAreas}
                    </p>
                  </div>
                  
                  {/* Personalized Recommendations */}
                  <div className="border-l-4 border-blue-500 pl-5 py-2">
                    <h4 className="text-sm font-bold text-gray-900 mb-3 uppercase tracking-wide">
                      Personalized Recommendations
                    </h4>
                    <ul className="space-y-2.5">
                      {aiInsights.recommendations.map((rec, idx) => (
                        <li key={idx} className="flex items-start gap-3">
                          <span className="flex-shrink-0 mt-1.5 text-blue-600 font-bold">•</span>
                          <p className="text-sm leading-relaxed text-gray-700 flex-1">{rec}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                  <p className="text-sm text-gray-600 text-center py-2">
                    Complete more assessments to see detailed AI analysis.
                  </p>
                </div>
              )}
            </div>

            {/* Assessment History */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
              <button
                onClick={() => setIsAssessmentHistoryExpanded(!isAssessmentHistoryExpanded)}
                className="w-full flex items-center justify-between mb-4 hover:opacity-80 transition-opacity"
              >
                <h3 className="text-lg font-bold text-gray-900">Assessment History</h3>
                {isAssessmentHistoryExpanded ? (
                  <ChevronUp className="h-5 w-5 text-gray-600" />
                ) : (
                  <ChevronDown className="h-5 w-5 text-gray-600" />
                )}
              </button>
              
              {isAssessmentHistoryExpanded && (
                <>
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
                </>
              )}
            </div>

          </div>
        </main>
      </div>
    </div>
  );
};

export default SubjectReportPage;
