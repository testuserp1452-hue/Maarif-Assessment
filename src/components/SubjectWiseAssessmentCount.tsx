import React from 'react';
import { FileText } from 'lucide-react';

interface SubjectData {
  name: string;
  assessment_count: number;
}

interface SubjectWiseAssessmentCountProps {
  data: SubjectData[];
}

const SubjectWiseAssessmentCount: React.FC<SubjectWiseAssessmentCountProps> = ({ data }) => {
  const colors = ['#8b5cf6', '#06b6d4', '#f59e0b'];
  
  const total = data.reduce((sum, item) => sum + item.assessment_count, 0);
  
  // Calculate percentages and angles for pie chart
  let currentAngle = 0;
  const segments = data.map((item, index) => {
    const percentage = total > 0 ? (item.assessment_count / total) * 100 : 0;
    const angle = (percentage / 100) * 360;
    const segment = {
      ...item,
      percentage,
      startAngle: currentAngle,
      endAngle: currentAngle + angle,
      color: colors[index % colors.length]
    };
    currentAngle += angle;
    return segment;
  });

  // Create SVG path for each segment
  const createArc = (startAngle: number, endAngle: number) => {
    const start = polarToCartesian(50, 50, 40, endAngle);
    const end = polarToCartesian(50, 50, 40, startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
    return `M 50 50 L ${start.x} ${start.y} A 40 40 0 ${largeArcFlag} 0 ${end.x} ${end.y} Z`;
  };

  const polarToCartesian = (centerX: number, centerY: number, radius: number, angleInDegrees: number) => {
    const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
    return {
      x: centerX + radius * Math.cos(angleInRadians),
      y: centerY + radius * Math.sin(angleInRadians)
    };
  };

  if (!data || data.length === 0) {
    return (
      <div className="bg-white rounded-xl border-2 border-gray-200 p-6">
        <div className="flex items-center gap-2 mb-6">
          <FileText className="h-5 w-5 text-purple-600" />
          <h3 className="text-lg font-bold text-gray-900">Subject-wise Assessment Count</h3>
        </div>
        <p className="text-gray-500 text-center py-8">No assessment data available</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border-2 border-gray-200 p-6">
      <div className="flex items-center gap-2 mb-6">
        <FileText className="h-5 w-5 text-purple-600" />
        <h3 className="text-lg font-bold text-gray-900">Subject-wise Assessment Count</h3>
      </div>

      <div className="flex items-center gap-8">
        {/* Pie Chart */}
        <div className="relative flex-shrink-0" style={{ width: '200px', height: '200px' }}>
          <svg viewBox="0 0 100 100" className="transform -rotate-90">
            {segments.map((segment, index) => (
              <g key={index}>
                <title>{`${segment.name}: ${segment.assessment_count} assessments`}</title>
                <path
                  d={createArc(segment.startAngle, segment.endAngle)}
                  fill={segment.color}
                  className="transition-all duration-300 hover:opacity-80"
                />
              </g>
            ))}
            {/* Center circle for donut effect */}
            <circle cx="50" cy="50" r="20" fill="white" />
          </svg>
        </div>

        {/* Legend */}
        <div className="flex-1 space-y-4">
          {segments.map((segment, index) => (
            <div key={index} className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  className="w-3 h-3 rounded-full flex-shrink-0"
                  style={{ backgroundColor: segment.color }}
                />
                <span className="text-sm font-medium text-gray-700">{segment.name}</span>
              </div>
              <span className="text-xl font-bold text-gray-900 ml-4">{segment.assessment_count}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default SubjectWiseAssessmentCount;
