import React, { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, LineChart, Line } from 'recharts';
import {
  LineChart as RechartsLineChart,
  Line as RechartsLine,
  ReferenceLine
} from 'recharts';
import { TrendingUp, TrendingDown, Target, Award, AlertTriangle, Building, GraduationCap, BookOpen, User, ChevronDown, ChevronUp, Filter, BarChart3, Table, Download } from 'lucide-react';
import { adminAPI, subjectsAPI, studentsAPI } from '../services/api';
import { School, Grade, Subject, GrowthOverTimeData } from '../types';
import GrowthOverTimeChart from './GrowthOverTimeChart';
import GrowthTabularView from './GrowthTabularView';
import { exportCompletePerformanceReportToPDF } from '../utils/performanceReportExport';
import MultiSelectDropdown from './MultiSelectDropdown';

interface SubjectPerformanceDashboardProps {
  schools: School[];
  grades: Grade[];
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#82CA9D'];

const SubjectPerformanceDashboard: React.FC<SubjectPerformanceDashboardProps> = ({ 
  schools, 
  grades
}) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [growthData, setGrowthData] = useState<GrowthOverTimeData | null>(null);
  const [growthLoading, setGrowthLoading] = useState(false);
  
  // Internal filter state - now using arrays for multi-select
  const [selectedSchools, setSelectedSchools] = useState<number[]>([]);
  const [selectedGrades, setSelectedGrades] = useState<number[]>([]);
  const [selectedSubjects, setSelectedSubjects] = useState<number[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<number[]>([]);
  const [filteredStudents, setFilteredStudents] = useState<Array<{id: number, username: string, firstName?: string, lastName?: string}>>([]);
  const [showFilters, setShowFilters] = useState(true);
  const [growthViewMode, setGrowthViewMode] = useState<'graphical' | 'tabular'>('graphical');

  // Student Lexile report (when one student is selected)
  const [studentLexileAssessment, setStudentLexileAssessment] = useState<{
    id: number;
    estimatedLexile: number;
    estimatedLexileLow: number | null;
    estimatedLexileHigh: number | null;
    subjectName: string;
    assessmentPeriod: string;
    year: number;
  } | null>(null);
  const [studentLexileProgression, setStudentLexileProgression] = useState<{
    progression: Array<{ questionOrder: number; lexileAfter: number; thetaAfter: number; questionLexile: number; isCorrect: number }>;
    questionCount?: number;
  } | null>(null);
  const [studentLexileLoading, setStudentLexileLoading] = useState(false);

  // Load subjects on mount
  useEffect(() => {
    loadSubjects();
  }, []);

  // Load growth data when subjects are loaded (even if no subject selected)
  useEffect(() => {
    if (subjects.length > 0) {
      loadGrowthData();
    }
  }, [subjects.length]);

  // Load filtered students when schools or grades change (no blocking)
  useEffect(() => {
    loadFilteredStudents();
  }, [selectedSchools, selectedGrades]);

  // Load performance data
  useEffect(() => {
    loadData();
  }, [selectedSchools, selectedGrades]);

  // Load growth data when filters change
  useEffect(() => {
    if (subjects.length > 0) {
      loadGrowthData();
    }
  }, [selectedSchools, selectedGrades, selectedStudents, selectedSubjects, subjects.length]);

  // Load student Lexile report when exactly one student is selected
  useEffect(() => {
    if (selectedStudents.length !== 1) {
      setStudentLexileAssessment(null);
      setStudentLexileProgression(null);
      return;
    }
    const studentId = selectedStudents[0];
    setStudentLexileLoading(true);
    setStudentLexileAssessment(null);
    setStudentLexileProgression(null);
    adminAPI.getStudentLatestLexileAssessment(studentId)
      .then((assessment) => {
        if (!assessment) {
          setStudentLexileLoading(false);
          return;
        }
        setStudentLexileAssessment({
          id: assessment.id,
          estimatedLexile: assessment.estimatedLexile,
          estimatedLexileLow: assessment.estimatedLexileLow,
          estimatedLexileHigh: assessment.estimatedLexileHigh,
          subjectName: assessment.subjectName,
          assessmentPeriod: assessment.assessmentPeriod,
          year: assessment.year
        });
        return adminAPI.getLexileProgression(assessment.id);
      })
      .then((progression) => {
        if (progression) setStudentLexileProgression(progression);
        setStudentLexileLoading(false);
      })
      .catch(() => setStudentLexileLoading(false));
  }, [selectedStudents]);

  const loadSubjects = async () => {
    try {
      const subjectsData = await subjectsAPI.getAll();
      setSubjects(subjectsData);
    } catch (error) {
      console.error('Error loading subjects:', error);
    }
  };

  const loadFilteredStudents = async () => {
    try {
      const allStudents: Array<{id: number, username: string, firstName?: string, lastName?: string}> = [];
      
      // If both schools and grades are selected, load by school+grade
      if (selectedSchools.length > 0 && selectedGrades.length > 0) {
        for (const schoolId of selectedSchools) {
          for (const gradeId of selectedGrades) {
            try {
              const students = await studentsAPI.getBySchoolAndGrade(schoolId, gradeId);
              allStudents.push(...students);
            } catch (error) {
              console.error(`Error loading students for school ${schoolId}, grade ${gradeId}:`, error);
            }
          }
        }
      }
      // If only grades are selected (no schools), load students from all schools with those grades
      else if (selectedGrades.length > 0 && selectedSchools.length === 0) {
        // Use schools from props
        for (const school of schools) {
          for (const gradeId of selectedGrades) {
            try {
              const students = await studentsAPI.getBySchoolAndGrade(school.id, gradeId);
              allStudents.push(...students);
            } catch (error) {
              console.error(`Error loading students for school ${school.id}, grade ${gradeId}:`, error);
            }
          }
        }
      }
      // If only schools are selected (no grades), load all students from those schools
      else if (selectedSchools.length > 0 && selectedGrades.length === 0) {
        // Use grades from props
        for (const schoolId of selectedSchools) {
          for (const grade of grades) {
            try {
              const students = await studentsAPI.getBySchoolAndGrade(schoolId, grade.id);
              allStudents.push(...students);
            } catch (error) {
              console.error(`Error loading students for school ${schoolId}, grade ${grade.id}:`, error);
            }
          }
        }
      }
      // If neither schools nor grades are selected, don't load students (too many)
      // Users can still select students if they've been loaded before
      
      // Remove duplicates based on id
      const uniqueStudents = Array.from(
        new Map(allStudents.map(student => [student.id, student])).values()
      );
      setFilteredStudents(uniqueStudents);
    } catch (error) {
      console.error('Error loading filtered students:', error);
      // Don't clear students if there's an error - keep existing list
    }
  };

  const loadGrowthData = async () => {
    // Wait for subjects to load first
    if (subjects.length === 0) {
      return;
    }
    
    setGrowthLoading(true);
    try {
      // Support multiple selections - pass arrays
      const growth = await adminAPI.getGrowthData({
        schoolIds: selectedSchools.length > 0 ? selectedSchools : undefined,
        gradeIds: selectedGrades.length > 0 ? selectedGrades : undefined,
        studentIds: selectedStudents.length > 0 ? selectedStudents : undefined,
        subjectIds: selectedSubjects.length > 0 ? selectedSubjects : undefined
      });
      setGrowthData(growth);
    } catch (error) {
      console.error('Error loading growth data:', error);
      setGrowthData(null);
    } finally {
      setGrowthLoading(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const filters: any = {};
      console.log('Frontend - selectedSchools:', selectedSchools);
      console.log('Frontend - selectedSchools.length:', selectedSchools.length);
      
      if (selectedSchools.length > 0) {
        // For backward compatibility, use schoolId for single, schoolIds for multiple
        if (selectedSchools.length === 1) {
          filters.schoolId = selectedSchools[0];
        } else {
          filters.schoolIds = selectedSchools;
        }
      }
      
      console.log('Frontend - filters being sent:', filters);
      console.log('Making API call at:', new Date().toISOString());
      
      if (selectedGrades.length > 0) {
        if (selectedGrades.length === 1) {
          filters.gradeId = selectedGrades[0];
        } else {
          filters.gradeIds = selectedGrades;
        }
      }
      // Note: Subject and Student filters are handled in the view logic, not in API call

      const response = await adminAPI.getSubjectPerformance(filters);
      console.log('API Response received at:', new Date().toISOString());
      console.log('Subject Performance Data:', response);
      console.log('Raw response schoolBreakdown:', response.schoolBreakdown);
      console.log('Raw response schoolBreakdown length:', response.schoolBreakdown?.length || 0);
      
      // Ensure data structure is correct
      const formattedData = {
        subjectPerformance: response.subjectPerformance || [],
        districtPerformance: response.districtPerformance || [],
        schoolBreakdown: response.schoolBreakdown || [],
        growthRates: response.growthRates || [],
        yearTrends: response.yearTrends || []
      };
      
      console.log('Formatted schoolBreakdown:', formattedData.schoolBreakdown);
      console.log('Formatted schoolBreakdown length:', formattedData.schoolBreakdown.length);
      
      setData(formattedData);
    } catch (error: any) {
      console.error('Error loading subject performance data:', error);
      // Set empty data structure on error so UI can show appropriate message
      setData({
        subjectPerformance: [],
        districtPerformance: [],
        schoolBreakdown: [],
        growthRates: [],
        yearTrends: []
      });
    } finally {
      setLoading(false);
    }
  };

     const getGrowthRate = (subject: any) => {
     const boyAvg = Number(subject.boy_avg) || 0;
     const eoyAvg = Number(subject.eoy_avg) || 0;
     if (!boyAvg || !eoyAvg) return null;
     return ((eoyAvg - boyAvg) / boyAvg * 100).toFixed(1);
   };

  const getGrowthIcon = (growthRate: number) => {
    if (growthRate > 0) return <TrendingUp className="h-4 w-4 text-green-600" />;
    if (growthRate < 0) return <TrendingDown className="h-4 w-4 text-red-600" />;
    return <Target className="h-4 w-4 text-gray-600" />;
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <div className="animate-pulse">
            <div className="h-4 bg-gray-200 rounded w-1/4 mb-4"></div>
            <div className="h-64 bg-gray-200 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  // Determine view level based on filters
  const getViewLevel = () => {
    if (selectedStudents.length > 0) return 'student';
    if (selectedSubjects.length > 0) return 'subject';
    if (selectedGrades.length > 0) return 'grade';
    if (selectedSchools.length > 0) return 'school';
    return 'all-schools';
  };

  const viewLevel = getViewLevel();

  // Determine what data to show based on filters
  const getFilteredData = () => {
    if (!data || !data.subjectPerformance) return [];

    let filtered = data.subjectPerformance;

    // Filter by subjects if selected
    if (selectedSubjects.length > 0) {
      filtered = filtered.filter((s: any) => selectedSubjects.includes(s.subject_id));
    }

    return filtered;
  };

  // Create comparative data for enhanced visualization
  const getComparativeData = () => {
    if (!data || !data.subjectPerformance) return [];

    console.log('Frontend data received:', {
      subjectPerformance: data.subjectPerformance?.length || 0,
      districtPerformance: data.districtPerformance?.length || 0,
      schoolBreakdown: data.schoolBreakdown?.length || 0
    });

    const filtered = getFilteredData();
    const chartData: any[] = [];

    // For each subject, create a data point with all comparison values
    filtered.forEach((subject: any) => {
      const dataPoint: any = {
        subject_name: subject.subject_name,
        subject_id: subject.subject_id
      };

      // Always add district average for comparison
      const districtData = data.districtPerformance?.find((d: any) => d.subject_id === subject.subject_id);
      console.log(`Matching district data for subject ${subject.subject_id}:`, districtData);
      if (districtData) {
        dataPoint.district_average = Number(districtData.average_rit_score) || 0;
        dataPoint.district_student_count = districtData.student_count || 0;
      }

      // Add individual school breakdowns when multiple schools are selected
      if (selectedSchools.length > 1 && data.schoolBreakdown) {
        const schoolDataForSubject = data.schoolBreakdown.filter((s: any) => s.subject_id === subject.subject_id);
        schoolDataForSubject.forEach((schoolData: any, index: number) => {
          dataPoint[`school_${index}_average`] = Number(schoolData.average_rit_score) || 0;
          dataPoint[`school_${index}_name`] = schoolData.school_name || `School ${schoolData.school_id}`;
          dataPoint[`school_${index}_student_count`] = schoolData.student_count || 0;
        });
      }

      console.log(`Data point for ${subject.subject_name}:`, dataPoint);
      chartData.push(dataPoint);
    });

    return chartData;
  };

  const filteredPerformanceData = getFilteredData();
  const comparativeData = getComparativeData();
  const hasData = filteredPerformanceData.length > 0;

  // Get title based on view level
  const getTitle = () => {
    switch (viewLevel) {
      case 'student':
        if (selectedStudents.length === 1) {
          const student = filteredStudents.find(s => s.id === selectedStudents[0]);
          return `${student?.firstName && student?.lastName 
            ? `${student.firstName} ${student.lastName}`
            : student?.username || 'Student'} - Individual Performance`;
        }
        return `${selectedStudents.length} Students Performance`;
      case 'subject':
        if (selectedSubjects.length === 1) {
          const subject = subjects.find(s => s.id === selectedSubjects[0]);
          return `${subject?.name || 'Subject'} Performance`;
        }
        return `${selectedSubjects.length} Subjects Performance`;
      case 'grade':
        if (selectedGrades.length === 1) {
          const grade = grades.find(g => g.id === selectedGrades[0]);
          return `${grade?.display_name || 'Grade'} Performance`;
        }
        return `${selectedGrades.length} Grades Performance`;
      case 'school':
        if (selectedSchools.length === 1) {
          const school = schools.find(s => s.id === selectedSchools[0]);
          return `${school?.name || 'School'} Performance`;
        }
        return `${selectedSchools.length} Schools Performance`;
      default:
        return 'All Schools Performance Overview';
    }
  };

  // Render based on view level
  const renderPerformanceView = () => {
    if (!data || !data.subjectPerformance) return null;

    const title = getTitle();
    const icon = viewLevel === 'student' ? User : 
                 viewLevel === 'subject' ? BookOpen :
                 viewLevel === 'grade' ? GraduationCap :
                 viewLevel === 'school' ? Building : Award;

    return (
      <>
        {/* Subject Performance Overview */}
        <div id="performance-overview-chart" className="group relative bg-gradient-to-br from-white via-blue-50/20 to-white rounded-xl shadow-lg border-2 border-blue-100 p-6 overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-blue-200/10 to-transparent rounded-full blur-3xl"></div>
          <div className="relative">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-2xl font-bold text-gray-900 flex items-center gap-3">
                {React.createElement(icon, { className: "h-6 w-6 text-blue-600" })}
                {title}
              </h3>
            </div>
            {hasData ? (
              <div className="h-96">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart 
                    data={comparativeData}
                    margin={{ top: 20, right: 30, left: 20, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" opacity={0.5} />
                    <XAxis 
                      dataKey="subject_name" 
                      tick={{ fill: '#6b7280', fontSize: 12, fontWeight: 500 }}
                      axisLine={{ stroke: '#d1d5db' }}
                      tickLine={{ stroke: '#d1d5db' }}
                    />
                    <YAxis 
                      domain={[100, 350]}
                      tick={{ fill: '#6b7280', fontSize: 12, fontWeight: 500 }}
                      axisLine={{ stroke: '#d1d5db' }}
                      tickLine={{ stroke: '#d1d5db' }}
                      label={{ 
                        value: 'Average Growth Metric Score', 
                        angle: -90, 
                        position: 'insideLeft',
                        style: { textAnchor: 'middle', fill: '#6b7280', fontSize: 12, fontWeight: 600 }
                      }}
                    />
                    <Tooltip 
                      contentStyle={{
                        backgroundColor: 'white',
                        border: '1px solid #e5e7eb',
                        borderRadius: '8px',
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                        padding: '12px'
                      }}
                      labelStyle={{ 
                        color: '#111827', 
                        fontWeight: 600, 
                        marginBottom: '8px',
                        fontSize: '14px'
                      }}
                      formatter={(value: any, name: any) => [Number(value).toFixed(4), name]}
                    />
                    <Legend 
                      wrapperStyle={{ paddingTop: '20px' }}
                      iconType="rect"
                    />
                    
                    {/* District Average Bar - RED */}
                    <Bar 
                      dataKey="district_average" 
                      fill="#EF4444" 
                      name="District Average"
                      radius={[8, 8, 0, 0]}
                      stroke="#DC2626"
                      strokeWidth={1}
                    />
                    
                    {/* Individual School Bars (different shades of blue) */}
                    {selectedSchools.length > 1 && data.schoolBreakdown && (() => {
                      const schoolNames: string[] = Array.from(new Set(data.schoolBreakdown.map((s: any) => s.school_name).filter(Boolean)));
                      const blueShades = ['#93C5FD', '#3B82F6', '#1E40AF', '#1E3A8A', '#172554'];
                      return schoolNames.slice(0, 5).map((schoolName: string, index: number) => (
                        <Bar 
                          key={schoolName}
                          dataKey={`school_${index}_average`} 
                          fill={blueShades[index % blueShades.length]}
                          name={schoolName}
                          radius={[8, 8, 0, 0]}
                          stroke={blueShades[index % blueShades.length]}
                          strokeWidth={1}
                        />
                      ));
                    })()}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="text-center py-16">
                <BarChart3 className="h-16 w-16 text-gray-300 mx-auto mb-4" />
                <p className="text-gray-600 font-medium">No performance data available for the selected filters.</p>
              </div>
            )}
          </div>
        </div>

        {/* Growth Rates - Filter by subject if selected */}
        {data.growthRates && data.growthRates.length > 0 && (
          <div className="group relative bg-gradient-to-br from-white via-green-50/20 to-white rounded-xl shadow-lg border-2 border-green-100 p-6 overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-green-200/10 to-transparent rounded-full blur-3xl"></div>
            <div className="relative">
              <h3 className="text-2xl font-bold text-gray-900 mb-6 flex items-center gap-3">
                <TrendingUp className="h-6 w-6 text-green-600" />
                Growth Rates (BOY to EOY)
              </h3>
              
              {selectedSchools.length > 1 && data.schoolBreakdown ? (
                // Multiple schools selected - show growth rates by school
                <div className="space-y-6">
                  {(Array.from(new Set(data.schoolBreakdown.map((s: any) => s.school_name).filter(Boolean))) as string[]).map((schoolName: string) => {
                    const schoolGrowthData = data.schoolBreakdown.filter((s: any) => 
                      s.school_name === schoolName && s.boy_avg && s.eoy_avg
                    );
                    
                    return (
                      <div key={schoolName} className="bg-white border-l-4 border-gray-400 rounded-lg p-5 shadow-sm">
                        <h4 className="font-bold text-lg text-gray-900 mb-4 flex items-center gap-2">
                          <Building className="h-5 w-5 text-gray-600" />
                          {schoolName}
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                          {schoolGrowthData
                            .filter((subject: any) => selectedSubjects.length === 0 || selectedSubjects.includes(subject.subject_id))
                            .map((subject: any) => {
                              const growthRate = ((subject.eoy_avg - subject.boy_avg) / subject.boy_avg * 100).toFixed(1);
                              const isPositive = Number(growthRate) > 0;
                              const isNegative = Number(growthRate) < 0;
                              return (
                                <div 
                                  key={`${schoolName}-${subject.subject_id}`} 
                                  className="bg-white border-l-4 border-gray-300 rounded-lg p-4 shadow-sm"
                                >
                                  <div className="flex items-center justify-between mb-3">
                                    <h5 className="font-bold text-gray-900">
                                      {subject.subject_name}
                                    </h5>
                                    {growthRate && getGrowthIcon(Number(growthRate))}
                                  </div>
                                  <div className="space-y-2 text-sm">
                                    <div className="flex justify-between">
                                      <span className="text-gray-700 font-medium">BOY:</span>
                                      <span className="font-bold text-gray-900">{subject.boy_avg ? Number(subject.boy_avg).toFixed(1) : 'N/A'}</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span className="text-gray-700 font-medium">EOY:</span>
                                      <span className="font-bold text-gray-900">{subject.eoy_avg ? Number(subject.eoy_avg).toFixed(1) : 'N/A'}</span>
                                    </div>
                                    <div className="border-t-2 border-gray-200 pt-2 mt-2">
                                      <div className="flex justify-between items-center">
                                        <span className="font-bold text-gray-900">
                                          Growth:
                                        </span>
                                        <span className={`font-bold text-lg ${isPositive ? 'text-green-600' : isNegative ? 'text-red-600' : 'text-gray-600'}`}>
                                          {growthRate ? `${growthRate}%` : 'N/A'}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                // Single school or no school selection - show combined growth rates
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.growthRates
                    .filter((subject: any) => selectedSubjects.length === 0 || selectedSubjects.includes(subject.subject_id))
                    .map((subject: any) => {
                      const growthRate = getGrowthRate(subject);
                      const isPositive = growthRate && Number(growthRate) > 0;
                      const isNegative = growthRate && Number(growthRate) < 0;
                      return (
                        <div 
                          key={subject.subject_id} 
                          className="bg-white border-l-4 border-gray-300 rounded-lg p-5 shadow-md hover:shadow-lg transition-shadow"
                        >
                          <div className="flex items-center justify-between mb-4">
                            <h4 className="font-bold text-lg text-gray-900">
                              {subject.subject_name}
                            </h4>
                            {growthRate && getGrowthIcon(Number(growthRate))}
                          </div>
                          <div className="space-y-2 text-sm">
                            <div className="flex justify-between items-center py-1">
                              <span className="text-gray-700 font-medium">BOY:</span>
                              <span className="font-bold text-gray-900">{subject.boy_avg ? Number(subject.boy_avg).toFixed(1) : 'N/A'}</span>
                            </div>
                            <div className="flex justify-between items-center py-1">
                              <span className="text-gray-700 font-medium">EOY:</span>
                              <span className="font-bold text-gray-900">{subject.eoy_avg ? Number(subject.eoy_avg).toFixed(1) : 'N/A'}</span>
                            </div>
                            <div className="border-t-2 border-gray-200 pt-3 mt-3">
                              <div className="flex justify-between items-center">
                                <span className="font-bold text-gray-900">
                                  Growth:
                                </span>
                                <span className={`font-bold text-xl ${isPositive ? 'text-green-600' : isNegative ? 'text-red-600' : 'text-gray-600'}`}>
                                  {growthRate ? `${growthRate}%` : 'N/A'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Year-over-Year Trends - One x-axis point per period: 2022 BOY, 2022 EOY, 2023 BOY, ... */}
        {data.yearTrends && data.yearTrends.length > 0 && (() => {
          const trends = data.yearTrends as Array<{ subject_id: number; subject_name: string; year: number; assessment_period?: string; assessmentPeriod?: string; average_rit_score: number }>;
          const periodOrder: Record<string, number> = { BOY: 1, EOY: 2 };
          const getPeriod = (t: any) => t.assessment_period ?? t.assessmentPeriod ?? 'BOY';
          const periodKeys = Array.from(
            new Set(trends.map((t: any) => `${t.year}-${getPeriod(t)}`))
          ).sort((a, b) => {
            const [y1, ap1] = a.split('-');
            const [y2, ap2] = b.split('-');
            if (y1 !== y2) return Number(y1) - Number(y2);
            return (periodOrder[ap1] || 0) - (periodOrder[ap2] || 0);
          });
          const yearTrendsChartData = periodKeys.map(key => {
            const [year, ap] = key.split('-');
            const periodLabel = `${year} ${ap}`;
            const row: Record<string, string | number> = { periodLabel, year: Number(year), assessmentPeriod: ap };
            filteredPerformanceData.forEach((subject: any) => {
              const point = trends.find(
                (t: any) => t.subject_id === subject.subject_id && String(t.year) === year && getPeriod(t) === ap
              );
              row[`subject_${subject.subject_id}`] = point ? Number(point.average_rit_score) || 0 : 0;
            });
            return row;
          });
          return (
            <div id="year-trends-chart" className="group relative bg-gradient-to-br from-white via-purple-50/20 to-white rounded-xl shadow-lg border-2 border-purple-100 p-6 overflow-hidden">
              <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-purple-200/10 to-transparent rounded-full blur-3xl"></div>
              <div className="relative">
                <h3 className="text-2xl font-bold text-gray-900 mb-6 flex items-center gap-3">
                  <Target className="h-6 w-6 text-purple-600" />
                  Year-over-Year Trends
                </h3>
                <div className="h-96">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={yearTrendsChartData}
                      margin={{ top: 20, right: 30, left: 20, bottom: 40 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" opacity={0.5} />
                      <XAxis
                        dataKey="periodLabel"
                        tick={{ fill: '#6b7280', fontSize: 12, fontWeight: 500 }}
                        angle={-45}
                        textAnchor="end"
                        height={60}
                        axisLine={{ stroke: '#d1d5db' }}
                        tickLine={{ stroke: '#d1d5db' }}
                        interval={0}
                      />
                      <YAxis
                        domain={[100, 350]}
                        tick={{ fill: '#6b7280', fontSize: 12, fontWeight: 500 }}
                        axisLine={{ stroke: '#d1d5db' }}
                        tickLine={{ stroke: '#d1d5db' }}
                        label={{
                          value: 'Average Growth Metric Score',
                          angle: -90,
                          position: 'insideLeft',
                          style: { textAnchor: 'middle', fill: '#6b7280', fontSize: 12, fontWeight: 600 }
                        }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'white',
                          border: '1px solid #e5e7eb',
                          borderRadius: '8px',
                          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                          padding: '12px'
                        }}
                        labelStyle={{
                          color: '#111827',
                          fontWeight: 600,
                          marginBottom: '8px',
                          fontSize: '14px'
                        }}
                        formatter={(value: any) => [Number(value).toFixed(1), 'Average Growth Metric Score']}
                      />
                      <Legend wrapperStyle={{ paddingTop: '20px' }} iconType="line" />
                      {filteredPerformanceData.map((subject: any, idx: number) => (
                        <Line
                          key={subject.subject_id}
                          type="monotone"
                          dataKey={`subject_${subject.subject_id}`}
                          stroke={COLORS[idx % COLORS.length]}
                          name={subject.subject_name}
                          strokeWidth={3}
                          dot={{ fill: COLORS[idx % COLORS.length], strokeWidth: 2, r: 6 }}
                          activeDot={{ r: 8, strokeWidth: 2 }}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Performance Statistics */}
        {hasData && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredPerformanceData.map((subject: any) => (
              <div key={subject.subject_id} className="group relative bg-gradient-to-br from-white via-blue-50/20 to-white rounded-xl shadow-lg border-2 border-blue-100 p-6 overflow-hidden hover:shadow-xl transition-all duration-300">
                <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-blue-200/10 to-transparent rounded-full blur-2xl"></div>
                <div className="relative">
                  <h4 className="font-bold text-gray-900 mb-4 text-lg">{subject.subject_name}</h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-600">Average:</span>
                      <span className="font-semibold text-gray-900">{subject.average_rit_score ? Number(subject.average_rit_score).toFixed(1) : 'N/A'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Students:</span>
                      <span className="font-semibold text-gray-900">{subject.student_count || 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Range:</span>
                      <span className="font-semibold text-gray-900">{subject.min_score || 0} - {subject.max_score || 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Std Dev:</span>
                      <span className="font-semibold text-gray-900">{subject.standard_deviation ? Number(subject.standard_deviation).toFixed(1) : 'N/A'}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Student Lexile Report - when one student is selected */}
        {viewLevel === 'student' && selectedStudents.length === 1 && (
          <div className="space-y-8 mt-8">
            {studentLexileLoading ? (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8">
                <div className="flex items-center justify-center h-64">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-amber-600"></div>
                </div>
              </div>
            ) : studentLexileAssessment ? (
              <>
                <div className="group relative bg-gradient-to-br from-white via-amber-50/20 to-white rounded-xl shadow-lg border-2 border-amber-100 p-6 overflow-hidden">
                  <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-amber-200/10 to-transparent rounded-full blur-3xl"></div>
                  <div className="relative">
                    <h3 className="text-2xl font-bold text-gray-900 mb-6 flex items-center gap-3">
                      <BookOpen className="h-6 w-6 text-amber-600" />
                      Lexile Report — {studentLexileAssessment.subjectName} ({studentLexileAssessment.assessmentPeriod} {studentLexileAssessment.year})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
                        <div className="flex items-center space-x-3 mb-2">
                          <div className="p-2 bg-amber-100 rounded-lg">
                            <BookOpen className="h-6 w-6 text-amber-600" />
                          </div>
                          <span className="text-sm font-medium text-gray-600">Estimated Lexile</span>
                        </div>
                        <p className="text-2xl font-bold text-amber-800">
                          {Math.round(studentLexileAssessment.estimatedLexile)}L
                        </p>
                        <p className="text-xs text-gray-500 mt-1">Final reading level (IRT)</p>
                      </div>
                      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
                        <div className="flex items-center space-x-3 mb-2">
                          <span className="text-sm font-medium text-gray-600">Lexile range</span>
                        </div>
                        <p className="text-lg font-semibold text-gray-800">
                          {studentLexileAssessment.estimatedLexileLow != null && studentLexileAssessment.estimatedLexileHigh != null
                            ? `${Math.round(studentLexileAssessment.estimatedLexileLow)}L – ${Math.round(studentLexileAssessment.estimatedLexileHigh)}L`
                            : '—'}
                        </p>
                        <p className="text-xs text-gray-500 mt-1">90% confidence interval</p>
                      </div>
                      <div className="bg-white rounded-xl border border-gray-200 p-6 shadow-sm">
                        <div className="flex items-center space-x-3 mb-2">
                          <span className="text-sm font-medium text-gray-600">Questions</span>
                        </div>
                        <p className="text-2xl font-bold text-gray-800">
                          {studentLexileProgression?.questionCount ?? studentLexileProgression?.progression?.length ?? 0}
                        </p>
                        <p className="text-xs text-gray-500 mt-1">Used in Lexile estimation</p>
                      </div>
                    </div>
                    {studentLexileProgression && studentLexileProgression.progression.length > 0 && (
                      <>
                        <div className="mt-6 mb-4">
                          <h4 className="text-lg font-semibold text-gray-900 mb-2">Lexile After Each Question</h4>
                          <p className="text-gray-600 text-sm">
                            Estimated Lexile level after each question based on IRT (Item Response Theory). Each point shows the running reading-level estimate.
                          </p>
                        </div>
                        <div className="h-80">
                          <ResponsiveContainer width="100%" height="100%">
                            <RechartsLineChart
                              data={studentLexileProgression.progression.map((p, i) => ({
                                questionOrder: p.questionOrder,
                                questionNumber: p.questionOrder ?? i + 1,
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
                                content={({ active, payload }) => {
                                  if (!active || !payload?.length) return null;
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
                              <RechartsLine
                                type="monotone"
                                dataKey="lexileAfter"
                                stroke="#b45309"
                                strokeWidth={2}
                                dot={{ r: 4, fill: '#b45309' }}
                                activeDot={{ r: 6, stroke: '#92400e', strokeWidth: 2 }}
                              />
                              <ReferenceLine
                                y={Math.round(studentLexileAssessment.estimatedLexile)}
                                stroke="#6b7280"
                                strokeDasharray="5 5"
                                strokeWidth={1}
                                label={{ value: `Final: ${Math.round(studentLexileAssessment.estimatedLexile)}L`, position: 'insideTopRight', fill: '#6b7280', fontSize: 12 }}
                              />
                            </RechartsLineChart>
                          </ResponsiveContainer>
                        </div>
                        <p className="text-xs text-gray-500 mt-4">
                          Running estimated Lexile after each question (IRT); not the question&apos;s own Lexile.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                <div className="text-center py-8">
                  <BookOpen className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-gray-900 mb-2">No Lexile Report</h3>
                  <p className="text-gray-600">
                    This student has no English assessment with an estimated Lexile yet.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </>
    );
  };

  return (
    <div className="space-y-6">
      {/* Collapsible Filter Section */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <button
          onClick={() => setShowFilters(!showFilters)}
          className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
        >
          <div className="flex items-center space-x-2">
            <Filter className="h-5 w-5 text-gray-600" />
            <span className="font-medium text-gray-900">Filters</span>
            {(selectedSchools.length > 0 || selectedGrades.length > 0 || selectedSubjects.length > 0 || selectedStudents.length > 0) && (
              <span className="px-2 py-1 bg-blue-100 text-blue-800 text-xs font-medium rounded">
                Active
              </span>
            )}
          </div>
          {showFilters ? (
            <ChevronUp className="h-5 w-5 text-gray-600" />
          ) : (
            <ChevronDown className="h-5 w-5 text-gray-600" />
          )}
        </button>
        
        {showFilters && (
          <div className="border-t border-gray-200 p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* School Filter - Multi-select */}
              <MultiSelectDropdown
                label="School"
                icon={<Building className="h-4 w-4 text-purple-600" />}
                options={schools.map(s => ({ id: s.id, name: s.name }))}
                selectedIds={selectedSchools}
                onChange={(ids) => {
                  setSelectedSchools(ids);
                  if (ids.length === 0) {
                    setSelectedGrades([]);
                    setSelectedStudents([]);
                  }
                }}
                placeholder="All Schools"
                getLabel={(opt) => opt.name || ''}
              />

              {/* Grade Filter - Multi-select */}
              <MultiSelectDropdown
                label="Grade"
                icon={<GraduationCap className="h-4 w-4 text-orange-600" />}
                options={grades.map(g => ({ id: g.id, label: g.display_name, display_name: g.display_name }))}
                selectedIds={selectedGrades}
                onChange={(ids) => {
                  setSelectedGrades(ids);
                }}
                placeholder="All Grades"
                getLabel={(opt) => opt.display_name || opt.label || ''}
              />

              {/* Student Filter - Multi-select */}
              <MultiSelectDropdown
                label="Student"
                icon={<User className="h-4 w-4 text-emerald-600" />}
                options={filteredStudents.map(s => ({
                  id: s.id,
                  label: s.firstName && s.lastName 
                    ? `${s.firstName} ${s.lastName}`
                    : s.username
                }))}
                selectedIds={selectedStudents}
                onChange={setSelectedStudents}
                placeholder="All Students"
                getLabel={(opt) => opt.label || opt.username || ''}
              />

              {/* Subject Filter - Multi-select */}
              <MultiSelectDropdown
                label="Subject"
                icon={<BookOpen className="h-4 w-4 text-blue-600" />}
                options={subjects.map(s => ({ id: s.id, label: s.name, name: s.name }))}
                selectedIds={selectedSubjects}
                onChange={setSelectedSubjects}
                placeholder="All Subjects"
                getLabel={(opt) => opt.name || opt.label || ''}
              />
            </div>
            
            {/* Clear Filters Button */}
            {(selectedSchools.length > 0 || selectedGrades.length > 0 || selectedSubjects.length > 0 || selectedStudents.length > 0) && (
              <div className="mt-4 flex justify-end">
                <button
                  onClick={() => {
                    setSelectedSchools([]);
                    setSelectedGrades([]);
                    setSelectedSubjects([]);
                    setSelectedStudents([]);
                  }}
                  className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                >
                  Clear All Filters
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Complete Report Download Button - Includes ALL sections */}
      {!loading && data && growthData && (
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl shadow-md border-2 border-blue-200 p-6 mb-6">
          <div className="flex items-center justify-between">
            <div className="flex-1">
              <h3 className="text-xl font-bold text-gray-900 flex items-center space-x-2 mb-2">
                <Award className="h-6 w-6 text-blue-600" />
                <span>Complete Performance Report</span>
              </h3>
              <p className="text-gray-700 text-sm mb-1">
                Download comprehensive PDF report including:
              </p>
              <ul className="text-gray-600 text-sm list-disc list-inside space-y-1">
                <li>All Schools Performance Overview (Bar Chart)</li>
                <li>Performance Statistics (Average, Students, Range, Std Dev for each subject)</li>
                <li>Growth Rates (BOY to EOY)</li>
                <li>Year-over-Year Trends (Line Chart)</li>
                <li>Growth Over Time (with all filter levels)</li>
              </ul>
            </div>
            <button
              onClick={async () => {
                try {
                  await exportCompletePerformanceReportToPDF(
                    growthData,
                    {
                      subjectPerformance: data.subjectPerformance,
                      growthRates: data.growthRates,
                      yearTrends: data.yearTrends
                    },
                    {
                      schoolName: selectedSchools.length === 1 
                        ? schools.find(s => s.id === selectedSchools[0])?.name || null 
                        : selectedSchools.length > 1 
                        ? `${selectedSchools.length} Schools` 
                        : null,
                      gradeName: selectedGrades.length === 1 
                        ? grades.find(g => g.id === selectedGrades[0])?.display_name || null 
                        : selectedGrades.length > 1 
                        ? `${selectedGrades.length} Grades` 
                        : null,
                      studentName: selectedStudents.length === 1 
                        ? (() => {
                            const student = filteredStudents.find(s => s.id === selectedStudents[0]);
                            return student?.firstName && student?.lastName
                              ? `${student.firstName} ${student.lastName}`
                              : student?.username || null;
                          })()
                        : selectedStudents.length > 1 
                        ? `${selectedStudents.length} Students` 
                        : null,
                      subjectName: selectedSubjects.length === 1 
                        ? subjects.find(s => s.id === selectedSubjects[0])?.name || null 
                        : selectedSubjects.length > 1 
                        ? `${selectedSubjects.length} Subjects` 
                        : null
                    },
                    {
                      performanceOverview: 'performance-overview-chart',
                      growthOverTime: 'growth-chart-container',
                      yearTrends: 'year-trends-chart'
                    }
                  );
                } catch (error) {
                  console.error('Error exporting complete report:', error);
                  alert('Failed to export complete report. Please try again.');
                }
              }}
              className="flex items-center space-x-2 px-6 py-3 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-lg hover:from-blue-700 hover:to-blue-800 transition-all shadow-lg font-semibold ml-6"
            >
              <Download className="h-5 w-5" />
              <span>Download Complete Report (PDF)</span>
            </button>
          </div>
        </div>
      )}

      {/* Growth Over Time - Always visible with Graphical/Tabular toggle */}
      <div>
        {growthLoading ? (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            </div>
          </div>
        ) : growthData ? (
          <div>
            {/* View Mode Toggle */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900 flex items-center space-x-2">
                  <TrendingUp className="h-5 w-5 text-blue-600" />
                  <span>Growth Over Time</span>
                </h3>
                <div className="flex space-x-2">
                  <button
                    onClick={() => setGrowthViewMode('graphical')}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors flex items-center space-x-2 ${
                      growthViewMode === 'graphical'
                        ? 'bg-blue-100 text-blue-800 border-2 border-blue-200'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50 border-2 border-transparent'
                    }`}
                  >
                    <BarChart3 className="h-4 w-4" />
                    <span>Graphical</span>
                  </button>
                  <button
                    onClick={() => setGrowthViewMode('tabular')}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors flex items-center space-x-2 ${
                      growthViewMode === 'tabular'
                        ? 'bg-blue-100 text-blue-800 border-2 border-blue-200'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50 border-2 border-transparent'
                    }`}
                  >
                    <Table className="h-4 w-4" />
                    <span>Tabular</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Display based on selected mode */}
            {growthViewMode === 'graphical' ? (
              <GrowthOverTimeChart 
                data={growthData} 
                userRole="admin"
                filters={{
                  schoolName: selectedSchools.length === 1 
                    ? schools.find(s => s.id === selectedSchools[0])?.name || null 
                    : selectedSchools.length > 1 
                    ? `${selectedSchools.length} Schools` 
                    : null,
                  gradeName: selectedGrades.length === 1 
                    ? grades.find(g => g.id === selectedGrades[0])?.display_name || null 
                    : selectedGrades.length > 1 
                    ? `${selectedGrades.length} Grades` 
                    : null,
                  studentName: selectedStudents.length === 1 
                    ? (() => {
                        const student = filteredStudents.find(s => s.id === selectedStudents[0]);
                        return student?.firstName && student?.lastName
                          ? `${student.firstName} ${student.lastName}`
                          : student?.username || null;
                      })()
                    : selectedStudents.length > 1 
                    ? `${selectedStudents.length} Students` 
                    : null,
                  subjectName: selectedSubjects.length === 1 
                    ? subjects.find(s => s.id === selectedSubjects[0])?.name || null 
                    : selectedSubjects.length > 1 
                    ? `${selectedSubjects.length} Subjects` 
                    : null
                }}
                performanceData={data ? {
                  subjectPerformance: data.subjectPerformance,
                  growthRates: data.growthRates,
                  yearTrends: data.yearTrends
                } : undefined}
                schoolNamesMap={selectedSchools.reduce((acc, schoolId) => {
                  const school = schools.find(s => s.id === schoolId);
                  if (school) {
                    acc[schoolId] = school.name;
                  }
                  return acc;
                }, {} as { [key: number]: string })}
                studentNamesMap={selectedStudents.reduce((acc, studentId) => {
                  const student = filteredStudents.find(s => s.id === studentId);
                  if (student) {
                    acc[studentId] = student.firstName && student.lastName
                      ? `${student.firstName} ${student.lastName}`
                      : student.username || `Student ${studentId}`;
                  }
                  return acc;
                }, {} as { [key: number]: string })}
              />
            ) : (
              <GrowthTabularView 
                data={growthData} 
                userRole="admin"
                filters={{
                  schoolName: selectedSchools.length === 1 
                    ? schools.find(s => s.id === selectedSchools[0])?.name || null 
                    : selectedSchools.length > 1 
                    ? `${selectedSchools.length} Schools` 
                    : null,
                  gradeName: selectedGrades.length === 1 
                    ? grades.find(g => g.id === selectedGrades[0])?.display_name || null 
                    : selectedGrades.length > 1 
                    ? `${selectedGrades.length} Grades` 
                    : null,
                  studentName: selectedStudents.length === 1 
                    ? (() => {
                        const student = filteredStudents.find(s => s.id === selectedStudents[0]);
                        return student?.firstName && student?.lastName
                          ? `${student.firstName} ${student.lastName}`
                          : student?.username || null;
                      })()
                    : selectedStudents.length > 1 
                    ? `${selectedStudents.length} Students` 
                    : null,
                  subjectName: selectedSubjects.length === 1 
                    ? subjects.find(s => s.id === selectedSubjects[0])?.name || null 
                    : selectedSubjects.length > 1 
                    ? `${selectedSubjects.length} Subjects` 
                    : null
                }}
                performanceData={data ? {
                  subjectPerformance: data.subjectPerformance,
                  growthRates: data.growthRates,
                  yearTrends: data.yearTrends
                } : undefined}
              />
            )}
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="text-center py-8">
              <TrendingUp className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600">Loading growth data...</p>
            </div>
          </div>
        )}
      </div>

      {!loading && data && renderPerformanceView()}

      {!loading && data && (!data.subjectPerformance || data.subjectPerformance.length === 0) && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <div className="text-center py-8">
            <Award className="h-12 w-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No Performance Data Available</h3>
            <p className="text-gray-600">
              No subject performance data found for the selected filters. Try adjusting your filter criteria.
            </p>
          </div>
        </div>
      )}

      {!loading && !data && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <div className="text-center py-8">
            <AlertTriangle className="h-12 w-12 text-yellow-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">Unable to Load Data</h3>
            <p className="text-gray-600">
              There was an error loading the performance data. Please try refreshing the page.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default SubjectPerformanceDashboard;
