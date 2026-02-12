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
      const response = await adminAPI.getTopPerformingSchools(10);
      setSchools(response || []);
    } catch (error) {
      console.error('Failed to load top performing schools:', error);
      setSchools([]);
    } finally {
      setLoading(false);
    }
  };

  const getPerformanceColor = (percentage: number) => {
    if (percentage >= 70) return { bg: 'bg-green-500', text: 'text-green-700', light: 'bg-green-50' };
    if (percentage >= 50) return { bg: 'bg-blue-500', text: 'text-blue-700', light: 'bg-blue-50' };
    if (percentage >= 30) return { bg: 'bg-yellow-500', text: 'text-yellow-700', light: 'bg-yellow-50' };
    return { bg: 'bg-red-500', text: 'text-red-700', light: 'bg-red-50' };
  };

  const getSchoolTypeColor = (type: string) => {
    if (type === 'National') return { 
      badge: 'bg-pink-100 text-pink-700',
      card: 'bg-pink-50',
      border: 'border-pink-200'
    };
    if (type === 'International') return { 
      badge: 'bg-green-100 text-green-700',
      card: 'bg-green-50',
      border: 'border-green-200'
    };
    return { 
      badge: 'bg-blue-100 text-blue-700',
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
    <div className="space-y-3">
      {schools.map((school, index) => {
        const rank = index + 1;
        const colors = getPerformanceColor(school.performancePercentage);
        const schoolTypeColors = getSchoolTypeColor(school.schoolType);
        
        return (
          <div 
            key={school.schoolId} 
            className={`relative ${schoolTypeColors.card} rounded-lg p-4 border ${schoolTypeColors.border} hover:border-gray-400 transition-all duration-200 hover:shadow-md`}
          >
            <div className="flex items-start gap-3">
              {/* Rank Badge */}
              <div className={`flex-shrink-0 h-10 w-10 rounded-full flex items-center justify-center ${rank <= 3 ? 'bg-gradient-to-br from-yellow-400 to-yellow-600 text-white' : 'bg-gray-200 text-gray-700'} font-bold text-sm shadow-sm`}>
                {rank}
              </div>
              
              {/* School Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-2">
                  <h4 className="text-base font-bold text-gray-900 truncate">
                    {school.schoolName}
                  </h4>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${schoolTypeColors.badge}`}>
                    {school.schoolType}
                  </span>
                  {rank <= 3 && (
                    <Award className="h-4 w-4 text-yellow-600 flex-shrink-0" />
                  )}
                </div>
                
                {/* Stats Row */}
                <div className="flex items-center gap-4 text-xs text-gray-600 mb-3">
                  <div className="flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    <span>{school.studentCount} students</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span>{school.assessmentCount} assessments</span>
                  </div>
                </div>
                
                {/* Performance Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-gray-700">Average Score</span>
                    <span className={`font-bold ${colors.text}`}>
                      {school.performancePercentage}%
                    </span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${colors.bg} transition-all duration-1000 ease-out`}
                      style={{ width: `${Math.min(100, school.performancePercentage)}%` }}
                    >
                      <div className="h-full bg-gradient-to-r from-transparent via-white/30 to-transparent"></div>
                    </div>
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
