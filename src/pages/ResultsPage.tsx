import React, { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LineChart as RechartsLineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine
} from 'recharts';
import { DetailedAssessmentResults, CompetencyScore, CompetencyGrowthData, DashboardData, Subject } from '../types';
import { getScoreInterpretation, getScalePosition, getFrameworkLine, SCORE_CALCULATION_LINE } from '../utils/scoreInterpretation';
import Navigation from '../components/Navigation';
import StudentSidebar from '../components/StudentSidebar';
import DifficultyProgressionChart from '../components/DifficultyProgressionChart';
import GrowthOverTimeChart from '../components/GrowthOverTimeChart';
import CompetencyAnalytics from '../components/CompetencyAnalytics';
import { studentAPI } from '../services/api';
import { 
  Trophy, 
  Target, 
  Clock, 
  CheckCircle, 
  XCircle, 
  ArrowRight, 
  TrendingUp, 
  TrendingDown,
  Calendar,
  BarChart3,
  BarChart,
  LineChart,
  Brain,
  Eye,
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  Star,
  AlertCircle
} from 'lucide-react';

const ResultsPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [results, setResults] = useState<DetailedAssessmentResults | null>(null);
  const [loading, setLoading] = useState(true);
  const [performanceAnalysis, setPerformanceAnalysis] = useState<{
    overallAnalysis: string[];
    strengths: string[];
    areasOfImprovement: string[];
    studyTips: string[];
  } | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [aiImprovementMessage, setAiImprovementMessage] = useState<{ icon: string; message: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'assessment' | 'overall' | 'competency' | 'lexile'>('assessment');
  const [lexileProgression, setLexileProgression] = useState<{
    progression: Array<{ questionOrder: number; lexileAfter: number; thetaAfter: number; questionLexile: number; isCorrect: number }>;
    estimatedLexile: number | null;
    estimatedLexileLow: number | null;
    estimatedLexileHigh: number | null;
    midpoint: number;
    scale: number;
  } | null>(null);
  const [lexileProgressionLoading, setLexileProgressionLoading] = useState(false);
  const [growthData, setGrowthData] = useState<any>(null);
  const [growthLoading, setGrowthLoading] = useState(false);
  const [competencyScores, setCompetencyScores] = useState<CompetencyScore[]>([]);
  const [competencyGrowthData, setCompetencyGrowthData] = useState<CompetencyGrowthData[]>([]);
  const [competencyLoading, setCompetencyLoading] = useState(false);
  const [allAssessments, setAllAssessments] = useState<any[]>([]);
  const [assessmentsLoading, setAssessmentsLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const competencyDataFetched = useRef(false);
  
  // Search and filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [selectedAssessment, setSelectedAssessment] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  useEffect(() => {
    // Check if we have detailed results or basic results
    if (location.state?.statistics) {
      // We have detailed results
      const detailedResults = location.state as DetailedAssessmentResults;
      setResults(detailedResults);
      setLoading(false);
      // Reset competency data when assessment changes
      setCompetencyScores([]);
      setCompetencyGrowthData([]);
      competencyDataFetched.current = false;
      
      // Generate AI improvement message
      if (detailedResults?.responses && detailedResults?.assessment) {
        const result = generateAIImprovementMessage(
          detailedResults.responses,
          detailedResults.assessment.subjectName,
          detailedResults.statistics.accuracy
        );
        setAiImprovementMessage(result);
      }
      
      // Fetch performance analysis
      if (detailedResults?.assessment?.id) {
        fetchPerformanceAnalysis(detailedResults.assessment.id);
      }
    } else if (location.state?.assessmentId) {
      // We have an assessmentId, fetch detailed results
      viewAssessmentDetails(location.state.assessmentId);
    } else if (location.state?.ritScore) {
      // We have basic results, show fallback
      setLoading(false);
    } else {
      // No state passed, fetch all assessments
      fetchAllAssessments();
    }
  }, [location.state]);

  const fetchAllAssessments = async () => {
    setAssessmentsLoading(true);
    try {
      const [dashboardData, subjectsData] = await Promise.all([
        studentAPI.getDashboardData(),
        studentAPI.getAvailableSubjects().catch(() => [])
      ]);
      
      setSubjects(subjectsData);
      
      // Extract all assessments from dashboard data
      const assessments: any[] = [];
      dashboardData.forEach((subjectData: DashboardData) => {
        if (subjectData.assessments && subjectData.assessments.length > 0) {
          subjectData.assessments.forEach((assessment: any) => {
            assessments.push({
              ...assessment,
              subjectId: subjectData.subjectId,
              subjectName: subjectData.subjectName,
              // Normalize field names for consistency
              dateTaken: assessment.date_taken || assessment.dateTaken,
              date_taken: assessment.date_taken || assessment.dateTaken,
              assessmentPeriod: assessment.assessment_period || assessment.assessmentPeriod,
              assessment_period: assessment.assessment_period || assessment.assessmentPeriod,
              ritScore: assessment.rit_score || assessment.ritScore,
              rit_score: assessment.rit_score || assessment.ritScore,
              correctAnswers: assessment.correct_answers || assessment.correctAnswers,
              correct_answers: assessment.correct_answers || assessment.correctAnswers,
              totalQuestions: assessment.total_questions || assessment.totalQuestions,
              total_questions: assessment.total_questions || assessment.totalQuestions,
              assignmentName: assessment.assignment_name || assessment.assignmentName || null,
              assignment_name: assessment.assignment_name || assessment.assignmentName || null,
              assignmentId: assessment.assignment_id || assessment.assignmentId || null,
              assignment_id: assessment.assignment_id || assessment.assignmentId || null
            });
          });
        }
      });
      // Sort by date (most recent first)
      assessments.sort((a, b) => {
        const dateA = a.date_taken || a.dateTaken;
        const dateB = b.date_taken || b.dateTaken;
        if (!dateA || !dateB) return 0;
        try {
          return new Date(dateB).getTime() - new Date(dateA).getTime();
        } catch {
          return 0;
        }
      });
      setAllAssessments(assessments);
    } catch (error) {
      console.error('Failed to fetch assessments:', error);
      setAllAssessments([]);
    } finally {
      setAssessmentsLoading(false);
      setLoading(false);
    }
  };

  // Get current period
  const getCurrentPeriod = () => {
    const month = new Date().getMonth();
    if (month >= 7 || month <= 0) return 'BOY';
    return 'EOY';
  };

  const currentPeriod = getCurrentPeriod();

  const startAssessment = (subjectId: number, period: string) => {
    navigate('/assessment', {
      state: {
        subjectId,
        period
      }
    });
  };

  // Get subjects that have assessments
  const getSubjectsWithAssignments = () => {
    // Get all unique subject IDs from allAssessments
    const subjectIdsWithAssignments = new Set<number>();
    
    // Add subject IDs from all assessments
    allAssessments.forEach((assessment: any) => {
      if (assessment.subjectId) {
        subjectIdsWithAssignments.add(assessment.subjectId);
      }
    });
    
    // Filter subjects to only include those with assessments
    const subjectsWithAssignments = subjects.filter(subject => 
      subjectIdsWithAssignments.has(subject.id)
    );
    
    return subjectsWithAssignments;
  };

  const fetchPerformanceAnalysis = async (assessmentId: number) => {
    setAnalysisLoading(true);
    try {
      const analysis = await studentAPI.getPerformanceAnalysis(assessmentId);
      setPerformanceAnalysis(analysis);
    } catch (error) {
      console.error('Failed to fetch performance analysis:', error);
    } finally {
      setAnalysisLoading(false);
    }
  };

  const generateAIImprovementMessage = (responses: any[], subjectName: string, accuracy: number) => {
    // Analyze incorrect answers to find patterns
    const incorrectResponses = responses.filter(r => !r.isCorrect);
    
    if (incorrectResponses.length === 0) {
      return { icon: 'Star', message: "Perfect score! You've mastered this material. Keep challenging yourself with advanced topics!" };
    }

    // Analyze question types where student struggled
    const questionTypeErrors: Record<string, number> = {};
    const topicErrors: string[] = [];
    
    incorrectResponses.forEach(response => {
      const qType = response.questionType || 'Unknown';
      questionTypeErrors[qType] = (questionTypeErrors[qType] || 0) + 1;
      
      // Extract topic from question text (first few words)
      if (response.questionText) {
        const words = response.questionText.split(' ').slice(0, 5).join(' ');
        topicErrors.push(words);
      }
    });

    // Find the most problematic question type
    const mostProblematicType = Object.entries(questionTypeErrors)
      .sort(([, a], [, b]) => b - a)[0];

    let icon = "";
    let message = "";
    
    if (accuracy >= 80) {
      icon = "TrendingUp";
      message = `Strong performance! Focus on ${mostProblematicType?.[0] || 'challenging'} questions to reach perfection in ${subjectName}.`;
    } else if (accuracy >= 60) {
      icon = "BookOpen";
      message = `Good effort! Review ${mostProblematicType?.[0] || 'the'} concepts in ${subjectName} - practice will build your confidence.`;
    } else if (accuracy >= 40) {
      icon = "Target";
      message = `Keep going! Strengthen your ${subjectName} fundamentals, especially ${mostProblematicType?.[0] || 'core'} topics, through daily practice.`;
    } else {
      icon = "Lightbulb";
      message = `Start with ${subjectName} basics and work through ${mostProblematicType?.[0] || 'foundational'} concepts step-by-step - progress takes time!`;
    }

    return { icon, message };
  };

  const viewAssessmentDetails = async (assessmentId: number) => {
    try {
      const detailedResults = await studentAPI.getDetailedResults(assessmentId);
      setResults(detailedResults);
      setActiveTab('assessment');
      
      // Generate AI improvement message
      if (detailedResults?.responses && detailedResults?.assessment) {
        const result = generateAIImprovementMessage(
          detailedResults.responses,
          detailedResults.assessment.subjectName,
          detailedResults.statistics.accuracy
        );
        setAiImprovementMessage(result);
      }
      
      // Fetch performance analysis
      if (detailedResults?.assessment?.id) {
        fetchPerformanceAnalysis(detailedResults.assessment.id);
      }
    } catch (error) {
      console.error('Failed to fetch assessment details:', error);
    }
  };

  // Fetch growth data when switching to overall tab
  useEffect(() => {
    if (activeTab === 'overall' && results && !growthData && !growthLoading) {
      setGrowthLoading(true);
      // Import the API function dynamically to avoid circular dependencies
      import('../services/api').then(({ studentAPI }) => {
        // Get the subject ID from the assessment results
        const subjectId = results.assessment?.subjectId;
        console.log('Fetching growth data for subject ID:', subjectId, 'Results:', results);
        
        if (subjectId) {
          studentAPI.getGrowthOverTime(subjectId)
            .then(data => {
              console.log('Growth data received:', data);
              setGrowthData(data);
              setGrowthLoading(false);
            })
            .catch(error => {
              console.error('Error fetching growth data:', error);
              setGrowthLoading(false);
            });
        } else {
          console.error('No subject ID found in assessment results. Available fields:', {
            assessment: results.assessment,
            results: results
          });
          setGrowthLoading(false);
        }
      });
    }
  }, [activeTab, results, growthData, growthLoading]);

  // Fetch competency data when switching to competency tab
  useEffect(() => {
    if (activeTab === 'competency' && results && !competencyLoading && !competencyDataFetched.current) {
      setCompetencyLoading(true);
      competencyDataFetched.current = true;
      
      import('../services/api').then(({ studentAPI }) => {
        const promises = [];
        
        // Fetch current assessment competency scores
        if (results.assessment.id) {
          promises.push(
            studentAPI.getCompetencyScores(results.assessment.id)
              .then(data => setCompetencyScores(data))
              .catch(error => {
                console.error('Error fetching competency scores:', error);
                setCompetencyScores([]);
              })
          );
        }
        
        // Fetch competency growth data using the actual subject ID from results
        const competencySubjectId = results.assessment?.subjectId;
        if (competencySubjectId) {
          promises.push(
            studentAPI.getCompetencyGrowth(competencySubjectId)
              .then(data => setCompetencyGrowthData(data))
              .catch(error => {
                console.error('Error fetching competency growth:', error);
                setCompetencyGrowthData([]);
              })
          );
        }
        
        Promise.all(promises).finally(() => {
          setCompetencyLoading(false);
        });
      });
    }
  }, [activeTab, results, competencyLoading]);

  // Fetch Lexile progression when switching to Lexile tab
  useEffect(() => {
    if (activeTab === 'lexile' && results?.assessment?.id && results?.statistics?.estimatedLexile != null && !lexileProgression && !lexileProgressionLoading) {
      setLexileProgressionLoading(true);
      studentAPI.getLexileProgression(results.assessment.id)
        .then((data) => {
          if (data) setLexileProgression(data);
          setLexileProgressionLoading(false);
        })
        .catch(() => setLexileProgressionLoading(false));
    }
  }, [activeTab, results?.assessment?.id, results?.statistics?.estimatedLexile, lexileProgression, lexileProgressionLoading]);

  const getScoreColor = (score: number) => {
    if (score >= 350) return 'text-purple-600';
    if (score >= 300) return 'text-blue-600';
    if (score >= 250) return 'text-emerald-600';
    if (score >= 200) return 'text-orange-600';
    return 'text-red-600';
  };

  const getScoreLevel = (score: number) => {
    if (score >= 350) return 'Advanced+';
    if (score >= 300) return 'Advanced';
    if (score >= 250) return 'Proficient';
    if (score >= 200) return 'Developing';
    return 'Beginning';
  };

  const getScoreIcon = (score: number) => {
    if (score >= 350) return '🏆';
    if (score >= 300) return '🌟';
    if (score >= 250) return '🎯';
    if (score >= 200) return '📈';
    return '🌱';
  };

  const getRITChange = () => {
    if (!results?.statistics.previousRIT) return null;
    const change = results.statistics.currentRIT - results.statistics.previousRIT;
    return {
      value: change,
      isPositive: change > 0,
      percentage: Math.round((change / results.statistics.previousRIT) * 100)
    };
  };


  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navigation />
        <div className="flex pt-16">
          <StudentSidebar
            sidebarOpen={sidebarOpen}
            setSidebarOpen={setSidebarOpen}
          />
          <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'}`}>
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-yellow-500"></div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (!results) {
    // Check if we have basic results in state
    const basicResults = location.state as {
      ritScore?: number;
      correctAnswers?: number;
      totalQuestions?: number;
      duration?: number;
      subjectId?: number;
      period?: string;
      message?: string;
    };

    // If we have basic results, show them
    if (basicResults?.ritScore !== undefined && basicResults.ritScore !== null) {
      return (
        <div className="min-h-screen bg-gray-50">
          <Navigation />
          <div className="flex pt-16">
            <StudentSidebar
            sidebarOpen={sidebarOpen}
            setSidebarOpen={setSidebarOpen}
          />
            <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'}`}>
              <div className="max-w-4xl mx-auto px-4 py-8">
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 mb-8">
              <div className="text-center">
                <div className="flex justify-center mb-4">
                  <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center">
                    <CheckCircle2 className="h-10 w-10 text-green-600" />
                  </div>
                </div>
                <h1 className="text-4xl font-bold text-gray-900 mb-2">Assessment Complete!</h1>
                <p className="text-xl text-gray-600 mb-4">
                  {basicResults.message || 'Your assessment has been completed successfully.'}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl shadow-xl border border-gray-100 p-8 mb-8">
              <div className="text-center mb-8">
                <div className={`text-6xl font-bold ${getScoreColor(basicResults.ritScore)} mb-2`}>
                  {basicResults.ritScore}
                </div>
                <div className="text-xl text-gray-600">Growth Metric Score</div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-emerald-50 p-6 rounded-xl border border-emerald-200">
                  <div className="text-2xl font-bold text-emerald-900">{basicResults.correctAnswers || 0}</div>
                  <div className="text-sm text-emerald-700">Correct Answers</div>
                </div>
                <div className="bg-blue-50 p-6 rounded-xl border border-blue-200">
                  <div className="text-2xl font-bold text-blue-900">{basicResults.totalQuestions || 0}</div>
                  <div className="text-sm text-blue-700">Total Questions</div>
                </div>
                <div className="bg-purple-50 p-6 rounded-xl border border-purple-200">
                  <div className="text-2xl font-bold text-purple-900">{basicResults.duration || 0}</div>
                  <div className="text-sm text-purple-700">Minutes</div>
                </div>
              </div>
            </div>

            <div className="flex justify-center">
              <button
                onClick={() => navigate('/dashboard')}
                className="flex items-center space-x-2 px-8 py-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
              >
                <span>Back to Dashboard</span>
                <ArrowRight className="h-5 w-5" />
              </button>
            </div>
          </div>
            </main>
          </div>
        </div>
      );
    }

    // Show all assessments list
    return (
      <div className="min-h-screen bg-gray-50">
        <Navigation />
        <div className="flex pt-16">
          <StudentSidebar
            sidebarOpen={sidebarOpen}
            setSidebarOpen={setSidebarOpen}
          />
          <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'}`}>
            <div className="w-full px-6 py-6">
              {/* Header Section */}
              <div className="mb-6 flex items-start justify-between">
                <div>
                  <h1 className="text-3xl font-bold text-gray-900 mb-2">Assessment Results</h1>
                  <p className="text-gray-600">View all your completed assessments</p>
                </div>

                {/* Search and Filter Controls */}
                {!assessmentsLoading && allAssessments.length > 0 && (
                  <div className="flex items-center gap-3">
                    {/* Search Bar */}
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
                      <input
                        type="text"
                        placeholder="Search by assessment name..."
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setCurrentPage(1);
                        }}
                        className="pl-10 pr-4 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-64"
                      />
                    </div>
                    
                    {/* Subject Filter */}
                    <div className="relative">
                      <select
                        value={selectedSubject}
                        onChange={(e) => {
                          setSelectedSubject(e.target.value);
                          setCurrentPage(1);
                        }}
                        className="pl-4 pr-10 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 appearance-none bg-white cursor-pointer"
                      >
                        <option value="all">All Subjects</option>
                        {Array.from(new Set(allAssessments.map((a: any) => a.subjectName || a.subject_name).filter(Boolean))).map((subject: string) => (
                          <option key={subject} value={subject}>{subject}</option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                    </div>
                    
                    {/* Assessment Name Filter */}
                    <div className="relative">
                      <select
                        value={selectedAssessment}
                        onChange={(e) => {
                          setSelectedAssessment(e.target.value);
                          setCurrentPage(1);
                        }}
                        className="pl-4 pr-10 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 appearance-none bg-white cursor-pointer"
                      >
                        <option value="all">All Assessments</option>
                        {Array.from(new Set(allAssessments.map((a: any) => a.assignment_name || a.assignmentName || a.subjectName || a.subject_name).filter(Boolean))).map((name: string) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                    </div>
                  </div>
                )}
              </div>

          {assessmentsLoading ? (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-8">
              <div className="flex items-center justify-center h-64">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-yellow-500"></div>
              </div>
            </div>
          ) : allAssessments.length > 0 ? (
            <>

              {/* Filtered and Paginated Assessments Table */}
              {(() => {
                // Filter assessments
                const filteredAssessments = allAssessments.filter((assessment: any) => {
                  const assignmentName = assessment.assignment_name || assessment.assignmentName || '';
                  const subjectName = assessment.subjectName || assessment.subject_name || '';
                  const searchLower = searchQuery.toLowerCase();
                  
                  const matchesSearch = !searchQuery || 
                    assignmentName.toLowerCase().includes(searchLower) ||
                    subjectName.toLowerCase().includes(searchLower);
                  
                  const matchesSubject = selectedSubject === 'all' || 
                    (assessment.subjectName || assessment.subject_name) === selectedSubject;
                  
                  const matchesAssessment = selectedAssessment === 'all' ||
                    (assignmentName || subjectName) === selectedAssessment;
                  
                  return matchesSearch && matchesSubject && matchesAssessment;
                });

                // Calculate pagination
                const totalPages = Math.ceil(filteredAssessments.length / itemsPerPage);
                const startIndex = (currentPage - 1) * itemsPerPage;
                const endIndex = startIndex + itemsPerPage;
                const paginatedAssessments = filteredAssessments.slice(startIndex, endIndex);

                return (
                  <>
                    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-200">
                          <thead className="bg-gray-50">
                            <tr>
                              <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                Assessment Name
                              </th>
                              <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                Subject
                              </th>
                              <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                Period
                              </th>
                              <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                Growth Metric
                              </th>
                              <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                Score
                              </th>
                              <th className="px-6 py-4 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                Date Completed
                              </th>
                              <th className="px-6 py-4 text-right text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                Actions
                              </th>
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-gray-200">
                            {paginatedAssessments.length > 0 ? (
                              paginatedAssessments.map((assessment: any) => {
                      const ritScore = assessment.rit_score || assessment.ritScore || 0;
                      const dateTaken = assessment.date_taken || assessment.dateTaken;
                      const assessmentPeriod = assessment.assessment_period || assessment.assessmentPeriod || '';
                      const year = assessment.year || (dateTaken ? new Date(dateTaken).getFullYear() : new Date().getFullYear());
                      const correctAnswers = assessment.correct_answers || assessment.correctAnswers || 0;
                      const totalQuestions = assessment.total_questions || assessment.totalQuestions || 0;
                      const assignmentName = assessment.assignment_name || assessment.assignmentName || null;
                      const subjectName = assessment.subjectName || assessment.subject_name || 'Assessment';
                      
                      // Format date safely
                      let formattedDate = 'N/A';
                      if (dateTaken) {
                        try {
                          const date = new Date(dateTaken);
                          if (!isNaN(date.getTime())) {
                            formattedDate = date.toLocaleDateString('en-US', { 
                              year: 'numeric', 
                              month: 'short', 
                              day: 'numeric' 
                            });
                          }
                        } catch (e) {
                          console.error('Error formatting date:', e);
                        }
                      }
                      
                      // Format assessment period display
                      const periodDisplay = assessmentPeriod ? `${assessmentPeriod} ${year}` : year.toString();
                      
                      return (
                        <tr 
                          key={assessment.id}
                          className="hover:bg-gray-50 transition-colors cursor-pointer"
                          onClick={() => viewAssessmentDetails(assessment.id)}
                        >
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <div className="w-8 h-8 rounded flex items-center justify-center bg-purple-100 mr-3 flex-shrink-0">
                                <TrendingUp className="h-4 w-4 text-purple-600" />
                              </div>
                              <span className="text-sm font-semibold text-gray-900">
                                {assignmentName || subjectName}
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className="text-sm text-gray-900">{subjectName}</span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className="text-sm text-gray-700">{periodDisplay}</span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <Trophy className="h-4 w-4 text-yellow-500 mr-2 flex-shrink-0" />
                              <span className="text-sm font-semibold text-gray-900">{ritScore}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <CheckCircle className="h-4 w-4 text-green-600 mr-2 flex-shrink-0" />
                              <span className="text-sm font-semibold text-gray-900">{correctAnswers}/{totalQuestions}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center">
                              <Calendar className="h-4 w-4 text-gray-400 mr-2 flex-shrink-0" />
                              <span className="text-sm text-gray-700">{formattedDate}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                viewAssessmentDetails(assessment.id);
                              }}
                              className="inline-flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium shadow-sm"
                            >
                              <Eye className="h-4 w-4" />
                              <span>View Details</span>
                            </button>
                          </td>
                        </tr>
                      );
                            })
                            ) : (
                              <tr>
                                <td colSpan={7} className="px-6 py-8 text-center text-gray-500">
                                  No assessments found matching your search criteria.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Pagination Controls */}
                    {totalPages > 1 && (
                      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 mt-4">
                        <div className="flex items-center justify-between">
                          <div className="text-sm text-gray-700">
                            Showing <span className="font-medium">{startIndex + 1}</span> to{' '}
                            <span className="font-medium">{Math.min(endIndex, filteredAssessments.length)}</span> of{' '}
                            <span className="font-medium">{filteredAssessments.length}</span> assessments
                          </div>
                          <div className="flex items-center space-x-2">
                            <button
                              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                              disabled={currentPage === 1}
                              className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-1"
                            >
                              <ChevronLeft className="h-4 w-4" />
                              <span>Previous</span>
                            </button>
                            
                            <div className="flex items-center space-x-1">
                              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                                // Show first page, last page, current page, and pages around current
                                if (
                                  page === 1 ||
                                  page === totalPages ||
                                  (page >= currentPage - 1 && page <= currentPage + 1)
                                ) {
                                  return (
                                    <button
                                      key={page}
                                      onClick={() => setCurrentPage(page)}
                                      className={`px-3 py-2 border rounded-lg text-sm font-medium ${
                                        currentPage === page
                                          ? 'bg-blue-600 text-white border-blue-600'
                                          : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                                      }`}
                                    >
                                      {page}
                                    </button>
                                  );
                                } else if (page === currentPage - 2 || page === currentPage + 2) {
                                  return <span key={page} className="px-2 text-gray-500">...</span>;
                                }
                                return null;
                              })}
                            </div>
                            
                            <button
                              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                              disabled={currentPage === totalPages}
                              className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-1"
                            >
                              <span>Next</span>
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </>
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-8 text-center">
              <div className="text-6xl mb-4">📊</div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">No Assessments Found</h3>
              <p className="text-gray-600 mb-4">
                You haven't completed any assessments yet.
              </p>
              <button
                onClick={() => navigate('/dashboard')}
                className="flex items-center space-x-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors mx-auto"
              >
                <span>Go to Dashboard</span>
                <ArrowRight className="h-5 w-5" />
              </button>
            </div>
          )}
            </div>
          </main>
        </div>
      </div>
    );
  }

  const ritChange = getRITChange();

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      <div className="flex pt-16">
        <StudentSidebar
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
        />
        <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'}`}>
          <div className="w-full px-6 py-6">
        
        {/* Results Hero — score, band, framework, scale (reference: maarif-portal.html) */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden mb-6 relative">
          <div className="absolute top-0 right-0 w-48 h-48 rounded-full bg-blue-50 -translate-y-1/2 translate-x-1/2 pointer-events-none" aria-hidden />
          <div className="p-6 sm:p-8 relative">
            <button
              onClick={() => navigate('/dashboard')}
              className="flex items-center space-x-2 text-gray-600 hover:text-gray-900 mb-6 transition-colors"
            >
              <ChevronLeft className="h-5 w-5" />
              <span className="text-sm font-medium">Back to Dashboard</span>
            </button>
            {(() => {
              const score = results.statistics.currentRIT;
              const interp = getScoreInterpretation(score);
              const scalePct = getScalePosition(score);
              const frameworkLine = getFrameworkLine(results.assessment.subjectName);
              return (
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
                  <div className="flex-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">
                      {results.assessment.subjectName} — {results.assessment.period} {results.assessment.year} Assessment
                    </p>
                    <div className="text-5xl sm:text-6xl font-serif font-bold text-gray-900 tracking-tight">{score}</div>
                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                        style={{ backgroundColor: `${interp.color}20`, color: interp.color }}
                      >
                        <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: interp.color }} />
                        {interp.label}
                      </span>
                      <span className="text-sm text-gray-600">{interp.description}</span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-2 text-sm text-gray-500">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 flex-shrink-0" />
                      {frameworkLine}
                    </div>
                    <p className="text-xs text-gray-500 mt-1">{SCORE_CALCULATION_LINE}</p>
                  </div>
                  <div className="flex-shrink-0">
                    <div className="w-56 h-2 rounded-full bg-gray-200 overflow-visible relative" style={{ background: 'linear-gradient(to right, #f06292 0%, #f06292 10%, #ffb74d 10%, #ffb74d 30%, #4fc3f7 30%, #4fc3f7 50%, #81c784 50%, #81c784 76%, #ab47bc 76%, #ab47bc 100%)' }}>
                      <div
                        className="absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 border-gray-900 bg-white shadow"
                        style={{ left: `${scalePct}%`, transform: 'translate(-50%, -50%)', color: interp.color }}
                      />
                    </div>
                    <div className="flex justify-between mt-1 text-[10px] text-gray-500 font-mono">
                      <span>100</span>
                      <span>200</span>
                      <span>300</span>
                      <span>350</span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Message banner — constructive or celebrate */}
        {(() => {
          const interp = getScoreInterpretation(results.statistics.currentRIT);
          const isCelebrate = interp.isProficientOrAbove;
          return (
            <div
              className={`rounded-lg px-4 py-3.5 text-sm leading-relaxed mb-6 ${
                isCelebrate
                  ? 'bg-green-50 border border-green-200 text-green-800'
                  : 'bg-amber-50 border border-amber-200 text-amber-800'
              }`}
            >
              {isCelebrate
                ? `Outstanding! You've met grade-level expectations in ${results.assessment.subjectName}. Your hard work is showing — keep going!`
                : interp.message}
            </div>
          );
        })()}

        {/* Stat chips — correct, total, time */}
        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
            <div className="text-2xl font-serif font-semibold text-gray-900">{results.statistics.correctAnswers}</div>
            <div className="text-xs text-gray-500 mt-0.5">Correct answers</div>
          </div>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
            <div className="text-2xl font-serif font-semibold text-gray-900">{results.statistics.totalQuestions}</div>
            <div className="text-xs text-gray-500 mt-0.5">Total questions</div>
          </div>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
            <div className="text-2xl font-serif font-semibold text-gray-900">{results.assessment.duration}m</div>
            <div className="text-xs text-gray-500 mt-0.5">Time taken</div>
          </div>
        </div>

        {/* Learning profile / archetype + AI recommendation (kept, compact) */}
        {(results.assessment.archetype || aiImprovementMessage) && (
          <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-6 mb-6">
            <div className="flex items-start gap-4">
              {results.assessment.archetype && (
                <div className="flex-shrink-0">
                  <div className="w-10 h-10 rounded-lg bg-amber-500 flex items-center justify-center">
                    <Star className="h-5 w-5 text-white" fill="white" />
                  </div>
                </div>
              )}
              <div className="flex-1 min-w-0">
                {results.assessment.archetype && (
                  <>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">Learning profile</h3>
                    <p className="text-lg font-bold text-gray-900">{results.assessment.archetype}</p>
                    {results.assessment.archetypeDescription && (
                      <p className="text-sm text-gray-700 mt-1">{results.assessment.archetypeDescription}</p>
                    )}
                  </>
                )}
                {aiImprovementMessage && (
                  <div className="mt-3 pt-3 border-t border-amber-200">
                    <p className="text-xs font-semibold text-amber-700 mb-1">AI recommendation</p>
                    <p className="text-sm text-gray-800">{aiImprovementMessage.message}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="bg-white border border-gray-200 rounded-b-xl p-1 mb-6">
          <div className="flex">
            <button
              onClick={() => setActiveTab('assessment')}
              className={`flex-1 px-6 py-3 text-sm font-medium rounded-lg transition-colors ${
                activeTab === 'assessment'
                  ? 'bg-green-100 text-green-800'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <div className="flex items-center justify-center space-x-2">
                <BarChart className="h-4 w-4" />
                <span>ASSESSMENT REPORT</span>
              </div>
            </button>
            <button
              onClick={() => setActiveTab('overall')}
              className={`flex-1 px-6 py-3 text-sm font-medium rounded-lg transition-colors ${
                activeTab === 'overall'
                  ? 'bg-green-100 text-green-800'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <div className="flex items-center justify-center space-x-2">
                <LineChart className="h-4 w-4" />
                <span>OVERALL REPORT</span>
              </div>
            </button>
            <button
              onClick={() => setActiveTab('competency')}
              className={`flex-1 px-6 py-3 text-sm font-medium rounded-lg transition-colors ${
                activeTab === 'competency'
                  ? 'bg-green-100 text-green-800'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <div className="flex items-center justify-center space-x-2">
                <Brain className="h-4 w-4" />
                <span>COMPETENCY ANALYSIS</span>
              </div>
            </button>
            {results.statistics.estimatedLexile != null && (
              <button
                onClick={() => setActiveTab('lexile')}
                className={`flex-1 px-6 py-3 text-sm font-medium rounded-lg transition-colors ${
                  activeTab === 'lexile'
                    ? 'bg-amber-100 text-amber-800'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <div className="flex items-center justify-center space-x-2">
                  <BookOpen className="h-4 w-4" />
                  <span>LEXILE REPORT</span>
                </div>
              </button>
            )}
          </div>
        </div>

        {/* Assessment Report Tab Content */}
        {activeTab === 'assessment' && (
          <>
            {/* DOK breakdown — from responses with dokLevel */}
            {(() => {
              const withDok = results.responses.filter((r: any) => r.dokLevel != null && r.dokLevel >= 1 && r.dokLevel <= 4);
              if (withDok.length === 0) return null;
              const dokNames: Record<number, string> = { 1: 'Recall', 2: 'Skill/Concept', 3: 'Strategic', 4: 'Extended' };
              const dokStats = [1, 2, 3, 4].map(level => {
                const set = withDok.filter((r: any) => r.dokLevel === level);
                const correct = set.filter((r: any) => r.isCorrect).length;
                const pct = set.length > 0 ? Math.round((correct / set.length) * 100) : 0;
                return { level, label: `DOK ${level} — ${dokNames[level]}`, total: set.length, correct, pct };
              }).filter(d => d.total > 0);
              if (dokStats.length === 0) return null;
              const colors: Record<number, string> = { 1: '#81c784', 2: '#4fc3f7', 3: '#ffb74d', 4: '#f06292' };
              return (
                <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-4">Depth of Knowledge (DOK) breakdown</h3>
                  <div className="space-y-3">
                    {dokStats.map(({ level, label, pct }) => (
                      <div key={level} className="flex items-center gap-3">
                        <div className="w-32 text-sm text-gray-600 flex-shrink-0">{label}</div>
                        <div className="flex-1 h-2.5 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${pct}%`, backgroundColor: colors[level] }}
                          />
                        </div>
                        <div className="w-9 text-right font-mono text-sm font-semibold" style={{ color: colors[level] }}>{pct}%</div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-sm text-gray-600 bg-gray-50 rounded-lg px-3 py-2">
                    Strongest at recall and skill-level questions. More practice in strategic and extended thinking will help you reach Advanced.
                  </p>
                </div>
              );
            })()}

            {/* Standards-level performance — from responses with standard */}
            {(() => {
              const withStandard = results.responses.filter((r: any) => r.standard && String(r.standard).trim());
              if (withStandard.length === 0) return null;
              const byStandard: Record<string, { correct: number; total: number; name?: string; code?: string }> = {};
              withStandard.forEach((r: any) => {
                const std = String(r.standard).trim();
                if (!byStandard[std]) byStandard[std] = { correct: 0, total: 0 };
                byStandard[std].total += 1;
                if (r.isCorrect) byStandard[std].correct += 1;
                if (r.competencyName && !byStandard[std].name) byStandard[std].name = r.competencyName;
                if (r.competencyCode && !byStandard[std].code) byStandard[std].code = r.competencyCode;
              });
              const rows = Object.entries(byStandard).map(([std, { correct, total, name, code }]) => {
                const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
                const band = pct >= 90 ? 'Mastered' : pct >= 70 ? 'Proficient' : pct >= 50 ? 'Developing' : 'Beginning';
                const action = pct >= 90 ? 'Enrichment' : pct >= 70 ? 'Maintain' : pct >= 50 ? 'Reinforce with practice' : 'Priority for instruction';
                return { standard: std, attempted: total, pct, band, action, competencyName: name, competencyCode: code };
              });
              if (rows.length === 0) return null;
              return (
                <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6 overflow-x-auto">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-4">Standards-level performance</h3>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-2 px-3 font-semibold text-gray-600">Standard / competency</th>
                        <th className="text-left py-2 px-3 font-semibold text-gray-600">Attempted</th>
                        <th className="text-left py-2 px-3 font-semibold text-gray-600">Score</th>
                        <th className="text-left py-2 px-3 font-semibold text-gray-600">Band</th>
                        <th className="text-left py-2 px-3 font-semibold text-gray-600">Suggested action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, i) => (
                        <tr key={i} className="border-b border-gray-100 hover:bg-gray-50">
                          <td className="py-2.5 px-3 bg-gray-50 rounded-sm">
                            <div className="font-medium text-gray-900">{row.competencyName || row.standard}</div>
                            {row.competencyName && (row.competencyCode || row.standard) && (
                              <div className="font-mono text-xs text-gray-500 mt-0.5">{row.competencyCode || row.standard}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">{row.attempted}</td>
                          <td className="py-2.5 px-3 font-mono font-semibold">{row.pct}%</td>
                          <td className="py-2.5 px-3">
                            <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
                              {row.band}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-gray-600">{row.action}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}

            {/* Performance Statistics Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-md transition-shadow">
              <div className="flex items-center space-x-3 mb-3">
                <div className="p-2 bg-emerald-100 rounded-lg">
                  <CheckCircle className="h-6 w-6 text-emerald-600" />
                </div>
                <div>
                  <div className="text-2xl font-bold text-emerald-900">{results.statistics.correctAnswers}</div>
                  <div className="text-sm text-emerald-700">Correct</div>
                </div>
              </div>
              <div className="text-emerald-800">
                <div className="text-lg font-semibold">{results.statistics.accuracy}% Accuracy</div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-md transition-shadow">
              <div className="flex items-center space-x-3 mb-3">
                <div className="p-2 bg-red-100 rounded-lg">
                  <XCircle className="h-6 w-6 text-red-600" />
                </div>
                <div>
                  <div className="text-2xl font-bold text-red-900">{results.statistics.incorrectAnswers}</div>
                  <div className="text-sm text-red-700">Incorrect</div>
                </div>
              </div>
              <div className="text-red-800">
                <div className="text-lg font-semibold">Need Improvement</div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-md transition-shadow">
              <div className="flex items-center space-x-3 mb-3">
                <div className="p-2 bg-blue-100 rounded-lg">
                  <Target className="h-6 w-6 text-blue-600" />
                </div>
                <div>
                  <div className="text-2xl font-bold text-blue-900">{results.statistics.totalQuestions}</div>
                  <div className="text-sm text-blue-700">Total Questions</div>
                </div>
              </div>
              <div className="text-blue-800">
                <div className="text-lg font-semibold">Adaptive Test</div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-gray-200 p-6 hover:shadow-md transition-shadow">
              <div className="flex items-center space-x-3 mb-3">
                <div className="p-2 bg-purple-100 rounded-lg">
                  <Clock className="h-6 w-6 text-purple-600" />
                </div>
                <div>
                  <div className="text-2xl font-bold text-purple-900">{results.assessment.duration}</div>
                  <div className="text-sm text-purple-700">Minutes</div>
                </div>
              </div>
              <div className="text-purple-800">
                <div className="text-lg font-semibold">Time Taken</div>
                <div className="text-sm">~{Math.round(results.assessment.duration / results.statistics.totalQuestions * 10) / 10} min/question</div>
              </div>
            </div>
          </div>

        {/* Competency Summary (if available) */}
        {results.competencyScores && results.competencyScores.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mb-8">
            <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center space-x-2">
              <Brain className="h-5 w-5 text-purple-600" />
              <span>Competency Summary</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {results.competencyScores.slice(0, 6).map((score) => (
                <div key={score.id} className="bg-gray-50 p-4 rounded-lg border">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="font-medium text-gray-900 text-sm">{score.competencyName}</h4>
                    <div className={`px-2 py-1 rounded-full text-xs font-medium ${
                      score.feedbackType === 'strong' ? 'bg-green-100 text-green-800' :
                      score.feedbackType === 'neutral' ? 'bg-yellow-100 text-yellow-800' :
                      'bg-red-100 text-red-800'
                    }`}>
                      {score.finalScore}%
                    </div>
                  </div>
                  <p className="text-xs text-gray-600 line-clamp-2">{score.feedbackText}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 text-center">
              <button
                onClick={() => setActiveTab('competency')}
                className="text-purple-600 hover:text-purple-700 text-sm font-medium"
              >
                View Detailed Competency Analysis →
              </button>
            </div>
          </div>
        )}

        {/* Difficulty Progression Chart / Performance Progression Chart */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-8">
          <div className="mb-6">
            <h3 className="text-lg font-bold text-gray-900 mb-2 flex items-center space-x-2 uppercase">
              <TrendingUp className="h-5 w-5 text-blue-600" />
              <span>Difficulty Progression</span>
            </h3>
            <p className="text-sm text-gray-600">
              Track how question difficulty adapted based on your performance
            </p>
          </div>
          <DifficultyProgressionChart
            data={results.difficultyProgression}
            currentRIT={results.statistics.currentRIT}
            previousRIT={results.statistics.previousRIT}
            mode={results.assessment.mode}
          />
        </div>

        {/* Previous Assessment Comparison */}
        {results.previousAssessment && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-8">
            <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center space-x-2 uppercase">
              <BarChart3 className="h-5 w-5 text-blue-600" />
              <span>Progress Comparison</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-gradient-to-br from-gray-50 to-gray-100 p-6 rounded-xl border-2 border-gray-200">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="font-bold text-gray-900 text-base">Previous Assessment</h4>
                  <Calendar className="h-5 w-5 text-gray-600" />
                </div>
                <div className="space-y-3">
                  <div className="flex justify-between items-center py-2 border-b border-gray-300">
                    <span className="text-sm text-gray-700 font-medium">Growth Metric Score:</span>
                    <span className="text-lg font-bold text-gray-900">{results.previousAssessment.ritScore}</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-gray-300">
                    <span className="text-sm text-gray-700 font-medium">Period:</span>
                    <span className="text-sm font-semibold text-gray-900">{results.previousAssessment.period}</span>
                  </div>
                  <div className="flex justify-between items-center py-2">
                    <span className="text-sm text-gray-700 font-medium">Year:</span>
                    <span className="text-sm font-semibold text-gray-900">{results.previousAssessment.year}</span>
                  </div>
                </div>
              </div>
              <div className="bg-gradient-to-br from-blue-50 to-blue-100 p-6 rounded-xl border-2 border-blue-300">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="font-bold text-blue-900 text-base">Current Assessment</h4>
                  <CheckCircle2 className="h-5 w-5 text-blue-600" />
                </div>
                <div className="space-y-3">
                  <div className="flex justify-between items-center py-2 border-b border-blue-300">
                    <span className="text-sm text-blue-800 font-medium">Growth Metric Score:</span>
                    <span className="text-lg font-bold text-blue-900">{results.statistics.currentRIT}</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-blue-300">
                    <span className="text-sm text-blue-800 font-medium">Period:</span>
                    <span className="text-sm font-semibold text-blue-900">{results.assessment.period}</span>
                  </div>
                  <div className="flex justify-between items-center py-2">
                    <span className="text-sm text-blue-800 font-medium">Year:</span>
                    <span className="text-sm font-semibold text-blue-900">{results.assessment.year}</span>
                  </div>
                </div>
              </div>
            </div>
            
            {/* Growth Indicator */}
            {ritChange && (
              <div className="mt-6 p-4 bg-gradient-to-r from-emerald-50 to-green-50 rounded-xl border-2 border-emerald-300">
                <div className="flex items-center justify-center space-x-3">
                  {ritChange.isPositive ? (
                    <TrendingUp className="h-6 w-6 text-emerald-600" />
                  ) : (
                    <TrendingDown className="h-6 w-6 text-red-600" />
                  )}
                  <div className="text-center">
                    <p className={`text-2xl font-bold ${ritChange.isPositive ? 'text-emerald-700' : 'text-red-700'}`}>
                      {ritChange.isPositive ? '+' : ''}{ritChange.value} points
                    </p>
                    <p className="text-sm text-gray-700 font-medium">
                      {ritChange.isPositive ? 'Growth' : 'Change'} from previous assessment ({ritChange.isPositive ? '+' : ''}{ritChange.percentage}%)
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Question-by-Question Breakdown */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-8">
          <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center space-x-2 uppercase">
            <BookOpen className="h-5 w-5 text-blue-600" />
            <span>Question Analysis</span>
          </h3>
          <div className="space-y-6">
            {results.responses.map((response, index) => (
              <div key={index} className="bg-white rounded-lg border-2 border-gray-200 overflow-hidden hover:shadow-md transition-shadow">
                {/* Question Header */}
                <div className={`px-6 py-4 flex items-center justify-between ${
                  response.isCorrect 
                    ? 'bg-emerald-50 border-b-2 border-emerald-200' 
                    : 'bg-red-50 border-b-2 border-red-200'
                }`}>
                  <div className="flex items-center space-x-4">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-base font-bold ${
                      response.isCorrect 
                        ? 'bg-emerald-500 text-white' 
                        : 'bg-red-500 text-white'
                    }`}>
                      {response.questionNumber}
                    </div>
                    <div className="flex items-center space-x-3">
                      {response.isCorrect ? (
                        <CheckCircle className="h-6 w-6 text-emerald-600" />
                      ) : (
                        <XCircle className="h-6 w-6 text-red-600" />
                      )}
                      <span className={`font-bold text-base ${
                        response.isCorrect ? 'text-emerald-800' : 'text-red-800'
                      }`}>
                        {response.isCorrect ? 'Correct' : 'Incorrect'}
                      </span>
                    </div>
                  </div>
                  <div className="text-sm font-medium text-gray-700 bg-white px-3 py-1 rounded-full border border-gray-300">
                    Difficulty: {response.difficulty}
                  </div>
                </div>

                {/* Question Content */}
                <div className="px-6 py-5">
                  {/* Special handling for FillInBlank - show question with answers integrated */}
                  {response.questionType === 'FillInBlank' && response.questionMetadata?.blanks && Array.isArray(response.selectedAnswer) ? (
                    <div className="text-gray-900 mb-4 text-base leading-relaxed w-full break-words">
                      {(() => {
                        // Parse question text and replace blanks with selected answers
                        let questionText = response.questionText || '';
                        const blanks = response.questionMetadata.blanks;
                        const selectedAnswers = response.selectedAnswer as number[];
                        
                        // Replace each blank placeholder sequentially
                        const blankPattern = /(___+|\[blank\]|\[BLANK\]|\{[0-9]+\})/gi;
                        let matchCount = 0;
                        
                        questionText = questionText.replace(blankPattern, (match) => {
                          if (matchCount < blanks.length && matchCount < selectedAnswers.length) {
                            const blank = blanks[matchCount];
                            const selectedIndex = selectedAnswers[matchCount];
                            const selectedText = blank.options && blank.options[selectedIndex] !== undefined
                              ? blank.options[selectedIndex]
                              : match;
                            
                            matchCount++;
                            return `<span class="font-bold underline text-blue-600 px-1">${selectedText}</span>`;
                          }
                          return match;
                        });
                        
                        return <div dangerouslySetInnerHTML={{ __html: questionText }} />;
                      })()}
                    </div>
                  ) : response.questionType === 'Matching' && response.questionMetadata ? (
                    // Special handling for Matching - show in table format
                    <div className="mb-4 w-full">
                      <div className="text-gray-900 mb-4 text-base leading-relaxed w-full break-words" dangerouslySetInnerHTML={{ __html: response.questionText }} />
                      <div className="mt-4 overflow-x-auto">
                        <table className="min-w-full border-2 border-gray-300 rounded-lg overflow-hidden">
                          <thead className="bg-gray-100">
                            <tr>
                              <th className="px-4 py-3 text-left text-sm font-bold text-gray-800 border-b-2 border-gray-300">Column A</th>
                              <th className="px-4 py-3 text-left text-sm font-bold text-gray-800 border-b-2 border-gray-300">Your Match (Column B)</th>
                              {!response.isCorrect && (
                                <th className="px-4 py-3 text-left text-sm font-bold text-emerald-700 border-b-2 border-gray-300">Correct Match</th>
                              )}
                            </tr>
                          </thead>
                          <tbody>
                            {(() => {
                              const leftItems = response.questionMetadata.leftItems || [];
                              const rightItems = response.questionMetadata.rightItems || [];
                              const selectedAnswers = Array.isArray(response.selectedAnswer) 
                                ? response.selectedAnswer as number[] 
                                : [];
                              
                              // Get correct pairs
                              let correctPairs: any[] = [];
                              if (response.correctAnswer) {
                                try {
                                  const correctData = typeof response.correctAnswer === 'string' 
                                    ? JSON.parse(response.correctAnswer) 
                                    : response.correctAnswer;
                                  
                                  if (Array.isArray(correctData)) {
                                    correctPairs = correctData;
                                  } else if (typeof correctData === 'string' && correctData.includes('-')) {
                                    correctPairs = correctData.split(',').map((pair: string) => {
                                      const [leftIdx, rightIdx] = pair.split('-').map(Number);
                                      return { left: leftIdx, right: rightIdx };
                                    });
                                  }
                                } catch (e) {
                                  console.error('Error parsing correct pairs:', e);
                                }
                              }
                              
                              return leftItems.map((leftItem: string, index: number) => {
                              const selectedRightIdx = selectedAnswers[index];
                              const selectedRightItem = rightItems[selectedRightIdx] || 'N/A';
                              
                              const correctPair = correctPairs.find((p: any) => p.left === index);
                              const correctRightItem = correctPair 
                                ? (rightItems[correctPair.right] || 'N/A')
                                : null;
                              
                              const isMatchCorrect = correctPair && correctPair.right === selectedRightIdx;
                              
                              return (
                                <tr key={index} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                                  <td className="px-4 py-2 text-sm text-gray-900 border-b border-gray-200">{leftItem}</td>
                                  <td className={`px-4 py-2 text-sm border-b border-gray-200 ${
                                    isMatchCorrect ? 'text-emerald-600 font-medium' : 'text-red-600 font-medium'
                                  }`}>
                                    {selectedRightItem}
                                  </td>
                                  {!response.isCorrect && (
                                    <td className="px-4 py-2 text-sm text-emerald-600 font-medium border-b border-gray-200">
                                      {correctRightItem}
                                    </td>
                                  )}
                                </tr>
                              );
                            });
                          })()}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  // Default display for other question types
                  <>
                    <div className="text-gray-900 mb-4 text-base leading-relaxed w-full" dangerouslySetInnerHTML={{ __html: response.questionText }} />
                    
                    {/* Answer Section */}
                    <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
                      <div className="grid grid-cols-1 gap-4">
                        <div className="flex items-start space-x-3">
                          <div className="flex-shrink-0 mt-1">
                            <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center">
                              <span className="text-xs font-bold text-blue-700">Y</span>
                            </div>
                          </div>
                          <div className="flex-1">
                            <span className="text-sm font-bold text-gray-700 block mb-1">Your Answer:</span>
                            <span className={`text-sm font-medium ${response.isCorrect ? 'text-emerald-600' : 'text-red-600'}`}>
                              {response.formattedSelectedAnswer !== undefined 
                                ? response.formattedSelectedAnswer 
                                : ((response.questionType === 'ShortAnswer' || response.questionType === 'Essay') 
                                  ? (typeof response.selectedAnswer === 'string' ? response.selectedAnswer : 'N/A')
                                  : (response.options && response.options[response.selectedAnswer as number] || 'N/A'))}
                            </span>
                          </div>
                        </div>
                        
                        {!response.isCorrect && response.questionType !== 'ShortAnswer' && response.questionType !== 'Essay' && (
                          <div className="flex items-start space-x-3 pt-3 border-t border-gray-300">
                            <div className="flex-shrink-0 mt-1">
                              <div className="w-6 h-6 rounded-full bg-emerald-100 flex items-center justify-center">
                                <CheckCircle className="w-4 h-4 text-emerald-700" />
                              </div>
                            </div>
                            <div className="flex-1">
                              <span className="text-sm font-bold text-gray-700 block mb-1">Correct Answer:</span>
                              <span className="text-sm font-medium text-emerald-600">
                                {response.formattedCorrectAnswer !== undefined 
                                  ? response.formattedCorrectAnswer 
                                  : (response.options && response.options[response.correctAnswer as number] || 'N/A')}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
                
                {/* Show AI Grading Reason for Short Answer and Essay */}
                {(response.questionType === 'ShortAnswer' || response.questionType === 'Essay') && response.aiGradingResult && (
                  <div className={`mt-4 p-4 rounded-lg border-2 ${
                    response.isCorrect 
                      ? 'bg-emerald-50 border-emerald-300' 
                      : 'bg-red-50 border-red-300'
                  }`}>
                    <div className="flex items-start space-x-3">
                      <Brain className={`h-5 w-5 mt-0.5 flex-shrink-0 ${
                        response.isCorrect ? 'text-emerald-600' : 'text-red-600'
                      }`} />
                      <div className="flex-1">
                        <p className={`text-sm font-bold mb-2 ${
                          response.isCorrect ? 'text-emerald-800' : 'text-red-800'
                        }`}>
                          AI Grading Feedback:
                        </p>
                        <p className={`text-sm leading-relaxed ${
                          response.isCorrect ? 'text-emerald-700' : 'text-red-700'
                        }`}>
                          {response.aiGradingResult.reason}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                
                {/* Show Feedback for non-essay/short-answer questions */}
                {response.questionType !== 'ShortAnswer' && response.questionType !== 'Essay' && (
                  <div className={`mt-4 p-4 rounded-lg border-2 ${
                    response.isCorrect 
                      ? 'bg-emerald-50 border-emerald-300' 
                      : 'bg-amber-50 border-amber-300'
                  }`}>
                    <div className="flex items-start space-x-3">
                      <div className={`mt-0.5 flex-shrink-0 ${
                        response.isCorrect ? 'text-emerald-600' : 'text-amber-600'
                      }`}>
                        {response.isCorrect ? (
                          <CheckCircle className="h-5 w-5" />
                        ) : (
                          <AlertCircle className="h-5 w-5" />
                        )}
                      </div>
                      <div className="flex-1">
                        <p className={`text-sm font-bold mb-1 ${
                          response.isCorrect ? 'text-emerald-800' : 'text-amber-800'
                        }`}>
                          Feedback:
                        </p>
                        <p className={`text-sm leading-relaxed ${
                          response.isCorrect ? 'text-emerald-700' : 'text-amber-700'
                        }`}>
                          {response.isCorrect 
                            ? (response.feedbackCorrect || 'Well done! You answered correctly.')
                            : (response.feedbackIncorrect || 'Review this concept and try again.')
                          }
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
            ))}
          </div>
        </div>

        {/* Performance Analysis Section */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-8">
          <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center space-x-2 uppercase">
            <Brain className="h-5 w-5 text-purple-600" />
            <span>Performance Analysis & Improvement</span>
          </h3>
          
          {analysisLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600"></div>
              <span className="ml-3 text-gray-600">Generating AI-powered analysis...</span>
            </div>
          ) : performanceAnalysis ? (
            <div className="space-y-6">
              {/* Top Row: Overall Analysis and Areas of Improvement Side by Side */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Overall Analysis */}
                <div className="bg-blue-50 rounded-lg p-6 border-l-4 border-blue-500">
                  <div className="flex items-start space-x-3 mb-4">
                    <BarChart3 className="h-6 w-6 text-blue-600 flex-shrink-0 mt-1" />
                    <h4 className="text-base font-bold text-gray-900">Overall Performance Analysis</h4>
                  </div>
                  <div className="space-y-3 ml-9">
                    {performanceAnalysis.overallAnalysis.map((point, index) => (
                      <div key={index} className="flex items-start space-x-3">
                        <div className="flex-shrink-0 w-1.5 h-1.5 rounded-full bg-blue-600 mt-2"></div>
                        <p className="text-sm text-gray-700 leading-relaxed flex-1">
                          {point}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Areas of Improvement */}
                <div className="bg-amber-50 rounded-lg p-6 border-l-4 border-amber-500">
                  <div className="flex items-start space-x-3 mb-4">
                    <AlertCircle className="h-6 w-6 text-amber-600 flex-shrink-0 mt-1" />
                    <h4 className="text-base font-bold text-gray-900">Areas of Improvement</h4>
                  </div>
                  <div className="space-y-3 ml-9">
                    {performanceAnalysis.areasOfImprovement.map((area, index) => (
                      <div key={index} className="flex items-start space-x-3">
                        <div className="flex-shrink-0 w-6 h-6 rounded-full bg-amber-200 flex items-center justify-center">
                          <span className="text-amber-800 text-xs font-bold">{index + 1}</span>
                        </div>
                        <p className="text-sm text-gray-700 leading-relaxed flex-1">{area}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bottom Row: Your Strengths and Study Tips Full Width */}
              {/* Your Strengths */}
              <div className="bg-emerald-50 rounded-lg p-6 border-l-4 border-emerald-500">
                <div className="flex items-start space-x-3 mb-4">
                  <CheckCircle className="h-6 w-6 text-emerald-600 flex-shrink-0 mt-1" />
                  <h4 className="text-base font-bold text-gray-900">Your Strengths</h4>
                </div>
                <p className="text-sm text-gray-700 leading-relaxed ml-9">
                  You're excelling in: <strong className="text-emerald-700">{performanceAnalysis.strengths.join(', ')}</strong>. Continue building on these strong foundations!
                </p>
              </div>

              {/* Study Tips */}
              <div className="bg-blue-50 rounded-lg p-6 border-l-4 border-blue-500">
                <div className="flex items-start space-x-3 mb-4">
                  <Lightbulb className="h-6 w-6 text-blue-600 flex-shrink-0 mt-1" />
                  <h4 className="text-base font-bold text-gray-900">Study Tips</h4>
                </div>
                <div className="space-y-3 ml-9">
                  {performanceAnalysis.studyTips.map((tip, index) => (
                    <div key={index} className="flex items-start space-x-3">
                      <div className="flex-shrink-0 w-1.5 h-1.5 rounded-full bg-blue-600 mt-2"></div>
                      <p className="text-sm text-gray-700 leading-relaxed flex-1">{tip}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-8 text-gray-500">
              <p>Performance analysis will be generated here.</p>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-4 justify-center mb-8">
          <button
            onClick={() => navigate('/dashboard')}
            className="flex items-center justify-center space-x-2 px-8 py-3 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-xl hover:from-blue-700 hover:to-blue-800 transition-all shadow-md hover:shadow-lg font-medium"
          >
            <span>View Progress Dashboard</span>
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
          </>
        )}

        {/* Overall Report Tab Content */}
        {activeTab === 'overall' && (
          <div className="space-y-8">
            {growthLoading ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8">
                <div className="flex items-center justify-center h-64">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
                </div>
              </div>
            ) : growthData ? (
              <>
                {/* Growth Chart */}
                <GrowthOverTimeChart data={growthData} userRole="student" />
                
                {/* Competency Growth Summary */}
                {competencyGrowthData.length > 0 && (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center space-x-2">
                      <Brain className="h-5 w-5 text-purple-600" />
                      <span>Competency Growth Overview</span>
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {competencyGrowthData.slice(0, 6).map((competency) => (
                        <div key={competency.competencyId} className="bg-gray-50 p-4 rounded-lg border">
                          <div className="flex items-center justify-between mb-2">
                            <h4 className="font-medium text-gray-900 text-sm">{competency.competencyName}</h4>
                            <div className={`px-2 py-1 rounded-full text-xs font-medium ${
                              competency.growthTrend === 'improving' ? 'bg-green-100 text-green-800' :
                              competency.growthTrend === 'declining' ? 'bg-red-100 text-red-800' :
                              'bg-blue-100 text-blue-800'
                            }`}>
                              {competency.averageScore}%
                            </div>
                          </div>
                          <div className="flex items-center space-x-2 mb-2">
                            {competency.growthTrend === 'improving' ? (
                              <TrendingUp className="h-4 w-4 text-green-600" />
                            ) : competency.growthTrend === 'declining' ? (
                              <TrendingDown className="h-4 w-4 text-red-600" />
                            ) : (
                              <Target className="h-4 w-4 text-blue-600" />
                            )}
                            <span className="text-xs text-gray-600 capitalize">{competency.growthTrend}</span>
                          </div>
                          <p className="text-xs text-gray-600 line-clamp-2">{competency.overallFeedback}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-4 text-center">
                      <button
                        onClick={() => setActiveTab('competency')}
                        className="text-purple-600 hover:text-purple-700 text-sm font-medium"
                      >
                        View Detailed Competency Analysis →
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8">
                <div className="text-center">
                  <p className="text-gray-600">Unable to load growth data.</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Competency Analysis Tab Content */}
        {activeTab === 'competency' && (
          <div className="space-y-8">
            {competencyLoading ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8">
                <div className="flex items-center justify-center h-64">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
                </div>
              </div>
            ) : competencyScores.length > 0 ? (
              <CompetencyAnalytics
                currentScores={competencyScores}
                growthData={competencyGrowthData}
                assessmentId={results?.assessment.id}
              />
            ) : (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8">
                <div className="text-center">
                  <div className="text-6xl mb-4">🧠</div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">No Competency Data Available</h3>
                  <p className="text-gray-600 mb-4">
                    Competency analysis is not available for this assessment yet.
                  </p>
                  <p className="text-sm text-gray-500">
                    This feature requires questions to be mapped to specific competencies.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Lexile Report Tab Content */}
        {activeTab === 'lexile' && results?.statistics?.estimatedLexile != null && (
          <div className="space-y-8">
            {lexileProgressionLoading ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8">
                <div className="flex items-center justify-center h-64">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-amber-600"></div>
                </div>
              </div>
            ) : lexileProgression ? (
              <>
                {/* Lexile summary cards — use stored values (results.statistics) so they match header/Quick Stats */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
                    <div className="flex items-center space-x-3 mb-2">
                      <div className="p-2 bg-amber-100 rounded-lg">
                        <BookOpen className="h-6 w-6 text-amber-600" />
                      </div>
                      <span className="text-sm font-medium text-gray-600">Estimated Lexile</span>
                    </div>
                    <p className="text-2xl font-bold text-amber-800">
                      {results.statistics.estimatedLexile != null ? `${Math.round(results.statistics.estimatedLexile)}L` : '—'}
                    </p>
                    <p className="text-xs text-gray-500 mt-1">Final reading level (IRT)</p>
                  </div>
                  <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
                    <div className="flex items-center space-x-3 mb-2">
                      <span className="text-sm font-medium text-gray-600">Lexile range</span>
                    </div>
                    <p className="text-lg font-semibold text-gray-800">
                      {results.statistics.estimatedLexileLow != null && results.statistics.estimatedLexileHigh != null
                        ? `${Math.round(results.statistics.estimatedLexileLow)}L – ${Math.round(results.statistics.estimatedLexileHigh)}L`
                        : '—'}
                    </p>
                    <p className="text-xs text-gray-500 mt-1">90% confidence interval</p>
                  </div>
                  <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
                    <div className="flex items-center space-x-3 mb-2">
                      <span className="text-sm font-medium text-gray-600">Questions</span>
                    </div>
                    <p className="text-2xl font-bold text-gray-800">{lexileProgression.progression?.length ?? 0}</p>
                    <p className="text-xs text-gray-500 mt-1">Used in Lexile estimation</p>
                  </div>
                </div>

                {/* Question-by-question Lexile progression chart */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                  <div className="mb-6">
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">Lexile After Each Question</h3>
                    <p className="text-gray-600 text-sm">
                      Estimated Lexile level after each question based on IRT (Item Response Theory). Each point shows your running reading-level estimate.
                    </p>
                  </div>
                  <div className="h-80">
                    <ResponsiveContainer width="100%" height="100%">
                      <RechartsLineChart
                        data={lexileProgression.progression.map((p, i) => ({
                          questionOrder: p.questionOrder,
                          questionNumber: (p.questionOrder ?? i + 1),
                          lexileAfter: Math.round(p.lexileAfter),
                          thetaAfter: p.thetaAfter,
                          questionLexile: p.questionLexile,
                          isCorrect: p.isCorrect
                        }))}
                        margin={{ top: 20, right: 30, left: 20, bottom: 20 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                        <XAxis
                          dataKey="questionNumber"
                          type="number"
                          domain={[1, 'dataMax']}
                          tick={{ fontSize: 12 }}
                          label={{ value: 'Question number', position: 'insideBottom', offset: -10 }}
                        />
                        <YAxis
                          tick={{ fontSize: 12 }}
                          label={{ value: 'Lexile (L)', angle: -90, position: 'insideLeft', offset: 10 }}
                        />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (!active || !payload?.length || !label) return null;
                            const d = payload[0].payload;
                            return (
                              <div className="bg-white p-4 rounded-lg shadow-lg border border-gray-200">
                                <p className="font-medium text-gray-900">Question {d.questionNumber}</p>
                                <p className="text-gray-600">Lexile after: <span className="font-medium">{d.lexileAfter}L</span></p>
                                <p className="text-gray-600 text-sm">Question Lexile: {d.questionLexile}L</p>
                                <p className="text-sm mt-1">
                                  {d.isCorrect ? (
                                    <span className="text-emerald-600 font-medium">Correct</span>
                                  ) : (
                                    <span className="text-red-600 font-medium">Incorrect</span>
                                  )}
                                </p>
                              </div>
                            );
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="lexileAfter"
                          stroke="#b45309"
                          strokeWidth={2}
                          dot={{ r: 4, fill: '#b45309' }}
                          activeDot={{ r: 6, stroke: '#92400e', strokeWidth: 2 }}
                        />
                        {results.statistics.estimatedLexile != null && (
                          <ReferenceLine
                            y={Math.round(results.statistics.estimatedLexile)}
                            stroke="#6b7280"
                            strokeDasharray="5 5"
                            strokeWidth={1}
                            label={{ value: `Final: ${Math.round(results.statistics.estimatedLexile)}L`, position: 'insideTopRight', fill: '#6b7280', fontSize: 12 }}
                          />
                        )}
                      </RechartsLineChart>
                    </ResponsiveContainer>
                  </div>
                  <p className="text-xs text-gray-500 mt-4">
                    This is the running estimated Lexile after each question (IRT); it is not the question&apos;s own Lexile.
                  </p>
                </div>
              </>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8">
                <div className="text-center">
                  <div className="text-6xl mb-4">📖</div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">Lexile Progression Unavailable</h3>
                  <p className="text-gray-600">
                    Question-by-question Lexile data could not be loaded for this assessment.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default ResultsPage;