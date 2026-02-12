import React, { useState, useEffect } from 'react';
import { adminAPI } from '../services/api';
import { TrendingUp, TrendingDown, Award, AlertCircle } from 'lucide-react';

interface GradePerformance {
  grade: number;
  gradeName: string;
  averageScore: number;
  studentCount: number;
  totalAssessments: number;
  highestScore: number;
  lowestScore: number;
}

interface PerformanceData {
  grades: GradePerformance[];
  highestPerformingGrade: GradePerformance | null;
  lowestPerformingGrade: GradePerformance | null;
  overallAverage: number;
}

interface School {
  schoolId: number;
  schoolName: string;
}

const GradeWisePerformanceChart: React.FC = () => {
  const [data, setData] = useState<PerformanceData | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedSchool, setSelectedSchool] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!loading && schools.length > 0) {
      fetchPerformanceData();
    }
  }, [selectedSchool]);

  const loadData = async () => {
    setLoading(true);
    try {
      const schoolsResponse = await adminAPI.getSchoolComparison();
      if (schoolsResponse.allSchools) {
        setSchools(schoolsResponse.allSchools.map((s: any) => ({
          schoolId: s.schoolId,
          schoolName: s.schoolName
        })));
      }
      await fetchPerformanceData();
    } catch (error) {
      console.error('Failed to load grade-wise performance data:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchPerformanceData = async () => {
    try {
      const schoolIdParam = selectedSchool === 'all' ? undefined : parseInt(selectedSchool);
      const response = await adminAPI.getGradeWisePerformance(schoolIdParam);
      setData(response);
    } catch (error) {
      console.error('Failed to fetch grade-wise performance:', error);
      setData(null);
    }
  };

  const renderCombinedChart = () => {
    if (!data || data.grades.length === 0) return null;

    const grades = data.grades;
    const width = 1000;
    const height = 350;
    const padding = { top: 40, right: 120, bottom: 80, left: 60 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    // Filter grades with data for scaling
    const gradesWithData = grades.filter(g => g.totalAssessments > 0);
    
    // Find max score for scaling (use grades with data only)
    const maxScore = gradesWithData.length > 0 
      ? Math.max(...gradesWithData.map(g => Math.max(g.averageScore, g.highestScore)), 100)
      : 100;
    const minScore = gradesWithData.length > 0
      ? Math.min(...gradesWithData.map(g => g.lowestScore), 0)
      : 0;
    const scoreRange = maxScore - minScore;

    // Calculate bar width
    const barWidth = chartWidth / grades.length * 0.6;
    const groupWidth = chartWidth / grades.length;

    // Create points for lines (only for grades with data)
    const createLinePoints = (values: number[], includeEmpty: boolean = false) => {
      return grades.map((grade, index) => {
        const x = padding.left + groupWidth * index + groupWidth / 2;
        const hasData = grade.totalAssessments > 0;
        const value = hasData ? values[index] : (includeEmpty ? 0 : null);
        const y = value !== null 
          ? padding.top + chartHeight - ((value - minScore) / scoreRange) * chartHeight
          : null;
        return { x, y, value, hasData };
      });
    };

    const avgPoints = createLinePoints(grades.map(g => g.averageScore));
    const highPoints = createLinePoints(grades.map(g => g.highestScore));
    const lowPoints = createLinePoints(grades.map(g => g.lowestScore));

    // Create paths (skip null values)
    const createPath = (points: { x: number; y: number | null; hasData: boolean }[]) => {
      let path = '';
      let isFirstPoint = true;
      
      points.forEach((p) => {
        if (p.y !== null && p.hasData) {
          if (isFirstPoint) {
            path += `M ${p.x} ${p.y}`;
            isFirstPoint = false;
          } else {
            path += ` L ${p.x} ${p.y}`;
          }
        }
      });
      
      return path;
    };

    const avgPath = createPath(avgPoints);
    const highPath = createPath(highPoints);
    const lowPath = createPath(lowPoints);

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, index) => {
          const y = padding.top + chartHeight * (1 - ratio);
          const value = minScore + scoreRange * ratio;
          return (
            <g key={index}>
              <line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                stroke="#e5e7eb"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <text
                x={padding.left - 10}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#6b7280"
                fontWeight="500"
              >
                {Math.round(value)}
              </text>
            </g>
          );
        })}

        {/* Bars for Average Score */}
        {grades.map((grade, index) => {
          const x = padding.left + groupWidth * index + (groupWidth - barWidth) / 2;
          const hasData = grade.totalAssessments > 0;
          const barHeight = hasData ? ((grade.averageScore - minScore) / scoreRange) * chartHeight : 0;
          const y = padding.top + chartHeight - barHeight;
          
          return (
            <g key={`bar-${index}`}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                fill={hasData ? "#3b82f6" : "#e5e7eb"}
                fillOpacity={hasData ? "0.3" : "0.1"}
                rx="4"
              />
              {hasData && (
                <text
                  x={x + barWidth / 2}
                  y={y - 5}
                  textAnchor="middle"
                  fontSize="11"
                  fill="#374151"
                  fontWeight="600"
                >
                  {Math.round(grade.averageScore)}
                </text>
              )}
            </g>
          );
        })}

        {/* Highest Score Line */}
        {highPath && (
          <path
            d={highPath}
            fill="none"
            stroke="#10b981"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Average Score Line */}
        {avgPath && (
          <path
            d={avgPath}
            fill="none"
            stroke="#3b82f6"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Lowest Score Line */}
        {lowPath && (
          <path
            d={lowPath}
            fill="none"
            stroke="#ef4444"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Data points for Highest */}
        {highPoints.map((point, index) => {
          if (!point.hasData || point.y === null) return null;
          return (
            <g key={`high-${index}`}>
              <circle cx={point.x} cy={point.y} r="5" fill="white" stroke="#10b981" strokeWidth="2" />
              <circle cx={point.x} cy={point.y} r="8" fill="transparent" className="hover:fill-green-100 cursor-pointer">
                <title>{`Grade ${grades[index].grade}: Highest ${grades[index].highestScore}`}</title>
              </circle>
            </g>
          );
        })}

        {/* Data points for Average */}
        {avgPoints.map((point, index) => {
          if (!point.hasData || point.y === null) return null;
          return (
            <g key={`avg-${index}`}>
              <circle cx={point.x} cy={point.y} r="5" fill="white" stroke="#3b82f6" strokeWidth="2" />
              <circle cx={point.x} cy={point.y} r="8" fill="transparent" className="hover:fill-blue-100 cursor-pointer">
                <title>{`Grade ${grades[index].grade}: Average ${grades[index].averageScore}`}</title>
              </circle>
            </g>
          );
        })}

        {/* Data points for Lowest */}
        {lowPoints.map((point, index) => {
          if (!point.hasData || point.y === null) return null;
          return (
            <g key={`low-${index}`}>
              <circle cx={point.x} cy={point.y} r="5" fill="white" stroke="#ef4444" strokeWidth="2" />
              <circle cx={point.x} cy={point.y} r="8" fill="transparent" className="hover:fill-red-100 cursor-pointer">
                <title>{`Grade ${grades[index].grade}: Lowest ${grades[index].lowestScore}`}</title>
              </circle>
            </g>
          );
        })}

        {/* X-axis labels */}
        {grades.map((grade, index) => {
          const x = padding.left + groupWidth * index + groupWidth / 2;
          return (
            <g key={`label-${index}`}>
              <text
                x={x}
                y={height - padding.bottom + 25}
                textAnchor="middle"
                fontSize="12"
                fill="#374151"
                fontWeight="600"
              >
                Grade {grade.grade}
              </text>
              <text
                x={x}
                y={height - padding.bottom + 40}
                textAnchor="middle"
                fontSize="10"
                fill="#6b7280"
              >
                ({grade.studentCount} students)
              </text>
            </g>
          );
        })}

        {/* Legend */}
        <g transform={`translate(${width - padding.right + 20}, ${padding.top})`}>
          <g>
            <line x1="0" y1="0" x2="20" y2="0" stroke="#10b981" strokeWidth="3" />
            <circle cx="10" cy="0" r="4" fill="white" stroke="#10b981" strokeWidth="2" />
            <text x="30" y="4" fontSize="12" fill="#374151" fontWeight="500">Highest</text>
          </g>
          <g transform="translate(0, 30)">
            <line x1="0" y1="0" x2="20" y2="0" stroke="#3b82f6" strokeWidth="3" />
            <circle cx="10" cy="0" r="4" fill="white" stroke="#3b82f6" strokeWidth="2" />
            <text x="30" y="4" fontSize="12" fill="#374151" fontWeight="500">Average</text>
          </g>
          <g transform="translate(0, 60)">
            <line x1="0" y1="0" x2="20" y2="0" stroke="#ef4444" strokeWidth="3" />
            <circle cx="10" cy="0" r="4" fill="white" stroke="#ef4444" strokeWidth="2" />
            <text x="30" y="4" fontSize="12" fill="#374151" fontWeight="500">Lowest</text>
          </g>
        </g>
      </svg>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="rounded-full h-8 w-8 border-4 border-gray-200 border-t-gray-400 animate-spin"></div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-12">
        <AlertCircle className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <p className="text-sm text-gray-500 font-medium">No grade-wise performance data available</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border-2 border-gray-200 p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Grade-Wise Performance Analysis</h2>
          <p className="text-sm text-gray-600 mt-1">
            Compare performance across different grade levels
          </p>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">Filter by School</label>
          <select
            value={selectedSchool}
            onChange={(e) => setSelectedSchool(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="all">All Schools</option>
            {schools.map((school) => (
              <option key={school.schoolId} value={school.schoolId.toString()}>
                {school.schoolName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-green-50 rounded-xl border-2 border-green-200 p-4">
          <div className="flex items-center gap-2 mb-2">
            <Award className="h-5 w-5 text-green-600" />
            <span className="text-sm font-medium text-gray-700">Highest Performing</span>
          </div>
          {data.highestPerformingGrade ? (
            <>
              <p className="text-2xl font-bold text-gray-900">
                Grade {data.highestPerformingGrade.grade}
              </p>
              <p className="text-sm text-gray-600 mt-1">
                Average: {Math.round(data.highestPerformingGrade.averageScore)} points
              </p>
            </>
          ) : (
            <p className="text-sm text-gray-500 mt-2">No data available</p>
          )}
        </div>

        <div className="bg-blue-50 rounded-xl border-2 border-blue-200 p-4">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="h-5 w-5 text-blue-600" />
            <span className="text-sm font-medium text-gray-700">Overall Average</span>
          </div>
          <p className="text-2xl font-bold text-gray-900">
            {Math.round(data.overallAverage)}
          </p>
          <p className="text-sm text-gray-600 mt-1">
            Across all grades
          </p>
        </div>

        <div className="bg-red-50 rounded-xl border-2 border-red-200 p-4">
          <div className="flex items-center gap-2 mb-2">
            <TrendingDown className="h-5 w-5 text-red-600" />
            <span className="text-sm font-medium text-gray-700">Needs Attention</span>
          </div>
          {data.lowestPerformingGrade ? (
            <>
              <p className="text-2xl font-bold text-gray-900">
                Grade {data.lowestPerformingGrade.grade}
              </p>
              <p className="text-sm text-gray-600 mt-1">
                Average: {Math.round(data.lowestPerformingGrade.averageScore)} points
              </p>
            </>
          ) : (
            <p className="text-sm text-gray-500 mt-2">No data available</p>
          )}
        </div>
      </div>

      {/* Combined Chart */}
      <div className="bg-gray-50 rounded-xl border-2 border-gray-200 p-6">
        <h3 className="text-base font-bold text-gray-900 mb-4">Performance Trends by Grade</h3>
        {renderCombinedChart()}
      </div>
    </div>
  );
};

export default GradeWisePerformanceChart;
