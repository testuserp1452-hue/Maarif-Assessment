import React, { useState, useEffect } from 'react';
import { adminAPI } from '../services/api';
import { AlertCircle } from 'lucide-react';

// Version 2.0 - Updated chart with background highlights and improved styling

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

    // Flatten all schools into a single array with their type
    const allSchools: Array<SchoolCompletionData & { typeName: string; typeColor: string }> = [];
    
    data.international.forEach(school => {
      allSchools.push({ ...school, typeName: 'International', typeColor: '#a855f7' });
    });
    
    data.national.forEach(school => {
      allSchools.push({ ...school, typeName: 'National', typeColor: '#06b6d4' });
    });
    
    data.nationalAndInternational.forEach(school => {
      allSchools.push({ ...school, typeName: 'National & International', typeColor: '#ec4899' });
    });

    // Sort by completion rate descending
    allSchools.sort((a, b) => b.completionRate - a.completionRate);

    return (
      <div className="space-y-3">
        {allSchools.map((school, index) => (
          <div key={school.schoolId} className="flex items-center gap-4">
            {/* School Name */}
            <div className="w-48 text-right">
              <p className="text-sm font-semibold text-gray-700 truncate" title={school.schoolName}>
                {school.schoolName}
              </p>
              <p className="text-xs text-gray-500">{school.typeName}</p>
            </div>

            {/* Bar */}
            <div className="flex-1 flex items-center gap-3">
              <div className="flex-1 bg-gray-100 rounded-full h-8 relative overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-1000 ease-out flex items-center justify-end pr-3"
                  style={{
                    width: `${school.completionRate}%`,
                    backgroundColor: school.typeColor,
                    minWidth: school.completionRate > 0 ? '40px' : '0'
                  }}
                >
                  {school.completionRate > 5 && (
                    <span className="text-xs font-bold text-white">
                      {school.completionRate}%
                    </span>
                  )}
                </div>
              </div>

              {/* Percentage outside bar if too small */}
              {school.completionRate <= 5 && school.completionRate > 0 && (
                <span className="text-xs font-bold text-gray-700 w-12">
                  {school.completionRate}%
                </span>
              )}
              {school.completionRate === 0 && (
                <span className="text-xs font-bold text-gray-400 w-12">
                  0%
                </span>
              )}
            </div>

            {/* Stats */}
            <div className="text-right w-24">
              <p className="text-xs text-gray-600">
                {school.totalCompleted}/{school.totalAssigned}
              </p>
              <p className="text-xs text-gray-400">completed</p>
            </div>
          </div>
        ))}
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
        <AlertCircle className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <p className="text-sm text-gray-500 font-medium">No completion rate data available</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border-2 border-gray-200 p-6 space-y-4">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-gray-900">Completion Rate</h2>
        <p className="text-sm text-gray-600 mt-1">
          Assessment Completion % per School
        </p>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 pb-4 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: '#a855f7' }}></div>
          <span className="text-sm font-medium text-gray-700">International</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: '#06b6d4' }}></div>
          <span className="text-sm font-medium text-gray-700">National</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: '#ec4899' }}></div>
          <span className="text-sm font-medium text-gray-700">National & International</span>
        </div>
      </div>

      {/* Chart */}
      <div className="max-h-96 overflow-y-auto pr-2">
        {renderChart()}
      </div>
    </div>
  );
};

export default CompletionRateBySchoolType;
