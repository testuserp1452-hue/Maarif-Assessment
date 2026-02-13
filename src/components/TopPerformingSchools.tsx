import React, { useState, useEffect } from 'react';
import { adminAPI } from '../services/api';
import { Building, Users, TrendingUp, Award } from 'lucide-react';

interface SchoolPerformance {
  schoolId: number;
  schoolName: string;
  schoolType: string;
  studentCount: number;
  assessmentCount: number;
  averageScore: number;
  highestScore: number;
  performancePercentage: number;
}

const TopPerformingSchools: React.FC = () => {
  const [schools, setSchools] = useState<SchoolPerformance[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadTopSchools();
  }, []);

  const loadTopSchools = async () => {
    setLoading(true);
    try {
      const response = await adminAPI.getTopPerformingSchools(4);
      setSchools(response || []);
    } catch (error) {
      console.error('Failed to load top performing schools:', error);
      setSchools([]);
    } finally {
      setLoading(false);
    }
  };

  const getSchoolTypeColor = (type: string) => {
    if (type === 'National') return { 
      badge: 'text-pink-600',
      card: 'bg-pink-50',
      border: 'border-pink-200'
    };
    if (type === 'International') return { 
      badge: 'text-green-600',
      card: 'bg-green-50',
      border: 'border-green-200'
    };
    return { 
      badge: 'text-blue-600',
      card: 'bg-blue-50',
      border: 'border-blue-200'
    };
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="rounded-full h-8 w-8 border-4 border-gray-200 border-t-gray-400 animate-spin"></div>
      </div>
    );
  }

  if (schools.length === 0) {
    return (
      <div className="text-center py-12">
        <Building className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <p className="text-sm text-gray-500 font-medium">No school performance data available</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {schools.map((school, index) => {
        const rank = index + 1;
        const schoolTypeColors = getSchoolTypeColor(school.schoolType);
        
        return (
          <div 
            key={school.schoolId} 
            className={`relative ${schoolTypeColors.card} rounded-lg p-2 border-2 ${schoolTypeColors.border} transition-all duration-300 hover:shadow-lg`}
          >
            <div className="flex items-start gap-2">
              {/* Rank Badge */}
              <div className="flex-shrink-0 h-9 w-9 rounded-full bg-gradient-to-br from-yellow-400 to-yellow-600 flex items-center justify-center text-white font-bold text-base shadow-md">
                {rank}
              </div>
              
              {/* School Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                  <h4 className="text-sm font-bold text-gray-900 truncate">
                    {school.schoolName}
                  </h4>
                  <span className={`text-xs font-bold ${schoolTypeColors.badge}`}>
                    {school.schoolType}
                  </span>
                  {rank <= 3 && (
                    <Award className="h-3.5 w-3.5 text-yellow-600 flex-shrink-0" />
                  )}
                </div>
                
                {/* Stats Row */}
                <div className="flex items-center gap-2.5 text-xs text-gray-600 mb-1.5">
                  <div className="flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    <span className="font-medium">{school.studentCount} students</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <TrendingUp className="h-3 w-3" />
                    <span className="font-medium">{school.assessmentCount} assessments</span>
                  </div>
                </div>
                
                {/* Performance Bar */}
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-gray-700">Average Score</span>
                    <span className="text-sm font-bold text-yellow-600">
                      {school.performancePercentage}%
                    </span>
                  </div>
                  <div className="w-full bg-gray-300 rounded-full h-2 overflow-hidden shadow-inner">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-yellow-400 to-yellow-600 transition-all duration-1000 ease-out"
                      style={{ width: `${Math.min(100, school.performancePercentage)}%` }}
                    ></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default TopPerformingSchools;
