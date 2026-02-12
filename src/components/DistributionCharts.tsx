import React, { useState, useEffect } from 'react';
import { adminAPI } from '../services/api';
import { PieChart, Users, Building } from 'lucide-react';

interface SchoolTypeData {
  type: string;
  count: number;
  percentage: number;
}

interface StudentGradeData {
  gradeId: number;
  gradeName: string;
  gradeLevel: number | null;
  studentCount: number;
  percentage: number;
}

interface StudentSchoolTypeData {
  type: string;
  studentCount: number;
  percentage: number;
}

interface DistributionData {
  schoolTypeDistribution: SchoolTypeData[];
  studentGradeDistribution: StudentGradeData[];
  studentSchoolTypeDistribution: StudentSchoolTypeData[];
}

const DistributionCharts: React.FC = () => {
  const [data, setData] = useState<DistributionData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDistributionData();
  }, []);

  const loadDistributionData = async () => {
    setLoading(true);
    try {
      const response = await adminAPI.getDistributionData();
      
      // Calculate percentages
      const totalSchools = response.schoolTypeDistribution.reduce((sum: number, item: SchoolTypeData) => sum + item.count, 0);
      const totalStudents = response.studentGradeDistribution.reduce((sum: number, item: StudentGradeData) => sum + item.studentCount, 0);
      const totalStudentsByType = response.studentSchoolTypeDistribution.reduce((sum: number, item: StudentSchoolTypeData) => sum + item.studentCount, 0);
      
      response.schoolTypeDistribution = response.schoolTypeDistribution.map((item: SchoolTypeData) => ({
        ...item,
        percentage: totalSchools > 0 ? Math.round((item.count / totalSchools) * 100) : 0
      }));
      
      response.studentGradeDistribution = response.studentGradeDistribution.map((item: StudentGradeData) => ({
        ...item,
        percentage: totalStudents > 0 ? Math.round((item.studentCount / totalStudents) * 100) : 0
      }));
      
      response.studentSchoolTypeDistribution = response.studentSchoolTypeDistribution.map((item: StudentSchoolTypeData) => ({
        ...item,
        percentage: totalStudentsByType > 0 ? Math.round((item.studentCount / totalStudentsByType) * 100) : 0
      }));
      
      setData(response);
    } catch (error) {
      console.error('Failed to load distribution data:', error);
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const getSchoolTypeColor = (type: string) => {
    if (type === 'National') return { color: '#ec4899', light: '#fce7f3' };
    if (type === 'International') return { color: '#10b981', light: '#d1fae5' };
    if (type === 'National & International') return { color: '#3b82f6', light: '#dbeafe' };
    return { color: '#6b7280', light: '#f3f4f6' };
  };

  const getGradeColor = (index: number) => {
    const colors = [
      { color: '#8b5cf6', light: '#ede9fe' },
      { color: '#06b6d4', light: '#cffafe' },
      { color: '#f59e0b', light: '#fef3c7' },
      { color: '#10b981', light: '#d1fae5' },
      { color: '#ef4444', light: '#fee2e2' },
      { color: '#ec4899', light: '#fce7f3' },
      { color: '#3b82f6', light: '#dbeafe' },
      { color: '#14b8a6', light: '#ccfbf1' },
      { color: '#f97316', light: '#ffedd5' },
      { color: '#a855f7', light: '#f3e8ff' },
      { color: '#84cc16', light: '#ecfccb' },
      { color: '#06b6d4', light: '#cffafe' }
    ];
    return colors[index % colors.length];
  };

  const renderPieChart = (
    dataItems: Array<{ percentage: number; label: string; color: string; count: number }>,
    title: string,
    icon: React.ReactNode
  ) => {
    if (dataItems.length === 0) {
      return (
        <div className="text-center py-8">
          <PieChart className="h-12 w-12 text-gray-300 mx-auto mb-2" />
          <p className="text-sm text-gray-500">No data available</p>
        </div>
      );
    }

    let currentAngle = 0;
    const radius = 40;
    const centerX = 50;
    const centerY = 50;

    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 mb-4">
          {icon}
          <h3 className="text-lg font-bold text-gray-900">{title}</h3>
        </div>
        
        <div className="flex items-center gap-6">
          {/* Pie Chart */}
          <div className="relative w-48 h-48 flex-shrink-0">
            <svg className="transform -rotate-90 w-full h-full" viewBox="0 0 100 100">
              {dataItems.map((item, index) => {
                const angle = (item.percentage / 100) * 360;
                const startAngle = currentAngle;
                currentAngle += angle;
                
                const largeArc = angle > 180 ? 1 : 0;
                const x1 = centerX + radius * Math.cos((startAngle * Math.PI) / 180);
                const y1 = centerY + radius * Math.sin((startAngle * Math.PI) / 180);
                const x2 = centerX + radius * Math.cos((currentAngle * Math.PI) / 180);
                const y2 = centerY + radius * Math.sin((currentAngle * Math.PI) / 180);
                
                return (
                  <path
                    key={index}
                    d={`M ${centerX} ${centerY} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`}
                    fill={item.color}
                    className="hover:opacity-80 transition-opacity cursor-pointer"
                  />
                );
              })}
              <circle cx={centerX} cy={centerY} r="20" fill="white" className="drop-shadow-sm" />
            </svg>
          </div>
          
          {/* Legend */}
          <div className="flex-1 space-y-2">
            {dataItems.map((item, index) => (
              <div key={index} className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 transition-colors">
                <div 
                  className="h-4 w-4 rounded-full flex-shrink-0" 
                  style={{ backgroundColor: item.color }}
                ></div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">{item.label}</p>
                  <p className="text-xs text-gray-600">{item.count} items</p>
                </div>
                <span className="text-sm font-bold text-gray-900">{item.percentage}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>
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
        <PieChart className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <p className="text-sm text-gray-500 font-medium">No distribution data available</p>
      </div>
    );
  }

  // Prepare data for pie charts
  const schoolTypeChartData = data.schoolTypeDistribution.map(item => {
    const colors = getSchoolTypeColor(item.type);
    return {
      label: item.type,
      percentage: item.percentage,
      count: item.count,
      color: colors.color
    };
  });

  const studentGradeChartData = data.studentGradeDistribution
    .filter(item => item.studentCount > 0)
    .map((item, index) => {
      const colors = getGradeColor(index);
      return {
        label: item.gradeName,
        percentage: item.percentage,
        count: item.studentCount,
        color: colors.color
      };
    });

  const studentSchoolTypeChartData = data.studentSchoolTypeDistribution
    .filter(item => item.studentCount > 0)
    .map(item => {
      const colors = getSchoolTypeColor(item.type);
      return {
        label: item.type,
        percentage: item.percentage,
        count: item.studentCount,
        color: colors.color
      };
    });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* School Type Distribution */}
      <div className="bg-gradient-to-br from-blue-50 to-white rounded-xl border-2 border-blue-200 p-6">
        {renderPieChart(
          schoolTypeChartData,
          'School Type Distribution',
          <Building className="h-5 w-5 text-blue-600" />
        )}
      </div>

      {/* Student Distribution by School Type */}
      <div className="bg-gradient-to-br from-purple-50 to-white rounded-xl border-2 border-purple-200 p-6">
        {renderPieChart(
          studentSchoolTypeChartData,
          'Students by School Type',
          <Users className="h-5 w-5 text-purple-600" />
        )}
      </div>

      {/* Student Distribution by Grade - Full Width */}
      <div className="lg:col-span-2 bg-gradient-to-br from-green-50 to-white rounded-xl border-2 border-green-200 p-6">
        {renderPieChart(
          studentGradeChartData,
          'Student Distribution by Grade',
          <Users className="h-5 w-5 text-green-600" />
        )}
      </div>
    </div>
  );
};

export default DistributionCharts;
