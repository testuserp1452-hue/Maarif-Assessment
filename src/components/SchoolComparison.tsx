import React, { useState, useEffect } from 'react';
import { adminAPI } from '../services/api';
import { BarChart3 } from 'lucide-react';

interface SchoolData {
  schoolId: number;
  schoolName: string;
  schoolType: string;
  totalStudents: number;
  studentsWithAssessments: number;
  totalAssessments: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  completionPercentage: number;
  performancePercentage: number;
}

interface ComparisonData {
  allSchools: SchoolData[];
  top5: SchoolData[];
  bottom5: SchoolData[];
  summary: {
    totalSchools: number;
    totalStudents: number;
    totalAssessments: number;
    averageCompletion: number;
  };
}

const SchoolComparison: React.FC = () => {
  const [data, setData] = useState<ComparisonData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [selectedPerformanceType, setSelectedPerformanceType] = useState<string | null>(null);

  useEffect(() => {
    loadComparisonData();
  }, []);

  const loadComparisonData = async () => {
    setLoading(true);
    try {
      const response = await adminAPI.getSchoolComparison();
      setData(response);
    } catch (error) {
      console.error('Failed to load school comparison:', error);
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="rounded-full h-8 w-8 border-4 border-gray-200 border-t-gray-400 animate-spin"></div>
      </div>
    );
  }

  if (!data || data.allSchools.length === 0) {
    return (
      <div className="text-center py-12">
        <BarChart3 className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <p className="text-sm text-gray-500 font-medium">No school comparison data available</p>
      </div>
    );
  }

  // Group schools by type
  const groupedData = data.allSchools.reduce((acc, school) => {
    const type = school.schoolType || 'Unknown';
    if (!acc[type]) {
      acc[type] = {
        schools: []
      };
    }
    acc[type].schools.push(school);
    return acc;
  }, {} as Record<string, { schools: SchoolData[] }>);

  const schoolTypes = Object.keys(groupedData).sort();

  const getSchoolColor = (schoolType: string) => {
    // Assign consistent colors based on school type - matching map colors
    if (schoolType === 'International') return '#10b981'; // Green
    if (schoolType === 'National') return '#ec4899'; // Pink
    if (schoolType === 'National & International') return '#3b82f6'; // Blue
    return '#6b7280'; // Gray for unknown
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Average Performance Chart */}
      <div className="bg-white rounded-xl border-2 border-gray-200 p-4 overflow-hidden">
        <h3 className="text-base font-bold text-gray-900 mb-3">Average Performance</h3>
        <p className="text-xs font-semibold text-gray-700 mb-3">Average Score by School Type</p>
        
        {/* Clickable Legend/Filter */}
        <div className="flex flex-wrap gap-3 mb-4 pb-3 border-b border-gray-200">
          {/* All option */}
          <button
            onClick={() => setSelectedPerformanceType(null)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all ${
              selectedPerformanceType === null
                ? 'ring-2 ring-gray-500 ring-offset-1 shadow-md bg-gray-100' 
                : 'hover:shadow-md opacity-70 hover:opacity-100'
            }`}
          >
            <div 
              className="w-3 h-3 rounded transition-all" 
              style={{ 
                backgroundColor: '#6b7280',
                transform: selectedPerformanceType === null ? 'scale(1.2)' : 'scale(1)'
              }}
            ></div>
            <span className={`text-xs font-medium ${selectedPerformanceType === null ? 'font-bold text-gray-700' : 'text-gray-600'}`}>
              All
            </span>
          </button>

          {schoolTypes.map((type) => {
            const color = getSchoolColor(type);
            const isSelected = selectedPerformanceType === type;
            const isAnySelected = selectedPerformanceType !== null;
            
            return (
              <button
                key={type}
                onClick={() => setSelectedPerformanceType(isSelected ? null : type)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all ${
                  isSelected 
                    ? 'ring-2 ring-offset-1 shadow-md' 
                    : isAnySelected 
                    ? 'opacity-40 hover:opacity-70' 
                    : 'hover:shadow-md'
                }`}
                style={{
                  backgroundColor: isSelected ? `${color}20` : 'transparent'
                }}
              >
                <div 
                  className="w-3 h-3 rounded transition-all" 
                  style={{ 
                    backgroundColor: color,
                    transform: isSelected ? 'scale(1.2)' : 'scale(1)'
                  }}
                ></div>
                <span className={`text-xs font-medium ${isSelected ? 'font-bold' : ''}`} style={{ color: isSelected ? color : '#6b7280' }}>
                  {type}
                </span>
                {isSelected && (
                  <span className="text-xs text-gray-500">✕</span>
                )}
              </button>
            );
          })}
        </div>
        
        <div className="flex gap-3 overflow-hidden">
          {/* Y-Axis Scale */}
          <div className="flex flex-col justify-between text-right pr-2 text-xs text-gray-500 font-medium h-56 flex-shrink-0" style={{ minWidth: '45px' }}>
            <span>100.00</span>
            <span>90.00</span>
            <span>80.00</span>
            <span>70.00</span>
            <span>60.00</span>
            <span>50.00</span>
            <span>40.00</span>
            <span>30.00</span>
            <span>20.00</span>
            <span>10.00</span>
            <span>0.00</span>
          </div>

          {/* Chart Area */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            <div className="flex justify-around gap-2 sm:gap-4 px-2 sm:px-4 h-56 border-l-2 border-b-2 border-gray-300 overflow-x-auto">
              {schoolTypes
                .filter(type => !selectedPerformanceType || type === selectedPerformanceType)
                .map((type) => {
                const schools = groupedData[type].schools;
                const typeColor = getSchoolColor(type);
                return (
                  <div key={type} className="flex items-end justify-center gap-1 sm:gap-2 flex-1 min-w-0">
                    {schools.map((school) => {
                      const percentage = school.performancePercentage;
                      return (
                        <div 
                          key={school.schoolId} 
                          className="flex flex-col items-center justify-end h-full flex-shrink-0"
                          style={{ width: '20px', minWidth: '20px' }}
                        >
                          {percentage > 0 ? (
                            <>
                              <span className="text-[10px] sm:text-xs font-bold text-gray-900 mb-1 whitespace-nowrap">
                                {percentage}%
                              </span>
                              <div 
                                className="w-full rounded-t-lg transition-all duration-1000 ease-out relative"
                                style={{ 
                                  backgroundColor: typeColor,
                                  height: `${percentage}%`,
                                  minHeight: '4px'
                                }}
                                title={school.schoolName}
                              >
                                <div className="absolute inset-0 bg-gradient-to-t from-transparent via-white/20 to-white/40 rounded-t-lg"></div>
                              </div>
                            </>
                          ) : (
                            <>
                              <span className="text-[10px] sm:text-xs font-bold text-gray-900 mb-1 whitespace-nowrap">0%</span>
                              <div 
                                className="w-full h-1 rounded"
                                style={{ backgroundColor: typeColor }}
                                title={school.schoolName}
                              ></div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
            
            <div className="flex justify-around gap-2 sm:gap-4 px-2 sm:px-4 pt-2 pb-1 overflow-x-auto">
              {schoolTypes
                .filter(type => !selectedPerformanceType || type === selectedPerformanceType)
                .map((type) => {
                const schools = groupedData[type].schools;
                const typeColor = getSchoolColor(type);
                return (
                  <div key={type} className="flex-1 text-center min-w-0">
                    <span 
                      className="text-[10px] sm:text-xs font-bold break-words"
                      style={{ color: typeColor }}
                    >
                      {type}
                    </span>
                    <p className="text-[10px] sm:text-xs text-gray-500 mt-1">
                      ({schools.length} {schools.length === 1 ? 'school' : 'schools'})
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Completion Rate Chart */}
      <div className="bg-white rounded-xl border-2 border-gray-200 p-4">
        <h3 className="text-base font-bold text-gray-900 mb-3">Completion Rate</h3>
        <p className="text-xs font-semibold text-gray-700 mb-3">Assessment Completion % per School</p>
        
        {/* Clickable Legend/Filter */}
        <div className="flex flex-wrap gap-3 mb-4 pb-3 border-b border-gray-200">
          {/* All option */}
          <button
            onClick={() => setSelectedType(null)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all ${
              selectedType === null
                ? 'ring-2 ring-gray-500 ring-offset-1 shadow-md bg-gray-100' 
                : 'hover:shadow-md opacity-70 hover:opacity-100'
            }`}
          >
            <div 
              className="w-3 h-3 rounded transition-all" 
              style={{ 
                backgroundColor: '#6b7280',
                transform: selectedType === null ? 'scale(1.2)' : 'scale(1)'
              }}
            ></div>
            <span className={`text-xs font-medium ${selectedType === null ? 'font-bold text-gray-700' : 'text-gray-600'}`}>
              All
            </span>
          </button>

          {schoolTypes.map((type) => {
            const color = getSchoolColor(type);
            const isSelected = selectedType === type;
            const isAnySelected = selectedType !== null;
            
            return (
              <button
                key={type}
                onClick={() => setSelectedType(isSelected ? null : type)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all ${
                  isSelected 
                    ? 'ring-2 ring-offset-1 shadow-md' 
                    : isAnySelected 
                    ? 'opacity-40 hover:opacity-70' 
                    : 'hover:shadow-md'
                }`}
                style={{
                  backgroundColor: isSelected ? `${color}20` : 'transparent'
                }}
              >
                <div 
                  className="w-3 h-3 rounded transition-all" 
                  style={{ 
                    backgroundColor: color,
                    transform: isSelected ? 'scale(1.2)' : 'scale(1)'
                  }}
                ></div>
                <span className={`text-xs font-medium ${isSelected ? 'font-bold' : ''}`} style={{ color: isSelected ? color : '#6b7280' }}>
                  {type}
                </span>
                {isSelected && (
                  <span className="text-xs text-gray-500">✕</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Horizontal Bar Chart */}
        <div className="space-y-2 max-h-64 overflow-y-auto pr-2">
          {data.allSchools
            .filter(school => !selectedType || school.schoolType === selectedType)
            .sort((a, b) => b.completionPercentage - a.completionPercentage)
            .map((school) => {
              const color = getSchoolColor(school.schoolType);
              const percentage = school.completionPercentage;
              
              return (
                <div key={school.schoolId} className="flex items-center gap-3 animate-fadeIn">
                  {/* School Name */}
                  <div className="w-32 text-right flex-shrink-0">
                    <p className="text-xs font-semibold text-gray-700 truncate" title={school.schoolName}>
                      {school.schoolName}
                    </p>
                    <p className="text-xs text-gray-500">{school.schoolType}</p>
                  </div>

                  {/* Bar */}
                  <div className="flex-1 flex items-center gap-2">
                    <div className="flex-1 bg-gray-100 rounded-full h-6 relative overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-1000 ease-out flex items-center justify-end pr-2"
                        style={{
                          width: `${percentage}%`,
                          backgroundColor: color,
                          minWidth: percentage > 0 ? '30px' : '0'
                        }}
                      >
                        {percentage > 8 && (
                          <span className="text-xs font-bold text-white">
                            {percentage}%
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Percentage outside bar if too small */}
                    {percentage <= 8 && percentage > 0 && (
                      <span className="text-xs font-bold text-gray-700 w-10">
                        {percentage}%
                      </span>
                    )}
                    {percentage === 0 && (
                      <span className="text-xs font-bold text-gray-400 w-10">
                        0%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          {data.allSchools.filter(school => !selectedType || school.schoolType === selectedType).length === 0 && (
            <div className="text-center py-8">
              <p className="text-sm text-gray-500">No schools found for this type</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SchoolComparison;
