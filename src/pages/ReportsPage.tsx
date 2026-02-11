import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import Navigation from '../components/Navigation';
import StudentSidebar from '../components/StudentSidebar';
import { studentAPI } from '../services/api';
import { 
  ChevronLeft, 
  ChevronRight,
  Calculator,
  BookOpen,
  Globe,
  Beaker,
  TrendingUp,
  Target,
  AlertCircle,
  Info,
  Users,
  Shield,
  Clock
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';

interface SubjectScore {
  subjectId: number;
  subjectName: string;
  score: number;
  icon: any;
  color: string;
  bgColor: string;
}

interface CompetencyData {
  competencyCode: string;
  competencyName: string;
  score: number;
  finalScore: number;
  feedbackType: string;
  category: string;
}

interface GrowthGoal {
  period: string;
  targetScore: number;
  actualScore: number;
  status: 'MET' | 'NOT MET' | 'IN PROGRESS';
}

interface ComparisonData {
  percentile: number;
  stateAchievement: string;
  collegeReadiness: number;
  gradeAverage: number;
  schoolAverage: number;
  nationalAverage: number;
  currentScore?: number;
}

const ReportsPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [currentStudentIndex, setCurrentStudentIndex] = useState(0);
  const [selectedTerm, setSelectedTerm] = useState('');
  const [availableTerms, setAvailableTerms] = useState<string[]>([]);
  
  // Data states
  const [subjectScores, setSubjectScores] = useState<SubjectScore[]>([]);
  const [competencies, setCompetencies] = useState<CompetencyData[]>([]);
  const [growthGoals, setGrowthGoals] = useState<GrowthGoal[]>([]);
  const [growthOverTime, setGrowthOverTime] = useState<any[]>([]);
  const [comparisonData, setComparisonData] = useState<ComparisonData>({
    percentile: 0,
    stateAchievement: 'N/A',
    collegeReadiness: 0,
    gradeAverage: 0,
    schoolAverage: 0,
    nationalAverage: 0
  });
  const [allAssessments, setAllAssessments] = useState<any[]>([]);
  const [aiInsights, setAiInsights] = useState<{
    strengthAnalysis: string;
    focusAreas: string;
    growthTrend: string;
    recommendations: string[];
  } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    loadAvailableTerms();
  }, []);

  useEffect(() => {
    if (selectedTerm) {
      loadReportData();
    }
  }, [selectedTerm]);

  const loadAvailableTerms = async () => {
    try {
      const terms = await studentAPI.getAvailableTerms();
      setAvailableTerms(terms);
      if (terms.length > 0) {
        setSelectedTerm(terms[0]); // Set the most recent term as default
      }
    } catch (error) {
      console.error('Failed to load available terms:', error);
    }
  };

  const loadReportData = async () => {
    try {
      setLoading(true);
      
      // Fetch dashboard data with term filter
      const data = await studentAPI.getDashboardData(selectedTerm);
      
      // Fetch real comparison data from backend
      const comparisonDataFromAPI = await studentAPI.getComparisonData();
      setComparisonData(comparisonDataFromAPI);
      
      // Collect all assessments for calculations
      const allAssessmentsData: any[] = [];
      
      // Process subject scores - Get the MOST RECENT assessment for each subject
      const scores: SubjectScore[] = [];
      const subjectIcons: any = {
        'Mathematics': { icon: Calculator, color: 'text-blue-600', bgColor: 'bg-blue-500' },
        'Reading': { icon: BookOpen, color: 'text-green-600', bgColor: 'bg-green-500' },
        'Language Usage': { icon: Globe, color: 'text-red-600', bgColor: 'bg-red-500' },
        'Science': { icon: Beaker, color: 'text-yellow-600', bgColor: 'bg-yellow-500' },
        'English': { icon: BookOpen, color: 'text-gray-600', bgColor: 'bg-gray-500' }
      };
      
      data.forEach((subject: any) => {
        if (subject.assessments && subject.assessments.length > 0) {
          // Sort assessments by date to get the most recent one
          const sortedAssessments = [...subject.assessments].sort((a, b) => 
            new Date(b.dateTaken).getTime() - new Date(a.dateTaken).getTime()
          );
          
          // Add all assessments to the collection
          subject.assessments.forEach((assessment: any) => {
            allAssessmentsData.push({
              ...assessment,
              subjectName: subject.subjectName,
              subjectId: subject.subjectId
            });
          });
          
          // Get the MOST RECENT assessment (first after sorting by date descending)
          const latestAssessment = sortedAssessments[0];
          const score = latestAssessment.ritScore || latestAssessment.rit_score || 0;
          const iconData = subjectIcons[subject.subjectName] || { icon: BookOpen, color: 'text-gray-600', bgColor: 'bg-gray-500' };
          
          scores.push({
            subjectId: subject.subjectId,
            subjectName: subject.subjectName,
            score: score,
            icon: iconData.icon,
            color: iconData.color,
            bgColor: iconData.bgColor
          });
        }
      });
      
      setSubjectScores(scores);
      setAllAssessments(allAssessmentsData);
      
      // Comparison data is already fetched from API at the beginning
      // No need to recalculate here
      
      // Load competencies from the MOST RECENT assessment
      const allCompetencies: CompetencyData[] = [];
      
      // Get the most recent assessment ID across all subjects
      if (allAssessmentsData.length > 0) {
        const sortedByDate = [...allAssessmentsData].sort((a, b) => 
          new Date(b.dateTaken).getTime() - new Date(a.dateTaken).getTime()
        );
        const mostRecentAssessment = sortedByDate[0];
        
        try {
          const competencyData = await studentAPI.getCompetencyScores(mostRecentAssessment.id);
          allCompetencies.push(...competencyData);
        } catch (error) {
          console.error('Failed to load competencies for latest assessment:', mostRecentAssessment.id, error);
        }
      }
      
      // Sort competencies by score (lowest first for focus areas)
      const sortedCompetencies = allCompetencies.sort((a, b) => {
        const scoreA = a.finalScore || a.score || 0;
        const scoreB = b.finalScore || b.score || 0;
        return scoreA - scoreB;
      });
      
      setCompetencies(sortedCompetencies);
      
      // Generate growth goals based on actual data
      if (allAssessmentsData.length >= 2) {
        const sortedByDate = [...allAssessmentsData].sort((a, b) => 
          new Date(a.dateTaken || a.date_taken).getTime() - new Date(b.dateTaken || b.date_taken).getTime()
        );
        
        const goals: GrowthGoal[] = [];
        
        // Create goals from consecutive assessments
        for (let i = 1; i < sortedByDate.length; i++) {
          const prevAssessment = sortedByDate[i - 1];
          const currentAssessment = sortedByDate[i];
          
          const prevScore = prevAssessment.ritScore || prevAssessment.rit_score || 0;
          const currentScore = currentAssessment.ritScore || currentAssessment.rit_score || 0;
          
          // Calculate expected growth (typically 5-10 points per assessment period)
          const expectedGrowth = 8; // Standard expected growth
          const targetScore = prevScore + expectedGrowth;
          
          // Get period and year from current assessment
          const period = currentAssessment.assessmentPeriod || currentAssessment.assessment_period || 'Assessment';
          const year = new Date(currentAssessment.dateTaken || currentAssessment.date_taken).getFullYear();
          const subjectName = currentAssessment.subjectName || 'Subject';
          
          // Format the goal period name
          const goalPeriod = `${subjectName} ${period} ${year}`;
          
          goals.push({
            period: goalPeriod,
            targetScore: targetScore,
            actualScore: currentScore,
            status: currentScore >= targetScore ? 'MET' : 'NOT MET'
          });
        }
        
        // Keep only the most recent 2 goals
        setGrowthGoals(goals.reverse().slice(0, 2));
      } else if (allAssessmentsData.length === 1) {
        // If only one assessment, create a future goal
        const assessment = allAssessmentsData[0];
        const currentScore = assessment.ritScore || assessment.rit_score || 0;
        const period = assessment.assessmentPeriod || assessment.assessment_period || 'Next Assessment';
        const year = new Date(assessment.dateTaken || assessment.date_taken).getFullYear();
        const subjectName = assessment.subjectName || 'Subject';
        
        setGrowthGoals([
          {
            period: `${subjectName} ${period} ${year + 1}`,
            targetScore: currentScore + 10,
            actualScore: currentScore,
            status: 'IN PROGRESS'
          }
        ]);
      } else {
        // No assessments yet
        setGrowthGoals([]);
      }
      
      // Generate growth over time data from all assessments - group by subject
      const growthDataBySubject: { [key: string]: any[] } = {};
      
      allAssessmentsData.forEach((assessment: any) => {
        const subjectName = assessment.subjectName;
        const date = new Date(assessment.dateTaken || assessment.date_taken);
        const score = assessment.ritScore || assessment.rit_score || 0;
        
        if (!growthDataBySubject[subjectName]) {
          growthDataBySubject[subjectName] = [];
        }
        
        growthDataBySubject[subjectName].push({
          date: date,
          dateStr: date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
          score: score,
          subject: subjectName,
          period: assessment.assessmentPeriod || assessment.assessment_period || 'Unknown'
        });
      });
      
      // Sort each subject's data by date
      Object.keys(growthDataBySubject).forEach(subject => {
        growthDataBySubject[subject].sort((a, b) => a.date.getTime() - b.date.getTime());
      });
      
      // Create a unified timeline with all dates
      const allDates = new Set<string>();
      Object.values(growthDataBySubject).forEach(subjectData => {
        subjectData.forEach(item => allDates.add(item.dateStr));
      });
      
      // Convert to sorted array
      const sortedDates = Array.from(allDates).sort((a, b) => {
        return new Date(a).getTime() - new Date(b).getTime();
      });
      
      // Create unified data structure for the chart
      const unifiedGrowthData = sortedDates.map(dateStr => {
        const dataPoint: any = { date: dateStr };
        
        // Add score for each subject at this date (or null if no assessment)
        Object.keys(growthDataBySubject).forEach(subject => {
          const subjectAssessment = growthDataBySubject[subject].find(item => item.dateStr === dateStr);
          dataPoint[subject] = subjectAssessment ? subjectAssessment.score : null;
        });
        
        return dataPoint;
      });
      
      setGrowthOverTime(unifiedGrowthData);
      
      // Generate AI-powered insights after all data is loaded
      if (scores.length > 0 && allAssessmentsData.length > 0) {
        generateAIInsights(scores, allAssessmentsData, sortedCompetencies);
      }
      
    } catch (error) {
      console.error('Failed to load report data:', error);
    } finally {
      setLoading(false);
    }
  };

  const generateAIInsights = async (scores: SubjectScore[], assessments: any[], competencies: CompetencyData[]) => {
    setAiLoading(true);
    try {
      // Prepare data for AI analysis
      const avgScore = Math.round(scores.reduce((sum, s) => sum + s.score, 0) / scores.length);
      const highestScore = Math.max(...scores.map(s => s.score));
      const lowestScore = Math.min(...scores.map(s => s.score));
      
      // Calculate growth trend
      const sortedByDate = [...assessments].sort((a, b) => 
        new Date(a.dateTaken).getTime() - new Date(b.dateTaken).getTime()
      );
      const firstScore = sortedByDate[0]?.ritScore || sortedByDate[0]?.rit_score || 0;
      const lastScore = sortedByDate[sortedByDate.length - 1]?.ritScore || sortedByDate[sortedByDate.length - 1]?.rit_score || 0;
      const growth = lastScore - firstScore;
      
      // Identify weak competencies
      const weakCompetencies = competencies
        .filter(c => (c.finalScore || c.score || 0) < 60)
        .slice(0, 3)
        .map(c => c.competencyName);
      
      // Identify strong competencies
      const strongCompetencies = competencies
        .filter(c => (c.finalScore || c.score || 0) >= 70)
        .slice(0, 3)
        .map(c => c.competencyName);
      
      // Generate AI insights using a structured prompt
      const prompt = {
        studentName: user?.firstName || 'Student',
        subjectScores: scores.map(s => ({ subject: s.subjectName, score: s.score })),
        avgScore,
        highestScore,
        lowestScore,
        totalAssessments: assessments.length,
        growth,
        weakCompetencies,
        strongCompetencies,
        percentile: comparisonData.percentile
      };
      
      // Call AI service (you'll need to create this endpoint)
      const response = await fetch('/api/student/generate-report-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(prompt)
      });
      
      if (response.ok) {
        const insights = await response.json();
        setAiInsights(insights);
      } else {
        // Fallback to rule-based insights
        const sortedByDate = [...assessments].sort((a, b) => 
          new Date(a.dateTaken).getTime() - new Date(b.dateTaken).getTime()
        );
        const growth = sortedByDate.length >= 2 
          ? (sortedByDate[sortedByDate.length - 1]?.ritScore || sortedByDate[sortedByDate.length - 1]?.rit_score || 0) - (sortedByDate[0]?.ritScore || sortedByDate[0]?.rit_score || 0)
          : 0;
        generateFallbackInsights(scores, assessments, competencies, growth);
      }
    } catch (error) {
      console.error('Failed to generate AI insights:', error);
      // Fallback to rule-based insights
      const sortedByDate = [...assessments].sort((a, b) => 
        new Date(a.dateTaken).getTime() - new Date(b.dateTaken).getTime()
      );
      const growth = sortedByDate.length >= 2 
        ? (sortedByDate[sortedByDate.length - 1]?.ritScore || sortedByDate[sortedByDate.length - 1]?.rit_score || 0) - (sortedByDate[0]?.ritScore || sortedByDate[0]?.rit_score || 0)
        : 0;
      generateFallbackInsights(scores, assessments, competencies, growth);
    } finally {
      setAiLoading(false);
    }
  };
  
  const generateFallbackInsights = (scores: SubjectScore[], assessments: any[], competencies: CompetencyData[], growth: number) => {
    const primarySubject = scores[0];
    const avgScore = Math.round(scores.reduce((sum, s) => sum + s.score, 0) / scores.length);
    
    // Strength analysis
    let strengthAnalysis = '';
    if (primarySubject.score >= 260) {
      strengthAnalysis = `Excellent performance in ${primarySubject.subjectName} with a score of ${primarySubject.score}. You're performing at an advanced level, demonstrating strong mastery of core concepts.`;
    } else if (primarySubject.score >= 240) {
      strengthAnalysis = `Strong performance in ${primarySubject.subjectName} with a score of ${primarySubject.score}. You have a solid understanding of the material and are on track for continued success.`;
    } else if (primarySubject.score >= 220) {
      strengthAnalysis = `Good foundation in ${primarySubject.subjectName} with a score of ${primarySubject.score}. With focused practice, you can reach proficiency level.`;
    } else {
      strengthAnalysis = `You're building your skills in ${primarySubject.subjectName}. Your score of ${primarySubject.score} shows you're making progress. Keep practicing to strengthen your understanding.`;
    }
    
    // Focus areas
    const weakCompetencies = competencies.filter(c => (c.finalScore || c.score || 0) < 60).slice(0, 2);
    let focusAreas = '';
    if (weakCompetencies.length > 0) {
      focusAreas = `Focus on improving: ${weakCompetencies.map(c => c.competencyName).join(', ')}. These areas need additional practice and review.`;
    } else {
      focusAreas = 'Continue practicing across all competency areas to maintain and improve your strong performance.';
    }
    
    // Growth trend
    let growthTrend = '';
    if (growth > 10) {
      growthTrend = `Excellent growth! You've improved by ${growth} points since your first assessment. Your consistent effort is paying off.`;
    } else if (growth > 0) {
      growthTrend = `Positive growth of ${growth} points. You're making steady progress. Keep up the good work!`;
    } else if (growth === 0) {
      growthTrend = `Your scores are stable. Challenge yourself with more difficult material to continue growing.`;
    } else {
      growthTrend = `Focus on consistent practice to improve your scores. Review areas where you struggled and seek help when needed.`;
    }
    
    // Recommendations
    const recommendations = [
      `Complete ${assessments.length < 5 ? 'more' : 'regular'} assessments to track your progress and identify areas for improvement.`,
      avgScore >= 240 
        ? 'Challenge yourself with advanced problems to maintain your high performance level.'
        : 'Practice regularly with questions at your current level before moving to harder material.',
      weakCompetencies.length > 0
        ? `Dedicate extra study time to ${weakCompetencies[0].competencyName} to strengthen this area.`
        : 'Maintain your strong performance by reviewing all competency areas regularly.',
      'Use the feedback from each assessment to guide your study plan and focus on areas needing improvement.'
    ];
    
    setAiInsights({
      strengthAnalysis,
      focusAreas,
      growthTrend,
      recommendations
    });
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

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      
      <div className="flex pt-16">
        <StudentSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />
        
        <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'}`}>
          <div className="w-full px-6 py-6">
            
            {/* Header Section */}
            <div className="bg-gradient-to-r from-gray-600 to-gray-700 rounded-t-xl p-4 text-white">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-4">
                  <span className="text-sm font-medium">Term:</span>
                  <select 
                    value={selectedTerm}
                    onChange={(e) => setSelectedTerm(e.target.value)}
                    className="bg-gray-700 text-white px-4 py-2 rounded border border-gray-600 text-sm"
                  >
                    {availableTerms.map((term) => (
                      <option key={term} value={term}>{term}</option>
                    ))}
                  </select>
                </div>
                
                <div className="flex items-center space-x-2">
                  <button className="p-2 hover:bg-gray-600 rounded">
                    <Users className="h-5 w-5" />
                  </button>
                </div>
              </div>
              
              {/* Student Navigation */}
              <div className="flex items-center justify-between">
                <button 
                  onClick={() => setCurrentStudentIndex(Math.max(0, currentStudentIndex - 1))}
                  className="p-2 hover:bg-gray-600 rounded"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                
                <div className="flex-1 text-center">
                  <h1 className="text-2xl font-bold">
                    {user?.firstName && user?.lastName 
                      ? `${user.firstName} ${user.lastName}`
                      : user?.username || 'Student'}
                  </h1>
                  <p className="text-sm text-gray-300">
                    TR Grade: {user?.grade?.display_name || 'N/A'} • ID: {user?.id || 'N/A'}
                  </p>
                </div>
                
                <button 
                  onClick={() => setCurrentStudentIndex(currentStudentIndex + 1)}
                  className="p-2 hover:bg-gray-600 rounded"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </div>
            </div>

            {/* Subject Scores Section */}
            <div className="bg-white border-x border-gray-200 p-6">
              {subjectScores.length > 0 ? (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    {/* Primary Subject - Larger Card (English/First Subject) */}
                    {subjectScores[0] && (() => {
                      const primarySubject = subjectScores[0];
                      const PrimaryIcon = primarySubject.icon;
                      return (
                        <div 
                          onClick={() => navigate(`/reports/subject/${primarySubject.subjectId}`)}
                          className={`${primarySubject.bgColor} rounded-xl p-6 text-white col-span-1 md:col-span-1 cursor-pointer hover:opacity-90 transition-opacity`}
                        >
                          <div className="flex items-start justify-between mb-4">
                            <div className="bg-white bg-opacity-20 p-3 rounded-lg">
                              <PrimaryIcon className="h-8 w-8" />
                            </div>
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold uppercase mb-2">{primarySubject.subjectName}</h3>
                            <p className="text-xs opacity-90 mb-4">Latest Assessment Score</p>
                            <div className="text-6xl font-bold mb-2">{primarySubject.score}</div>
                            <p className="text-sm opacity-90 mb-1">Growth Metric Score</p>
                            <p className="text-xs opacity-75">
                              {allAssessments.filter(a => a.subjectId === primarySubject.subjectId).length} Total Assessments
                            </p>
                            <p className="text-xs opacity-75 mt-2">Click to view detailed report →</p>
                          </div>
                        </div>
                      );
                    })()}
                    
                    {/* Other Subjects - Smaller Cards */}
                    {subjectScores.slice(1).map((subject) => (
                      <div 
                        key={subject.subjectId} 
                        onClick={() => navigate(`/reports/subject/${subject.subjectId}`)}
                        className="bg-white rounded-xl border-2 border-gray-200 p-6 hover:border-gray-300 hover:shadow-md transition-all cursor-pointer"
                      >
                        <div className="text-center">
                          <p className="text-xs font-semibold text-gray-600 uppercase mb-3">{subject.subjectName}</p>
                          <div className={`inline-flex items-center justify-center w-14 h-14 ${subject.bgColor} rounded-lg mb-4`}>
                            <subject.icon className="h-7 w-7 text-white" />
                          </div>
                          <div className={`text-5xl font-bold ${subject.color} mb-2`}>{subject.score}</div>
                          <p className="text-sm text-gray-600 mb-1">Growth Metric Score</p>
                          <p className="text-xs text-gray-400 mb-2">
                            {allAssessments.filter(a => a.subjectId === subject.subjectId).length} Assessments
                          </p>
                          <p className="text-xs text-blue-600 font-medium">View Details →</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  
                  {/* Quick Stats Bar - Matching the image format */}
                  <div className="mt-6 grid grid-cols-4 gap-6 p-5 bg-gray-50 rounded-lg border border-gray-200">
                    <div className="text-center">
                      <p className="text-3xl font-bold text-gray-900">
                        {Math.round(subjectScores.reduce((sum, s) => sum + s.score, 0) / subjectScores.length)}
                      </p>
                      <p className="text-xs text-gray-600 mt-2 font-medium">Average Score</p>
                    </div>
                    <div className="text-center">
                      <p className="text-3xl font-bold text-gray-900">
                        {Math.max(...subjectScores.map(s => s.score))}
                      </p>
                      <p className="text-xs text-gray-600 mt-2 font-medium">Highest Score</p>
                    </div>
                    <div className="text-center">
                      <p className="text-3xl font-bold text-gray-900">
                        {allAssessments.length}
                      </p>
                      <p className="text-xs text-gray-600 mt-2 font-medium">Total Assessments</p>
                    </div>
                    <div className="text-center">
                      <p className="text-3xl font-bold text-gray-900">
                        {comparisonData.percentile}<sup className="text-lg">TH</sup>
                      </p>
                      <p className="text-xs text-gray-600 mt-2 font-medium">Percentile Rank</p>
                    </div>
                  </div>
                </>
              ) : (
                <div className="text-center py-12">
                  <p className="text-gray-500">No assessment data available</p>
                  <p className="text-sm text-gray-400 mt-2">Complete assessments to see your scores and progress</p>
                </div>
              )}
            </div>

            {/* Insights Section - AI-Powered */}
            <div className="bg-blue-50 border-x border-gray-200 p-4">
              <div className="flex items-start space-x-3">
                <AlertCircle className="h-5 w-5 text-blue-600 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  {aiLoading ? (
                    <div className="flex items-center space-x-2">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                      <span className="text-sm text-gray-600">Generating AI-powered insights...</span>
                    </div>
                  ) : aiInsights ? (
                    <>
                      <div className="flex items-start space-x-2 mb-2">
                        <TrendingUp className="h-4 w-4 text-green-600 flex-shrink-0 mt-0.5" />
                        <p className="text-sm text-gray-700">
                          <strong>Performance Strength:</strong> {aiInsights.strengthAnalysis}
                        </p>
                      </div>
                      
                      <div className="flex items-start space-x-2 mb-2">
                        <Target className="h-4 w-4 text-orange-600 flex-shrink-0 mt-0.5" />
                        <p className="text-sm text-gray-700">
                          <strong>Focus areas for improvement:</strong> {aiInsights.focusAreas}
                        </p>
                      </div>
                      
                      <div className="flex items-start space-x-2 mb-2">
                        <TrendingUp className="h-4 w-4 text-blue-600 flex-shrink-0 mt-0.5" />
                        <p className="text-sm text-gray-700">
                          <strong>Growth trend:</strong> {aiInsights.growthTrend}
                        </p>
                      </div>
                      
                      {aiInsights.recommendations && aiInsights.recommendations.length > 0 && (
                        <div className="mt-3 p-3 bg-white rounded-lg border border-blue-200">
                            </div>
                      )}
                    </>
                  ) : subjectScores.length > 0 ? (
                    <>
                      <p className="text-sm text-gray-700 mb-2">
                        <strong>Compared to overall scores,</strong> {user?.firstName || 'Student'} has a strength in {subjectScores[0]?.subjectName || 'core subjects'}
                        {subjectScores[0] && comparisonData.gradeAverage > 0 && subjectScores[0].score > comparisonData.gradeAverage && (
                          <>, performing {subjectScores[0].score - comparisonData.gradeAverage} points above the grade average</>
                        )}. 
                        As a student, take advantage of this strength when learning new material.
                      </p>
                      
                      {competencies.length > 0 && competencies[0] && (
                        <p className="text-sm text-gray-700">
                          <strong>Focus areas for improvement:</strong> {competencies[0].competencyName} 
                          {competencies[0].finalScore || competencies[0].score ? 
                            ` (${Math.round(competencies[0].finalScore || competencies[0].score)}%)` : ''
                          }. Visit Instructional Areas for more details about which goals and concepts to study.
                        </p>
                      )}
                      
                      {allAssessments.length >= 2 && (
                        <p className="text-sm text-gray-700 mt-2">
                          <strong>Growth trend:</strong> You've completed {allAssessments.length} assessments. 
                          {(() => {
                            const sorted = [...allAssessments].sort((a, b) => 
                              new Date(a.dateTaken).getTime() - new Date(b.dateTaken).getTime()
                            );
                            const firstScore = sorted[0].ritScore || sorted[0].rit_score || 0;
                            const lastScore = sorted[sorted.length - 1].ritScore || sorted[sorted.length - 1].rit_score || 0;
                            const growth = lastScore - firstScore;
                            
                            if (growth > 0) {
                              return ` Your score has improved by ${growth} points since your first assessment. Keep up the excellent work!`;
                            } else if (growth < 0) {
                              return ` Focus on consistent practice to improve your scores.`;
                            } else {
                              return ` Your scores are stable. Challenge yourself with more difficult material to continue growing.`;
                            }
                          })()}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-gray-700">
                      Complete assessments to see personalized AI-powered insights and recommendations.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Three Column Section */}
            <div className="bg-white border border-gray-200 rounded-b-xl p-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Comparisons */}
                <div className="bg-white rounded-lg border border-gray-200 p-4">
                  <div className="flex items-center space-x-2 mb-3">
                    <h3 className="text-lg font-bold text-gray-700 uppercase">Comparisons</h3>
                    <Info className="h-4 w-4 text-gray-400" />
                  </div>
                  
                  <div className="space-y-3">
                    {/* Percentile Ranking */}
                    <div className="flex items-start space-x-3">
                      <div className="text-3xl font-bold text-blue-500">
                        {comparisonData.percentile}<sup className="text-sm">TH</sup>
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-bold text-gray-900">Norms Percentile</p>
                        <p className="text-sm text-gray-600 font-medium">Achievement level ranked</p>
                      </div>
                    </div>
                    
                    {/* State Achievement */}
                    <div className="border-t border-gray-200 pt-3">
                      <div className="flex items-center justify-between mb-1">
                        <span className={`text-base font-bold px-3 py-1 rounded ${
                          comparisonData.stateAchievement === 'Advanced' ? 'bg-green-100 text-green-800' :
                          comparisonData.stateAchievement === 'Proficient' ? 'bg-blue-100 text-blue-800' :
                          comparisonData.stateAchievement === 'Basic' ? 'bg-yellow-100 text-yellow-800' :
                          'bg-red-100 text-red-800'
                        }`}>
                          {comparisonData.stateAchievement}
                        </span>
                        <span className="text-sm text-gray-600 font-semibold">State Achievement</span>
                      </div>
                      <p className="text-sm text-gray-600 font-medium">Based on performance</p>
                    </div>
                    
                    {/* College Readiness */}
                    <div className="border-t border-gray-200 pt-3">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-base font-bold text-gray-900">
                          {comparisonData.collegeReadiness >= 24 ? 'On Track' : 'Developing'}
                        </span>
                        <span className="text-sm text-gray-600 font-semibold">College Readiness</span>
                      </div>
                      <p className="text-sm text-gray-600 font-medium mb-1">Projected ACT score</p>
                      <div className="text-2xl font-bold text-gray-900">{comparisonData.collegeReadiness}</div>
                    </div>
                    
                    {/* Performance Comparisons */}
                    <div className="border-t border-gray-200 pt-3">
                      <p className="text-sm font-bold text-gray-700 mb-2">Performance vs Averages</p>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-sm text-gray-600 font-semibold">Your Score:</span>
                          <span className="text-base font-bold text-blue-600">
                            {comparisonData.currentScore || subjectScores[0]?.score || 0}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-sm text-gray-600 font-semibold">Grade Average:</span>
                          <span className="text-base font-bold text-gray-700">
                            {comparisonData.gradeAverage}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-sm text-gray-600 font-semibold">School Average:</span>
                          <span className="text-base font-bold text-gray-700">
                            {comparisonData.schoolAverage}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-sm text-gray-600 font-semibold">National Average:</span>
                          <span className="text-base font-bold text-gray-700">
                            {comparisonData.nationalAverage}
                          </span>
                        </div>
                      </div>
                      
                      {/* Performance Indicator */}
                      {comparisonData.currentScore && comparisonData.currentScore > comparisonData.gradeAverage && (
                        <div className="mt-2 p-2 bg-green-50 rounded-lg">
                          <p className="text-sm text-green-700 font-bold flex items-center space-x-1">
                            <TrendingUp className="h-3 w-3" />
                            <span>Above grade level average by {comparisonData.currentScore - comparisonData.gradeAverage} points</span>
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Instructional Areas */}
                <div className="bg-white rounded-lg border border-gray-200 p-4">
                  <div className="flex items-center space-x-2 mb-3">
                    <h3 className="text-lg font-bold text-gray-700 uppercase">Instructional Areas</h3>
                    <Info className="h-4 w-4 text-gray-400" />
                  </div>
                  
                  <div className="space-y-2">
                    {competencies.length > 0 ? (
                      competencies.slice(0, 5).map((comp, index) => {
                        const score = comp.finalScore || comp.score || 0;
                        return (
                          <div key={index} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer">
                            <div className="flex-1">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-2xl font-bold text-gray-900">{Math.round(score)}</span>
                                <ChevronRight className="h-4 w-4 text-gray-400" />
                              </div>
                              <p className="text-sm font-bold text-gray-700 mb-1">{comp.competencyName}</p>
                              <p className="text-sm text-gray-500 font-medium">{comp.competencyCode}</p>
                              {comp.feedbackType === 'weak' && score < 60 && (
                                <div className="flex items-center space-x-1 mt-2">
                                  <Target className="h-3 w-3 text-orange-500" />
                                  <span className="text-sm text-orange-600 font-bold">Suggested Area of Focus</span>
                                </div>
                              )}
                              {comp.feedbackType === 'strong' && score >= 70 && (
                                <div className="flex items-center space-x-1 mt-2">
                                  <TrendingUp className="h-3 w-3 text-green-500" />
                                  <span className="text-sm text-green-600 font-bold">Relative Strength</span>
                                </div>
                              )}
                              {score >= 60 && score < 70 && (
                                <div className="flex items-center space-x-1 mt-2">
                                  <Target className="h-3 w-3 text-blue-500" />
                                  <span className="text-sm text-blue-600 font-bold">Developing</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-center py-8">
                        <p className="text-base text-gray-500 font-semibold">No competency data available</p>
                        <p className="text-sm text-gray-400 mt-1 font-medium">Complete assessments to see instructional areas</p>
                      </div>
                    )}
                  </div>
                  
                  {competencies.length > 5 && (
                    <button className="mt-4 w-full text-base text-blue-600 hover:text-blue-700 font-bold py-2 border-t border-gray-200">
                      View All {competencies.length} Competencies
                    </button>
                  )}
                </div>

                {/* Growth Goals */}
                <div className="bg-white rounded-lg border border-gray-200 p-4">
                  <div className="flex items-center space-x-2 mb-3">
                    <h3 className="text-lg font-bold text-gray-700 uppercase">Growth Goals</h3>
                    <Info className="h-4 w-4 text-gray-400" />
                  </div>
                  
                  <div className="space-y-3">
                    {growthGoals.length > 0 ? (
                      growthGoals.map((goal, index) => (
                        <div key={index} className="p-3 bg-gray-50 rounded-lg">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-sm font-bold text-gray-600 uppercase">{goal.period}</span>
                            <span className="text-sm text-gray-600 font-semibold">Target: {goal.targetScore}</span>
                          </div>
                          <div className="text-3xl font-bold text-gray-900 mb-1">{goal.actualScore}</div>
                          <div className="text-sm text-gray-600 font-semibold mb-2">Actual Score Achieved</div>
                          
                          <div className="border-t border-gray-200 pt-2">
                            <div className="flex items-center justify-between mb-1">
                              <span className={`px-3 py-1 rounded text-sm font-bold ${
                                goal.status === 'MET' 
                                  ? 'bg-green-100 text-green-700' 
                                  : goal.status === 'IN PROGRESS'
                                  ? 'bg-blue-100 text-blue-700'
                                  : 'bg-red-100 text-red-700'
                              }`}>
                                {goal.status}
                              </span>
                              <div className="text-right">
                                <p className="text-sm text-gray-600 font-semibold">Growth: {goal.actualScore - goal.targetScore > 0 ? '+' : ''}{goal.actualScore - goal.targetScore}</p>
                              </div>
                            </div>
                            
                            {goal.status === 'MET' && (
                              <div className="mt-2 p-2 bg-green-50 rounded">
                                <p className="text-sm text-green-700 font-bold flex items-center space-x-1">
                                  <TrendingUp className="h-3 w-3" />
                                  <span>Exceeded target by {goal.actualScore - goal.targetScore} points</span>
                                </p>
                              </div>
                            )}
                            
                            {goal.status === 'NOT MET' && (
                              <div className="mt-2 p-2 bg-red-50 rounded">
                                <p className="text-sm text-red-700 font-bold flex items-center space-x-1">
                                  <Target className="h-3 w-3" />
                                  <span>Missed target by {goal.targetScore - goal.actualScore} points</span>
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-8">
                        <p className="text-base text-gray-500 font-semibold">No growth goals available</p>
                        <p className="text-sm text-gray-400 mt-1 font-medium">Complete more assessments to track growth</p>
                      </div>
                    )}
                  </div>
                  
                  {/* Overall Growth Summary */}
                  {allAssessments.length >= 2 && (
                    <div className="mt-3 p-3 bg-blue-50 rounded-lg border-t border-gray-200">
                      <p className="text-xs font-semibold text-gray-700 mb-2">Overall Growth</p>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-600">Total Assessments:</span>
                        <span className="text-sm font-bold text-blue-600">{allAssessments.length}</span>
                      </div>
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-xs text-gray-600">Average Score:</span>
                        <span className="text-sm font-bold text-blue-600">
                          {Math.round(allAssessments.reduce((sum, a) => sum + (a.ritScore || a.rit_score || 0), 0) / allAssessments.length)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Growth Over Time Chart */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mt-6">
              <h3 className="text-lg font-bold text-gray-700 uppercase mb-4">Growth Over Time - All Subjects</h3>
              <div className="h-96">
                {growthOverTime.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={growthOverTime}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis 
                        dataKey="date" 
                        tick={{ fontSize: 12 }}
                        stroke="#666"
                      />
                      <YAxis 
                        domain={[180, 300]} 
                        ticks={[180, 200, 220, 240, 260, 280, 300]}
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
                      <Legend 
                        wrapperStyle={{ paddingTop: '20px' }}
                        iconType="circle"
                      />
                      <ReferenceLine 
                        y={240} 
                        stroke="#eab308" 
                        strokeDasharray="5 5" 
                        label={{ value: 'Proficiency Goal', position: 'right', fill: '#eab308' }}
                      />
                      
                      {/* Dynamic lines for each subject */}
                      {subjectScores.map((subject, index) => {
                        const colors = [
                          { stroke: '#3b82f6', fill: '#3b82f6' }, // Blue
                          { stroke: '#10b981', fill: '#10b981' }, // Green
                          { stroke: '#ef4444', fill: '#ef4444' }, // Red
                          { stroke: '#f59e0b', fill: '#f59e0b' }, // Yellow/Orange
                          { stroke: '#8b5cf6', fill: '#8b5cf6' }, // Purple
                          { stroke: '#ec4899', fill: '#ec4899' }  // Pink
                        ];
                        const color = colors[index % colors.length];
                        
                        return (
                          <Line 
                            key={subject.subjectName}
                            type="monotone" 
                            dataKey={subject.subjectName}
                            stroke={color.stroke}
                            strokeWidth={3}
                            dot={{ fill: color.fill, r: 5 }}
                            activeDot={{ r: 7 }}
                            name={subject.subjectName}
                            connectNulls={true}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex items-center justify-center h-full">
                    <p className="text-gray-500">No growth data available. Complete assessments to see your progress.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Description and Metadata */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 mt-6">
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="flex items-start space-x-3">
                    <BookOpen className="h-5 w-5 text-gray-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-gray-900 mb-1">Description</h4>
                      <p className="text-sm text-gray-600">
                        Comprehensive performance report showing your assessment scores, growth metrics, 
                        competency analysis, and personalized recommendations across all subjects.
                      </p>
                    </div>
                  </div>
                  
                  <div className="flex items-start space-x-3">
                    <Target className="h-5 w-5 text-gray-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-gray-900 mb-1">Applicable Tests</h4>
                      <p className="text-sm text-gray-600">
                        {subjectScores.length > 0 
                          ? subjectScores.map(s => s.subjectName).join(', ')
                          : 'All available subjects for your grade level'}
                      </p>
                    </div>
                  </div>
                  
                  <div className="flex items-start space-x-3">
                    <Users className="h-5 w-5 text-gray-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-gray-900 mb-1">Intended Audience</h4>
                      <p className="text-sm text-gray-600">
                        Student, Parent, Teacher, Counselor
                      </p>
                    </div>
                  </div>
                  
                  <div className="flex items-start space-x-3">
                    <Shield className="h-5 w-5 text-gray-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-gray-900 mb-1">Student Information</h4>
                      <p className="text-sm text-gray-600">
                        {user?.school?.name || 'School'} • Grade {user?.grade?.display_name || 'N/A'}
                      </p>
                    </div>
                  </div>
                </div>
                
                <div className="border-t border-gray-200 pt-4">
                  <div className="flex items-start space-x-3">
                    <Clock className="h-5 w-5 text-gray-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-gray-900 mb-1">Date Range</h4>
                      <p className="text-sm text-gray-600">
                        {allAssessments.length > 0 ? (() => {
                          const sortedByDate = [...allAssessments].sort((a, b) => 
                            new Date(a.dateTaken || a.date_taken).getTime() - new Date(b.dateTaken || b.date_taken).getTime()
                          );
                          const firstDate = new Date(sortedByDate[0].dateTaken || sortedByDate[0].date_taken);
                          const lastDate = new Date(sortedByDate[sortedByDate.length - 1].dateTaken || sortedByDate[sortedByDate.length - 1].date_taken);
                          return `${firstDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} - ${lastDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} (${allAssessments.length} assessments completed)`;
                        })() : 'No assessments completed yet'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </main>
      </div>
    </div>
  );
};

export default ReportsPage;
