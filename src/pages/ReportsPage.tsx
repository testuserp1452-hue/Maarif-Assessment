import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import Navigation from '../components/Navigation';
import StudentSidebar from '../components/StudentSidebar';
import { studentAPI } from '../services/api';
import { 
  Calculator,
  BookOpen,
  Globe,
  Beaker,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceLine, BarChart, Bar, Cell } from 'recharts';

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
  subjectName?: string;
  subjectId?: number;
}


interface ComparisonData {
  percentile: number;
  percentileAllSubjects?: number;
  stateAchievement: string;
  collegeReadiness: number;
  gradeAverage: number;
  schoolAverage: number;
  nationalAverage: number;
  currentScore?: number;
  averageScore?: number;
}

// Helper functions for band classification
const getBandFromScore = (score: number): { label: string; color: string; bgColor: string } => {
  if (score >= 300) return { label: 'Advanced', color: '#ab47bc', bgColor: 'rgba(171,71,188,0.15)' };
  if (score >= 250) return { label: 'Proficient', color: '#81c784', bgColor: 'rgba(129,199,132,0.15)' };
  if (score >= 200) return { label: 'Approaching', color: '#4fc3f7', bgColor: 'rgba(79,195,247,0.15)' };
  if (score >= 150) return { label: 'Developing', color: '#ffb74d', bgColor: 'rgba(255,183,77,0.15)' };
  return { label: 'Beginning', color: '#f06292', bgColor: 'rgba(240,98,146,0.15)' };
};

const getScorePosition = (score: number): number => {
  // Score range: 100-350
  // Position as percentage: (score - 100) / (350 - 100) * 100
  return ((score - 100) / 250) * 100;
};

const getGrowthFromLast = (currentScore: number, previousScore: number): number => {
  return currentScore - previousScore;
};

const ReportsPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  
  // Data states
  const [subjectScores, setSubjectScores] = useState<SubjectScore[]>([]);
  const [competencies, setCompetencies] = useState<CompetencyData[]>([]);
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
  const [expandedCompetencies, setExpandedCompetencies] = useState<Set<string>>(new Set());
  const [previousScores, setPreviousScores] = useState<{ [key: number]: number }>({});
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('All Subjects');
  const [allCompetenciesBySubject, setAllCompetenciesBySubject] = useState<{ [key: string]: CompetencyData[] }>({});
  const [dokDataBySubject, setDokDataBySubject] = useState<{ [key: string]: { [dokLevel: number]: { total: number; correct: number; pct: number } } }>({});
  const [allSubjectsAverageScore, setAllSubjectsAverageScore] = useState<number>(0);
  const [calculatedPercentile, setCalculatedPercentile] = useState<number>(0);
  const [competencyFocusRecommendation, setCompetencyFocusRecommendation] = useState<string>('');
  const [competencyFocusLoading, setCompetencyFocusLoading] = useState<boolean>(false);

  useEffect(() => {
    loadReportData();
  }, []);

  const loadReportData = async () => {
    try {
      setLoading(true);
      
      // Fetch dashboard data
      const data = await studentAPI.getDashboardData();
      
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
          const sortedAssessments = [...subject.assessments].sort((a, b) => {
            const dateA = new Date(a.dateTaken || a.date_taken || 0).getTime();
            const dateB = new Date(b.dateTaken || b.date_taken || 0).getTime();
            return dateB - dateA;
          });
          
          // Add all assessments to the collection with proper field mapping
          subject.assessments.forEach((assessment: any) => {
            allAssessmentsData.push({
              ...assessment,
              id: assessment.id,
              dateTaken: assessment.dateTaken || assessment.date_taken,
              ritScore: assessment.ritScore || assessment.rit_score || 0,
              assessmentPeriod: assessment.assessmentPeriod || assessment.assessment_period,
              subjectName: subject.subjectName,
              subjectId: subject.subjectId
            });
          });
          
          // Get the MOST RECENT assessment (first after sorting by date descending)
          const latestAssessment = sortedAssessments[0];
          const score = latestAssessment.ritScore || latestAssessment.rit_score || 0;
          const iconData = subjectIcons[subject.subjectName] || { icon: BookOpen, color: 'text-gray-600', bgColor: 'bg-gray-500' };
          
          // Only add subjects that have valid scores
          if (score > 0) {
          scores.push({
            subjectId: subject.subjectId,
            subjectName: subject.subjectName,
            score: score,
            icon: iconData.icon,
            color: iconData.color,
            bgColor: iconData.bgColor
          });
          }
        }
      });
      
      setSubjectScores(scores);
      setAllAssessments(allAssessmentsData);
      
      // Calculate average score across all subjects after scores are set
      if (scores.length > 0) {
        const totalScore = scores.reduce((sum, subject) => sum + subject.score, 0);
        const averageScore = Math.round(totalScore / scores.length);
        setAllSubjectsAverageScore(averageScore);
        
        // Use percentile from API - backend calculates percentile based on average scores for "All Subjects"
        // The API returns percentileAllSubjects which is calculated based on average scores across all subjects
        const percentile = comparisonDataFromAPI.percentileAllSubjects || comparisonDataFromAPI.percentile || 0;
        setCalculatedPercentile(percentile);
      }
      
      // Track previous scores for growth calculation
      const prevScores: { [key: number]: number } = {};
      data.forEach((subject: any) => {
        if (subject.assessments && subject.assessments.length > 1) {
          const sortedAssessments = [...subject.assessments].sort((a, b) => {
            const dateA = new Date(a.dateTaken || a.date_taken || 0).getTime();
            const dateB = new Date(b.dateTaken || b.date_taken || 0).getTime();
            return dateB - dateA;
          });
          const previousAssessment = sortedAssessments[1];
          const prevScore = previousAssessment.ritScore || previousAssessment.rit_score || 0;
          if (prevScore > 0) {
            prevScores[subject.subjectId] = prevScore;
          }
        }
      });
      setPreviousScores(prevScores);
      
      // Comparison data is already fetched from API at the beginning
      // No need to recalculate here
      
      // Load competencies from the MOST RECENT assessment for each subject
      // Use the first subject (or primary subject) for the competency breakdown
      const allCompetencies: CompetencyData[] = [];
      
      if (scores.length > 0 && allAssessmentsData.length > 0) {
        // Get the most recent assessment for the first subject (primary subject)
        const primarySubjectId = scores[0].subjectId;
        const primarySubjectAssessments = allAssessmentsData
          .filter(a => a.subjectId === primarySubjectId)
          .sort((a, b) => 
            new Date(b.dateTaken || b.date_taken).getTime() - new Date(a.dateTaken || a.date_taken).getTime()
          );
        
        if (primarySubjectAssessments.length > 0) {
          const mostRecentAssessment = primarySubjectAssessments[0];
        
        try {
          const competencyData = await studentAPI.getCompetencyScores(mostRecentAssessment.id);
            if (competencyData && Array.isArray(competencyData)) {
          allCompetencies.push(...competencyData);
            }
        } catch (error) {
          console.error('Failed to load competencies for latest assessment:', mostRecentAssessment.id, error);
          }
        }
      }
      
      // Sort competencies by score (lowest first for focus areas)
      const sortedCompetencies = allCompetencies.sort((a, b) => {
        const scoreA = a.finalScore || a.score || 0;
        const scoreB = b.finalScore || b.score || 0;
        return scoreA - scoreB;
      });
      
      setCompetencies(sortedCompetencies);
      
      // Generate growth over time data from all assessments - group by subject
      const growthDataBySubject: { [key: string]: any[] } = {};
      
      allAssessmentsData.forEach((assessment: any) => {
        const subjectName = assessment.subjectName;
        const dateStr = assessment.dateTaken || assessment.date_taken;
        if (!dateStr) return; // Skip if no date
        
        const date = new Date(dateStr);
        if (isNaN(date.getTime())) return; // Skip if invalid date
        
        const score = assessment.ritScore || assessment.rit_score || 0;
        if (score <= 0) return; // Skip if no valid score
        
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
      
      // Fetch DOK data for all subjects
      const dokBySubject: { [key: string]: { [dokLevel: number]: { total: number; correct: number; pct: number } } } = {};
      
      // Initialize DOK data structure for all subjects (to ensure all are shown)
      scores.forEach(subject => {
        dokBySubject[subject.subjectName] = {
          1: { total: 0, correct: 0, pct: 0 },
          2: { total: 0, correct: 0, pct: 0 },
          3: { total: 0, correct: 0, pct: 0 },
          4: { total: 0, correct: 0, pct: 0 }
        };
      });
      
      // Fetch DOK breakdown for each subject's most recent assessment
      for (const subject of scores) {
        const subjectAssessments = allAssessmentsData
          .filter(a => a.subjectId === subject.subjectId)
          .sort((a, b) => 
            new Date(b.dateTaken || b.date_taken || 0).getTime() - new Date(a.dateTaken || a.date_taken || 0).getTime()
          );
        
        if (subjectAssessments.length > 0) {
          const mostRecent = subjectAssessments[0];
          console.log(`Fetching DOK data for ${subject.subjectName} from assessment ID: ${mostRecent.id}`);
          try {
            const detailedResults = await studentAPI.getDetailedResults(mostRecent.id);
              console.log(`Detailed results for ${subject.subjectName}:`, {
                assessmentId: mostRecent.id,
                totalResponses: detailedResults?.responses?.length || 0,
                assessmentInfo: detailedResults?.assessment,
                firstFewResponses: detailedResults?.responses?.slice(0, 3)
              });
            
            if (detailedResults && detailedResults.responses) {
              // Log first few responses to see structure
              if (detailedResults.responses.length > 0) {
                console.log(`Sample response for ${subject.subjectName}:`, {
                  firstResponse: detailedResults.responses[0],
                  allKeys: Object.keys(detailedResults.responses[0] || {})
                });
              }
              
              // Check for DOK level in various possible field names
              const withDok = detailedResults.responses.filter((r: any) => {
                const dokLevel = r.dokLevel || r.dok_level || r.dokLevelValue;
                return dokLevel != null && dokLevel >= 1 && dokLevel <= 4;
              }).map((r: any) => ({
                ...r,
                dokLevel: r.dokLevel || r.dok_level || r.dokLevelValue
              }));
              
              console.log(`${subject.subjectName} - Total responses:`, detailedResults.responses.length);
              console.log(`${subject.subjectName} - Responses with DOK:`, withDok.length);
              console.log(`${subject.subjectName} - DOK breakdown:`, {
                dok1: withDok.filter((r: any) => r.dokLevel === 1).length,
                dok2: withDok.filter((r: any) => r.dokLevel === 2).length,
                dok3: withDok.filter((r: any) => r.dokLevel === 3).length,
                dok4: withDok.filter((r: any) => r.dokLevel === 4).length
              });
              
              // Calculate stats for each DOK level (1-4)
              for (let level = 1; level <= 4; level++) {
                const set = withDok.filter((r: any) => r.dokLevel === level);
                const correct = set.filter((r: any) => r.isCorrect === true || r.isCorrect === 1).length;
                const pct = set.length > 0 ? Math.round((correct / set.length) * 100) : 0;
                
                console.log(`${subject.subjectName} - DOK ${level}:`, {
                  total: set.length,
                  correct,
                  pct,
                  sample: set.length > 0 ? {
                    isCorrect: set[0].isCorrect,
                    dokLevel: set[0].dokLevel
                  } : null
                });
                
                // Update DOK stats for this subject and level
                if (dokBySubject[subject.subjectName]) {
                  dokBySubject[subject.subjectName][level] = { 
                    total: set.length, 
                    correct, 
                    pct 
                  };
                }
              }
      } else {
              console.warn(`No responses found for ${subject.subjectName} assessment ${mostRecent.id}`);
              console.warn(`Detailed results structure:`, detailedResults);
      }
    } catch (error) {
            console.error(`Failed to load DOK data for ${subject.subjectName}:`, error);
            // Keep default 0 values if fetch fails
          }
        } else {
          console.warn(`No assessments found for ${subject.subjectName}`);
        }
        // If no assessments, keep default 0 values
      }
      
      console.log('Final DOK data by subject:', dokBySubject);
      
      setDokDataBySubject(dokBySubject);
      
    } catch (error) {
      console.error('Failed to load report data:', error);
    } finally {
      setLoading(false);
    }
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
    competencies.forEach(c => {
      if (c.competencyCode) allCodes.add(c.competencyCode);
    });
    setExpandedCompetencies(allCodes);
  };

  const collapseAllCompetencies = () => {
    setExpandedCompetencies(new Set());
  };

  // Fetch competencies when subject filter changes
  useEffect(() => {
    const fetchCompetenciesForSubject = async () => {
      if (selectedSubjectFilter === 'All Subjects') {
        // For "All Subjects", fetch competencies from all subjects
        const competenciesBySubject: { [key: string]: CompetencyData[] } = {};
        const allCompetenciesList: CompetencyData[] = [];
        
        // Fetch competencies for each subject
        for (const subject of subjectScores) {
          const subjectAssessments = allAssessments
            .filter(a => a.subjectId === subject.subjectId)
            .sort((a, b) => 
              new Date(b.dateTaken || b.date_taken || 0).getTime() - new Date(a.dateTaken || a.date_taken || 0).getTime()
            );
          
          if (subjectAssessments.length > 0) {
            try {
              const competencyData = await studentAPI.getCompetencyScores(subjectAssessments[0].id);
              if (competencyData && Array.isArray(competencyData)) {
                // Add subject name to each competency
                const competenciesWithSubject = competencyData.map((comp: any) => ({
                  ...comp,
                  subjectName: subject.subjectName,
                  subjectId: subject.subjectId
                }));
                competenciesBySubject[subject.subjectName] = competenciesWithSubject;
                allCompetenciesList.push(...competenciesWithSubject);
      }
    } catch (error) {
              console.error(`Failed to load competencies for ${subject.subjectName}:`, error);
            }
          }
        }
        
        setAllCompetenciesBySubject(competenciesBySubject);
        // Sort all competencies by score (lowest first for focus areas)
        const sorted = allCompetenciesList.sort((a, b) => {
          const scoreA = a.finalScore || a.score || 0;
          const scoreB = b.finalScore || b.score || 0;
          return scoreA - scoreB;
        });
        setCompetencies(sorted);
    } else {
        // For specific subject, fetch competencies for that subject
        const filteredSubject = subjectScores.find(s => 
          s.subjectName.toLowerCase() === selectedSubjectFilter.toLowerCase()
        );
        
        if (filteredSubject) {
          const filteredAssessments = allAssessments.filter(a => 
            a.subjectId === filteredSubject.subjectId
          );
          
          if (filteredAssessments.length > 0) {
            const sortedAssessments = [...filteredAssessments].sort((a, b) => 
              new Date(b.dateTaken || b.date_taken || 0).getTime() - new Date(a.dateTaken || a.date_taken || 0).getTime()
            );
            const mostRecent = sortedAssessments[0];
            
            try {
              const competencyData = await studentAPI.getCompetencyScores(mostRecent.id);
              if (competencyData && Array.isArray(competencyData)) {
                const sorted = competencyData.sort((a, b) => {
                  const scoreA = a.finalScore || a.score || 0;
                  const scoreB = b.finalScore || b.score || 0;
                  return scoreA - scoreB;
                });
                setCompetencies(sorted);
              }
            } catch (error) {
              console.error('Failed to load competencies:', error);
              setCompetencies([]);
            }
          }
        }
      }
    };

    if (subjectScores.length > 0 && allAssessments.length > 0) {
      fetchCompetenciesForSubject();
    }
  }, [selectedSubjectFilter, subjectScores, allAssessments]);

  // Fetch AI-generated competency focus recommendations when competencies are loaded
  useEffect(() => {
    const fetchCompetencyFocusRecommendations = async () => {
      if (competencies.length === 0) {
        setCompetencyFocusRecommendation('');
        return;
      }

      try {
        setCompetencyFocusLoading(true);
        const data = await studentAPI.getCompetencyFocusRecommendations();
        if (data && data.suggestedFocus) {
          setCompetencyFocusRecommendation(data.suggestedFocus);
        }
      } catch (error) {
        console.error('Failed to fetch competency focus recommendations:', error);
        // Fallback to empty string - will show default text
        setCompetencyFocusRecommendation('');
      } finally {
        setCompetencyFocusLoading(false);
      }
    };

    fetchCompetencyFocusRecommendations();
  }, [competencies]);

  // Get filtered data based on selected subject
  const getFilteredData = () => {
    if (selectedSubjectFilter === 'All Subjects') {
      return {
        subjectScores: subjectScores,
        assessments: allAssessments,
        competencies: competencies,
        primarySubject: subjectScores[0] || null,
        subjectName: 'All Subjects'
      };
    } else {
      const filteredSubject = subjectScores.find(s => 
        s.subjectName.toLowerCase() === selectedSubjectFilter.toLowerCase()
      );
      
      if (!filteredSubject) {
        return {
          subjectScores: [],
          assessments: [],
          competencies: competencies,
          primarySubject: null,
          subjectName: selectedSubjectFilter
        };
      }

      const filteredAssessments = allAssessments.filter(a => 
        a.subjectId === filteredSubject.subjectId
      );

      return {
        subjectScores: [filteredSubject],
        assessments: filteredAssessments,
        competencies: competencies,
        primarySubject: filteredSubject,
        subjectName: filteredSubject.subjectName
      };
    }
  };

  const filteredData = getFilteredData();

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Navigation />
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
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
          <div className="w-full px-8 py-7">
            {/* Topbar */}
            <div className="mb-6 bg-white border-b border-gray-200 rounded-lg shadow-sm p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-2xl font-serif text-gray-900">My Reports</h1>
                  <p className="text-sm mt-1 text-gray-600">
                     {user?.grade?.display_name || '5'} · 2024-25 Academic Year
                  </p>
              </div>
              <div className="flex gap-3">
                  <select 
                    className="px-3 py-2 rounded-lg text-sm bg-white border border-gray-300 text-gray-900"
                  >
                    <option>2024-25</option>
                    <option>2023-24</option>
                    <option>2022-23</option>
                  </select>
                </div>
                          </div>
                          </div>

            {/* My Reports Section */}
            <div className="mb-6">
              {filteredData.subjectScores.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
                  {filteredData.subjectScores.map((subject) => {
                    const band = getBandFromScore(subject.score);
                    const position = getScorePosition(subject.score);
                    const growth = previousScores[subject.subjectId] 
                      ? getGrowthFromLast(subject.score, previousScores[subject.subjectId])
                      : null;
                    
                    return (
                      <div 
                        key={subject.subjectId} 
                        onClick={() => navigate(`/reports/subject/${subject.subjectId}`)}
                        className="rounded-xl p-5 cursor-pointer transition-all hover:shadow-lg bg-white border border-gray-200"
                        style={{ 
                          position: 'relative',
                          overflow: 'hidden'
                        }}
                      >
                        {/* Top border accent */}
                        <div 
                          className="absolute top-0 left-0 right-0 h-1 rounded-t-xl"
                          style={{ background: subject.subjectName === 'English' ? '#4fc3f7' : 
                                          subject.subjectName === 'Mathematics' ? '#81c784' : '#ffb74d' }}
                        />
                        
                        <div className="text-xs font-bold uppercase mb-3 tracking-wider text-gray-600">
                          {subject.subjectName}
                          </div>
                        
                        <div className="text-5xl font-serif mb-2 text-gray-900">
                          {subject.score}
                        </div>
                        
                        <div className="mb-3">
                          <span 
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                            style={{ background: band.bgColor, color: band.color }}
                          >
                            ● {band.label}
                          </span>
                      </div>
                        
                        <div className="flex items-center gap-1.5 mb-4 text-xs text-gray-600">
                          <div className="w-1.5 h-1.5 rounded-full" style={{ background: '#4fc3f7' }}></div>
                          {subject.subjectName === 'English' ? 'CCSS ELA & Lexile' :
                           subject.subjectName === 'Mathematics' ? 'CCSS Math & DOK' :
                           subject.subjectName === 'Science' ? 'NGSS & DOK' : 'Standards'}
                  </div>
                  
                        {/* Scale Bar */}
                        <div className="mb-2">
                          <div 
                            className="h-2 rounded relative"
                            style={{
                              background: 'linear-gradient(to right, #f06292 0%, #f06292 10%, #ffb74d 10%, #ffb74d 30%, #4fc3f7 30%, #4fc3f7 50%, #81c784 50%, #81c784 76%, #ab47bc 76%, #ab47bc 100%)'
                            }}
                          >
                            <div
                              className="absolute -top-1 w-4 h-4 rounded-full border-2"
                              style={{
                                left: `${Math.min(100, Math.max(0, position))}%`,
                                background: 'white',
                                borderColor: '#f3f4f6',
                                boxShadow: `0 0 0 2px ${band.color}`,
                                transform: 'translateX(-50%)'
                              }}
                            />
                    </div>
                          <div className="flex justify-between text-xs mt-1 font-mono text-gray-500">
                            <span>100</span>
                            <span>200</span>
                            <span>300</span>
                            <span>350</span>
                    </div>
                    </div>
                        
                        {/* Growth indicator */}
                        {growth !== null && (
                          <div className="mt-3 flex items-center gap-2">
                            <span 
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold"
                              style={{ 
                                background: growth >= 0 ? 'rgba(129,199,132,0.15)' : 'rgba(240,98,146,0.15)',
                                color: growth >= 0 ? '#81c784' : '#f06292'
                              }}
                            >
                              {growth >= 0 ? '↑' : '↓'} {growth >= 0 ? '+' : ''}{growth} from last
                            </span>
                    </div>
                        )}
                  </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-12 rounded-xl bg-white border border-gray-200">
                  <p className="text-gray-600">No assessment data available</p>
                  <p className="text-sm mt-2 text-gray-500">Complete assessments to see your scores and progress</p>
                </div>
              )}
            </div>

            {/* DOK Level Comparison and Comparison Section */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6 items-stretch">
              {/* DOK Level Comparison - All Subjects */}
              <div className="rounded-xl p-6 bg-white border border-gray-200 shadow-sm">
                <div className="text-xs font-semibold uppercase mb-4 tracking-wider text-gray-600">
                  DOK Level Comparison — All Subjects
                      </div>
                      
                {subjectScores.length > 0 ? (
                  <div className="space-y-4">
                    {[1, 2, 3, 4].map((dokLevel) => {
                      const dokNames: Record<number, string> = { 
                        1: 'Recall', 
                        2: 'Skill/Concept', 
                        3: 'Strategic', 
                        4: 'Extended' 
                      };
                      const dokColors: Record<number, string> = { 
                        1: '#81c784', 
                        2: '#4fc3f7', 
                        3: '#ffb74d', 
                        4: '#f06292' 
                      };
                      
                      return (
                        <div key={dokLevel} className="pb-3 border-b border-gray-100 last:border-0 last:pb-0">
                          <div className="text-xs font-semibold mb-2.5 text-gray-700">
                            DOK {dokLevel} — {dokNames[dokLevel]}
                      </div>
                           <div className="space-y-2">
                             {subjectScores.map((subject) => {
                               const subjectDok = dokDataBySubject[subject.subjectName];
                               const dokStat = subjectDok && subjectDok[dokLevel];
                               
                               // Show all subjects, even if they have no data (show 0%)
                               const pct = dokStat ? dokStat.pct : 0;
                               const total = dokStat ? dokStat.total : 0;
                               const correct = dokStat ? dokStat.correct : 0;
                               
                               // Debug logging
                               if (dokLevel === 1 && subject.subjectName === 'Mathematics') {
                                 console.log(`DOK ${dokLevel} for ${subject.subjectName}:`, {
                                   pct,
                                   total,
                                   correct,
                                   dokStat,
                                   subjectDok
                                 });
                               }
                               
                               return (
                                 <div key={subject.subjectId} className="flex items-center gap-2.5 text-sm">
                                   <div className="w-24 text-xs text-gray-600 flex-shrink-0">
                                     {subject.subjectName === 'Mathematics' ? 'Maths' : subject.subjectName}
                                   </div>
                                   <div className="flex-1 h-2 rounded bg-gray-200">
                                     <div 
                                       className="h-full rounded transition-all duration-500"
                                       style={{ 
                                         width: `${Math.max(0, Math.min(100, pct))}%`,
                                         backgroundColor: dokColors[dokLevel]
                                       }}
                                     />
                                   </div>
                                   <div className="w-9 text-right font-mono text-xs font-semibold" style={{ color: dokColors[dokLevel] }}>
                                     {pct}%
                                   </div>
                                   {total > 0 && (
                                     <div className="text-xs text-gray-500 ml-2">
                                       ({correct}/{total})
                            </div>
                      )}
                      </div>
                               );
                             })}
                           </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-8 text-sm text-gray-500">
                    No assessment data available. Complete assessments to see DOK level performance.
                        </div>
                      )}
              </div>

              {/* How You Compare */}
              {(filteredData.primarySubject || selectedSubjectFilter === 'All Subjects') && (
                <div className="rounded-xl p-6 bg-white border border-gray-200 shadow-sm h-full flex flex-col">
                  <div className="text-xs font-semibold uppercase mb-4 tracking-wider text-gray-600">
                    {selectedSubjectFilter === 'All Subjects' ? 'All Subjects' : filteredData.subjectName}
                  </div>
                  
                  {/* Percentile Rank Section */}
                  <div className="mb-6">
                    <div className="text-xs mb-1.5 text-gray-600">Percentile rank</div>
                    <div className="flex items-baseline gap-2 mb-2">
                      <span className="text-4xl font-serif text-gray-900">
                        {(() => {
                          if (selectedSubjectFilter === 'All Subjects') {
                            return calculatedPercentile > 0 ? calculatedPercentile : 0;
                              } else {
                            return comparisonData.percentile > 0 ? comparisonData.percentile : 0;
                              }
                        })()}th
                      </span>
                      <span className="text-sm text-gray-600">percentile</span>
                        </div>
                    {(() => {
                      const percentile = selectedSubjectFilter === 'All Subjects' ? calculatedPercentile : comparisonData.percentile;
                      return percentile > 0 ? (
                        <>
                          <div className="relative h-2 rounded-full mb-1 bg-gray-200">
                            <div 
                              className="absolute h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${Math.min(100, percentile)}%`,
                                background: 'linear-gradient(to right, #d1d5db, #4fc3f7)'
                              }}
                            />
                            <div
                              className="absolute -top-1 w-4 h-4 rounded-full border-2 shadow-sm"
                              style={{
                                left: `${Math.min(100, percentile)}%`,
                                background: '#4fc3f7',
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
                        <div className="text-xs text-gray-500 mt-2">Percentile data not available</div>
                      );
                    })()}
            </div>

                  {/* Comparative Graph Section */}
                  <div className="flex-1 min-h-0">
                    <div className="text-xs mb-3 text-gray-600 font-semibold">Score Comparison</div>
                    <div className="h-64">
                      {(() => {
                        const studentScore = selectedSubjectFilter === 'All Subjects' 
                          ? allSubjectsAverageScore 
                          : (filteredData.primarySubject ? filteredData.primarySubject.score : 0);
                        
                        if (studentScore === 0) {
                          return (
                            <div className="flex items-center justify-center h-full text-sm text-gray-500">
                              No score data available
                  </div>
                          );
                        }
                        
                        // Prepare data for bar chart
                        const chartData = [
                          {
                            name: selectedSubjectFilter === 'All Subjects' ? 'Your Avg' : 'Your Score',
                            value: studentScore,
                            color: '#4fc3f7'
                          },
                          ...(comparisonData.gradeAverage > 0 ? [{
                            name: 'Grade Avg',
                            value: comparisonData.gradeAverage,
                            color: '#9ca3af'
                          }] : []),
                          ...(comparisonData.schoolAverage > 0 ? [{
                            name: 'School Avg',
                            value: comparisonData.schoolAverage,
                            color: '#6b7280'
                          }] : []),
                          ...(comparisonData.nationalAverage > 0 ? [{
                            name: 'National Avg',
                            value: comparisonData.nationalAverage,
                            color: '#4b5563'
                          }] : [])
                        ];
                        
                        return (
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart 
                              data={chartData}
                              margin={{ top: 20, right: 30, left: 20, bottom: 40 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                              <XAxis 
                                dataKey="name" 
                                tick={{ fontSize: 11, fill: '#6b7280' }}
                                stroke="#d1d5db"
                                angle={-15}
                                textAnchor="end"
                                height={60}
                              />
                              <YAxis 
                                domain={[0, 350]}
                                tick={{ fontSize: 11, fill: '#6b7280' }}
                                stroke="#d1d5db"
                                label={{ value: 'Score', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280', fontSize: 11 } }}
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
                                formatter={(value: any) => [value, 'Score']}
                              />
                              <Bar 
                                dataKey="value" 
                                radius={[4, 4, 0, 0]}
                                label={{ position: 'top', formatter: (v: any) => v, fontSize: 11, fill: '#6b7280' }}
                              >
                                {chartData.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={entry.color} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        );
                      })()}
                      </div>
                    </div>
                    
                  {/* Score Details */}
                  <div className="mt-4 space-y-2 border-t border-gray-100 pt-4">
                    {(() => {
                      const studentScore = selectedSubjectFilter === 'All Subjects' 
                        ? allSubjectsAverageScore 
                        : (filteredData.primarySubject ? filteredData.primarySubject.score : 0);
                      
                      if (studentScore === 0) return null;
                      
                      return (
                        <>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-gray-600">
                              {selectedSubjectFilter === 'All Subjects' ? 'Your avg score' : 'Your score'}
                        </span>
                            <span className="font-mono font-semibold text-gray-900">{studentScore}</span>
                      </div>
                          {comparisonData.gradeAverage > 0 && (
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-gray-600">Grade avg</span>
                              <span className="font-mono font-semibold text-gray-900">{comparisonData.gradeAverage}</span>
                            </div>
                          )}
                          {comparisonData.schoolAverage > 0 && (
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-gray-600">School avg</span>
                              <span className="font-mono font-semibold text-gray-900">{comparisonData.schoolAverage}</span>
                            </div>
                          )}
                          {comparisonData.nationalAverage > 0 && (
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-gray-600">National avg</span>
                              <span className="font-mono font-semibold text-gray-900">{comparisonData.nationalAverage}</span>
                            </div>
                          )}
                        </>
                      );
                    })()}
                    </div>
                    
                  {(() => {
                    const score = selectedSubjectFilter === 'All Subjects' 
                      ? allSubjectsAverageScore 
                      : (filteredData.primarySubject ? filteredData.primarySubject.score : 0);
                    const band = getBandFromScore(score);
                    return band.label === 'Proficient' && (
                      <div className="mt-4 p-2 rounded text-xs flex items-center gap-1 bg-green-50 text-green-700">
                        ✓ Your score is in the <strong>Proficient</strong> range for your grade
                      </div>
                    );
                  })()}
                </div>
              )}
                    </div>
                    
            {/* Competency Breakdown */}
            {competencies.length > 0 && (
              <div className="rounded-xl p-6 mb-6 bg-white border border-gray-200 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <div className="text-xs font-semibold uppercase mb-1 tracking-wider text-gray-600">
                      Competency Breakdown — {filteredData.subjectName}
                      {selectedSubjectFilter !== 'All Subjects' && filteredData.primarySubject && (
                        filteredData.primarySubject.subjectName === 'English' ? ' (CCSS ELA)' : 
                        filteredData.primarySubject.subjectName === 'Mathematics' ? ' (CCSS Math)' :
                        filteredData.primarySubject.subjectName === 'Science' ? ' (NGSS)' : ''
                              )}
                        </div>
                    <div className="flex items-center gap-1.5 text-xs text-gray-600">
                      <div className="w-1.5 h-1.5 rounded-full" style={{ background: '#4fc3f7' }}></div>
                      {selectedSubjectFilter === 'All Subjects' ? 'Standards' :
                       filteredData.primarySubject?.subjectName === 'English' ? 'CCSS ELA/Literacy' :
                       filteredData.primarySubject?.subjectName === 'Mathematics' ? 'CCSS Math' :
                       filteredData.primarySubject?.subjectName === 'Science' ? 'NGSS' : 'Standards'} · 
                      {(() => {
                        if (selectedSubjectFilter === 'All Subjects') {
                          // Get the most recent assessment across all subjects
                          const latest = allAssessments
                            .sort((a, b) => new Date(b.dateTaken || b.date_taken || 0).getTime() - new Date(a.dateTaken || a.date_taken || 0).getTime())[0];
                          return latest ? ` ${latest.assessmentPeriod || 'Assessment'} ${new Date(latest.dateTaken || latest.date_taken).getFullYear()}` : '2024-25';
                        } else {
                          const latest = filteredData.assessments
                            .sort((a, b) => new Date(b.dateTaken || b.date_taken || 0).getTime() - new Date(a.dateTaken || a.date_taken || 0).getTime())[0];
                          return latest ? ` ${latest.assessmentPeriod || 'Assessment'} ${new Date(latest.dateTaken || latest.date_taken).getFullYear()}` : '2024-25';
                        }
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
                  {selectedSubjectFilter === 'All Subjects' ? (
                    // Show competencies grouped by subject when "All Subjects" is selected
                    Object.keys(allCompetenciesBySubject).length > 0 ? (
                      Object.keys(allCompetenciesBySubject).map((subjectName) => {
                        const subjectComps = allCompetenciesBySubject[subjectName];
                        // Sort competencies by score (lowest first) for each subject
                        const sortedComps = [...subjectComps].sort((a, b) => {
                          const scoreA = a.finalScore || a.score || 0;
                          const scoreB = b.finalScore || b.score || 0;
                          return scoreA - scoreB;
                        });
                        
                        return (
                          <div key={subjectName} className="mb-4">
                            <div className="text-xs font-semibold uppercase mb-2 text-gray-700 px-2 py-1 bg-gray-50 rounded border-l-2" style={{ borderColor: subjectName === 'Mathematics' ? '#3b82f6' : subjectName === 'English' ? '#10b981' : subjectName === 'Science' ? '#f59e0b' : '#6b7280' }}>
                              {subjectName === 'Mathematics' ? 'MATHS' : subjectName.toUpperCase()}
                        </div>
                            {sortedComps.map((comp, index) => {
                            const score = comp.finalScore || comp.score || 0;
                            const band = getBandFromScore(score * 3.5);
                            const isExpanded = expandedCompetencies.has(comp.competencyCode);
                            
                            return (
                              <div
                                key={`${subjectName}-${index}`}
                                className={`rounded-lg p-2.5 transition-colors ml-4 ${index === 0 ? 'bg-gray-50 border border-gray-200' : 'hover:bg-gray-50'}`}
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
                                </div>
                                </div>
                            </div>
                            );
                          })}
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-center py-8 text-gray-500 text-sm">
                        No competency data available for any subject
                      </div>
                    )
                  ) : (
                    // Show single subject competencies
                    competencies.slice(0, 10).map((comp, index) => {
                      const score = comp.finalScore || comp.score || 0;
                      const band = getBandFromScore(score * 3.5);
                      const isExpanded = expandedCompetencies.has(comp.competencyCode);
                      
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
                              </div>
                          </div>
                        </div>
                      );
                    })
                    )}
                  </div>
                  
                {competencies.length > 0 && (
                  <div className="mt-4 p-3.5 rounded-lg bg-blue-50 border border-blue-200">
                    <h4 className="text-xs font-semibold uppercase mb-2 tracking-wider text-blue-600">
                      Suggested Focus
                    </h4>
                    {competencyFocusLoading ? (
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500"></div>
                        <span>Generating personalized recommendations...</span>
                      </div>
                    ) : competencyFocusRecommendation ? (
                      <p className="text-sm leading-relaxed text-gray-700">
                        {competencyFocusRecommendation}
                      </p>
                    ) : (
                      <p className="text-sm leading-relaxed text-gray-700">
                        {selectedSubjectFilter === 'All Subjects' ? (
                          <>
                            Focus on <strong className="text-gray-900">{competencies[0]?.competencyName || 'key competencies'}</strong>
                            {competencies[0]?.subjectName && (
                              <span> in <strong className="text-gray-900">{competencies[0].subjectName}</strong></span>
                            )} in your next practice.
                            {competencies.length > 1 && competencies[1] && (
                              <>
                                {' '}Your <strong className="text-gray-900">{competencies[1].competencyName}</strong>
                                {competencies[1]?.subjectName && competencies[1].subjectName !== competencies[0]?.subjectName && (
                                  <span> in <strong className="text-gray-900">{competencies[1].subjectName}</strong></span>
                                )} score also has room to grow
                              </>
                            )} — spending 10 minutes daily on targeted exercises can make a visible difference by your next assessment.
                          </>
                        ) : (
                          <>
                            Focus on <strong className="text-gray-900">{competencies[0]?.competencyName || 'key competencies'}</strong> in your next practice. 
                            {competencies.length > 1 && ` Your ${competencies[1]?.competencyName} score also has room to grow`} — spending 10 minutes daily on targeted exercises can make a visible difference by your next assessment.
                          </>
                        )}
                      </p>
                    )}
                    </div>
                  )}
                </div>
            )}

            {/* Growth Over Time Chart - All Subjects (Keep existing chart) */}
            <div className="rounded-xl p-6 bg-white border border-gray-200 shadow-sm">
              <h3 className="text-xs font-semibold uppercase mb-4 tracking-wider text-gray-600">
                Growth Over Time - All Subjects
              </h3>
              <div className="h-96">
                {growthOverTime.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={growthOverTime}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis 
                        dataKey="date" 
                        tick={{ fontSize: 12, fill: '#6b7280' }}
                        stroke="#d1d5db"
                      />
                      <YAxis 
                        domain={[180, 300]} 
                        ticks={[180, 200, 220, 240, 260, 280, 300]}
                        tick={{ fontSize: 12, fill: '#6b7280' }}
                        stroke="#d1d5db"
                      />
                      <Tooltip 
                        contentStyle={{ 
                          backgroundColor: 'rgba(255, 255, 255, 0.95)', 
                          border: '1px solid #e5e7eb',
                          borderRadius: '8px',
                          color: '#111827'
                        }}
                      />
                      <Legend 
                        wrapperStyle={{ paddingTop: '20px', color: '#6b7280' }}
                        iconType="circle"
                      />
                      <ReferenceLine 
                        y={240} 
                        stroke="#eab308" 
                        strokeDasharray="5 5" 
                        label={{ value: 'Proficiency Goal', position: 'right', fill: '#eab308' }}
                      />
                      
                      {/* Dynamic lines for each subject */}
                      {filteredData.subjectScores.map((subject, index) => {
                        const colors = [
                          { stroke: '#10b981', fill: '#10b981' }, // Green - English
                          { stroke: '#3b82f6', fill: '#3b82f6' }, // Blue - Maths
                          { stroke: '#ef4444', fill: '#ef4444' }, // Red - Science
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
                            dot={{ fill: color.fill, r: 5, stroke: '#ffffff', strokeWidth: 2 }}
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
                    <p className="text-gray-600">No growth data available. Complete assessments to see your progress.</p>
                  </div>
                )}
              </div>
            </div>

          </div>
        </main>
      </div>
    </div>
  );
};

export default ReportsPage;
