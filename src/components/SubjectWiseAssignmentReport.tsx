import React, { useState, useEffect } from 'react';
import { adminAPI, schoolsAPI, gradesAPI, subjectsAPI } from '../services/api';
import { FileText, Filter, Download, Users, TrendingUp, Award } from 'lucide-react';

interface Assessment {
  assessment_id: number;
  assessment_period: string;
  year: number;
  assessment_mode: string;
  grade_name: string;
  grade_level: number;
  total_questions: number;
  correct_answers: number;
  time_limit_minutes: number;
  duration_minutes: number;
  rit_score: number;
  date_taken: string;
  student_id: number;
  username: string;
  first_name: string | null;
  last_name: string | null;
  school_id: number;
  school_name: string;
  school_type: string;
  accuracy_percentage: number;
}

interface SubjectGroup {
  subjectId: number;
  subjectName: string;
  assessments: Assessment[];
}

interface School {
  id: number;
  name: string;
}

interface Grade {
  id: number;
  display_name: string;
}

interface Subject {
  id: number;
  name: string;
}

const SubjectWiseAssignmentReport: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [reportData, setReportData] = useState<SubjectGroup[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  
  // Filters
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [selectedGrade, setSelectedGrade] = useState<string>('');
  const [selectedSchool, setSelectedSchool] = useState<string>('');

  useEffect(() => {
    loadFilterOptions();
  }, []);

  useEffect(() => {
    loadReportData();
  }, [selectedSubject, selectedGrade, selectedSchool]);

  const loadFilterOptions = async () => {
    try {
      const [schoolsData, gradesData, subjectsData] = await Promise.all([
        schoolsAPI.getAll(1, 1000),
        gradesAPI.getActive(),
        subjectsAPI.getAll()
      ]);
      
      setSchools(schoolsData.schools || []);
      setGrades(gradesData);
      setSubjects(subjectsData);
    } catch (error) {
      console.error('Failed to load filter options:', error);
    }
  };

  const loadReportData = async () => {
    setLoading(true);
    try {
      const filters: any = {};
      if (selectedSubject) filters.subjectId = parseInt(selectedSubject);
      if (selectedGrade) filters.gradeId = parseInt(selectedGrade);
      if (selectedSchool) filters.schoolId = parseInt(selectedSchool);

      console.log('Loading report with filters:', filters);
      const result = await adminAPI.getSubjectWiseAssignmentReport(filters);
      console.log('Report data received:', result);
      setReportData(result.data || []);
    } catch (error: any) {
      console.error('Failed to load report data:', error);
      console.error('Error details:', {
        message: error.message,
        response: error.response?.data,
        status: error.response?.status
      });
      setReportData([]);
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    // Create CSV content
    const headers = ['Subject', 'Student', 'School', 'Grade', 'Period', 'Year', 'Mode', 'Questions', 'Correct', 'Accuracy %', 'Growth Metric Score', 'Duration (min)', 'Date Taken'];
    const rows = reportData.flatMap(subject =>
      subject.assessments.map(assessment => [
        subject.subjectName,
        `${assessment.first_name || ''} ${assessment.last_name || ''}`.trim() || assessment.username,
        assessment.school_name || 'N/A',
        assessment.grade_name,
        assessment.assessment_period,
        assessment.year,
        assessment.assessment_mode,
        assessment.total_questions,
        assessment.correct_answers,
        `${assessment.accuracy_percentage}%`,
        assessment.rit_score,
        assessment.duration_minutes,
        new Date(assessment.date_taken).toLocaleDateString()
      ])
    );

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    // Download CSV
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subject-wise-assessment-report-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const getTotalStats = () => {
    const totalAssessments = reportData.reduce((sum, subject) => sum + subject.assessments.length, 0);
    const totalStudents = new Set(reportData.flatMap(subject => 
      subject.assessments.map(a => a.student_id)
    )).size;
    const totalCorrect = reportData.reduce((sum, subject) => 
      sum + subject.assessments.reduce((s, a) => s + a.correct_answers, 0), 0
    );
    const totalQuestions = reportData.reduce((sum, subject) => 
      sum + subject.assessments.reduce((s, a) => s + a.total_questions, 0), 0
    );
    const averageAccuracy = totalQuestions > 0 ? (totalCorrect / totalQuestions) * 100 : 0;

    return { totalAssessments, totalStudents, averageAccuracy };
  };

  const stats = getTotalStats();

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="rounded-full h-8 w-8 border-4 border-gray-200 border-t-gray-400 animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border-2 border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <FileText className="h-6 w-6 text-blue-600" />
            <div>
              <h2 className="text-2xl font-bold text-gray-900">Subject-wise Assessment Report</h2>
              <p className="text-sm text-gray-600">View student assessments by subject, grade, and school</p>
            </div>
          </div>
          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
          <div className="bg-blue-50 rounded-lg p-4">
            <div className="flex items-center gap-3">
              <FileText className="h-8 w-8 text-blue-600" />
              <div>
                <p className="text-sm text-gray-600">Total Assessments</p>
                <p className="text-2xl font-bold text-gray-900">{stats.totalAssessments}</p>
              </div>
            </div>
          </div>
          <div className="bg-green-50 rounded-lg p-4">
            <div className="flex items-center gap-3">
              <Users className="h-8 w-8 text-green-600" />
              <div>
                <p className="text-sm text-gray-600">Unique Students</p>
                <p className="text-2xl font-bold text-gray-900">{stats.totalStudents}</p>
              </div>
            </div>
          </div>
          <div className="bg-purple-50 rounded-lg p-4">
            <div className="flex items-center gap-3">
              <Award className="h-8 w-8 text-purple-600" />
              <div>
                <p className="text-sm text-gray-600">Average Accuracy</p>
                <p className="text-2xl font-bold text-gray-900">{stats.averageAccuracy.toFixed(1)}%</p>
              </div>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <Filter className="h-4 w-4 inline mr-1" />
              Filter by Subject
            </label>
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Subjects</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <Filter className="h-4 w-4 inline mr-1" />
              Filter by Grade
            </label>
            <select
              value={selectedGrade}
              onChange={(e) => setSelectedGrade(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Grades</option>
              {grades.map((grade) => (
                <option key={grade.id} value={grade.id}>
                  {grade.display_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <Filter className="h-4 w-4 inline mr-1" />
              Filter by School
            </label>
            <select
              value={selectedSchool}
              onChange={(e) => setSelectedSchool(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Schools</option>
              {schools.map((school) => (
                <option key={school.id} value={school.id}>
                  {school.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Report Data */}
      {reportData.length === 0 ? (
        <div className="bg-white rounded-xl border-2 border-gray-200 p-12 text-center">
          <FileText className="h-16 w-16 text-gray-300 mx-auto mb-4" />
          <p className="text-gray-500 text-lg">No assessments found matching the selected filters</p>
        </div>
      ) : (
        reportData.map((subjectGroup) => (
          <div key={subjectGroup.subjectId} className="bg-white rounded-xl border-2 border-gray-200 p-6">
            <h3 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-600" />
              {subjectGroup.subjectName}
              <span className="text-sm font-normal text-gray-500">
                ({subjectGroup.assessments.length} assessment{subjectGroup.assessments.length !== 1 ? 's' : ''})
              </span>
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b-2 border-gray-200">
                    <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Student</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">School</th>
                    <th className="text-left py-3 px-4 text-sm font-semibold text-gray-700">Grade</th>
                    <th className="text-center py-3 px-4 text-sm font-semibold text-gray-700">Period</th>
                    <th className="text-center py-3 px-4 text-sm font-semibold text-gray-700">Mode</th>
                    <th className="text-center py-3 px-4 text-sm font-semibold text-gray-700">Score</th>
                    <th className="text-center py-3 px-4 text-sm font-semibold text-gray-700">Accuracy</th>
                    <th className="text-center py-3 px-4 text-sm font-semibold text-gray-700">Growth Metric Score</th>
                    <th className="text-center py-3 px-4 text-sm font-semibold text-gray-700">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {subjectGroup.assessments.map((assessment) => {
                    const studentName = `${assessment.first_name || ''} ${assessment.last_name || ''}`.trim() || assessment.username;
                    const accuracy = assessment.accuracy_percentage || 0;

                    return (
                      <tr key={assessment.assessment_id} className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-gray-900">{studentName}</div>
                          <div className="text-xs text-gray-500">{assessment.username}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-sm text-gray-700">{assessment.school_name || 'N/A'}</div>
                          {assessment.school_type && (
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                              assessment.school_type === 'International' ? 'bg-green-100 text-green-800' :
                              assessment.school_type === 'National' ? 'bg-pink-100 text-pink-800' :
                              'bg-blue-100 text-blue-800'
                            }`}>
                              {assessment.school_type}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                            {assessment.grade_name}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="text-sm text-gray-700">{assessment.assessment_period} {assessment.year}</span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                            assessment.assessment_mode === 'Adaptive' 
                              ? 'bg-purple-100 text-purple-800' 
                              : 'bg-green-100 text-green-800'
                          }`}>
                            {assessment.assessment_mode}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="font-semibold text-gray-900">
                            {assessment.correct_answers}/{assessment.total_questions}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 bg-gray-200 rounded-full h-2 min-w-[60px]">
                              <div
                                className={`h-2 rounded-full transition-all ${
                                  accuracy >= 80 ? 'bg-green-500' :
                                  accuracy >= 60 ? 'bg-yellow-500' :
                                  accuracy >= 40 ? 'bg-orange-500' : 'bg-red-500'
                                }`}
                                style={{ width: `${accuracy}%` }}
                              />
                            </div>
                            <span className="text-sm font-medium text-gray-700 min-w-[3rem] text-right">
                              {accuracy.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <TrendingUp className="h-4 w-4 text-blue-600" />
                            <span className="font-semibold text-gray-900">{assessment.rit_score}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center text-sm text-gray-600">
                          {new Date(assessment.date_taken).toLocaleDateString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </div>
  );
};

export default SubjectWiseAssignmentReport;
