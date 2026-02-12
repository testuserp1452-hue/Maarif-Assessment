import React, { useState, useEffect } from 'react';
import { adminAPI } from '../services/api';
import { Users } from 'lucide-react';

interface GradeData {
  grade: number;
  gradeName: string;
  studentCount: number;
}

interface SchoolData {
  schoolId: number;
  schoolName: string;
}

const StudentDistributionByGrade: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [selectedSchool, setSelectedSchool] = useState<string>('all');
  const [gradeData, setGradeData] = useState<GradeData[]>([]);
  const [schools, setSchools] = useState<SchoolData[]>([]);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const response = await adminAPI.getSchoolComparison();
      
      // Set schools for filter
      if (response.allSchools) {
        setSchools(response.allSchools.map((s: any) => ({
          schoolId: s.schoolId,
          schoolName: s.schoolName
        })));
      }
      
      // Calculate grade-wise student distribution
      calculateGradeData();
    } catch (error) {
      console.error('Failed to load student distribution data:', error);
    } finally {
      setLoading(false);
    }
  };

  const calculateGradeData = () => {
    // Mock data for grades 1-12 with student counts
    // In real implementation, this would come from the API
    const grades = Array.from({ length: 12 }, (_, i) => {
      const gradeNum = i + 1;
      const totalStudents = Math.floor(Math.random() * 150) + 50; // Mock data
      return {
        grade: gradeNum,
        gradeName: `Grade ${gradeNum}`,
        studentCount: totalStudents
      };
    });
    setGradeData(grades);
  };

  const getFilteredGradeData = () => {
    if (selectedSchool === 'all') {
      return gradeData;
    }
    // Filter by specific school - in real implementation, fetch school-specific data
    return gradeData.map(g => ({
      ...g,
      studentCount: Math.floor(g.studentCount * (0.5 + Math.random() * 0.5))
    }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="rounded-full h-8 w-8 border-4 border-gray-200 border-t-gray-400 animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border-2 border-gray-200 p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Users className="h-5 w-5 text-blue-600" />
            <h3 className="text-lg font-bold text-gray-900">Student Distribution by Grade</h3>
          </div>
          <p className="text-sm text-gray-600">Total student count per grade level</p>
        </div>
        
        {/* School Filter */}
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-gray-700">Filter by School:</label>
          <select
            value={selectedSchool}
            onChange={(e) => setSelectedSchool(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Schools</option>
            {schools.map((school) => (
              <option key={school.schoolId} value={school.schoolId.toString()}>
                {school.schoolName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Vertical Bar Chart for Grades */}
      <div className="flex gap-4 pt-4">
        {/* Y-Axis Scale */}
        <div className="flex flex-col justify-between text-right pr-2 text-xs text-gray-500 font-medium h-80" style={{ minWidth: '45px' }}>
          <span>200</span>
          <span>180</span>
          <span>160</span>
          <span>140</span>
          <span>120</span>
          <span>100</span>
          <span>80</span>
          <span>60</span>
          <span>40</span>
          <span>20</span>
          <span>0</span>
        </div>

        {/* Chart Area */}
        <div className="flex-1 flex flex-col">
          {/* Bars Container */}
          <div className="flex justify-around gap-1 px-4 h-80 border-l-2 border-b-2 border-gray-300">
            {getFilteredGradeData().map((grade) => {
              const maxStudents = 200;
              const heightPercentage = (grade.studentCount / maxStudents) * 100;
              const color = '#3b82f6'; // Blue color for all grade bars

              return (
                <div 
                  key={grade.grade} 
                  className="flex flex-col items-center justify-end h-full"
                  style={{ width: '40px' }}
                >
                  {/* Student count label */}
                  <span className="text-xs font-bold text-gray-900 mb-1 whitespace-nowrap">
                    {grade.studentCount}
                  </span>
                  {/* Bar */}
                  <div 
                    className="w-full rounded-t-lg transition-all duration-1000 ease-out relative"
                    style={{ 
                      backgroundColor: color,
                      height: `${Math.min(100, heightPercentage)}%`,
                      minHeight: '4px'
                    }}
                    title={`${grade.gradeName}: ${grade.studentCount} students`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-t from-transparent via-white/20 to-white/40 rounded-t-lg"></div>
                  </div>
                </div>
              );
            })}
          </div>
          
          {/* X-Axis Labels */}
          <div className="flex justify-around gap-1 px-4 pt-3 pb-2">
            {getFilteredGradeData().map((grade) => (
              <div key={grade.grade} className="text-center" style={{ width: '40px' }}>
                <span className="text-xs font-medium text-gray-700">
                  G{grade.grade}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentDistributionByGrade;
