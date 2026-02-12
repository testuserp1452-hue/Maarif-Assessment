import React, { useState, useEffect } from 'react';
import { adminAPI } from '../services/api';
import { CheckCircle, XCircle, ClipboardList, AlertCircle } from 'lucide-react';

interface GradeAssessmentData {
  grade: number;
  gradeName: string;
  totalAssigned: number;
  totalCompleted: number;
  totalAttended: number;
  totalNotAttended: number;
  studentCount: number;
  completionRate: number;
}

interface AssessmentCompletionData {
  grades: GradeAssessmentData[];
  summary: {
    totalAssigned: number;
    totalCompleted: number;
    totalAttended: number;
    totalNotAttended: number;
    overallCompletionRate: number;
  };
}

interface School {
  schoolId: number;
  schoolName: string;
}

const AssessmentCompletionByGrade: React.FC = () => {
  const [data, setData] = useState<AssessmentCompletionData | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedSchool, setSelectedSchool] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!loading && schools.length > 0) {
      fetchAssessmentData();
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
      await fetchAssessmentData();
    } catch (error) {
      console.error('Failed to load assessment completion data:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchAssessmentData = async () => {
    try {
      const schoolIdParam = selectedSchool === 'all' ? undefined : parseInt(selectedSchool);
      const response = await adminAPI.getAssessmentCompletionByGrade(schoolIdParam);
      setData(response);
    } catch (error) {
      console.error('Failed to fetch assessment completion:', error);
      setData(null);
    }
  };

  const renderChart = () => {
    if (!data || data.grades.length === 0) return null;

    const grades = data.grades;
    const width = 1000;
    const height = 400;
    const padding = { top: 40, right: 180, bottom: 80, left: 60 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    // Y-axis scale is 0-100 for percentages
    const yScale = 100;

    // Calculate bar width
    const barWidth = Math.min(40, chartWidth / grades.length * 0.5);
    const groupWidth = chartWidth / grades.length;

    // Calculate completion rates as percentages
    const completionRates = grades.map(g => 
      g.totalAssigned > 0 ? Math.round((g.totalCompleted / g.totalAssigned) * 100) : 0
    );
    const attendanceRates = grades.map(g => 
      g.studentCount > 0 ? Math.round((g.totalAttended / g.studentCount) * 100) : 0
    );
    const nonAttendanceRates = grades.map(g => 
      g.studentCount > 0 ? Math.round((g.totalNotAttended / g.studentCount) * 100) : 0
    );

    // Create points for smooth curves
    const createCurvePoints = (values: number[]) => {
      return grades.map((_g, index) => {
        const x = padding.left + groupWidth * index + groupWidth / 2;
        const y = padding.top + chartHeight - (values[index] / yScale) * chartHeight;
        return { x, y, value: values[index] };
      });
    };

    const completionPoints = createCurvePoints(completionRates);
    const attendancePoints = createCurvePoints(attendanceRates);
    const nonAttendancePoints = createCurvePoints(nonAttendanceRates);

    // Create smooth Bezier curve path
    const createSmoothCurvePath = (points: { x: number; y: number }[]) => {
      if (points.length === 0) return '';
      
      let path = `M ${points[0].x} ${points[0].y}`;
      
      for (let i = 0; i < points.length - 1; i++) {
        const current = points[i];
        const next = points[i + 1];
        
        // Calculate control points for smooth curve
        const controlPointX1 = current.x + (next.x - current.x) / 3;
        const controlPointY1 = current.y;
        const controlPointX2 = current.x + 2 * (next.x - current.x) / 3;
        const controlPointY2 = next.y;
        
        path += ` C ${controlPointX1} ${controlPointY1}, ${controlPointX2} ${controlPointY2}, ${next.x} ${next.y}`;
      }
      
      return path;
    };

    const completionPath = createSmoothCurvePath(completionPoints);
    const attendancePath = createSmoothCurvePath(attendancePoints);
    const nonAttendancePath = createSmoothCurvePath(nonAttendancePoints);

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        {/* Grid lines - percentage scale */}
        {[0, 20, 40, 60, 80, 100].map((value, index) => {
          const y = padding.top + chartHeight - (value / yScale) * chartHeight;
          return (
            <g key={index}>
              <line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                stroke="#374151"
                strokeWidth="1"
                opacity="0.2"
              />
              <text
                x={padding.left - 15}
                y={y + 4}
                textAnchor="end"
                fontSize="12"
                fill="#9ca3af"
                fontWeight="400"
              >
                {value}%
              </text>
            </g>
          );
        })}

        {/* Bars for Completion Rate */}
        {grades.map((_grade, index) => {
          const completionRate = completionRates[index];
          if (completionRate === 0) return null;
          
          const x = padding.left + groupWidth * index + (groupWidth - barWidth) / 2;
          const barHeight = (completionRate / yScale) * chartHeight;
          const y = padding.top + chartHeight - barHeight;
          
          return (
            <g key={`bar-${index}`}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                fill="#6366f1"
                fillOpacity="0.8"
                rx="3"
              />
              <text
                x={x + barWidth / 2}
                y={y - 8}
                textAnchor="middle"
                fontSize="12"
                fill="#a5b4fc"
                fontWeight="600"
              >
                {completionRate}%
              </text>
            </g>
          );
        })}

        {/* Non-Attendance Rate Line (Red) */}
        <path
          d={nonAttendancePath}
          fill="none"
          stroke="#ef4444"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Attendance Rate Line (Cyan/Teal) */}
        <path
          d={attendancePath}
          fill="none"
          stroke="#14b8a6"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Completion Rate Line (Purple) */}
        <path
          d={completionPath}
          fill="none"
          stroke="#a855f7"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Data points for Non-Attendance (Red) */}
        {nonAttendancePoints.map((point, index) => (
          <g key={`non-attendance-${index}`}>
            <circle cx={point.x} cy={point.y} r="4" fill="#1f2937" stroke="#ef4444" strokeWidth="2" />
            <circle cx={point.x} cy={point.y} r="10" fill="transparent" className="cursor-pointer">
              <title>{`${grades[index].gradeName}: ${point.value}% Not Attended`}</title>
            </circle>
          </g>
        ))}

        {/* Data points for Attendance (Cyan) */}
        {attendancePoints.map((point, index) => (
          <g key={`attendance-${index}`}>
            <circle cx={point.x} cy={point.y} r="4" fill="#1f2937" stroke="#14b8a6" strokeWidth="2" />
            <circle cx={point.x} cy={point.y} r="10" fill="transparent" className="cursor-pointer">
              <title>{`${grades[index].gradeName}: ${point.value}% Attendance Rate`}</title>
            </circle>
          </g>
        ))}

        {/* Data points for Completion (Purple) */}
        {completionPoints.map((point, index) => (
          <g key={`completion-${index}`}>
            <circle cx={point.x} cy={point.y} r="4" fill="#1f2937" stroke="#a855f7" strokeWidth="2" />
            <circle cx={point.x} cy={point.y} r="10" fill="transparent" className="cursor-pointer">
              <title>{`${grades[index].gradeName}: ${point.value}% Completion Rate`}</title>
            </circle>
          </g>
        ))}

        {/* X-axis labels */}
        {grades.map((grade, index) => {
          const x = padding.left + groupWidth * index + groupWidth / 2;
          return (
            <g key={`label-${index}`}>
              <text
                x={x}
                y={height - padding.bottom + 25}
                textAnchor="middle"
                fontSize="13"
                fill="#e5e7eb"
                fontWeight="600"
              >
                {grade.gradeName}
              </text>
              <text
                x={x}
                y={height - padding.bottom + 42}
                textAnchor="middle"
                fontSize="11"
                fill="#6b7280"
              >
                ({grade.studentCount} students)
              </text>
            </g>
          );
        })}

        {/* Legend - Right side */}
        <g transform={`translate(${width - padding.right + 20}, ${padding.top + 20})`}>
          <g>
            <rect x="0" y="-10" width="24" height="20" fill="#6366f1" fillOpacity="0.8" rx="2" />
            <text x="32" y="4" fontSize="13" fill="#e5e7eb" fontWeight="500">Completion Rate</text>
          </g>
          <g transform="translate(0, 35)">
            <line x1="0" y1="0" x2="24" y2="0" stroke="#a855f7" strokeWidth="2.5" />
            <circle cx="12" cy="0" r="4" fill="#1f2937" stroke="#a855f7" strokeWidth="2" />
            <text x="32" y="4" fontSize="13" fill="#e5e7eb" fontWeight="500">Completion %</text>
          </g>
          <g transform="translate(0, 70)">
            <line x1="0" y1="0" x2="24" y2="0" stroke="#14b8a6" strokeWidth="2.5" />
            <circle cx="12" cy="0" r="4" fill="#1f2937" stroke="#14b8a6" strokeWidth="2" />
            <text x="32" y="4" fontSize="13" fill="#e5e7eb" fontWeight="500">Attendance %</text>
          </g>
          <g transform="translate(0, 105)">
            <line x1="0" y1="0" x2="24" y2="0" stroke="#ef4444" strokeWidth="2.5" />
            <circle cx="12" cy="0" r="4" fill="#1f2937" stroke="#ef4444" strokeWidth="2" />
            <text x="32" y="4" fontSize="13" fill="#e5e7eb" fontWeight="500">Non-Attendance %</text>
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
        <p className="text-sm text-gray-500 font-medium">No assessment completion data available</p>
      </div>
    );
  }

  return (
    <div className="bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 rounded-xl border-2 border-gray-700 p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Assessment Completion Rate by Grade</h2>
          <p className="text-sm text-gray-400 mt-1">
            Track completion, attendance, and participation rates across grade levels
          </p>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-400 mb-1">Filter by School</label>
          <select
            value={selectedSchool}
            onChange={(e) => setSelectedSchool(e.target.value)}
            className="px-3 py-2 bg-gray-800 border border-gray-600 text-white rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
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
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-indigo-900/40 to-indigo-800/20 rounded-xl border border-indigo-700/30 p-4">
          <div className="flex items-center gap-2 mb-2">
            <ClipboardList className="h-5 w-5 text-indigo-400" />
            <span className="text-sm font-medium text-gray-300">Total Assigned</span>
          </div>
          <p className="text-2xl font-bold text-white">
            {data.summary.totalAssigned}
          </p>
          <p className="text-sm text-gray-400 mt-1">
            Assessments
          </p>
        </div>

        <div className="bg-gradient-to-br from-purple-900/40 to-purple-800/20 rounded-xl border border-purple-700/30 p-4">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle className="h-5 w-5 text-purple-400" />
            <span className="text-sm font-medium text-gray-300">Completed</span>
          </div>
          <p className="text-2xl font-bold text-white">
            {data.summary.totalCompleted}
          </p>
          <p className="text-sm text-gray-400 mt-1">
            {data.summary.overallCompletionRate}% completion rate
          </p>
        </div>

        <div className="bg-gradient-to-br from-green-900/40 to-green-800/20 rounded-xl border border-green-700/30 p-4">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle className="h-5 w-5 text-green-400" />
            <span className="text-sm font-medium text-gray-300">Attended</span>
          </div>
          <p className="text-2xl font-bold text-white">
            {data.summary.totalAttended}
          </p>
          <p className="text-sm text-gray-400 mt-1">
            Students participated
          </p>
        </div>

        <div className="bg-gradient-to-br from-red-900/40 to-red-800/20 rounded-xl border border-red-700/30 p-4">
          <div className="flex items-center gap-2 mb-2">
            <XCircle className="h-5 w-5 text-red-400" />
            <span className="text-sm font-medium text-gray-300">Not Attended</span>
          </div>
          <p className="text-2xl font-bold text-white">
            {data.summary.totalNotAttended}
          </p>
          <p className="text-sm text-gray-400 mt-1">
            Missed assessments
          </p>
        </div>
      </div>

      {/* Chart */}
      <div className="bg-gradient-to-br from-gray-800/50 to-gray-900/50 rounded-xl border border-gray-700 p-6">
        <h3 className="text-base font-bold text-white mb-4">Completion Rate Trends by Grade</h3>
        {renderChart()}
      </div>
    </div>
  );
};

export default AssessmentCompletionByGrade;
