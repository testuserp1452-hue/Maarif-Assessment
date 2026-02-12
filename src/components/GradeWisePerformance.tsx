import React, { useState, useEffect } from 'react';
import { adminAPI, schoolsAPI } from '../services/api';
import { GraduationCap, TrendingUp, Award, AlertTriangle, Users, BarChart3 } from 'lucide-react';

interface GradeData {
  gradeId: number;
  gradeName: string;
  gradeLevel: number | null;
  totalStudents: number;
  totalAssessments: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  performancePercentage: number;
  assessmentRate: number;
  highPerformers: number;
  lowPerformers: number;
}

interface PerformanceData {
  grades: GradeData[];
  highestPerforming: GradeData | null;
  lowestPerforming: GradeData | null;
  summary: {
    totalGrades: number;
    gradesWithData: number;
    totalStudents: number;
    totalAssessments: number;
    overallAverage: number;
  };
}

interface School {
  id: number;
  name: string;
}

const GradeWisePerformance: React.FC = () => {
  const [data, setData] = useState<PerformanceData | null>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedSchool, setSelectedSchool] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSchools();
  }, []);

  useEffect(() => {
    loadPerformanceData();
  }, [selectedSchool]);

  const loadSchools = async () => {
    try {
      const response = await schoolsAPI.getAll();
      setSchools(response.schools || []);
    } catch (error) {
      console.error('Failed to load schools:', error);
      setSchools([]);
    }
  };

  const loadPerformanceData = async () => {
    setLoading(true);
    try {
      const response = await adminAPI.getGradeWisePerformance(selectedSchool || undefined);
      setData(response);
    } catch (error) {
      console.error('Failed to load grade-wise performance:', error);
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const getPerformanceColor = (percentage: number) => {
    if (percentage >= 70) return { bg: 'bg-green-500', text: 'text-green-700', light: 'bg-green-50', border: 'border-green-200' };
    if (percentage >= 50) return { bg: 'bg-blue-500', text: 'text-blue-700', light: 'bg-blue-50', border: 'border-blue-200' };
    if (percentage >= 30) return { bg: 'bg-yellow-500', text: 'text-yellow-700', light: 'bg-yellow-50', border: 'border-yellow-200' };
    return { bg: 'bg-red-500', text: 'text-red-700', light: 'bg-red-50', border: 'border-red-200' };
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="rounded-full h-8 w-8 border-4 border-gray-200 border-t-gray-400 animate-spin"></div>
      </div>
    );
  }

  if (!data || data.grades.length === 0) {
    return (
      <div className="text-center py-12">
        <GraduationCap className="h-16 w-16 text-gray-300 mx-auto mb-4" />
        <p className="text-sm text-gray-500 font-medium">No grade performance data available</p>
      </div>
    );
  }

  const gradesWithData = data.grades.filter(g => g.totalAssessments > 0);
  const maxScore = Math.max(...gradesWithData.map(g => g.performancePercentage));

  return (
    <div className="space-y-6">
      {/* Header with School Filter */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Grade-Wise Performance Analysis</h2>
          <p className="text-sm text-gray-600 mt-1">
            {selectedSchool ? 'Performance by grade for selected school' : 'Overall performance across all schools'}
          </p>
        </div>
        <div className="w-64">
          <label className="block text-xs font-medium text-gray-700 mb-1">Filter by School</label>
          <select
            value={selectedSchool || ''}
            onChange={(e) => setSelectedSchool(e.target.value ? parseInt(e.target.value) : null)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="">All Schools</option>
            {schools.map(school => (
              <option key={school.id} value={school.id}>{school.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg p-4 border border-blue-200">
          <div className="flex items-center gap-2 mb-2">
            <GraduationCap className="h-5 w-5 text-blue-600" />
            <span className="text-xs font-medium text-blue-700">Total Grades</span>
          </div>
          <p className="text-2xl font-bold text-blue-900">{data.summary.gradesWithData}</p>
        </div>
        
        <div className="bg-gradient-to-br from-purple-50 to-purple-100 rounded-lg p-4 border border-purple-200">
          <div className="flex items-center gap-2 mb-2">
            <Users className="h-5 w-5 text-purple-600" />
            <span className="text-xs font-medium text-purple-700">Students</span>
          </div>
          <p className="text-2xl font-bold text-purple-900">{data.summary.totalStudents}</p>
        </div>
        
        <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-lg p-4 border border-green-200">
          <div className="flex items-center gap-2 mb-2">
            <BarChart3 className="h-5 w-5 text-green-600" />
            <span className="text-xs font-medium text-green-700">Assessments</span>
          </div>
          <p className="text-2xl font-bold text-green-900">{data.summary.totalAssessments}</p>
        </div>
        
        <div className="bg-gradient-to-br from-orange-50 to-orange-100 rounded-lg p-4 border border-orange-200">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="h-5 w-5 text-orange-600" />
            <span className="text-xs font-medium text-orange-700">Overall Avg</span>
          </div>
          <p className="text-2xl font-bold text-orange-900">{data.summary.overallAverage}</p>
        </div>
        
        <div className="bg-gradient-to-br from-pink-50 to-pink-100 rounded-lg p-4 border border-pink-200">
          <div className="flex items-center gap-2 mb-2">
            <Award className="h-5 w-5 text-pink-600" />
            <span className="text-xs font-medium text-pink-700">Best Grade</span>
          </div>
          <p className="text-lg font-bold text-pink-900">{data.highestPerforming?.gradeName || 'N/A'}</p>
        </div>
      </div>

      {/* Highest and Lowest Performing Grades */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Highest Performing */}
        {data.highestPerforming && (
          <div className="bg-gradient-to-br from-green-50 to-white rounded-xl border-2 border-green-200 p-6">
            <div className="flex items-center gap-2 mb-4">
              <Award className="h-6 w-6 text-green-600" />
              <h3 className="text-lg font-bold text-gray-900">Highest Performing Grade</h3>
            </div>
            <div className="bg-white rounded-lg p-4 border border-green-200">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <p className="text-2xl font-bold text-gray-900">{data.highestPerforming.gradeName}</p>
                  <p className="text-sm text-gray-600">{data.highestPerforming.totalStudents} students</p>
                </div>
                <div className="text-right">
                  <p className="text-3xl font-bold text-green-600">{data.highestPerforming.performancePercentage}%</p>
                  <p className="text-xs text-gray-600">Avg: {data.highestPerforming.averageScore}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-green-50 rounded p-2">
                  <p className="text-xs text-gray-600">Highest</p>
                  <p className="text-sm font-bold text-gray-900">{data.highestPerforming.highestScore}</p>
                </div>
                <div className="bg-green-50 rounded p-2">
                  <p className="text-xs text-gray-600">Lowest</p>
                  <p className="text-sm font-bold text-gray-900">{data.highestPerforming.lowestScore}</p>
                </div>
                <div className="bg-green-50 rounded p-2">
                  <p className="text-xs text-gray-600">Tests</p>
                  <p className="text-sm font-bold text-gray-900">{data.highestPerforming.totalAssessments}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Lowest Performing */}
        {data.lowestPerforming && (
          <div className="bg-gradient-to-br from-red-50 to-white rounded-xl border-2 border-red-200 p-6">
            <div className="flex items-center gap-2 mb-4">
              <AlertTriangle className="h-6 w-6 text-red-600" />
              <h3 className="text-lg font-bold text-gray-900">Needs Attention</h3>
            </div>
            <div className="bg-white rounded-lg p-4 border border-red-200">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <p className="text-2xl font-bold text-gray-900">{data.lowestPerforming.gradeName}</p>
                  <p className="text-sm text-gray-600">{data.lowestPerforming.totalStudents} students</p>
                </div>
                <div className="text-right">
                  <p className="text-3xl font-bold text-red-600">{data.lowestPerforming.performancePercentage}%</p>
                  <p className="text-xs text-gray-600">Avg: {data.lowestPerforming.averageScore}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-red-50 rounded p-2">
                  <p className="text-xs text-gray-600">Highest</p>
                  <p className="text-sm font-bold text-gray-900">{data.lowestPerforming.highestScore}</p>
                </div>
                <div className="bg-red-50 rounded p-2">
                  <p className="text-xs text-gray-600">Lowest</p>
                  <p className="text-sm font-bold text-gray-900">{data.lowestPerforming.lowestScore}</p>
                </div>
                <div className="bg-red-50 rounded p-2">
                  <p className="text-xs text-gray-600">Tests</p>
                  <p className="text-sm font-bold text-gray-900">{data.lowestPerforming.totalAssessments}</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Performance Bar Chart */}
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <h3 className="text-lg font-bold text-gray-900 mb-4">Average Score per Grade</h3>
        <div className="space-y-4">
          {gradesWithData.map((grade) => {
            const colors = getPerformanceColor(grade.performancePercentage);
            const percentage = (grade.performancePercentage / maxScore) * 100;

            return (
              <div key={grade.gradeId} className={`${colors.light} rounded-lg p-4 border ${colors.border}`}>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <div className="flex-shrink-0">
                      <GraduationCap className="h-5 w-5 text-gray-600" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-gray-900">{grade.gradeName}</p>
                      <p className="text-xs text-gray-600">
                        {grade.totalStudents} students • {grade.totalAssessments} assessments
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={`text-lg font-bold ${colors.text}`}>{grade.performancePercentage}%</p>
                    <p className="text-xs text-gray-600">Avg: {grade.averageScore}</p>
                  </div>
                </div>
                
                <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden mb-2">
                  <div
                    className={`h-full ${colors.bg} transition-all duration-1000 ease-out`}
                    style={{ width: `${Math.min(100, percentage)}%` }}
                  >
                    <div className="h-full bg-gradient-to-r from-transparent via-white/30 to-transparent"></div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-gray-600">
                  <span>Range: {grade.lowestScore} - {grade.highestScore}</span>
                  <span>High: {grade.highPerformers} | Low: {grade.lowPerformers}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Insights */}
      <div className="bg-gradient-to-br from-indigo-50 to-white rounded-xl border-2 border-indigo-200 p-6">
        <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-indigo-600" />
          Key Insights
        </h3>
        <div className="space-y-2 text-sm text-gray-700">
          {data.highestPerforming && (
            <p className="flex items-start gap-2">
              <span className="text-green-600 font-bold">✓</span>
              <span><strong>{data.highestPerforming.gradeName}</strong> is performing best with an average of {data.highestPerforming.averageScore} ({data.highestPerforming.performancePercentage}%)</span>
            </p>
          )}
          {data.lowestPerforming && (
            <p className="flex items-start gap-2">
              <span className="text-red-600 font-bold">!</span>
              <span><strong>{data.lowestPerforming.gradeName}</strong> needs attention with an average of {data.lowestPerforming.averageScore} ({data.lowestPerforming.performancePercentage}%)</span>
            </p>
          )}
          <p className="flex items-start gap-2">
            <span className="text-blue-600 font-bold">ℹ</span>
            <span>Overall average across all grades is <strong>{data.summary.overallAverage}</strong></span>
          </p>
        </div>
      </div>
    </div>
  );
};

export default GradeWisePerformance;
