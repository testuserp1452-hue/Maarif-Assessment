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

  const getSchoolColor = (index: number) => {
    const colors = ['#8b5cf6', '#06b6d4', '#d1d5db', '#a78bfa'];
    return colors[index % colors.length];
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Average Performance Chart */}
      <div className="bg-white rounded-xl border-2 border-gray-200 p-4">
        <h3 className="text-base font-bold text-gray-900 mb-3">Average Performance</h3>
        <p className="text-xs font-semibold text-gray-700 mb-3">Average Score by School Type</p>
        
        <div className="flex gap-3">
          {/* Y-Axis Scale */}
          <div className="flex flex-col justify-between text-right pr-2 text-xs text-gray-500 font-medium h-56" style={{ minWidth: '45px' }}>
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
          <div className="flex-1 flex flex-col">
            <div className="flex justify-around gap-6 px-4 h-56 border-l-2 border-b-2 border-gray-300">
              {schoolTypes.map((type) => {
                const schools = groupedData[type].schools;
                return (
                  <div key={type} className="flex items-end justify-center gap-2 flex-1">
                    {schools.map((school, index) => {
                      const color = getSchoolColor(index);
                      const percentage = school.performancePercentage;
                      return (
                        <div 
                          key={school.schoolId} 
                          className="flex flex-col items-center justify-end h-full"
                          style={{ width: '24px' }}
                        >
                          {percentage > 0 ? (
                            <>
                              <span className="text-xs font-bold text-gray-900 mb-1 whitespace-nowrap">
                                {percentage}%
                              </span>
                              <div 
                                className="w-full rounded-t-lg transition-all duration-1000 ease-out relative"
                                style={{ 
                                  backgroundColor: color,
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
                              <span className="text-xs font-bold text-gray-900 mb-1 whitespace-nowrap">0%</span>
                              <div 
                                className="w-full h-1 rounded"
                                style={{ backgroundColor: color }}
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
            
            <div className="flex justify-around gap-6 px-4 pt-2 pb-1">
              {schoolTypes.map((type) => {
                const schools = groupedData[type].schools;
                return (
                  <div key={type} className="flex-1 text-center">
                    <span className={`px-2 py-1 rounded text-xs font-medium inline-block ${
                      type === 'National' ? 'bg-cyan-100 text-cyan-700' :
                      type === 'International' ? 'bg-purple-100 text-purple-700' :
                      'bg-pink-100 text-pink-700'
                    }`}>
                      {type}
                    </span>
                    <p className="text-xs text-gray-500 mt-1">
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
        
        <div className="flex gap-3">
          {/* Y-Axis Scale */}
          <div className="flex flex-col justify-between text-right pr-2 text-xs text-gray-500 font-medium h-56" style={{ minWidth: '45px' }}>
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
          <div className="flex-1 flex flex-col">
            <div className="flex justify-around gap-6 px-4 h-56 border-l-2 border-b-2 border-gray-300">
              {schoolTypes.map((type) => {
                const schools = groupedData[type].schools;
                return (
                  <div key={type} className="flex items-end justify-center gap-2 flex-1">
                    {schools.map((school, index) => {
                      const color = getSchoolColor(index);
                      const percentage = school.completionPercentage;
                      return (
                        <div 
                          key={school.schoolId} 
                          className="flex flex-col items-center justify-end h-full"
                          style={{ width: '24px' }}
                        >
                          {percentage > 0 ? (
                            <>
                              <span className="text-xs font-bold text-gray-900 mb-1 whitespace-nowrap">
                                {percentage}%
                              </span>
                              <div 
                                className="w-full rounded-t-lg transition-all duration-1000 ease-out relative"
                                style={{ 
                                  backgroundColor: color,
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
                              <span className="text-xs font-bold text-gray-900 mb-1 whitespace-nowrap">0%</span>
                              <div 
                                className="w-full h-1 rounded"
                                style={{ backgroundColor: color }}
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
            
            <div className="flex justify-around gap-6 px-4 pt-2 pb-1">
              {schoolTypes.map((type) => {
                const schools = groupedData[type].schools;
                return (
                  <div key={type} className="flex-1 text-center">
                    <span className={`px-2 py-1 rounded text-xs font-medium inline-block ${
                      type === 'National' ? 'bg-cyan-100 text-cyan-700' :
                      type === 'International' ? 'bg-purple-100 text-purple-700' :
                      'bg-pink-100 text-pink-700'
                    }`}>
                      {type}
                    </span>
                    <p className="text-xs text-gray-500 mt-1">
                      ({schools.length} {schools.length === 1 ? 'school' : 'schools'})
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SchoolComparison;
