import React, { useState, useEffect } from 'react';
import { adminAPI, schoolsAPI } from '../services/api';
import { TrendingUp, TrendingDown, Calendar, Users, BarChart3, Activity } from 'lucide-react';

interface MonthlyDataPoint {
  month: string;
  monthLabel: string;
  assessmentCount: number;
  uniqueStudents: number;
  averageScore: number;
  participationRate: number;
}

interface TrendData {
  monthlyData: MonthlyDataPoint[];
  summary: {
    totalMonths: number;
    latestMonth: string;
    totalAssessments: number;
    averageScore: number;
    averageParticipation: number;
  };
  growth: {
    assessmentGrowth: number;
    scoreGrowth: number;
    participationGrowth: number;
  };
}

interface School {
  id: number;
  name: string;
}

const MonthlyTrends: React.FC = () => {
  const [data, setData] = useState<TrendData | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedSchool, setSelectedSchool] = useState<number | null>(null);
  const [selectedMonths, setSelectedMonths] = useState<number>(6);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSchools();
  }, []);

  useEffect(() => {
    loadTrendData();
  }, [selectedSchool, selectedMonths]);

  const loadSchools = async () => {
    try {
      const response = await schoolsAPI.getAll();
      setSchools(response.schools || []);
    } catch (error) {
      console.error('Failed to load schools:', error);
      setSchools([]);
    }
  };

  const loadTrendData = async () => {
    setLoading(true);
    try {
      const response = await adminAPI.getMonthlyTrends(selectedMonths, selectedSchool || undefined);
      setData(response);
    } catch (error) {
      console.error('Failed to load monthly trends:', error);
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const renderCombinedLineChart = () => {
    if (!data || data.monthlyData.length === 0) return null;

    const labels = data.monthlyData.map(m => m.monthLabel);
    
    // Normalize data to 0-100 scale for better visualization
    const assessmentData = data.monthlyData.map(m => m.assessmentCount);
    const scoreData = data.monthlyData.map(m => m.averageScore);
    const participationData = data.monthlyData.map(m => m.participationRate);

    const maxAssessment = Math.max(...assessmentData, 1);
    const maxScore = Math.max(...scoreData, 1);
    
    // Normalize to percentage scale
    const normalizedAssessments = assessmentData.map(v => (v / maxAssessment) * 100);
    const normalizedScores = scoreData.map(v => (v / maxScore) * 100);
    const normalizedParticipation = participationData; // Already in percentage

    const width = 1000;
    const height = 300;
    const padding = { top: 40, right: 120, bottom: 60, left: 60 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    // Calculate points for each line
    const createPoints = (dataPoints: number[]) => {
      return dataPoints.map((value, index) => {
        const x = padding.left + (index / (dataPoints.length - 1 || 1)) * chartWidth;
        const y = padding.top + chartHeight - (value / 100) * chartHeight;
        return { x, y, value };
      });
    };

    const assessmentPoints = createPoints(normalizedAssessments);
    const scorePoints = createPoints(normalizedScores);
    const participationPoints = createPoints(normalizedParticipation);

    // Create paths
    const createPath = (points: { x: number; y: number }[]) => {
      return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    };

    const assessmentPath = createPath(assessmentPoints);
    const scorePath = createPath(scorePoints);
    const participationPath = createPath(participationPoints);

    return (
      <div className="space-y-4">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
          {/* Grid lines */}
          {[0, 25, 50, 75, 100].map((value, i) => {
            const y = padding.top + chartHeight * (1 - value / 100);
            return (
              <g key={i}>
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
                  {value}
                </text>
              </g>
            );
          })}

          {/* Assessment Count Line */}
          <path
            d={assessmentPath}
            fill="none"
            stroke="#3b82f6"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Average Score Line */}
          <path
            d={scorePath}
            fill="none"
            stroke="#10b981"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Participation Rate Line */}
          <path
            d={participationPath}
            fill="none"
            stroke="#8b5cf6"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Data points for Assessment */}
          {assessmentPoints.map((point, index) => (
            <g key={`assessment-${index}`}>
              <circle
                cx={point.x}
                cy={point.y}
                r="5"
                fill="white"
                stroke="#3b82f6"
                strokeWidth="2"
              />
              <circle
                cx={point.x}
                cy={point.y}
                r="8"
                fill="transparent"
                className="hover:fill-blue-100 cursor-pointer transition-all"
              >
                <title>{`${labels[index]}: ${assessmentData[index]} assessments`}</title>
              </circle>
            </g>
          ))}

          {/* Data points for Score */}
          {scorePoints.map((point, index) => (
            <g key={`score-${index}`}>
              <circle
                cx={point.x}
                cy={point.y}
                r="5"
                fill="white"
                stroke="#10b981"
                strokeWidth="2"
              />
              <circle
                cx={point.x}
                cy={point.y}
                r="8"
                fill="transparent"
                className="hover:fill-green-100 cursor-pointer transition-all"
              >
                <title>{`${labels[index]}: ${scoreData[index]} avg score`}</title>
              </circle>
            </g>
          ))}

          {/* Data points for Participation */}
          {participationPoints.map((point, index) => (
            <g key={`participation-${index}`}>
              <circle
                cx={point.x}
                cy={point.y}
                r="5"
                fill="white"
                stroke="#8b5cf6"
                strokeWidth="2"
              />
              <circle
                cx={point.x}
                cy={point.y}
                r="8"
                fill="transparent"
                className="hover:fill-purple-100 cursor-pointer transition-all"
              >
                <title>{`${labels[index]}: ${participationData[index]}% participation`}</title>
              </circle>
            </g>
          ))}

          {/* X-axis labels */}
          {labels.map((label, index) => {
            const x = padding.left + (index / (labels.length - 1 || 1)) * chartWidth;
            return (
              <text
                key={index}
                x={x}
                y={height - padding.bottom + 25}
                textAnchor="middle"
                fontSize="11"
                fill="#6b7280"
                fontWeight="500"
              >
                {label}
              </text>
            );
          })}

          {/* Legend */}
          <g transform={`translate(${width - padding.right + 20}, ${padding.top})`}>
            {/* Assessment Count */}
            <g>
              <line x1="0" y1="0" x2="20" y2="0" stroke="#3b82f6" strokeWidth="3" />
              <circle cx="10" cy="0" r="4" fill="white" stroke="#3b82f6" strokeWidth="2" />
              <text x="30" y="4" fontSize="12" fill="#374151" fontWeight="500">
                Assessments
              </text>
            </g>
            {/* Average Score */}
            <g transform="translate(0, 30)">
              <line x1="0" y1="0" x2="20" y2="0" stroke="#10b981" strokeWidth="3" />
              <circle cx="10" cy="0" r="4" fill="white" stroke="#10b981" strokeWidth="2" />
              <text x="30" y="4" fontSize="12" fill="#374151" fontWeight="500">
                Avg Score
              </text>
            </g>
            {/* Participation */}
            <g transform="translate(0, 60)">
              <line x1="0" y1="0" x2="20" y2="0" stroke="#8b5cf6" strokeWidth="3" />
              <circle cx="10" cy="0" r="4" fill="white" stroke="#8b5cf6" strokeWidth="2" />
              <text x="30" y="4" fontSize="12" fill="#374151" fontWeight="500">
                Participation
              </text>
            </g>
          </g>
        </svg>
      </div>
    );
  };

  const getGrowthIndicator = (growth: number) => {
    if (growth > 0) {
      return {
        icon: <TrendingUp className="h-5 w-5" />,
        color: 'text-green-600',
        bg: 'bg-green-50',
        border: 'border-green-200',
        text: `+${growth}%`
      };
    } else if (growth < 0) {
      return {
        icon: <TrendingDown className="h-5 w-5" />,
        color: 'text-red-600',
        bg: 'bg-red-50',
        border: 'border-red-200',
        text: `${growth}%`
      };
    }
    return {
      icon: <Activity className="h-5 w-5" />,
      color: 'text-gray-600',
      bg: 'bg-gray-50',
      border: 'border-gray-200',
      text: '0%'
    };
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="rounded-full h-8 w-8 border-4 border-gray-200 border-t-gray-400 animate-spin"></div>
      </div>
    );
  }

  if (!data || data.monthlyData.length === 0) {
    return (
      <div className="text-center py-12">
        <Calendar className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <p className="text-sm text-gray-500 font-medium">No monthly trend data available</p>
      </div>
    );
  }

  const assessmentGrowth = getGrowthIndicator(data.growth.assessmentGrowth);
  const scoreGrowth = getGrowthIndicator(data.growth.scoreGrowth);
  const participationGrowth = getGrowthIndicator(data.growth.participationGrowth);

  return (
    <div className="bg-white rounded-xl border-2 border-gray-200 p-6 space-y-6">
      {/* Header with Filters */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Monthly Trends & Growth Analysis</h2>
          <p className="text-sm text-gray-600 mt-1">
            Track performance improvements and usage patterns over time
          </p>
        </div>
        <div className="flex gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Time Period</label>
            <select
              value={selectedMonths}
              onChange={(e) => setSelectedMonths(parseInt(e.target.value))}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value={3}>Last 3 Months</option>
              <option value={6}>Last 6 Months</option>
              <option value={12}>Last 12 Months</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">School Filter</label>
            <select
              value={selectedSchool || ''}
              onChange={(e) => setSelectedSchool(e.target.value ? parseInt(e.target.value) : null)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">All Schools</option>
              {schools.map(school => (
                <option key={school.id} value={school.id}>{school.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Growth Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className={`${assessmentGrowth.bg} rounded-xl border-2 ${assessmentGrowth.border} p-4`}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-gray-600" />
              <span className="text-xs font-medium text-gray-700">Assessment Growth</span>
            </div>
            <div className={`flex items-center gap-1 ${assessmentGrowth.color}`}>
              {assessmentGrowth.icon}
              <span className="text-sm font-bold">{assessmentGrowth.text}</span>
            </div>
          </div>
          <p className="text-xl font-bold text-gray-900">{data.summary.totalAssessments}</p>
          <p className="text-xs text-gray-600 mt-1">Total assessments in period</p>
        </div>

        <div className={`${scoreGrowth.bg} rounded-xl border-2 ${scoreGrowth.border} p-4`}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-gray-600" />
              <span className="text-xs font-medium text-gray-700">Score Improvement</span>
            </div>
            <div className={`flex items-center gap-1 ${scoreGrowth.color}`}>
              {scoreGrowth.icon}
              <span className="text-sm font-bold">{scoreGrowth.text}</span>
            </div>
          </div>
          <p className="text-xl font-bold text-gray-900">{data.summary.averageScore}</p>
          <p className="text-xs text-gray-600 mt-1">Average score across period</p>
        </div>

        <div className={`${participationGrowth.bg} rounded-xl border-2 ${participationGrowth.border} p-4`}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-gray-600" />
              <span className="text-xs font-medium text-gray-700">Participation Growth</span>
            </div>
            <div className={`flex items-center gap-1 ${participationGrowth.color}`}>
              {participationGrowth.icon}
              <span className="text-sm font-bold">{participationGrowth.text}</span>
            </div>
          </div>
          <p className="text-xl font-bold text-gray-900">{data.summary.averageParticipation}%</p>
          <p className="text-xs text-gray-600 mt-1">Average participation rate</p>
        </div>
      </div>

      {/* Combined Line Chart */}
      <div className="bg-gray-50 rounded-xl border-2 border-gray-200 p-6">
        <h3 className="text-base font-bold text-gray-900 mb-4">Combined Trends Overview</h3>
        {renderCombinedLineChart()}
      </div>
    </div>
  );
};

export default MonthlyTrends;
