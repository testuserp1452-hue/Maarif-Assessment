import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Navigation from '../components/Navigation';
import RegionalAdminSidebar from '../components/RegionalAdminSidebar';
import { regionsAPI, schoolsAPI, gradesAPI, subjectsAPI } from '../services/api';
import { Region, School } from '../types';
import { 
  FileText, Building, MapPin, Shield, Search, X, ArrowLeft, 
  GraduationCap, TrendingUp, Users, Layers, BookMarked, Target, 
  CheckSquare
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell, LineChart, Line, AreaChart, Area, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, ComposedChart } from 'recharts';

type ReportTab = 'students' | 'school-comparison' | 'student-comparison' | 'dok' | 'lexile' | 'growth' | 'competency';

const RegionalAdminReports: React.FC = () => {
  const navigate = useNavigate();
  const [myRegion, setMyRegion] = useState<Region | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<number | null>(null);
  const [primarySchoolId, setPrimarySchoolId] = useState<number | null>(null); // Primary school being compared
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<number[]>([]); // For multi-school comparison (other schools to compare with)
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]); // For student comparison
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [activeTab, setActiveTab] = useState<ReportTab>('students');
  
  // Filter states
  const [selectedGradeId, setSelectedGradeId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [selectedYear, setSelectedYear] = useState<string>('');
  
  // Data for detailed reports
  const [grades, setGrades] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  
  // Report data states
  const [dokData, setDokData] = useState<any>(null);
  const [dokLoading, setDokLoading] = useState(false);
  const [lexileData, setLexileData] = useState<any>(null);
  const [lexileLoading, setLexileLoading] = useState(false);
  const [competencyData, setCompetencyData] = useState<any>(null);
  const [competencyLoading, setCompetencyLoading] = useState(false);
  const [growthData, setGrowthData] = useState<any>(null);
  const [growthLoading, setGrowthLoading] = useState(false);
  const [comparisonData, setComparisonData] = useState<any>(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);

        // Get the current user's assigned region
        const regionData = await regionsAPI.getMyRegion();
        setMyRegion(regionData);

        // Load all schools (we'll filter by region on the frontend)
        const schoolsRes = await schoolsAPI.getAll(1, 1000);
        const schoolList = schoolsRes.schools || (Array.isArray(schoolsRes) ? schoolsRes : []);
        setSchools(schoolList);
        
        // Load grades and subjects for filters
        const [gradesData, subjectsData] = await Promise.all([
          gradesAPI.getActive().catch(() => []),
          subjectsAPI.getAll().catch(() => [])
        ]);
        setGrades(gradesData || []);
        setSubjects(subjectsData || []);
      } catch (error: any) {
        console.error('Error loading data:', error);
        if (error.response?.status === 404) {
          setError('No region assigned to your account. Please contact an administrator.');
        } else {
          setError('Failed to load data. Please try again later.');
        }
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  // Filter schools by region
  const regionSchools = useMemo(() => {
    if (!myRegion) return [];
    return schools.filter((school) =>
      (school.regions || []).some((r) => r.id === myRegion.id)
    );
  }, [schools, myRegion]);

  // State for student comparison data
  const [studentComparisonData, setStudentComparisonData] = useState<any>(null);
  const [loadingComparison, setLoadingComparison] = useState(false);

  // Fetch students when a school is selected (for Students List and Student Comparison tabs)
  useEffect(() => {
    const fetchStudentsForSchool = async () => {
      if (!selectedSchoolId || (activeTab !== 'students' && activeTab !== 'student-comparison')) {
        if (activeTab !== 'students' && activeTab !== 'student-comparison') {
          setStudents([]);
        }
        setError(null);
        return;
      }

      try {
        setLoadingStudents(true);
        setError(null);
        const studentsData = await regionsAPI.getMyRegionSchoolStudents(
          selectedSchoolId,
          selectedGradeId ? parseInt(selectedGradeId) : undefined
        );
        setStudents(studentsData.students || []);
      } catch (error: any) {
        console.error('Error fetching students:', error);
        const errorMessage = error.response?.data?.error || error.message || 'Failed to fetch students. Please try again.';
        setError(errorMessage);
      } finally {
        setLoadingStudents(false);
      }
    };

    fetchStudentsForSchool();
  }, [selectedSchoolId, selectedGradeId, activeTab]);

  // Fetch comparison data when students are selected
  useEffect(() => {
    const fetchStudentComparisonData = async () => {
      if (selectedStudentIds.length === 0 || activeTab !== 'student-comparison' || !selectedSchoolId) {
        setStudentComparisonData(null);
        return;
      }

      try {
        setLoadingComparison(true);
        const comparisonPromises = selectedStudentIds.map(async (studentId) => {
          try {
            const assessments = await regionsAPI.getMyRegionStudentAssessments(studentId);
            return {
              studentId,
              student: students.find(s => s.id === studentId),
              assessments: assessments.assessments || []
            };
          } catch (error) {
            console.error(`Error fetching data for student ${studentId}:`, error);
            return {
              studentId,
              student: students.find(s => s.id === studentId),
              assessments: []
            };
          }
        });

        const comparisonResults = await Promise.all(comparisonPromises);
        
        // Process the data for comparison
        const processedData = comparisonResults.map((result) => {
          const assessments = result.assessments || [];
          
          // Calculate DOK levels
          const dokLevels = { 1: 0, 2: 0, 3: 0, 4: 0 };
          let dokTotal = 0;
          
          // Calculate growth metrics
          const growthMetrics: any[] = [];
          const lexileScores: number[] = [];
          const overallScores: number[] = [];
          
          assessments.forEach((assessment: any) => {
            // DOK levels (if available in assessment data)
            if (assessment.dok_breakdown) {
              Object.keys(assessment.dok_breakdown).forEach((level: string) => {
                const dokNum = parseInt(level);
                if (dokNum >= 1 && dokNum <= 4) {
                  dokLevels[dokNum as keyof typeof dokLevels] += assessment.dok_breakdown[level].correct || 0;
                  dokTotal += assessment.dok_breakdown[level].total || 0;
                }
              });
            }
            
            // Growth metric (RIT score)
            if (assessment.rit_score || assessment.growth_metric_score) {
              growthMetrics.push({
                period: `${assessment.assessment_period || 'N/A'} ${assessment.year || ''}`,
                score: assessment.rit_score || assessment.growth_metric_score,
                date: assessment.date_taken || assessment.dateTaken
              });
              overallScores.push(assessment.rit_score || assessment.growth_metric_score);
            }
            
            // Lexile scores
            if (assessment.estimated_lexile) {
              lexileScores.push(assessment.estimated_lexile);
            }
          });
          
          // Calculate DOK percentages
          const dokPercentages = {
            1: dokTotal > 0 ? (dokLevels[1] / dokTotal) * 100 : 0,
            2: dokTotal > 0 ? (dokLevels[2] / dokTotal) * 100 : 0,
            3: dokTotal > 0 ? (dokLevels[3] / dokTotal) * 100 : 0,
            4: dokTotal > 0 ? (dokLevels[4] / dokTotal) * 100 : 0
          };
          
          // Calculate averages
          const avgGrowthMetric = overallScores.length > 0 
            ? overallScores.reduce((a, b) => a + b, 0) / overallScores.length 
            : 0;
          const avgLexile = lexileScores.length > 0
            ? lexileScores.reduce((a, b) => a + b, 0) / lexileScores.length
            : 0;
          const medianLexile = lexileScores.length > 0
            ? [...lexileScores].sort((a, b) => a - b)[Math.floor(lexileScores.length / 2)]
            : 0;
          
          return {
            studentId: result.studentId,
            studentName: result.student 
              ? `${result.student.first_name || result.student.firstName || ''} ${result.student.last_name || result.student.lastName || ''}`.trim()
              : `Student ${result.studentId}`,
            username: result.student?.username || '',
            dokLevels: dokPercentages,
            growthMetrics,
            avgGrowthMetric,
            lexileScores,
            avgLexile,
            medianLexile,
            overallScores,
            assessmentCount: assessments.length
          };
        });
        
        setStudentComparisonData(processedData);
      } catch (error) {
        console.error('Error fetching student comparison data:', error);
        setError('Failed to load student comparison data');
      } finally {
        setLoadingComparison(false);
      }
    };

    fetchStudentComparisonData();
  }, [selectedStudentIds, activeTab, selectedSchoolId, students]);


  // Filter students by search term
  const filteredStudents = useMemo(() => {
    if (!searchTerm) return students;
    
    const searchLower = searchTerm.toLowerCase();
    return students.filter((student) => {
      const firstName = (student.first_name || student.firstName || '').toLowerCase();
      const lastName = (student.last_name || student.lastName || '').toLowerCase();
      const username = (student.username || '').toLowerCase();
      const fullName = `${firstName} ${lastName}`.trim();
      
      return (
        firstName.includes(searchLower) ||
        lastName.includes(searchLower) ||
        username.includes(searchLower) ||
        fullName.includes(searchLower)
      );
    });
  }, [students, searchTerm]);


  const selectedSchool = regionSchools.find((s) => s.id === selectedSchoolId);

  const tabs: { id: ReportTab; label: string; icon: React.ReactNode }[] = [
    { id: 'students', label: 'Students List', icon: <Users className="h-4 w-4" /> },
    { id: 'school-comparison', label: 'School Comparison', icon: <Building className="h-4 w-4" /> },
    { id: 'student-comparison', label: 'Student Comparison', icon: <Users className="h-4 w-4" /> },
    { id: 'dok', label: 'DOK Reports', icon: <Layers className="h-4 w-4" /> },
    { id: 'lexile', label: 'Lexile Reports', icon: <BookMarked className="h-4 w-4" /> },
    { id: 'growth', label: 'Growth Reports', icon: <TrendingUp className="h-4 w-4" /> },
    { id: 'competency', label: 'Competency Reports', icon: <Target className="h-4 w-4" /> },
  ];

  const handleSchoolToggle = (schoolId: number) => {
    // Special behavior on School Comparison tab:
    // - First selected school becomes the "primary" school to compare
    // - That primary school is hidden from the list below; remaining schools are comparison targets
    if (activeTab === 'school-comparison') {
      // If no primary is set yet, make this the primary school
      if (!primarySchoolId) {
        setPrimarySchoolId(schoolId);
        setSelectedSchoolIds([]); // clear any stray selections
        return;
      }

      // Otherwise, toggle it in the comparison list
      if (selectedSchoolIds.includes(schoolId)) {
        setSelectedSchoolIds(selectedSchoolIds.filter((id) => id !== schoolId));
      } else {
        setSelectedSchoolIds([...selectedSchoolIds, schoolId]);
      }
      return;
    }

    // Default behavior for other tabs (simple multi-select)
    if (selectedSchoolIds.includes(schoolId)) {
      setSelectedSchoolIds(selectedSchoolIds.filter((id) => id !== schoolId));
    } else {
      setSelectedSchoolIds([...selectedSchoolIds, schoolId]);
    }
  };

  const handleSchoolCardClick = (schoolId: number) => {
    // If on school-comparison tab, set as primary school
    if (activeTab === 'school-comparison') {
      setPrimarySchoolId(schoolId);
      setSelectedSchoolIds([]); // Clear other selections
    } else {
      // For other tabs, set as selected school
      setSelectedSchoolId(schoolId);
      setPrimarySchoolId(null);
    }
  };

  const handleStudentToggle = (studentId: number) => {
    if (selectedStudentIds.includes(studentId)) {
      setSelectedStudentIds(selectedStudentIds.filter(id => id !== studentId));
    } else {
      setSelectedStudentIds([...selectedStudentIds, studentId]);
    }
  };

  // Fetch comparison data when schools are selected or when viewing school-comparison tab
  useEffect(() => {
    const fetchComparisonData = async () => {
      // Only load when on School Comparison tab
      if (activeTab !== 'school-comparison') {
        setComparisonData(null);
        return;
      }

      try {
        setComparisonLoading(true);
        setError(null);

        // Decide which schools to compare:
        // - If user picked a primary and/or specific schools, use those
        // - Otherwise, compare ALL schools in the region (auto mode)
        let allSchoolIds: number[] = [];

        if (primarySchoolId || selectedSchoolIds.length > 0) {
          allSchoolIds = primarySchoolId
            ? [primarySchoolId, ...selectedSchoolIds.filter(id => id !== primarySchoolId)]
            : [...selectedSchoolIds];
        } else {
          allSchoolIds = regionSchools.map((s) => s.id);
        }

        if (allSchoolIds.length === 0) {
          setComparisonData(null);
          setComparisonLoading(false);
          return;
        }

        const data = await regionsAPI.getMyRegionSchoolComparison({
          schoolIds: allSchoolIds,
          gradeId: selectedGradeId ? parseInt(selectedGradeId) : undefined,
          subjectId: selectedSubjectId ? parseInt(selectedSubjectId) : undefined,
          year: selectedYear ? parseInt(selectedYear) : undefined
        });
        setComparisonData(data);
      } catch (error: any) {
        console.error('Error fetching comparison data:', error);
        const errorMessage = error.response?.data?.error || error.message || 'Failed to fetch comparison data.';
        setError(errorMessage);
      } finally {
        setComparisonLoading(false);
      }
    };

    fetchComparisonData();
  }, [primarySchoolId, selectedSchoolIds, selectedGradeId, selectedSubjectId, selectedYear, activeTab]);

  return (
    <div className="min-h-screen bg-gray-50">
      <Navigation />
      
      {/* Main Layout with Sidebar */}
      <div className="flex pt-16">
        {/* Sidebar */}
        <RegionalAdminSidebar
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
        />

        {/* Main Content Area - Full Width */}
        <main className={`flex-1 transition-all duration-300 ${sidebarOpen ? 'ml-64' : 'ml-20'} h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden`}>
          <div className="w-full px-6 py-6">
            {/* Header */}
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
                  <FileText className="h-8 w-8 text-blue-600" />
                  Reports & Analytics
                </h1>
              </div>
              {myRegion && (
                <div className="flex items-center gap-2 text-gray-600">
                  <Shield className="h-4 w-4 text-blue-600" />
                  <span className="text-sm">
                    Managing: <span className="font-semibold text-gray-900">{myRegion.name}</span>
                  </span>
                </div>
              )}
              <p className="text-gray-600 mt-1">
                Comprehensive reports and analytics for schools in your region.
              </p>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-[calc(100vh-20rem)]">
                <div className="flex items-center gap-3 text-gray-600">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                  <span className="text-lg">Loading data…</span>
                </div>
              </div>
            ) : error ? (
              <div className="bg-red-50 border border-red-200 rounded-xl p-8 text-center">
                <Shield className="h-12 w-12 text-red-400 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-red-800 mb-2">
                  Access Restricted
                </h3>
                <p className="text-red-600">{error}</p>
              </div>
            ) : myRegion ? (
              <div className="space-y-6">
                {!selectedSchoolId && !primarySchoolId && activeTab !== 'school-comparison' ? (
                  <>
                    {/* Schools Grid - Card Layout */}
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                      <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                        <Building className="h-5 w-5 text-blue-600" />
                        Select a School
                      </h2>
                      {regionSchools.length === 0 ? (
                        <div className="text-center py-12">
                          <Building className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                          <p className="text-gray-500 font-medium">
                            No schools are assigned to this region yet.
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                          {regionSchools.map((school) => (
                            <button
                              key={school.id}
                              onClick={() => {
                                // If clicking on school card, go to comparison
                                handleSchoolCardClick(school.id);
                              }}
                              className="p-4 bg-gradient-to-br from-blue-50 to-indigo-50 rounded-lg border-2 border-blue-200 hover:border-blue-400 hover:shadow-md transition-all duration-200 text-left group"
                            >
                              <div className="flex items-start justify-between mb-2">
                                <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center group-hover:bg-blue-200 transition-colors">
                                  <Building className="h-5 w-5 text-blue-600" />
                                </div>
                              </div>
                              <h3 className="text-base font-bold text-gray-900 mb-1.5 group-hover:text-blue-700 transition-colors line-clamp-2">
                                {school.name}
                              </h3>
                              {school.school_type && (
                                <p className="text-xs text-gray-600 mb-2 px-2 py-0.5 bg-white rounded-md inline-block">
                                  {school.school_type}
                                </p>
                              )}
                              {school.address && (
                                <div className="flex items-start gap-1.5 mt-2">
                                  <MapPin className="h-3.5 w-3.5 text-gray-400 mt-0.5 flex-shrink-0" />
                                  <p className="text-xs text-gray-600 line-clamp-2">
                                    {school.address}
                                  </p>
                                </div>
                              )}
                              <div className="mt-3 pt-3 border-t border-blue-200">
                                <p className="text-xs text-blue-600 font-medium group-hover:text-blue-700">
                                  View reports →
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    {/* Back Button */}
                    {activeTab !== 'school-comparison' && (
                      <button
                      onClick={() => {
                        setSelectedSchoolId(null);
                        setStudents([]);
                        setSearchTerm('');
                        setSelectedGradeId('');
                        setSelectedSubjectId('');
                        setSelectedPeriod('');
                        setSelectedYear('');
                        setSelectedStudentIds([]);
                      }}
                        className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"
                      >
                        <ArrowLeft className="h-5 w-5" />
                        <span className="font-medium">Back to Schools</span>
                      </button>
                    )}

                    {/* Back Button for School Comparison */}
                    {activeTab === 'school-comparison' && primarySchoolId && (
                      <button
                        onClick={() => {
                          setPrimarySchoolId(null);
                          setSelectedSchoolIds([]);
                          setComparisonData(null);
                        }}
                        className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"
                      >
                        <ArrowLeft className="h-5 w-5" />
                        <span className="font-medium">Back to School Selection</span>
                      </button>
                    )}

                    {/* Selected School Info */}
                    {selectedSchoolId && activeTab !== 'school-comparison' && (
                      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl shadow-sm border border-blue-200 p-6">
                        <div className="flex items-center gap-4">
                          <div className="w-16 h-16 rounded-xl bg-blue-100 flex items-center justify-center">
                            <Building className="h-8 w-8 text-blue-600" />
                          </div>
                          <div className="flex-1">
                            <h2 className="text-2xl font-bold text-gray-900 mb-1">
                              {selectedSchool?.name}
                            </h2>
                            {selectedSchool?.address && (
                              <p className="text-sm text-gray-600 flex items-center gap-2">
                                <MapPin className="h-4 w-4" />
                                {selectedSchool.address}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Tab Navigation */}
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                      <div className="border-b border-gray-200">
                        <div className="flex overflow-x-auto scrollbar-hide">
                          {tabs.map((tab) => (
                            <button
                              key={tab.id}
                              onClick={() => setActiveTab(tab.id)}
                              className={`flex items-center gap-2 px-6 py-4 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                                activeTab === tab.id
                                  ? 'border-blue-600 text-blue-600 bg-blue-50'
                                  : 'border-transparent text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                              }`}
                            >
                              {tab.icon}
                              <span>{tab.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Tab Content */}
                      <div className="p-6">
                        {/* Filters */}
                        <div className="mb-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                              Search
                            </label>
                            <div className="relative">
                              <input
                                type="text"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Search..."
                                className="w-full px-4 py-2 pl-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                              />
                              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
                              {searchTerm && (
                                <button
                                  onClick={() => setSearchTerm('')}
                                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                >
                                  <X className="h-5 w-5" />
                                </button>
                              )}
                            </div>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-1">
                              <GraduationCap className="h-4 w-4 text-blue-600" />
                              Grade
                            </label>
                            <select
                              value={selectedGradeId}
                              onChange={(e) => setSelectedGradeId(e.target.value)}
                              className="w-full px-4 py-2 border-2 border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-white"
                            >
                              <option value="">All Grades</option>
                              {grades.map((grade) => (
                                <option key={grade.id} value={grade.id}>
                                  {grade.display_name || grade.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                              Subject
                            </label>
                            <select
                              value={selectedSubjectId}
                              onChange={(e) => setSelectedSubjectId(e.target.value)}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                            >
                              <option value="">All Subjects</option>
                              {subjects.map((subject) => (
                                <option key={subject.id} value={subject.id}>
                                  {subject.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                              Period
                            </label>
                            <select
                              value={selectedPeriod}
                              onChange={(e) => setSelectedPeriod(e.target.value)}
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                            >
                              <option value="">All Periods</option>
                              <option value="BOY">BOY</option>
                              <option value="EOY">EOY</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                              Year
                            </label>
                            <input
                              type="text"
                              value={selectedYear}
                              onChange={(e) => setSelectedYear(e.target.value)}
                              placeholder="Year (optional)"
                              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                            />
                          </div>
                        </div>

                        {/* Tab-specific content */}
                        {activeTab === 'students' && (
                          <div>
                            {error && activeTab === 'students' ? (
                              <div className="bg-red-50 border border-red-200 rounded-xl p-8 text-center mb-6">
                                <Shield className="h-12 w-12 text-red-400 mx-auto mb-4" />
                                <h3 className="text-lg font-semibold text-red-800 mb-2">
                                  Access Restricted
                                </h3>
                                <p className="text-red-600">{error}</p>
                                <button
                                  onClick={() => {
                                    setError(null);
                                    setSelectedSchoolId(null);
                                  }}
                                  className="mt-4 inline-flex items-center px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-red-600 hover:bg-red-700"
                                >
                                  Go Back
                                </button>
                              </div>
                            ) : loadingStudents ? (
                              <div className="flex items-center justify-center py-12">
                                <div className="flex items-center gap-3 text-gray-600">
                                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                                  <span>Loading students…</span>
                                </div>
                              </div>
                            ) : filteredStudents.length === 0 ? (
                              <div className="bg-gray-50 rounded-xl p-12 text-center">
                                <Users className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                                <h3 className="text-lg font-semibold text-gray-700 mb-2">
                                  No students found
                                </h3>
                                <p className="text-gray-500">
                                  {searchTerm
                                    ? 'Try adjusting your search or filters.'
                                    : 'This school does not have any students yet.'}
                                </p>
                              </div>
                            ) : (
                              <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                                <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
                                  <h3 className="text-lg font-semibold text-gray-900">
                                    Students ({filteredStudents.length})
                                  </h3>
                                </div>
                                <div className="divide-y divide-gray-200">
                                  {filteredStudents.map((student) => (
                                    <div
                                      key={student.id}
                                      className="px-6 py-4 hover:bg-gray-50 transition-colors"
                                    >
                                      <div className="flex items-center justify-between gap-4">
                                        <div className="flex items-center gap-3">
                                          <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
                                            <Users className="h-5 w-5 text-blue-600" />
                                          </div>
                                          <div>
                                            <button
                                              onClick={() =>
                                                navigate(
                                                  `/regional_admin_dashbord/student/${student.id}/assessments`
                                                )
                                              }
                                              className="text-sm font-semibold text-gray-900 hover:text-blue-600 transition-colors text-left"
                                            >
                                              {student.first_name || student.firstName || ''}{' '}
                                              {student.last_name || student.lastName || ''}
                                              {(!student.first_name &&
                                                !student.firstName &&
                                                !student.last_name &&
                                                !student.lastName) && (
                                                <span className="text-gray-400">No name</span>
                                              )}
                                            </button>
                                            <p className="text-xs text-gray-500 font-mono">
                                              {student.username}
                                            </p>
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-4 text-sm text-gray-600">
                                          {student.grade_name && (
                                            <span className="flex items-center gap-1">
                                              <GraduationCap className="h-4 w-4" />
                                              {student.grade_name}
                                            </span>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              navigate(
                                                `/regional_admin_dashbord/student/${student.id}/assessments`
                                              )
                                            }
                                            className="inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-full border border-blue-500 text-blue-600 hover:bg-blue-50 transition-colors"
                                          >
                                            View assessments
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {activeTab === 'school-comparison' && (
                          <div>
                            {/* Primary School Display */}
                            {primarySchoolId && (
                              <div className="mb-6 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-6 border-2 border-blue-300 shadow-sm">
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 rounded-lg bg-blue-100 flex items-center justify-center">
                                      <Building className="h-6 w-6 text-blue-600" />
                                    </div>
                                    <div>
                                      <p className="text-sm font-medium text-gray-600 mb-1">Comparing School</p>
                                      <h3 className="text-xl font-bold text-gray-900">
                                        {regionSchools.find(s => s.id === primarySchoolId)?.name || 'Selected School'}
                                      </h3>
                                    </div>
                                  </div>
                                  <button
                                    onClick={() => {
                                      setPrimarySchoolId(null);
                                      setSelectedSchoolIds([]);
                                      setComparisonData(null);
                                    }}
                                    className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                                  >
                                    Change School
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="mb-6">
                              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                                {primarySchoolId ? 'Select Other Schools to Compare With' : 'Select Schools to Compare'}
                              </h3>
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {regionSchools
                                  .filter(school => school.id !== primarySchoolId) // Filter out primary school
                                  .map((school) => (
                                  <div
                                    key={school.id}
                                    onClick={() => handleSchoolToggle(school.id)}
                                    className={`p-4 rounded-lg border-2 cursor-pointer transition-all ${
                                      selectedSchoolIds.includes(school.id)
                                        ? 'border-blue-500 bg-blue-50'
                                        : 'border-gray-200 hover:border-gray-300'
                                    }`}
                                  >
                                    <div className="flex items-center gap-3">
                                      <div className={`w-5 h-5 rounded border-2 flex items-center justify-center ${
                                        selectedSchoolIds.includes(school.id)
                                          ? 'border-blue-500 bg-blue-500'
                                          : 'border-gray-300'
                                      }`}>
                                        {selectedSchoolIds.includes(school.id) && (
                                          <CheckSquare className="h-4 w-4 text-white" />
                                        )}
                                      </div>
                                      <div className="flex-1">
                                        <p className="font-medium text-gray-900">{school.name}</p>
                                        {school.address && (
                                          <p className="text-xs text-gray-500 mt-1">{school.address}</p>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                              {primarySchoolId && selectedSchoolIds.length === 0 && (
                                <div className="mt-6 bg-yellow-50 border border-yellow-200 rounded-lg p-6 text-center">
                                  <Building className="h-12 w-12 text-yellow-500 mx-auto mb-3" />
                                  <p className="text-gray-700 font-medium mb-1">
                                    {regionSchools.find(s => s.id === primarySchoolId)?.name} is selected for comparison
                                  </p>
                                  <p className="text-sm text-gray-600">
                                    Select other schools above to compare with {regionSchools.find(s => s.id === primarySchoolId)?.name}
                                  </p>
                                </div>
                              )}

                              {((primarySchoolId && selectedSchoolIds.length > 0) || (!primarySchoolId && selectedSchoolIds.length > 0)) && (
                                <div className="mt-6">
                                  {comparisonLoading ? (
                                    <div className="flex items-center justify-center py-12">
                                      <div className="flex items-center gap-3 text-gray-600">
                                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                                        <span>Loading comparison data…</span>
                                      </div>
                                    </div>
                                  ) : comparisonData ? (
                                    <div className="space-y-6">
                                      {/* Overall Performance - Radar Chart */}
                                      {comparisonData.schools && comparisonData.schools.length > 1 ? (
                                        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
                                          <h3 className="text-lg font-semibold text-gray-900 mb-4">Overall Performance Comparison</h3>
                                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                            {/* Radar Chart */}
                                            <div>
                                              <h4 className="text-sm font-medium text-gray-700 mb-3">Performance Radar</h4>
                                              <ResponsiveContainer width="100%" height={300}>
                                                <RadarChart data={[
                                                  { metric: 'Avg RIT', ...comparisonData.schools.reduce((acc: any, school: any, idx: number) => {
                                                    acc[`school${idx}`] = school.averageRITScore;
                                                    return acc;
                                                  }, {}) },
                                                  { metric: 'Students', ...comparisonData.schools.reduce((acc: any, school: any, idx: number) => {
                                                    acc[`school${idx}`] = Math.min(school.studentCount / 10, 100);
                                                    return acc;
                                                  }, {}) },
                                                  { metric: 'Assessments', ...comparisonData.schools.reduce((acc: any, school: any, idx: number) => {
                                                    acc[`school${idx}`] = Math.min(school.assessmentCount / 5, 100);
                                                    return acc;
                                                  }, {}) }
                                                ]}>
                                                  <PolarGrid />
                                                  <PolarAngleAxis dataKey="metric" />
                                                  <PolarRadiusAxis angle={90} domain={[0, 100]} />
                                                  {comparisonData.schools.map((school: any, index: number) => {
                                                    const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];
                                                    return (
                                                      <Radar
                                                        key={school.schoolId}
                                                        name={school.schoolName}
                                                        dataKey={`school${index}`}
                                                        stroke={colors[index % colors.length]}
                                                        fill={colors[index % colors.length]}
                                                        fillOpacity={0.3}
                                                      />
                                                    );
                                                  })}
                                                  <Tooltip />
                                                  <Legend />
                                                </RadarChart>
                                              </ResponsiveContainer>
                                            </div>

                                            {/* Bar Chart */}
                                            <div>
                                              <h4 className="text-sm font-medium text-gray-700 mb-3">Average RIT Scores</h4>
                                              <ResponsiveContainer width="100%" height={300}>
                                                <BarChart data={comparisonData.schools}>
                                                  <CartesianGrid strokeDasharray="3 3" />
                                                  <XAxis dataKey="schoolName" angle={-45} textAnchor="end" height={100} />
                                                  <YAxis />
                                                  <Tooltip />
                                                  <Legend />
                                                  <Bar dataKey="averageRITScore" fill="#3b82f6" name="Average RIT Score" radius={[8, 8, 0, 0]} />
                                                </BarChart>
                                              </ResponsiveContainer>
                                            </div>
                                          </div>

                                          {/* Summary Cards */}
                                          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                                            {comparisonData.schools.map((school: any) => (
                                              <div key={school.schoolId} className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-lg p-4 border border-blue-200">
                                                <p className="font-semibold text-gray-900">{school.schoolName}</p>
                                                <p className="text-3xl font-bold text-blue-600 mt-2">{school.averageRITScore}</p>
                                                <p className="text-sm text-gray-600 mt-1">Avg RIT Score</p>
                                                <div className="mt-3 pt-3 border-t border-blue-200 grid grid-cols-2 gap-2 text-xs">
                                                  <div>
                                                    <p className="text-gray-500">Students</p>
                                                    <p className="font-semibold text-gray-900">{school.studentCount}</p>
                                                  </div>
                                                  <div>
                                                    <p className="text-gray-500">Assessments</p>
                                                    <p className="font-semibold text-gray-900">{school.assessmentCount}</p>
                                                  </div>
                                                  <div>
                                                    <p className="text-gray-500">Min Score</p>
                                                    <p className="font-semibold text-gray-900">{school.minScore}</p>
                                                  </div>
                                                  <div>
                                                    <p className="text-gray-500">Max Score</p>
                                                    <p className="font-semibold text-gray-900">{school.maxScore}</p>
                                                  </div>
                                                </div>
                                              </div>
                                            ))}
                                          </div>

                                          {/* AI Analysis for Overall Performance */}
                                          {comparisonData.analyses?.overall && (
                                            <div className="mt-6 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg p-4 border border-blue-200">
                                              <div className="flex items-center gap-2 mb-2">
                                                <Target className="h-5 w-5 text-blue-600" />
                                                <h4 className="font-semibold text-gray-900">AI Analysis: Overall Performance</h4>
                                              </div>
                                              <p className="text-gray-700 mb-2">{comparisonData.analyses.overall.analysis}</p>
                                              <p className="text-sm font-medium text-blue-800">{comparisonData.analyses.overall.keyInsight}</p>
                                            </div>
                                          )}
                                        </div>
                                      ) : comparisonData.schools && comparisonData.schools.length === 1 ? (
                                        <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-6 text-center">
                                          <h3 className="text-lg font-semibold text-yellow-800 mb-2">
                                            Not enough data for a comparison
                                          </h3>
                                          <p className="text-sm text-yellow-700">
                                            We only found assessment data for{' '}
                                            {comparisonData.schools[0].schoolName}. To see comparison graphs,
                                            select at least one more school that has assessment results.
                                          </p>
                                        </div>
                                      ) : null}

                                      {/* Growth Metrics - Area Chart */}
                                      {comparisonData.growthMetrics && comparisonData.growthMetrics.length > 0 && (
                                        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
                                          <h3 className="text-lg font-semibold text-gray-900 mb-4">Growth Trajectory Analysis</h3>
                                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                            {/* Area Chart */}
                                            <div>
                                              <h4 className="text-sm font-medium text-gray-700 mb-3">Growth Over Time</h4>
                                              <ResponsiveContainer width="100%" height={300}>
                                                <AreaChart data={comparisonData.growthMetrics}>
                                                  <defs>
                                                    <linearGradient id="colorBoy" x1="0" y1="0" x2="0" y2="1">
                                                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.8}/>
                                                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0}/>
                                                    </linearGradient>
                                                    <linearGradient id="colorEoy" x1="0" y1="0" x2="0" y2="1">
                                                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.8}/>
                                                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                                                    </linearGradient>
                                                  </defs>
                                                  <CartesianGrid strokeDasharray="3 3" />
                                                  <XAxis dataKey="schoolName" angle={-45} textAnchor="end" height={100} />
                                                  <YAxis />
                                                  <Tooltip />
                                                  <Legend />
                                                  <Area type="monotone" dataKey="boyAvg" stackId="1" stroke="#f59e0b" fill="url(#colorBoy)" name="BOY Average" />
                                                  <Area type="monotone" dataKey="eoyAvg" stackId="2" stroke="#10b981" fill="url(#colorEoy)" name="EOY Average" />
                                                </AreaChart>
                                              </ResponsiveContainer>
                                            </div>

                                            {/* Growth Comparison Bar */}
                                            <div>
                                              <h4 className="text-sm font-medium text-gray-700 mb-3">Growth Comparison</h4>
                                              <ResponsiveContainer width="100%" height={300}>
                                                <ComposedChart data={comparisonData.growthMetrics}>
                                                  <CartesianGrid strokeDasharray="3 3" />
                                                  <XAxis dataKey="schoolName" angle={-45} textAnchor="end" height={100} />
                                                  <YAxis />
                                                  <Tooltip />
                                                  <Legend />
                                                  <Bar dataKey="boyAvg" fill="#f59e0b" name="BOY" radius={[4, 4, 0, 0]} />
                                                  <Bar dataKey="eoyAvg" fill="#10b981" name="EOY" radius={[4, 4, 0, 0]} />
                                                  <Line type="monotone" dataKey="growth" stroke="#3b82f6" strokeWidth={3} name="Growth" />
                                                </ComposedChart>
                                              </ResponsiveContainer>
                                            </div>
                                          </div>

                                          {/* Growth Cards */}
                                          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                                            {comparisonData.growthMetrics.map((school: any) => (
                                              <div key={school.schoolId} className={`rounded-lg p-4 border-2 ${
                                                school.growth !== null && school.growth >= 0 
                                                  ? 'bg-green-50 border-green-200' 
                                                  : school.growth !== null 
                                                    ? 'bg-red-50 border-red-200' 
                                                    : 'bg-gray-50 border-gray-200'
                                              }`}>
                                                <p className="font-semibold text-gray-900">{school.schoolName}</p>
                                                {school.growth !== null ? (
                                                  <>
                                                    <p className={`text-3xl font-bold mt-2 ${school.growth >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                                      {school.growth >= 0 ? '+' : ''}{school.growth}
                                                    </p>
                                                    <p className="text-sm text-gray-600 mt-1">Growth (BOY → EOY)</p>
                                                    <div className="mt-3 pt-3 border-t border-gray-200 grid grid-cols-2 gap-2 text-xs">
                                                      <div>
                                                        <p className="text-gray-500">BOY</p>
                                                        <p className="font-semibold text-gray-900">{school.boyAvg || 'N/A'}</p>
                                                      </div>
                                                      <div>
                                                        <p className="text-gray-500">EOY</p>
                                                        <p className="font-semibold text-gray-900">{school.eoyAvg || 'N/A'}</p>
                                                      </div>
                                                    </div>
                                                  </>
                                                ) : (
                                                  <p className="text-sm text-gray-500 mt-2">Insufficient data</p>
                                                )}
                                              </div>
                                            ))}
                                          </div>

                                          {/* AI Analysis for Growth Metrics */}
                                          {comparisonData.analyses?.growth && (
                                            <div className="mt-6 bg-gradient-to-r from-green-50 to-emerald-50 rounded-lg p-4 border border-green-200">
                                              <div className="flex items-center gap-2 mb-2">
                                                <TrendingUp className="h-5 w-5 text-green-600" />
                                                <h4 className="font-semibold text-gray-900">AI Analysis: Growth Metrics</h4>
                                              </div>
                                              <p className="text-gray-700 mb-2">{comparisonData.analyses.growth.analysis}</p>
                                              <p className="text-sm font-medium text-green-800">{comparisonData.analyses.growth.keyInsight}</p>
                                            </div>
                                          )}
                                        </div>
                                      )}

                                      {/* DOK Levels - Grouped Bar Chart */}
                                      {comparisonData.dokLevels && comparisonData.dokLevels.length > 0 && (
                                        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
                                          <h3 className="text-lg font-semibold text-gray-900 mb-4">Depth of Knowledge (DOK) Performance</h3>
                                          <ResponsiveContainer width="100%" height={350}>
                                            <BarChart data={[
                                              { dokLevel: 'DOK 1' },
                                              { dokLevel: 'DOK 2' },
                                              { dokLevel: 'DOK 3' },
                                              { dokLevel: 'DOK 4' }
                                            ].map(dok => {
                                              const result: any = { dokLevel: dok.dokLevel };
                                              comparisonData.dokLevels.forEach((school: any) => {
                                                const dokData = school.dokLevels.find((d: any) => `DOK ${d.dokLevel}` === dok.dokLevel);
                                                result[school.schoolName] = dokData ? dokData.pct : 0;
                                              });
                                              return result;
                                            })}>
                                              <CartesianGrid strokeDasharray="3 3" />
                                              <XAxis dataKey="dokLevel" />
                                              <YAxis />
                                              <Tooltip />
                                              <Legend />
                                              {comparisonData.dokLevels.map((school: any, index: number) => {
                                                const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];
                                                return (
                                                  <Bar 
                                                    key={school.schoolId} 
                                                    dataKey={school.schoolName}
                                                    fill={colors[index % colors.length]}
                                                    radius={[4, 4, 0, 0]}
                                                  />
                                                );
                                              })}
                                            </BarChart>
                                          </ResponsiveContainer>
                                          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                            {comparisonData.dokLevels.map((school: any) => (
                                              <div key={school.schoolId} className="bg-gradient-to-br from-gray-50 to-gray-100 rounded-lg p-4 border border-gray-200">
                                                <p className="font-semibold text-gray-900 mb-3">{school.schoolName}</p>
                                                <div className="space-y-2">
                                                  {school.dokLevels.map((dok: any) => (
                                                    <div key={dok.dokLevel} className="flex items-center justify-between bg-white rounded px-3 py-2">
                                                      <span className="text-sm font-medium text-gray-700">DOK {dok.dokLevel}</span>
                                                      <div className="flex items-center gap-2">
                                                        <div className="w-24 bg-gray-200 rounded-full h-2">
                                                          <div 
                                                            className="bg-blue-600 h-2 rounded-full" 
                                                            style={{ width: `${dok.pct}%` }}
                                                          />
                                                        </div>
                                                        <span className="text-sm font-bold text-gray-900 w-10 text-right">{dok.pct}%</span>
                                                      </div>
                                                    </div>
                                                  ))}
                                                </div>
                                              </div>
                                            ))}
                                          </div>

                                          {/* AI Analysis for DOK Levels */}
                                          {comparisonData.analyses?.dok && (
                                            <div className="mt-6 bg-gradient-to-r from-purple-50 to-violet-50 rounded-lg p-4 border border-purple-200">
                                              <div className="flex items-center gap-2 mb-2">
                                                <Layers className="h-5 w-5 text-purple-600" />
                                                <h4 className="font-semibold text-gray-900">AI Analysis: DOK Level Performance</h4>
                                              </div>
                                              <p className="text-gray-700 mb-2">{comparisonData.analyses.dok.analysis}</p>
                                              <p className="text-sm font-medium text-purple-800">{comparisonData.analyses.dok.keyInsight}</p>
                                            </div>
                                          )}
                                        </div>
                                      )}

                                      {/* Lexile Comparison - English Only */}
                                      {comparisonData.lexileData && comparisonData.lexileData.length > 0 && (
                                        <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
                                          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                                            <BookMarked className="h-5 w-5 text-blue-600" />
                                            Lexile Level Comparison (English)
                                          </h3>
                                          <ResponsiveContainer width="100%" height={300}>
                                            <ComposedChart data={comparisonData.lexileData}>
                                              <CartesianGrid strokeDasharray="3 3" />
                                              <XAxis dataKey="schoolName" angle={-45} textAnchor="end" height={100} />
                                              <YAxis />
                                              <Tooltip />
                                              <Legend />
                                              <Bar dataKey="median" fill="#3b82f6" name="Median Lexile" radius={[8, 8, 0, 0]} />
                                              <Bar dataKey="p25" fill="#93c5fd" name="25th Percentile" radius={[8, 8, 0, 0]} />
                                              <Bar dataKey="p75" fill="#60a5fa" name="75th Percentile" radius={[8, 8, 0, 0]} />
                                              <Line type="monotone" dataKey="min" stroke="#ef4444" strokeWidth={2} name="Min" />
                                              <Line type="monotone" dataKey="max" stroke="#10b981" strokeWidth={2} name="Max" />
                                            </ComposedChart>
                                          </ResponsiveContainer>
                                          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                                            {comparisonData.lexileData.map((school: any) => (
                                              <div key={school.schoolId} className="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-lg p-4 border border-indigo-200">
                                                <p className="font-semibold text-gray-900">{school.schoolName}</p>
                                                <p className="text-3xl font-bold text-indigo-600 mt-2">{school.median || 'N/A'}</p>
                                                <p className="text-sm text-gray-600 mt-1">Median Lexile</p>
                                                <div className="mt-3 pt-3 border-t border-indigo-200 grid grid-cols-2 gap-2 text-xs">
                                                  <div>
                                                    <p className="text-gray-500">Range</p>
                                                    <p className="font-semibold text-gray-900">{school.min || 'N/A'}-{school.max || 'N/A'}L</p>
                                                  </div>
                                                  <div>
                                                    <p className="text-gray-500">Students</p>
                                                    <p className="font-semibold text-gray-900">{school.studentCount}</p>
                                                  </div>
                                                </div>
                                              </div>
                                            ))}
                                          </div>

                                          {/* AI Analysis for Lexile Levels */}
                                          {comparisonData.analyses?.lexile && (
                                            <div className="mt-6 bg-gradient-to-r from-indigo-50 to-blue-50 rounded-lg p-4 border border-indigo-200">
                                              <div className="flex items-center gap-2 mb-2">
                                                <BookMarked className="h-5 w-5 text-indigo-600" />
                                                <h4 className="font-semibold text-gray-900">AI Analysis: Lexile Reading Levels</h4>
                                              </div>
                                              <p className="text-gray-700 mb-2">{comparisonData.analyses.lexile.analysis}</p>
                                              <p className="text-sm font-medium text-indigo-800">{comparisonData.analyses.lexile.keyInsight}</p>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="mt-6 p-4 bg-yellow-50 rounded-lg border border-yellow-200">
                                      <p className="text-sm text-yellow-800">
                                        No comparison data available. Please ensure the selected schools have assessment data.
                                      </p>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {activeTab === 'student-comparison' && (
                          <div>
                            {!selectedSchoolId ? (
                              <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-12 text-center">
                                <Building className="h-16 w-16 text-yellow-400 mx-auto mb-4" />
                                <h3 className="text-lg font-semibold text-gray-700 mb-2">No School Selected</h3>
                                <p className="text-gray-600">Please select a school from the school cards above to view student comparisons.</p>
                              </div>
                            ) : loadingStudents ? (
                              <div className="flex items-center justify-center py-12">
                                <div className="flex items-center gap-3 text-gray-600">
                                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                                  <span>Loading students…</span>
                                </div>
                              </div>
                            ) : filteredStudents.length === 0 ? (
                              <div className="bg-gray-50 rounded-xl p-12 text-center">
                                <Users className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                                <p className="text-gray-500">No students available for comparison.</p>
                              </div>
                            ) : (
                              <div className="space-y-6">
                                {/* Student Selection Section */}
                                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                                  <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                                    <Users className="h-5 w-5 text-blue-600" />
                                    Select Students to Compare (Select 2-5 students)
                                  </h3>
                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-96 overflow-y-auto">
                                    {filteredStudents.map((student) => (
                                      <div
                                        key={student.id}
                                        onClick={() => {
                                          if (selectedStudentIds.includes(student.id)) {
                                            handleStudentToggle(student.id);
                                          } else if (selectedStudentIds.length < 5) {
                                            handleStudentToggle(student.id);
                                          }
                                        }}
                                        className={`p-4 rounded-lg border-2 cursor-pointer transition-all ${
                                          selectedStudentIds.includes(student.id)
                                            ? 'border-blue-500 bg-blue-50'
                                            : selectedStudentIds.length >= 5
                                            ? 'border-gray-200 bg-gray-50 opacity-50 cursor-not-allowed'
                                            : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                                        }`}
                                      >
                                        <div className="flex items-center gap-3">
                                          <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                                            selectedStudentIds.includes(student.id)
                                              ? 'border-blue-500 bg-blue-500'
                                              : 'border-gray-300'
                                          }`}>
                                            {selectedStudentIds.includes(student.id) && (
                                              <CheckSquare className="h-4 w-4 text-white" />
                                            )}
                                          </div>
                                          <div className="flex-1 min-w-0">
                                            <p className="font-medium text-gray-900 truncate">
                                              {student.first_name || student.firstName || ''} {student.last_name || student.lastName || ''}
                                            </p>
                                            <p className="text-xs text-gray-500 font-mono truncate">{student.username}</p>
                                            {student.grade_name && (
                                              <p className="text-xs text-gray-400 mt-1">Grade: {student.grade_name}</p>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                  {selectedStudentIds.length > 0 && (
                                    <div className="mt-4 flex items-center justify-between">
                                      <p className="text-sm text-gray-600">
                                        {selectedStudentIds.length} student(s) selected
                                      </p>
                                      <button
                                        onClick={() => setSelectedStudentIds([])}
                                        className="text-sm text-red-600 hover:text-red-700 font-medium"
                                      >
                                        Clear Selection
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {/* Comparison Results */}
                                {loadingComparison ? (
                                  <div className="flex items-center justify-center py-12">
                                    <div className="flex items-center gap-3 text-gray-600">
                                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
                                      <span>Loading comparison data…</span>
                                    </div>
                                  </div>
                                ) : studentComparisonData && studentComparisonData.length > 0 ? (
                                  <div className="space-y-6">
                                    {/* Overall Progress Comparison */}
                                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                                      <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                                        <TrendingUp className="h-5 w-5 text-blue-600" />
                                        Overall Growth Metric Score Comparison
                                      </h3>
                                      <ResponsiveContainer width="100%" height={350}>
                                        <BarChart data={studentComparisonData.map((s: any) => ({
                                          name: s.studentName,
                                          score: s.avgGrowthMetric,
                                          assessments: s.assessmentCount
                                        }))} margin={{ top: 20, right: 30, left: 20, bottom: 80 }}>
                                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                                          <XAxis 
                                            dataKey="name" 
                                            angle={-45}
                                            textAnchor="end"
                                            height={100}
                                            tick={{ fill: '#6b7280', fontSize: 12 }}
                                          />
                                          <YAxis 
                                            tick={{ fill: '#6b7280', fontSize: 12 }}
                                            label={{ value: 'Average Growth Metric Score', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
                                          />
                                          <Tooltip 
                                            contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
                                            formatter={(value: number, _name: string, props: any) => [
                                              `${value.toFixed(1)} (${props.payload.assessments} assessments)`,
                                              'Average Score'
                                            ]}
                                          />
                                          <Bar dataKey="score" fill="#3b82f6" radius={[8, 8, 0, 0]} />
                                        </BarChart>
                                      </ResponsiveContainer>
                                    </div>

                                    {/* DOK Level Comparison */}
                                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                                      <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                                        <Layers className="h-5 w-5 text-purple-600" />
                                        DOK Level Performance Comparison
                                      </h3>
                                      <ResponsiveContainer width="100%" height={400}>
                                        <BarChart data={studentComparisonData.map((s: any) => ({
                                          name: s.studentName,
                                          'DOK 1': s.dokLevels[1],
                                          'DOK 2': s.dokLevels[2],
                                          'DOK 3': s.dokLevels[3],
                                          'DOK 4': s.dokLevels[4]
                                        }))} margin={{ top: 20, right: 30, left: 20, bottom: 80 }}>
                                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                                          <XAxis 
                                            dataKey="name" 
                                            angle={-45}
                                            textAnchor="end"
                                            height={100}
                                            tick={{ fill: '#6b7280', fontSize: 12 }}
                                          />
                                          <YAxis 
                                            domain={[0, 100]}
                                            tick={{ fill: '#6b7280', fontSize: 12 }}
                                            label={{ value: 'Accuracy (%)', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
                                          />
                                          <Tooltip 
                                            contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
                                            formatter={(value: number) => `${value.toFixed(1)}%`}
                                          />
                                          <Legend />
                                          <Bar dataKey="DOK 1" fill="#3b82f6" name="DOK 1: Recall" />
                                          <Bar dataKey="DOK 2" fill="#10b981" name="DOK 2: Skills" />
                                          <Bar dataKey="DOK 3" fill="#f59e0b" name="DOK 3: Strategic" />
                                          <Bar dataKey="DOK 4" fill="#ef4444" name="DOK 4: Extended" />
                                        </BarChart>
                                      </ResponsiveContainer>
                                    </div>

                                    {/* Lexile Level Comparison */}
                                    {studentComparisonData.some((s: any) => s.medianLexile > 0) && (
                                      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                                        <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                                          <BookMarked className="h-5 w-5 text-indigo-600" />
                                          Lexile Reading Level Comparison
                                        </h3>
                                        <ResponsiveContainer width="100%" height={350}>
                                          <BarChart data={studentComparisonData.map((s: any) => ({
                                            name: s.studentName,
                                            median: s.medianLexile,
                                            average: s.avgLexile
                                          }))} margin={{ top: 20, right: 30, left: 20, bottom: 80 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                                            <XAxis 
                                              dataKey="name" 
                                              angle={-45}
                                              textAnchor="end"
                                              height={100}
                                              tick={{ fill: '#6b7280', fontSize: 12 }}
                                            />
                                            <YAxis 
                                              tick={{ fill: '#6b7280', fontSize: 12 }}
                                              label={{ value: 'Lexile Score', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
                                            />
                                            <Tooltip 
                                              contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
                                              formatter={(value: number) => `${value}L`}
                                            />
                                            <Legend />
                                            <Bar dataKey="median" fill="#6366f1" name="Median Lexile" radius={[8, 8, 0, 0]} />
                                            <Bar dataKey="average" fill="#8b5cf6" name="Average Lexile" radius={[8, 8, 0, 0]} />
                                          </BarChart>
                                        </ResponsiveContainer>
                                      </div>
                                    )}

                                    {/* Growth Over Time Comparison */}
                                    {studentComparisonData.some((s: any) => s.growthMetrics.length > 0) && (
                                      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                                        <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                                          <TrendingUp className="h-5 w-5 text-green-600" />
                                          Growth Metric Score Over Time
                                        </h3>
                                        <ResponsiveContainer width="100%" height={400}>
                                          <LineChart margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                                            <XAxis 
                                              dataKey="period"
                                              tick={{ fill: '#6b7280', fontSize: 12 }}
                                              angle={-45}
                                              textAnchor="end"
                                              height={100}
                                            />
                                            <YAxis 
                                              tick={{ fill: '#6b7280', fontSize: 12 }}
                                              label={{ value: 'Growth Metric Score', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
                                            />
                                            <Tooltip 
                                              contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
                                            />
                                            <Legend />
                                            {studentComparisonData.map((student: any, index: number) => {
                                              const colors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];
                                              return (
                                                <Line
                                                  key={student.studentId}
                                                  type="monotone"
                                                  dataKey="score"
                                                  data={student.growthMetrics}
                                                  name={student.studentName}
                                                  stroke={colors[index % colors.length]}
                                                  strokeWidth={2}
                                                  dot={{ fill: colors[index % colors.length], r: 4 }}
                                                  activeDot={{ r: 6 }}
                                                />
                                              );
                                            })}
                                          </LineChart>
                                        </ResponsiveContainer>
                                      </div>
                                    )}

                                    {/* Summary Table */}
                                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                                      <h3 className="text-lg font-semibold text-gray-900 mb-4">Detailed Comparison Summary</h3>
                                      <div className="overflow-x-auto">
                                        <table className="min-w-full divide-y divide-gray-200">
                                          <thead className="bg-gray-50">
                                            <tr>
                                              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Student</th>
                                              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Avg Growth Metric</th>
                                              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">DOK 1</th>
                                              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">DOK 2</th>
                                              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">DOK 3</th>
                                              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">DOK 4</th>
                                              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Median Lexile</th>
                                              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Assessments</th>
                                            </tr>
                                          </thead>
                                          <tbody className="bg-white divide-y divide-gray-200">
                                            {studentComparisonData.map((student: any) => (
                                              <tr key={student.studentId} className="hover:bg-gray-50">
                                                <td className="px-4 py-3 text-sm font-medium text-gray-900">{student.studentName}</td>
                                                <td className="px-4 py-3 text-sm text-right text-gray-900">{student.avgGrowthMetric.toFixed(1)}</td>
                                                <td className="px-4 py-3 text-sm text-right text-blue-600">{student.dokLevels[1].toFixed(1)}%</td>
                                                <td className="px-4 py-3 text-sm text-right text-green-600">{student.dokLevels[2].toFixed(1)}%</td>
                                                <td className="px-4 py-3 text-sm text-right text-yellow-600">{student.dokLevels[3].toFixed(1)}%</td>
                                                <td className="px-4 py-3 text-sm text-right text-red-600">{student.dokLevels[4].toFixed(1)}%</td>
                                                <td className="px-4 py-3 text-sm text-right text-indigo-600">{student.medianLexile > 0 ? `${student.medianLexile}L` : 'N/A'}</td>
                                                <td className="px-4 py-3 text-sm text-right text-gray-600">{student.assessmentCount}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  </div>
                                ) : selectedStudentIds.length > 0 ? (
                                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-8 text-center">
                                    <Users className="h-12 w-12 text-blue-400 mx-auto mb-4" />
                                    <p className="text-sm text-blue-800">
                                      Loading comparison data for {selectedStudentIds.length} selected student(s)...
                                    </p>
                                  </div>
                                ) : null}
                              </div>
                            )}
                          </div>
                        )}

                        {activeTab === 'dok' && (
                          <DOKReportsTab 
                            dokData={dokData}
                            loading={dokLoading}
                            gradeId={selectedGradeId}
                            subjectId={selectedSubjectId}
                            period={selectedPeriod}
                            year={selectedYear}
                            grades={grades}
                            subjects={subjects}
                            schoolId={selectedSchoolId}
                            schoolName={selectedSchoolId ? regionSchools.find(s => s.id === selectedSchoolId)?.name : null}
                            onLoadData={async () => {
                              if (!selectedSchoolId) {
                                setDokData(null);
                                return;
                              }
                              setDokLoading(true);
                              try {
                                const data = await regionsAPI.getMyRegionDokReport({
                                  schoolId: selectedSchoolId || undefined,
                                  gradeId: selectedGradeId ? parseInt(selectedGradeId) : undefined,
                                  subjectId: selectedSubjectId ? parseInt(selectedSubjectId) : undefined
                                });
                                setDokData(data);
                              } catch (error) {
                                console.error('Error loading DOK data:', error);
                                setError('Failed to load DOK report data');
                              } finally {
                                setDokLoading(false);
                              }
                            }}
                          />
                        )}

                        {activeTab === 'lexile' && (
                          <LexileReportsTab 
                            lexileData={lexileData}
                            loading={lexileLoading}
                            gradeId={selectedGradeId}
                            subjectId={selectedSubjectId}
                            period={selectedPeriod}
                            year={selectedYear}
                            grades={grades}
                            subjects={subjects}
                            schoolId={selectedSchoolId}
                            schoolName={selectedSchoolId ? regionSchools.find(s => s.id === selectedSchoolId)?.name : null}
                            onLoadData={async () => {
                              if (!selectedSchoolId) {
                                setLexileData(null);
                                return;
                              }
                              setLexileLoading(true);
                              try {
                                const [distributionData, aggregateData, growthData] = await Promise.all([
                                  regionsAPI.getMyRegionLexileDistribution({
                                    gradeId: selectedGradeId ? parseInt(selectedGradeId) : undefined,
                                    subjectId: selectedSubjectId ? parseInt(selectedSubjectId) : undefined
                                  }),
                                  regionsAPI.getMyRegionLexileAggregate({
                                    subjectId: selectedSubjectId ? parseInt(selectedSubjectId) : undefined
                                  }).catch(() => null),
                                  regionsAPI.getMyRegionLexileGrowth({
                                    gradeId: selectedGradeId ? parseInt(selectedGradeId) : undefined,
                                    subjectId: selectedSubjectId ? parseInt(selectedSubjectId) : undefined
                                  }).catch(() => null)
                                ]);
                                setLexileData({
                                  ...distributionData,
                                  aggregate: aggregateData,
                                  growthOverTime: growthData
                                });
                              } catch (error) {
                                console.error('Error loading Lexile data:', error);
                                setError('Failed to load Lexile report data');
                              } finally {
                                setLexileLoading(false);
                              }
                            }}
                          />
                        )}

                        {activeTab === 'competency' && (
                          <CompetencyReportsTab 
                            competencyData={competencyData}
                            loading={competencyLoading}
                            gradeId={selectedGradeId}
                            subjectId={selectedSubjectId}
                            period={selectedPeriod}
                            year={selectedYear}
                            grades={grades}
                            subjects={subjects}
                            schoolId={selectedSchoolId}
                            schoolName={selectedSchoolId ? regionSchools.find(s => s.id === selectedSchoolId)?.name : null}
                            onLoadData={async () => {
                              if (!selectedSchoolId) {
                                setCompetencyData(null);
                                return;
                              }
                              setCompetencyLoading(true);
                              try {
                                const [masteryData, growthData] = await Promise.all([
                                  regionsAPI.getMyRegionCompetencyMastery({
                                    gradeId: selectedGradeId ? parseInt(selectedGradeId) : undefined,
                                    subjectId: selectedSubjectId ? parseInt(selectedSubjectId) : undefined
                                  }),
                                  regionsAPI.getMyRegionCompetencyGrowth({
                                    gradeId: selectedGradeId ? parseInt(selectedGradeId) : undefined,
                                    subjectId: selectedSubjectId ? parseInt(selectedSubjectId) : undefined
                                  }).catch(() => null)
                                ]);
                                setCompetencyData({
                                  ...masteryData,
                                  growth: growthData
                                });
                              } catch (error) {
                                console.error('Error loading Competency data:', error);
                                setError('Failed to load Competency report data');
                              } finally {
                                setCompetencyLoading(false);
                              }
                            }}
                          />
                        )}

                        {activeTab === 'growth' && (
                          <GrowthReportsTab 
                            growthData={growthData}
                            loading={growthLoading}
                            gradeId={selectedGradeId}
                            subjectId={selectedSubjectId}
                            period={selectedPeriod}
                            year={selectedYear}
                            grades={grades}
                            subjects={subjects}
                            schoolId={selectedSchoolId}
                            schoolName={selectedSchoolId ? regionSchools.find(s => s.id === selectedSchoolId)?.name : null}
                            onLoadData={async () => {
                              if (!selectedSchoolId) {
                                setGrowthData(null);
                                return;
                              }
                              setGrowthLoading(true);
                              try {
                                const data = await regionsAPI.getMyRegionGrowthData({
                                  gradeId: selectedGradeId ? parseInt(selectedGradeId) : undefined,
                                  subjectId: selectedSubjectId ? parseInt(selectedSubjectId) : undefined
                                });
                                setGrowthData(data);
                              } catch (error) {
                                console.error('Error loading Growth data:', error);
                                setError('Failed to load Growth report data');
                              } finally {
                                setGrowthLoading(false);
                              }
                            }}
                          />
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-12 text-center">
                <Shield className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-gray-700 mb-2">
                  No Region Assigned
                </h3>
                <p className="text-gray-500">
                  Your account is not assigned to any region. Please contact an administrator.
                </p>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

// DOK Reports Tab Component
const DOKReportsTab: React.FC<{
  dokData: any;
  loading: boolean;
  gradeId: string;
  subjectId: string;
  period: string;
  year: string;
  grades: any[];
  subjects: any[];
  schoolId: number | null;
  schoolName: string | null | undefined;
  onLoadData: () => Promise<void>;
}> = ({ dokData, loading, gradeId, subjectId, period, year, grades, subjects, schoolId, schoolName, onLoadData }) => {
  useEffect(() => {
    if (schoolId) {
      onLoadData();
    }
  }, [gradeId, subjectId, schoolId]); // eslint-disable-line react-hooks/exhaustive-deps

  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444'];

  if (!schoolId) {
    return (
      <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-12 text-center">
        <Layers className="h-16 w-16 text-yellow-400 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-700 mb-2">No School Selected</h3>
        <p className="text-gray-600">Please select a school from the school cards above to view DOK reports.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="flex items-center gap-3 text-gray-600">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <span>Loading DOK reports…</span>
        </div>
      </div>
    );
  }

  if (!dokData || !dokData.dokLevels || dokData.dokLevels.length === 0) {
    return (
      <div className="bg-gray-50 rounded-xl p-12 text-center">
        <Layers className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-700 mb-2">No DOK Data Available</h3>
        <p className="text-gray-500">No DOK level data found for {schoolName || 'the selected school'} with the current filters.</p>
      </div>
    );
  }

  const chartData = dokData.dokLevels.map((item: any) => ({
    name: `DOK ${item.dokLevel}`,
    percentage: item.pct,
    total: item.total,
    correct: item.correct
  }));

  const totalQuestions = chartData.reduce((sum: number, item: any) => sum + item.total, 0);
  const totalCorrect = chartData.reduce((sum: number, item: any) => sum + item.correct, 0);
  const overallPercentage = totalQuestions > 0 ? ((totalCorrect / totalQuestions) * 100).toFixed(1) : 0;

  return (
    <div className="space-y-6">
      {/* School Header with Filters */}
      {schoolName && (
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-4 border border-blue-200">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                <Building className="h-6 w-6 text-blue-600" />
                {schoolName} - DOK Level Analysis
              </h2>
              {/* Active Filters */}
              {(gradeId || subjectId || period || year) && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600">
                  <span className="font-medium">Filters applied:</span>
                  {gradeId && (
                    <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-md font-medium">
                      Grade: {grades.find(g => g.id.toString() === gradeId)?.display_name || grades.find(g => g.id.toString() === gradeId)?.name || 'Unknown'}
                    </span>
                  )}
                  {subjectId && (
                    <span className="px-2 py-1 bg-green-100 text-green-700 rounded-md font-medium">
                      Subject: {subjects.find(s => s.id.toString() === subjectId)?.name || 'Unknown'}
                    </span>
                  )}
                  {period && (
                    <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded-md font-medium">
                      Period: {period}
                    </span>
                  )}
                  {year && (
                    <span className="px-2 py-1 bg-orange-100 text-orange-700 rounded-md font-medium">
                      Year: {year}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {chartData.map((item: any, index: number) => (
          <div key={index} className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-medium text-gray-600">{item.name}</h4>
              <div className={`w-3 h-3 rounded-full`} style={{ backgroundColor: COLORS[index % COLORS.length] }} />
            </div>
            <p className="text-3xl font-bold text-gray-900 mb-1">{item.percentage}%</p>
            <p className="text-xs text-gray-500">{item.correct} / {item.total} questions</p>
          </div>
        ))}
      </div>

      {/* Overall Performance Card */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            <Layers className="h-5 w-5 text-blue-600" />
            Overall DOK Performance
          </h3>
          <div className="text-right">
            <p className="text-sm text-gray-600">Overall Accuracy</p>
            <p className="text-2xl font-bold text-blue-600">{overallPercentage}%</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={350}>
          <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis 
              dataKey="name" 
              tick={{ fill: '#6b7280', fontSize: 12 }}
              axisLine={{ stroke: '#d1d5db' }}
            />
            <YAxis 
              domain={[0, 100]} 
              tick={{ fill: '#6b7280', fontSize: 12 }}
              axisLine={{ stroke: '#d1d5db' }}
              label={{ value: 'Percentage (%)', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
            />
            <Tooltip 
              formatter={(value: number) => [`${value.toFixed(1)}%`, 'Accuracy']}
              contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
            />
            <Legend />
            <Bar dataKey="percentage" name="Accuracy %" radius={[8, 8, 0, 0]}>
              {chartData.map((_: any, index: number) => (
                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Detailed Breakdown Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Detailed DOK Level Breakdown</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">DOK Level</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Description</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Correct</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Total</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Accuracy</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {chartData.map((item: any, index: number) => {
                const dokDescriptions: { [key: number]: string } = {
                  1: 'Recall and Reproduction',
                  2: 'Skills and Concepts',
                  3: 'Strategic Thinking',
                  4: 'Extended Thinking'
                };
                const dokLevel = index + 1;
                return (
                  <tr key={index} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">DOK {dokLevel}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">{dokDescriptions[dokLevel] || 'N/A'}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-900">{item.correct}</td>
                    <td className="px-4 py-3 text-sm text-right text-gray-900">{item.total}</td>
                    <td className="px-4 py-3 text-sm text-right font-semibold" style={{ color: COLORS[index % COLORS.length] }}>
                      {item.percentage.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Additional Visualizations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* DOK Level Distribution Pie Chart */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Layers className="h-5 w-5 text-purple-600" />
            Question Distribution by DOK Level
          </h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chartData.map((item: any) => ({
              name: item.name,
              questions: item.total,
              percentage: ((item.total / totalQuestions) * 100).toFixed(1)
            }))} layout="vertical" margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis type="number" domain={[0, 'dataMax']} tick={{ fill: '#6b7280', fontSize: 12 }} />
              <YAxis dataKey="name" type="category" tick={{ fill: '#6b7280', fontSize: 12 }} />
              <Tooltip 
                formatter={(value: number, _name: string, props: any) => [
                  `${value} questions (${props.payload.percentage}%)`,
                  'Questions'
                ]}
                contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
              />
              <Bar dataKey="questions" radius={[0, 8, 8, 0]}>
                {chartData.map((_: any, index: number) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Lower vs Higher Order Thinking Comparison */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-green-600" />
            Lower vs Higher Order Thinking
          </h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={[{
              category: 'Lower Order (DOK 1-2)',
              average: ((chartData[0]?.percentage || 0) + (chartData[1]?.percentage || 0)) / 2
            }, {
              category: 'Higher Order (DOK 3-4)',
              average: ((chartData[2]?.percentage || 0) + (chartData[3]?.percentage || 0)) / 2
            }]} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="category" tick={{ fill: '#6b7280', fontSize: 12 }} />
              <YAxis 
                domain={[0, 100]}
                tick={{ fill: '#6b7280', fontSize: 12 }}
                label={{ value: 'Average Accuracy (%)', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
              />
              <Tooltip 
                formatter={(value: number) => `${value.toFixed(1)}%`}
                contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
              />
              <Bar dataKey="average" fill="#8b5cf6" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* AI Analysis Section */}
      {dokData.aiAnalysis && (
        <div className="bg-gradient-to-r from-purple-50 to-blue-50 rounded-xl p-6 border-2 border-purple-200 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Layers className="h-6 w-6 text-purple-600" />
            <h3 className="text-xl font-bold text-gray-900">AI-Powered DOK Analysis</h3>
          </div>
          
          <div className="space-y-4">
            <div className="bg-white rounded-lg p-4 border border-purple-100">
              <h4 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                <FileText className="h-4 w-4 text-purple-600" />
                Performance Analysis
              </h4>
              <p className="text-gray-700 leading-relaxed">{dokData.aiAnalysis.analysis}</p>
            </div>
            
            <div className="bg-white rounded-lg p-4 border border-purple-100">
              <h4 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                <Target className="h-4 w-4 text-purple-600" />
                Key Insight
              </h4>
              <p className="text-purple-800 font-medium">{dokData.aiAnalysis.keyInsight}</p>
            </div>
            
            {dokData.aiAnalysis.recommendations && (
              <div className="bg-white rounded-lg p-4 border border-purple-100">
                <h4 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-purple-600" />
                  Recommendations
                </h4>
                <p className="text-gray-700 leading-relaxed">{dokData.aiAnalysis.recommendations}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* School Comparison (if available) */}
      {dokData.dokBySchool && dokData.dokBySchool.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">DOK Performance Comparison Across Schools</h3>
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={dokData.dokBySchool.flatMap((school: any) => 
              school.dokLevels.map((level: any) => ({
                school: school.schoolName,
                dokLevel: `DOK ${level.dokLevel}`,
                percentage: level.pct
              }))
            )} margin={{ top: 20, right: 30, left: 20, bottom: 80 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis 
                dataKey="dokLevel" 
                angle={-45}
                textAnchor="end"
                height={100}
                tick={{ fill: '#6b7280', fontSize: 12 }}
              />
              <YAxis 
                domain={[0, 100]}
                tick={{ fill: '#6b7280', fontSize: 12 }}
                label={{ value: 'Accuracy (%)', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
              />
              <Tooltip formatter={(value: number) => `${value.toFixed(1)}%`} />
              <Legend />
              {dokData.dokBySchool.map((school: any, idx: number) => (
                <Bar 
                  key={school.schoolId} 
                  dataKey="percentage" 
                  name={school.schoolName}
                  fill={COLORS[idx % COLORS.length]}
                  radius={[4, 4, 0, 0]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

// Lexile Reports Tab Component
const LexileReportsTab: React.FC<{
  lexileData: any;
  loading: boolean;
  gradeId: string;
  subjectId: string;
  period: string;
  year: string;
  grades: any[];
  subjects: any[];
  schoolId: number | null;
  schoolName: string | null | undefined;
  onLoadData: () => Promise<void>;
}> = ({ lexileData, loading, gradeId, subjectId, period, year, grades, subjects, schoolId, schoolName, onLoadData }) => {
  useEffect(() => {
    if (schoolId) {
      onLoadData();
    }
  }, [gradeId, subjectId, schoolId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!schoolId) {
    return (
      <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-12 text-center">
        <BookMarked className="h-16 w-16 text-yellow-400 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-700 mb-2">No School Selected</h3>
        <p className="text-gray-600">Please select a school from the school cards above to view Lexile reports.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="flex items-center gap-3 text-gray-600">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <span>Loading Lexile reports…</span>
        </div>
      </div>
    );
  }

  if (!lexileData || !lexileData.lexile) {
    return (
      <div className="bg-gray-50 rounded-xl p-12 text-center">
        <BookMarked className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-700 mb-2">No Lexile Data Available</h3>
        <p className="text-gray-500">{lexileData?.message || `No Lexile data found for ${schoolName || 'the selected school'} with the current filters.`}</p>
      </div>
    );
  }

  const lexile = lexileData.lexile;

  return (
    <div className="space-y-6">
      {/* School Header with Filters */}
      {schoolName && (
        <div className="bg-gradient-to-r from-indigo-50 to-blue-50 rounded-xl p-4 border border-indigo-200">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                <BookMarked className="h-6 w-6 text-indigo-600" />
                {schoolName} - Lexile Reading Level Analysis
              </h2>
              {/* Active Filters */}
              {(gradeId || subjectId || period || year) && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600">
                  <span className="font-medium">Filters applied:</span>
                  {gradeId && (
                    <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-md font-medium">
                      Grade: {grades.find(g => g.id.toString() === gradeId)?.display_name || grades.find(g => g.id.toString() === gradeId)?.name || 'Unknown'}
                    </span>
                  )}
                  {subjectId && (
                    <span className="px-2 py-1 bg-green-100 text-green-700 rounded-md font-medium">
                      Subject: {subjects.find(s => s.id.toString() === subjectId)?.name || 'Unknown'}
                    </span>
                  )}
                  {period && (
                    <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded-md font-medium">
                      Period: {period}
                    </span>
                  )}
                  {year && (
                    <span className="px-2 py-1 bg-orange-100 text-orange-700 rounded-md font-medium">
                      Year: {year}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Median Lexile</h4>
          <p className="text-3xl font-bold text-blue-600">{lexile.median || 'N/A'}</p>
          {lexile.benchmarkMin && lexile.benchmarkMax && (
            <p className="text-xs text-gray-500 mt-2">
              Benchmark: {lexile.benchmarkMin}L - {lexile.benchmarkMax}L
            </p>
          )}
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">At Benchmark</h4>
          <p className="text-3xl font-bold text-green-600">{lexile.atBenchmarkPct || 0}%</p>
          <p className="text-xs text-gray-500 mt-2">{lexile.n || 0} students</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Range</h4>
          <p className="text-lg font-semibold text-gray-900">
            {lexile.min || 'N/A'}L - {lexile.max || 'N/A'}L
          </p>
          <p className="text-xs text-gray-500 mt-2">Q1: {lexile.p25 || 'N/A'}L | Q3: {lexile.p75 || 'N/A'}L</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Interquartile Range</h4>
          <p className="text-2xl font-bold text-purple-600">
            {lexile.p25 && lexile.p75 ? `${lexile.p75 - lexile.p25}L` : 'N/A'}
          </p>
          <p className="text-xs text-gray-500 mt-2">IQR: {lexile.p25 || 'N/A'}L - {lexile.p75 || 'N/A'}L</p>
        </div>
      </div>

      {/* Lexile Distribution Chart */}
      {lexileData.lexileBandDistribution && lexileData.lexileBandDistribution.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <BookMarked className="h-5 w-5 text-indigo-600" />
            Lexile Distribution by Reading Band
          </h3>
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={lexileData.lexileBandDistribution} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis 
                dataKey="band" 
                tick={{ fill: '#6b7280', fontSize: 12 }}
                angle={-45}
                textAnchor="end"
                height={100}
              />
              <YAxis 
                tick={{ fill: '#6b7280', fontSize: 12 }}
                label={{ value: 'Number of Students', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
              />
              <Tooltip 
                contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
              />
              <Legend />
              <Bar dataKey="district" fill="#6366f1" name="Students" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Growth Over Time Chart */}
      {lexileData.growthOverTime && lexileData.growthOverTime.series && lexileData.growthOverTime.series.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-green-600" />
            Lexile Growth Over Time
          </h3>
          <ResponsiveContainer width="100%" height={400}>
            <LineChart data={lexileData.growthOverTime.series} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis 
                dataKey="label" 
                tick={{ fill: '#6b7280', fontSize: 12 }}
                angle={-45}
                textAnchor="end"
                height={100}
              />
              <YAxis 
                tick={{ fill: '#6b7280', fontSize: 12 }}
                label={{ value: 'Lexile Score', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
              />
              <Tooltip 
                contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
                formatter={(value: number) => [`${value}L`, 'Median Lexile']}
              />
              <Legend />
              <Line 
                type="monotone" 
                dataKey="median" 
                stroke="#6366f1" 
                strokeWidth={3}
                name="Median Lexile"
                dot={{ fill: '#6366f1', r: 5 }}
                activeDot={{ r: 8 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {lexileData.lexileBySchool && lexileData.lexileBySchool.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Lexile by School</h3>
          <div className="space-y-4">
            {lexileData.lexileBySchool.map((school: any) => (
              <div key={school.schoolId} className="border border-gray-200 rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-medium text-gray-900">{school.schoolName}</h4>
                  <div className="flex items-center gap-4 text-sm">
                    <span className="text-gray-600">Median: <span className="font-semibold text-gray-900">{school.median || 'N/A'}L</span></span>
                    <span className="text-gray-600">At Benchmark: <span className="font-semibold text-green-600">{school.atBenchmarkPct || 0}%</span></span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// Competency Reports Tab Component
const CompetencyReportsTab: React.FC<{
  competencyData: any;
  loading: boolean;
  gradeId: string;
  subjectId: string;
  period: string;
  year: string;
  grades: any[];
  subjects: any[];
  schoolId: number | null;
  schoolName: string | null | undefined;
  onLoadData: () => Promise<void>;
}> = ({ competencyData, loading, gradeId, subjectId, period, year, grades, subjects, schoolId, schoolName, onLoadData }) => {
  useEffect(() => {
    if (schoolId) {
      onLoadData();
    }
  }, [gradeId, subjectId, schoolId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!schoolId) {
    return (
      <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-12 text-center">
        <Target className="h-16 w-16 text-yellow-400 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-700 mb-2">No School Selected</h3>
        <p className="text-gray-600">Please select a school from the school cards above to view Competency reports.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="flex items-center gap-3 text-gray-600">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <span>Loading Competency reports…</span>
        </div>
      </div>
    );
  }

  if (!competencyData || !competencyData.competencyMastery || competencyData.competencyMastery.length === 0) {
    return (
      <div className="bg-gray-50 rounded-xl p-12 text-center">
        <Target className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-700 mb-2">No Competency Data Available</h3>
        <p className="text-gray-500">No competency mastery data found for {schoolName || 'the selected school'} with the current filters.</p>
      </div>
    );
  }

  const topCompetencies = competencyData.competencyMastery
    .sort((a: any, b: any) => (b.masteryPct || 0) - (a.masteryPct || 0))
    .slice(0, 15);

  const chartData = topCompetencies.map((comp: any) => ({
    name: comp.competencyName || comp.code || 'Unknown',
    mastery: comp.masteryPct || 0,
    developing: comp.developingPct || 0,
    beginning: comp.beginningPct || 0
  }));

  const overallMastery = competencyData.competencyMastery.length > 0
    ? (competencyData.competencyMastery.reduce((sum: number, comp: any) => sum + (comp.masteryPct || 0), 0) / competencyData.competencyMastery.length).toFixed(1)
    : 0;

  return (
    <div className="space-y-6">
      {/* School Header with Filters */}
      {schoolName && (
        <div className="bg-gradient-to-r from-purple-50 to-pink-50 rounded-xl p-4 border border-purple-200">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                <Target className="h-6 w-6 text-purple-600" />
                {schoolName} - Competency Mastery Analysis
              </h2>
              {/* Active Filters */}
              {(gradeId || subjectId || period || year) && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600">
                  <span className="font-medium">Filters applied:</span>
                  {gradeId && (
                    <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-md font-medium">
                      Grade: {grades.find(g => g.id.toString() === gradeId)?.display_name || grades.find(g => g.id.toString() === gradeId)?.name || 'Unknown'}
                    </span>
                  )}
                  {subjectId && (
                    <span className="px-2 py-1 bg-green-100 text-green-700 rounded-md font-medium">
                      Subject: {subjects.find(s => s.id.toString() === subjectId)?.name || 'Unknown'}
                    </span>
                  )}
                  {period && (
                    <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded-md font-medium">
                      Period: {period}
                    </span>
                  )}
                  {year && (
                    <span className="px-2 py-1 bg-orange-100 text-orange-700 rounded-md font-medium">
                      Year: {year}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Overall Mastery Rate</h4>
          <p className="text-3xl font-bold text-green-600">{overallMastery}%</p>
          <p className="text-xs text-gray-500 mt-2">Average across all competencies</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Total Competencies</h4>
          <p className="text-3xl font-bold text-blue-600">{competencyData.competencyMastery.length}</p>
          <p className="text-xs text-gray-500 mt-2">Competencies tracked</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Mastered Competencies</h4>
          <p className="text-3xl font-bold text-green-600">
            {competencyData.competencyMastery.filter((c: any) => (c.masteryPct || 0) >= 70).length}
          </p>
          <p className="text-xs text-gray-500 mt-2">≥70% mastery rate</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Needs Improvement</h4>
          <p className="text-3xl font-bold text-red-600">
            {competencyData.competencyMastery.filter((c: any) => (c.masteryPct || 0) < 50).length}
          </p>
          <p className="text-xs text-gray-500 mt-2">&lt;50% mastery rate</p>
        </div>
      </div>

      {/* Top Competencies Chart */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <Target className="h-5 w-5 text-purple-600" />
          Top Competencies by Mastery Level
        </h3>
        <ResponsiveContainer width="100%" height={500}>
          <BarChart data={chartData} layout="vertical" margin={{ top: 20, right: 30, left: 200, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis 
              type="number" 
              domain={[0, 100]} 
              tick={{ fill: '#6b7280', fontSize: 12 }}
              label={{ value: 'Percentage (%)', position: 'insideBottom', offset: -5, style: { textAnchor: 'middle', fill: '#6b7280' } }}
            />
            <YAxis 
              dataKey="name" 
              type="category" 
              width={180}
              tick={{ fill: '#6b7280', fontSize: 11 }}
            />
            <Tooltip 
              formatter={(value: number) => `${value.toFixed(1)}%`}
              contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
            />
            <Legend />
            <Bar dataKey="mastery" fill="#10b981" name="Mastered (≥70%)" radius={[0, 4, 4, 0]} />
            <Bar dataKey="developing" fill="#f59e0b" name="Developing (50-69%)" radius={[0, 4, 4, 0]} />
            <Bar dataKey="beginning" fill="#ef4444" name="Beginning (&lt;50%)" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Competency Details</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Competency</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Mastered</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Developing</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Beginning</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {competencyData.competencyMastery.slice(0, 20).map((comp: any, idx: number) => (
                <tr key={idx}>
                  <td className="px-4 py-3 text-sm text-gray-900">{comp.competencyName || comp.code}</td>
                  <td className="px-4 py-3 text-sm text-green-600 font-medium">{comp.masteryPct || 0}%</td>
                  <td className="px-4 py-3 text-sm text-yellow-600 font-medium">{comp.developingPct || 0}%</td>
                  <td className="px-4 py-3 text-sm text-red-600 font-medium">{comp.beginningPct || 0}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// Growth Reports Tab Component
const GrowthReportsTab: React.FC<{
  growthData: any;
  loading: boolean;
  gradeId: string;
  subjectId: string;
  period: string;
  year: string;
  grades: any[];
  subjects: any[];
  schoolId: number | null;
  schoolName: string | null | undefined;
  onLoadData: () => Promise<void>;
}> = ({ growthData, loading, gradeId, subjectId, period, year, grades, subjects, schoolId, schoolName, onLoadData }) => {
  useEffect(() => {
    if (schoolId) {
      onLoadData();
    }
  }, [gradeId, subjectId, schoolId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!schoolId) {
    return (
      <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-12 text-center">
        <TrendingUp className="h-16 w-16 text-yellow-400 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-700 mb-2">No School Selected</h3>
        <p className="text-gray-600">Please select a school from the school cards above to view Growth reports.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="flex items-center gap-3 text-gray-600">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          <span>Loading Growth reports…</span>
        </div>
      </div>
    );
  }

  if (!growthData || !growthData.series || growthData.series.length === 0) {
    return (
      <div className="bg-gray-50 rounded-xl p-12 text-center">
        <TrendingUp className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-700 mb-2">No Growth Data Available</h3>
        <p className="text-gray-500">No growth metric data found for {schoolName || 'the selected school'} with the current filters.</p>
      </div>
    );
  }

  const chartData = growthData.series.map((item: any) => ({
    period: item.label || `${item.assessmentPeriod} ${item.year}`,
    average: item.averageRITScore || 0,
    growth: item.growth || 0
  }));

  const totalGrowth = chartData.reduce((sum: number, item: any) => sum + (item.growth || 0), 0);
  const avgScore = chartData.length > 0 ? (chartData.reduce((sum: number, item: any) => sum + item.average, 0) / chartData.length).toFixed(1) : 0;
  const latestGrowth = chartData.length > 0 ? chartData[chartData.length - 1].growth : 0;

  return (
    <div className="space-y-6">
      {/* School Header with Filters */}
      {schoolName && (
        <div className="bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl p-4 border border-green-200">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                <TrendingUp className="h-6 w-6 text-green-600" />
                {schoolName} - Growth Metric Analysis
              </h2>
              {/* Active Filters */}
              {(gradeId || subjectId || period || year) && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600">
                  <span className="font-medium">Filters applied:</span>
                  {gradeId && (
                    <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-md font-medium">
                      Grade: {grades.find(g => g.id.toString() === gradeId)?.display_name || grades.find(g => g.id.toString() === gradeId)?.name || 'Unknown'}
                    </span>
                  )}
                  {subjectId && (
                    <span className="px-2 py-1 bg-green-100 text-green-700 rounded-md font-medium">
                      Subject: {subjects.find(s => s.id.toString() === subjectId)?.name || 'Unknown'}
                    </span>
                  )}
                  {period && (
                    <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded-md font-medium">
                      Period: {period}
                    </span>
                  )}
                  {year && (
                    <span className="px-2 py-1 bg-orange-100 text-orange-700 rounded-md font-medium">
                      Year: {year}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Average Growth Metric Score</h4>
          <p className="text-3xl font-bold text-blue-600">{avgScore}</p>
          <p className="text-xs text-gray-500 mt-2">Across all periods</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Total Growth</h4>
          <p className={`text-3xl font-bold ${totalGrowth >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {totalGrowth >= 0 ? '+' : ''}{totalGrowth.toFixed(1)}
          </p>
          <p className="text-xs text-gray-500 mt-2">Cumulative growth points</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Latest Growth</h4>
          <p className={`text-3xl font-bold ${latestGrowth >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {latestGrowth >= 0 ? '+' : ''}{latestGrowth.toFixed(1)}
          </p>
          <p className="text-xs text-gray-500 mt-2">Most recent period</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h4 className="text-sm font-medium text-gray-600 mb-2">Assessment Periods</h4>
          <p className="text-3xl font-bold text-purple-600">{chartData.length}</p>
          <p className="text-xs text-gray-500 mt-2">Data points tracked</p>
        </div>
      </div>

      {/* Growth Over Time Chart */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-green-600" />
          Growth Metric Score Over Time
        </h3>
        <ResponsiveContainer width="100%" height={400}>
          <ComposedChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis 
              dataKey="period" 
              tick={{ fill: '#6b7280', fontSize: 12 }}
              angle={-45}
              textAnchor="end"
              height={100}
            />
            <YAxis 
              yAxisId="left"
              tick={{ fill: '#6b7280', fontSize: 12 }}
              label={{ value: 'Growth Metric Score', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
            />
            <YAxis 
              yAxisId="right" 
              orientation="right"
              tick={{ fill: '#6b7280', fontSize: 12 }}
              label={{ value: 'Growth Points', angle: 90, position: 'insideRight', style: { textAnchor: 'middle', fill: '#6b7280' } }}
            />
            <Tooltip 
              contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
            />
            <Legend />
            <Bar yAxisId="right" dataKey="growth" fill="#10b981" name="Growth Points" radius={[4, 4, 0, 0]} />
            <Line 
              yAxisId="left"
              type="monotone" 
              dataKey="average" 
              stroke="#3b82f6" 
              strokeWidth={3}
              name="Average Growth Metric Score"
              dot={{ fill: '#3b82f6', r: 5 }}
              activeDot={{ r: 8 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Year-over-Year Growth Comparison */}
      {growthData.yoyGrowthBySchool && growthData.yoyGrowthBySchool.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-green-600" />
            Year-over-Year Growth Comparison
          </h3>
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={growthData.yoyGrowthBySchool} margin={{ top: 20, right: 30, left: 20, bottom: 80 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis 
                dataKey="schoolName" 
                angle={-45}
                textAnchor="end"
                height={100}
                tick={{ fill: '#6b7280', fontSize: 12 }}
              />
              <YAxis 
                tick={{ fill: '#6b7280', fontSize: 12 }}
                label={{ value: 'Growth Metric Score', angle: -90, position: 'insideLeft', style: { textAnchor: 'middle', fill: '#6b7280' } }}
              />
              <Tooltip 
                contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px' }}
              />
              <Legend />
              <Bar dataKey="boyAvg" fill="#3b82f6" name="Beginning of Year (BOY)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="eoyAvg" fill="#10b981" name="End of Year (EOY)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          
          {/* Detailed Table */}
          <div className="mt-6 overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">School</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">BOY Average</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">EOY Average</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Growth</th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Growth %</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {growthData.yoyGrowthBySchool.map((school: any) => {
                  const growth = school.growth || 0;
                  const growthPercent = school.boyAvg ? ((growth / school.boyAvg) * 100).toFixed(1) : '0.0';
                  return (
                    <tr key={school.schoolId} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-sm font-medium text-gray-900">{school.schoolName}</td>
                      <td className="px-4 py-3 text-sm text-right text-gray-900">{school.boyAvg?.toFixed(1) || 'N/A'}</td>
                      <td className="px-4 py-3 text-sm text-right text-gray-900">{school.eoyAvg?.toFixed(1) || 'N/A'}</td>
                      <td className={`px-4 py-3 text-sm text-right font-semibold ${growth >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {growth >= 0 ? '+' : ''}{growth.toFixed(1)}
                      </td>
                      <td className={`px-4 py-3 text-sm text-right font-semibold ${growth >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {growthPercent}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default RegionalAdminReports;
