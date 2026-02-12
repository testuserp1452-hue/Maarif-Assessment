import React, { useState, useEffect } from 'react';
import { adminAPI } from '../services/api';
import { AlertCircle } from 'lucide-react';

interface SchoolCompletionData {
  schoolId: number;
  schoolName: string;
  schoolType: string;
  completionRate: number;
  totalAssigned: number;
  totalCompleted: number;
}

interface CompletionRateData {
  international: SchoolCompletionData[];
  national: SchoolCompletionData[];
  nationalAndInternational: SchoolCompletionData[];
}

const CompletionRateBySchoolType: React.FC = () => {
  const [data, setData] = useState<CompletionRateData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const response = await adminAPI.getCompletionRateBySchoolType();
      setData(response);
    } catch (error) {
      console.error('Failed to load completion rate data:', error);
    } finally {
      setLoading(false);
    }
  };

  const renderChart = () => {
    if (!data) return null;

    const width = 1000;
    const height = 400;
    const padding = { top: 60, right: 40, bottom: 100, left: 80 };
    const chartWidth = width - padding.left - padding.right;
    const chartHeight = height - padding.top - padding.bottom;

    // Y-axis scale 0-100%
    const yScale = 100;

    // Group data by school type
    const groups = [
      { name: 'International', schools: data.international, color: '#a855f7' },
      { name: 'National', schools: data.national, color: '#06b6d4' },
      { name: 'National & International', schools: data.nationalAndInternational, color: '#ec4899' }
    ];

    // Calculate positions
    const groupWidth = chartWidth / groups.length;
    const barWidth = 24;
    const barSpacing = 8;

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        {/* Grid lines */}
        {[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((value, index) => {
          const y = padding.top + chartHeight - (value / yScale) * chartHeight;
          return (
            <g key={index}>
              <line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                stroke="#e5e7eb"
                strokeWidth="1"
                opacity="0.3"
              />
              <text
                x={padding.left - 15}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#6b7280"
                fontWeight="400"
              >
                {value}.00
              </text>
            </g>
          );
        })}

        {/* Render each group */}
        {groups.map((group, groupIndex) => {
          const groupX = padding.left + groupWidth * groupIndex;
          const groupCenterX = groupX + groupWidth / 2;
          
          // Calculate total width needed for all bars in this group
          const totalBarsWidth = group.schools.length * barWidth + (group.schools.length - 1) * barSpacing;
          const startX = groupCenterX - totalBarsWidth / 2;

          return (
            <g key={groupIndex}>
              {/* Bars for each school in the group */}
              {group.schools.map((school, schoolIndex) => {
                const x = startX + schoolIndex * (barWidth + barSpacing);
                const barHeight = (school.completionRate / yScale) * chartHeight;
                const y = padding.top + chartHeight - barHeight;

                return (
                  <g key={schoolIndex}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barHeight}
                      fill={group.color}
                      fillOpacity="0.8"
                      rx="3"
                    />
                    {school.completionRate > 0 && (
                      <text
                        x={x + barWidth / 2}
                        y={y - 8}
                        textAnchor="middle"
                        fontSize="11"
                        fill="#374151"
                        fontWeight="600"
                      >
                        {school.completionRate}%
                      </text>
                    )}
                    <circle
                      cx={x + barWidth / 2}
                      cy={y}
                      r="12"
                      fill="transparent"
                      className="cursor-pointer"
                    >
                      <title>{`${school.schoolName}: ${school.completionRate}%`}</title>
                    </circle>
                  </g>
                );
              })}

              {/* Group label */}
              <text
                x={groupCenterX}
                y={height - padding.bottom + 30}
                textAnchor="middle"
                fontSize="14"
                fill={group.color}
                fontWeight="700"
              >
                {group.name}
              </text>
              
              {/* School count */}
              <text
                x={groupCenterX}
                y={height - padding.bottom + 50}
                textAnchor="middle"
                fontSize="12"
                fill="#9ca3af"
                fontWeight="400"
              >
                ({group.schools.length} school{group.schools.length !== 1 ? 's' : ''})
              </text>
            </g>
          );
        })}

        {/* Y-axis label */}
        <text
          x={padding.left - 60}
          y={padding.top + chartHeight / 2}
          textAnchor="middle"
          fontSize="12"
          fill="#6b7280"
          fontWeight="500"
          transform={`rotate(-90, ${padding.left - 60}, ${padding.top + chartHeight / 2})`}
        >
          Completion Rate (%)
        </text>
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
        <p className="text-sm text-gray-500 font-medium">No completion rate data available</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border-2 border-gray-200 p-6 space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-gray-900">Completion Rate</h2>
        <p className="text-sm text-gray-600 mt-1">
          Assessment Completion % per School
        </p>
      </div>

      {/* Chart */}
      <div className="bg-gray-50 rounded-xl border border-gray-200 p-6">
        {renderChart()}
      </div>
    </div>
  );
};

export default CompletionRateBySchoolType;
