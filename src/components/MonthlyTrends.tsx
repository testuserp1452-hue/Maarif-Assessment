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

  const renderLineChart = (
    dataPoints: number[],
    labels: string[],
    color: string,
    title: string,
    unit: string = ''
  ) => {
    if (dataPoints.length === 0) return null;

    const maxValue = Math.max(...dataPoints);
    const minValue = Math.min(...dataPoints);
    const range = maxValue - minValue || 1;
    
    const width = 800;
    const height = 200;
    const padding = 40;
    const chartWidth = width - padding * 2;
    const chartHeight = height - padding * 2;

    // Calculate points for the line
    const points = dataPoints.map((value, index) => {
      const x = padding + (index / (dataPoints.length - 1 || 1)) * chartWidth;
      const y = padding + chartHeight - ((value - minValue) / range) * chartHeight;
      return { x, y, value };
    });

    // Create path for the line
    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    
    // Create path for the area under the line
    const areaPath = `${linePath} L ${points[points.length - 1].x} ${height - padding} L ${padding} ${height - padding} Z`;

    return (
      <div className="space-y-2">
        <h4 className="text-sm font-semibold text-gray-700">{title}</h4>
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
          {/* Grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
            const y = padding + chartHeight * (1 - ratio);
            const value = minValue + range * ratio;
            return (
              <g key={i}>
                <line
                  x1={padding}
                  y1={y}
                  x2={width - padding}
                  y2={y}
                  stroke="#e5e7eb"
                  strokeWidth="1"
                />
                <text
                  x={padding - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#6b7280"
                >
                  {Math.round(value)}{unit}
                </text>
              </g>
            );
          })}

          {/* Area under the line */}
          <path
            d={areaPath}
            fill={color}
            fillOpacity="0.1"
          />

          {/* Line */}
          <path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Data points */}
          {points.map((point, index) => (
            <g key={index}>
              <circle
                cx={point.x}
                cy={point.y}
                r="5"
                fill="white"
                stroke={color}
                strokeWidth="3"
              />
              <circle
                cx={point.x}
                cy={point.y}
                r="8"
                fill="transparent"
                className="hover:fill-gray-100 cursor-pointer transition-all"
              >
                <title>{`${labels[index]}: ${point.value}${unit}`}</title>
              </circle>
            </g>
          ))}

          {/* X-axis labels */}
          {labels.map((label, index) => {
            const x = padding + (index / (labels.length - 1 || 1)) * chartWidth;
            return (
              <text
                key={index}
                x={x}
                y={height - padding + 20}
                textAnchor="middle"
                fontSize="10"
                fill="#6b7280"
              >
                {label}
              </text>
            );
          })}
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
    <div className="space-y-6">
      {/* Header with Filters */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Monthly Trends & Growth Analysis</h2>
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
        <div className={`${assessmentGrowth.bg} rounded-xl border-2 ${assessmentGrowth.border} p-6`}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-gray-600" />
              <span className="text-sm font-medium text-gray-700">Assessment Growth</span>
            </div>
            <div className={`flex items-center gap-1 ${assessmentGrowth.color}`}>
              {assessmentGrowth.icon}
              <span className="text-lg font-bold">{assessmentGrowth.text}</span>
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900">{data.summary.totalAssessments}</p>
          <p className="text-xs text-gray-600 mt-1">Total assessments in period</p>
        </div>

        <div className={`${scoreGrowth.bg} rounded-xl border-2 ${scoreGrowth.border} p-6`}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-gray-600" />
              <span className="text-sm font-medium text-gray-700">Score Improvement</span>
            </div>
            <div className={`flex items-center gap-1 ${scoreGrowth.color}`}>
              {scoreGrowth.icon}
              <span className="text-lg font-bold">{scoreGrowth.text}</span>
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900">{data.summary.averageScore}</p>
          <p className="text-xs text-gray-600 mt-1">Average score across period</p>
        </div>

        <div className={`${participationGrowth.bg} rounded-xl border-2 ${participationGrowth.border} p-6`}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-gray-600" />
              <span className="text-sm font-medium text-gray-700">Participation Growth</span>
            </div>
            <div className={`flex items-center gap-1 ${participationGrowth.color}`}>
              {participationGrowth.icon}
              <span className="text-lg font-bold">{participationGrowth.text}</span>
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900">{data.summary.averageParticipation}%</p>
          <p className="text-xs text-gray-600 mt-1">Average participation rate</p>
        </div>
      </div>

      {/* Line Charts */}
      <div className="grid grid-cols-1 gap-6">
        {/* Assessment Growth Chart */}
        <div className="bg-white rounded-xl border-2 border-blue-200 p-6">
          {renderLineChart(
            data.monthlyData.map(m => m.assessmentCount),
            data.monthlyData.map(m => m.monthLabel),
            '#3b82f6',
            'Monthly Assessment Growth',
            ''
          )}
        </div>

        {/* Average Score Trend Chart */}
        <div className="bg-white rounded-xl border-2 border-green-200 p-6">
          {renderLineChart(
            data.monthlyData.map(m => m.averageScore),
            data.monthlyData.map(m => m.monthLabel),
            '#10b981',
            'Monthly Average Score Trend',
            ''
          )}
        </div>

        {/* Participation Trend Chart */}
        <div className="bg-white rounded-xl border-2 border-purple-200 p-6">
          {renderLineChart(
            data.monthlyData.map(m => m.participationRate),
            data.monthlyData.map(m => m.monthLabel),
            '#8b5cf6',
            'Student Participation Trend',
            '%'
          )}
        </div>
      </div>

      {/* Insights */}
      <div className="bg-gradient-to-br from-indigo-50 to-white rounded-xl border-2 border-indigo-200 p-6">
        <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
          <Activity className="h-5 w-5 text-indigo-600" />
          Key Insights
        </h3>
        <div className="space-y-2 text-sm text-gray-700">
          <p className="flex items-start gap-2">
            <span className={data.growth.assessmentGrowth >= 0 ? 'text-green-600' : 'text-red-600'}>
              {data.growth.assessmentGrowth >= 0 ? '✓' : '!'}
            </span>
            <span>
              Assessment volume has {data.growth.assessmentGrowth >= 0 ? 'increased' : 'decreased'} by{' '}
              <strong>{Math.abs(data.growth.assessmentGrowth)}%</strong> compared to the previous month
            </span>
          </p>
          <p className="flex items-start gap-2">
            <span className={data.growth.scoreGrowth >= 0 ? 'text-green-600' : 'text-red-600'}>
              {data.growth.scoreGrowth >= 0 ? '✓' : '!'}
            </span>
            <span>
              Average scores are {data.growth.scoreGrowth >= 0 ? 'improving' : 'declining'} with a{' '}
              <strong>{Math.abs(data.growth.scoreGrowth)}%</strong> change month-over-month
            </span>
          </p>
          <p className="flex items-start gap-2">
            <span className={data.growth.participationGrowth >= 0 ? 'text-green-600' : 'text-red-600'}>
              {data.growth.participationGrowth >= 0 ? '✓' : '!'}
            </span>
            <span>
              Student participation is {data.growth.participationGrowth >= 0 ? 'growing' : 'declining'} by{' '}
              <strong>{Math.abs(data.growth.participationGrowth)}%</strong> from last month
            </span>
          </p>
        </div>
      </div>
    </div>
  );
};

export default MonthlyTrends;
