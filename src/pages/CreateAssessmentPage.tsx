import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Grade, Subject, School, Question } from '../types';
import { gradesAPI, subjectsAPI, schoolsAPI, adminAPI, assignmentsAPI, studentsAPI } from '../services/api';
import Navigation from '../components/Navigation';
import AdminSidebar from '../components/AdminSidebar';
import { ArrowLeft, Clock, Hash, Save, Zap, List, Info, FileQuestion, Users, ChevronRight, CheckCircle, FileDown, Filter, CheckCircle2, Type, FileText, ArrowLeftRight, Droplets } from 'lucide-react';
import { exportAssessmentToPDF } from '../utils/pdfExport';

type AssessmentMode = 'Standard' | 'Adaptive';

type Step = 'general' | 'questions' | 'assign';

interface GeneralFormData {
  title: string;
  description: string;
  subjectId: number;
  gradeId: number;
  /** Optional time limit. If not set, will be auto-computed from question times + buffer */
  timeLimitMinutes: number | null;
  questionCount: number;
  difficultyLevel: number;
  questionSequence: 'fixed' | 'random';
  optionSequence: 'fixed' | 'random';
  assessmentPeriod?: 'BOY' | 'EOY'; // Only for Standard mode
  year?: number; // Only for Standard mode
  /** Optional buffer (0–20%) added to computed duration for pacing (e.g. grade-based) */
  bufferPercent: number;
}

interface AssignFormData {
  selectedSchools: number[];
  selectedGrades: number[];
  selectedStudents: number[];
  startDate: string;
  endDate: string;
}

const CreateAssessmentPage: React.FC = () => {
  const navigate = useNavigate();
  const [mode, setMode] = useState<AssessmentMode | null>(null);
  const [currentStep, setCurrentStep] = useState<Step>('general');
  const [grades, setGrades] = useState<Grade[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Form data
  const [generalData, setGeneralData] = useState<GeneralFormData>({
    title: '',
    description: '',
    subjectId: 0,
    gradeId: 0,
    timeLimitMinutes: null, // Optional - will be auto-computed from questions + buffer
    questionCount: 10,
    difficultyLevel: 225,
    questionSequence: 'fixed',
    optionSequence: 'fixed',
    assessmentPeriod: undefined,
    year: new Date().getFullYear(),
    bufferPercent: 10
  });
  
  const [selectedQuestions, setSelectedQuestions] = useState<number[]>([]);
  const [availableQuestions, setAvailableQuestions] = useState<Question[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  
  // Filter states - using arrays for multi-select
  const [filterQuestionType, setFilterQuestionType] = useState<string[]>([]); // Array of selected question types
  const [filterDokLevel, setFilterDokLevel] = useState<number | 'all'>('all'); // 'all', 1, 2, 3, 4
  const [filterDifficulty, setFilterDifficulty] = useState<string | 'all'>('all'); // 'all' or difficulty range like '100-150'
  
  const [assignData, setAssignData] = useState<AssignFormData>({
    selectedSchools: [],
    selectedGrades: [],
    selectedStudents: [],
    startDate: '',
    endDate: ''
  });
  
  const [students, setStudents] = useState<any[]>([]);
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [filteredStudents, setFilteredStudents] = useState<any[]>([]);
  
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (mode === 'Standard' && currentStep === 'questions' && generalData.subjectId && generalData.gradeId) {
      loadQuestions();
    }
  }, [mode, currentStep, generalData.subjectId, generalData.gradeId]);

  // Filter students based on search query and selected schools/grades
  useEffect(() => {
    let filtered = students;

    // Filter by selected schools
    if (assignData.selectedSchools.length > 0) {
      filtered = filtered.filter(s => assignData.selectedSchools.includes(s.school_id || s.schoolId));
    }

    // Filter by selected grades
    if (assignData.selectedGrades.length > 0) {
      filtered = filtered.filter(s => assignData.selectedGrades.includes(s.grade_id || s.gradeId));
    }

    // Apply search query
    if (studentSearchQuery.trim()) {
      const query = studentSearchQuery.toLowerCase();
      filtered = filtered.filter(s => 
        s.username.toLowerCase().includes(query) ||
        (s.first_name && s.first_name.toLowerCase().includes(query)) ||
        (s.last_name && s.last_name.toLowerCase().includes(query)) ||
        (s.school_name && s.school_name.toLowerCase().includes(query))
      );
    }

    setFilteredStudents(filtered);
  }, [studentSearchQuery, assignData.selectedSchools, assignData.selectedGrades, students]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [gradesData, subjectsData, schoolsResponse, studentsData] = await Promise.all([
        gradesAPI.getActive(),
        subjectsAPI.getAll(),
        schoolsAPI.getAll(1, 1000), // Get all schools with large limit
        studentsAPI.getAll(1, 10000) // Get all students with large limit
      ]);
      setGrades(gradesData);
      setSubjects(subjectsData);
      // Handle paginated response structure
      const schoolsData = Array.isArray(schoolsResponse) ? schoolsResponse : (schoolsResponse.schools || []);
      setSchools(schoolsData);
      
      // Handle students data
      const studentsList = studentsData.students || [];
      setStudents(studentsList);
      setFilteredStudents(studentsList);
    } catch (error) {
      console.error('Error loading data:', error);
      alert('Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const loadQuestions = async () => {
    if (!generalData.subjectId || !generalData.gradeId) return;
    
    try {
      setQuestionsLoading(true);
      const response = await adminAPI.getQuestions(generalData.subjectId, 1, 100, generalData.gradeId);
      setAvailableQuestions(response.questions || []);
    } catch (error) {
      console.error('Error loading questions:', error);
      setAvailableQuestions([]);
    } finally {
      setQuestionsLoading(false);
    }
  };

  const handleModeSelect = (selectedMode: AssessmentMode) => {
    setMode(selectedMode);
    setCurrentStep('general');
  };

  const handleGeneralChange = (field: keyof GeneralFormData, value: any) => {
    setGeneralData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const handleAssignChange = (field: keyof AssignFormData, value: any) => {
    setAssignData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const validateGeneral = (): boolean => {
    const newErrors: Record<string, string> = {};
    
    if (!generalData.title.trim()) {
      newErrors.title = 'Title is required';
    }
    if (!generalData.subjectId) {
      newErrors.subjectId = 'Subject is required';
    }
    if (!generalData.gradeId) {
      newErrors.gradeId = 'Grade is required';
    }
    // Time limit is optional - if provided, validate it
    if (generalData.timeLimitMinutes !== null && generalData.timeLimitMinutes !== undefined) {
      if (generalData.timeLimitMinutes < 1) {
        newErrors.timeLimitMinutes = 'Time limit must be at least 1 minute if provided';
      }
    }
    if (!generalData.questionCount || generalData.questionCount < 1) {
      newErrors.questionCount = 'Question count must be at least 1';
    }
    // Validate Difficulty Level (Growth Metric Score) - only required for Adaptive mode
    if (mode === 'Adaptive') {
      if (generalData.difficultyLevel < 100 || generalData.difficultyLevel > 350) {
        newErrors.difficultyLevel = 'Difficulty level must be between 100 and 350';
      }
    }
    
    // Validate Standard mode specific fields
    if (mode === 'Standard') {
      if (!generalData.assessmentPeriod) {
        newErrors.assessmentPeriod = 'Assessment period is required for Standard assignments';
      }
      if (!generalData.year || generalData.year < 2000 || generalData.year > 2100) {
        newErrors.year = 'Valid year is required (2000-2100)';
      }
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateQuestions = (): boolean => {
    if (mode === 'Standard') {
      if (selectedQuestions.length === 0) {
        setErrors(prev => ({ ...prev, questions: 'Please select at least one question' }));
        return false;
      }
      if (selectedQuestions.length !== generalData.questionCount) {
        setErrors(prev => ({ 
          ...prev, 
          questions: `Please select exactly ${generalData.questionCount} question(s)` 
        }));
        return false;
      }
    }
    return true;
  };

  const validateAssign = (): boolean => {
    // Assignment is now optional - user can choose not to assign
    // Only validate if they've started filling in assignment data
    const hasStartedAssignment = 
      assignData.selectedSchools.length > 0 || 
      assignData.selectedGrades.length > 0 ||
      assignData.selectedStudents.length > 0 ||
      assignData.startDate || 
      assignData.endDate;

    if (!hasStartedAssignment) {
      // No assignment data - this is valid (optional assignment)
      return true;
    }

    let isValid = true;
    const newErrors: Record<string, string> = {};

    if (assignData.selectedSchools.length === 0 && 
        assignData.selectedGrades.length === 0 && 
        assignData.selectedStudents.length === 0) {
      // If they started filling but didn't complete, show error
      if (assignData.startDate || assignData.endDate) {
        newErrors.schools = 'Please select at least one school, grade, or specific students';
        isValid = false;
      }
    }

    if (assignData.startDate && assignData.endDate) {
      const startDateTime = new Date(`${assignData.startDate}T00:00:00`);
      const endDateTime = new Date(`${assignData.endDate}T23:59:59`);
      if (endDateTime <= startDateTime) {
        newErrors.endDate = 'End date must be after start date';
        isValid = false;
      }
    }

    setErrors(newErrors);
    return isValid;
  };

  const getSteps = (): Step[] => {
    if (mode === 'Standard') {
      return ['general', 'questions', 'assign'];
    }
    return ['general', 'assign'];
  };

  const handleNext = () => {
    const steps = getSteps();
    const currentIndex = steps.indexOf(currentStep);
    
    if (currentStep === 'general') {
      // Pass mode to validation
      if (!validateGeneral()) {
        return;
      }
    }
    if (currentStep === 'questions' && !validateQuestions()) {
      return;
    }
    
    if (currentIndex < steps.length - 1) {
      setCurrentStep(steps[currentIndex + 1]);
    }
  };

  const handlePrevious = () => {
    const steps = getSteps();
    const currentIndex = steps.indexOf(currentStep);
    if (currentIndex > 0) {
      setCurrentStep(steps[currentIndex - 1]);
    }
  };

  const handleExportPDF = async () => {
    if (mode !== 'Standard' || selectedQuestions.length === 0) {
      alert('Please select questions first (Standard mode only)');
      return;
    }

    try {
      // Get full question data for selected questions
      const selectedQuestionsData = availableQuestions.filter(q => selectedQuestions.includes(q.id));
      
      // Get subject and grade names
      const subject = subjects.find(s => s.id === generalData.subjectId);
      const grade = grades.find(g => g.id === generalData.gradeId);

      // Compute final duration for PDF metadata
      const computedSec = selectedQuestionsData.reduce((sum, q) => sum + (q.expectedTimeSec ?? 30), 0);
      const bufferSec = Math.round(computedSec * ((generalData.bufferPercent ?? 0) / 100));
      const finalDurationSec = computedSec + bufferSec;
      const finalTimeLimitMinutes = generalData.timeLimitMinutes ?? Math.ceil(finalDurationSec / 60);
      
      const metadata = {
        title: generalData.title || 'Untitled Assessment',
        subject: subject?.name || 'Unknown Subject',
        grade: grade?.display_name || 'Unknown Grade',
        timeLimitMinutes: finalTimeLimitMinutes,
        difficultyLevel: generalData.difficultyLevel,
        questionCount: selectedQuestionsData.length
      };

      await exportAssessmentToPDF(selectedQuestionsData, metadata);
    } catch (error) {
      console.error('Error exporting PDF:', error);
      alert('Failed to export PDF. Please try again.');
    }
  };

  const handleSubmit = async () => {
    if (!validateAssign()) {
      setCurrentStep('assign');
      return;
    }

    setSubmitting(true);
    try {
      // Check if assignment data is provided (optional)
      const hasAssignmentData = 
        assignData.selectedSchools.length > 0 || 
        assignData.selectedGrades.length > 0 ||
        assignData.selectedStudents.length > 0 ||
        assignData.startDate || 
        assignData.endDate;

      // Auto-compute timeLimitMinutes if not set (Standard mode with questions)
      let finalTimeLimitMinutes = generalData.timeLimitMinutes;
      if (mode === 'Standard' && (!finalTimeLimitMinutes || finalTimeLimitMinutes === null) && selectedQuestions.length > 0) {
        // Compute: sum of question times + buffer
        const computedSec = selectedQuestions.reduce((sum, qId) => {
          const q = availableQuestions.find(qq => qq.id === qId);
          return sum + (Number((q as Question & { expectedTimeSec?: number }).expectedTimeSec) || 30);
        }, 0);
        const bufferPercent = generalData.bufferPercent ?? 0;
        const finalDurationSec = computedSec + Math.round(computedSec * (bufferPercent / 100));
        finalTimeLimitMinutes = Math.ceil(finalDurationSec / 60); // Round up to nearest minute
      }

      const assignmentData = {
        mode,
        general: {
          ...generalData,
          timeLimitMinutes: finalTimeLimitMinutes ?? (mode === 'Adaptive' ? 30 : null) // Adaptive still needs a default
        },
        questions: mode === 'Standard' ? selectedQuestions : [],
        assign: hasAssignmentData ? {
          ...assignData,
          startTime: assignData.startDate ? '00:00' : '',
          endTime: assignData.endDate ? '23:59' : ''
        } : {
          selectedSchools: [],
          selectedGrades: [],
          selectedStudents: [],
          startDate: '',
          endDate: '',
          startTime: '',
          endTime: ''
        }
      };

      await assignmentsAPI.create(assignmentData);
      
      alert('Assessment created successfully!');
      navigate('/admin', { state: { activeTab: 'configs' } });
    } catch (error: any) {
      console.error('Error creating assessment:', error);
      const errorMessage = error.response?.data?.error || 'Failed to create assessment';
      alert(errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  const toggleQuestionSelection = (questionId: number) => {
    setSelectedQuestions(prev => {
      if (prev.includes(questionId)) {
        return prev.filter(id => id !== questionId);
      } else {
        if (prev.length >= generalData.questionCount) {
          alert(`You can only select ${generalData.questionCount} question(s)`);
          return prev;
        }
        return [...prev, questionId];
      }
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        {/* Fixed Navigation */}
        <div className="fixed top-0 left-0 right-0 z-50">
          <Navigation />
        </div>
        
        <div className="flex pt-16">
          {/* Fixed Sidebar */}
          <AdminSidebar />

          {/* Main Content Area */}
          <main className="flex-1 ml-64 min-h-[calc(100vh-4rem)] bg-gray-50">
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  const steps = getSteps();
  const stepLabels = {
    general: 'General',
    questions: 'Questions',
    assign: 'Assign to'
  };

  const stepIcons = {
    general: Info,
    questions: FileQuestion,
    assign: Users
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Fixed Navigation */}
      <div className="fixed top-0 left-0 right-0 z-50">
        <Navigation />
      </div>
      
      <div className="flex pt-16">
        {/* Fixed Sidebar */}
        <AdminSidebar />

        {/* Main Content Area */}
        <main className="flex-1 ml-64 min-h-[calc(100vh-4rem)] bg-gray-50">
          <div className="w-full px-6 py-8">
            <button
              onClick={() => navigate('/admin', { state: { activeTab: 'configs' } })}
              className="flex items-center space-x-2 text-gray-600 hover:text-gray-900 mb-6"
            >
              <ArrowLeft className="h-5 w-5" />
              <span>Back to Assessments</span>
            </button>

        {/* Mode Selection Section */}
        {!mode && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 mb-6">
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Create New Assessment</h1>
            <p className="text-gray-600 mb-8">Select the assessment mode to continue</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Adaptive Mode Card */}
              <button
                onClick={() => handleModeSelect('Adaptive')}
                className="p-6 border-2 border-gray-200 rounded-xl hover:border-blue-500 hover:shadow-lg transition-all text-left group"
              >
                <div className="flex items-center space-x-4 mb-4">
                  <div className="p-3 bg-blue-100 rounded-lg group-hover:bg-blue-200 transition-colors">
                    <Zap className="h-8 w-8 text-blue-600" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-gray-900">Adaptive Mode</h3>
                    <p className="text-sm text-gray-500">Dynamic question selection</p>
                  </div>
                </div>
                <p className="text-gray-600 text-sm">
                  Questions are selected dynamically based on student responses. 
                  The difficulty adjusts automatically to match the student's performance level.
                </p>
                <div className="mt-4 flex items-center text-blue-600 font-medium">
                  <span>Select Adaptive Mode</span>
                  <ArrowLeft className="h-4 w-4 ml-2 rotate-180" />
                </div>
              </button>

              {/* Standard Mode Card */}
              <button
                onClick={() => handleModeSelect('Standard')}
                className="p-6 border-2 border-gray-200 rounded-xl hover:border-green-500 hover:shadow-lg transition-all text-left group"
              >
                <div className="flex items-center space-x-4 mb-4">
                  <div className="p-3 bg-green-100 rounded-lg group-hover:bg-green-200 transition-colors">
                    <List className="h-8 w-8 text-green-600" />
                  </div>
                  <div>
                    <h3 className="text-xl font-bold text-gray-900">Standard Mode</h3>
                    <p className="text-sm text-gray-500">Pre-selected questions</p>
                  </div>
                </div>
                <p className="text-gray-600 text-sm">
                  Questions are pre-selected from the question bank. 
                  All students receive the same set of questions in a fixed order.
                </p>
                <div className="mt-4 flex items-center text-green-600 font-medium">
                  <span>Select Standard Mode</span>
                  <ArrowLeft className="h-4 w-4 ml-2 rotate-180" />
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Multi-Step Workflow */}
        {mode && (
          <>
            {/* Step Navigation */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 mb-6">
              <div className="flex items-center justify-between">
                {steps.map((step, index) => {
                  const Icon = stepIcons[step];
                  const isActive = currentStep === step;
                  const isCompleted = steps.indexOf(currentStep) > index;
                  
                  return (
                    <React.Fragment key={step}>
                      <button
                        onClick={() => setCurrentStep(step)}
                        className="flex items-center flex-1 cursor-pointer hover:opacity-80 transition-opacity"
                        type="button"
                      >
                        <div className={`flex items-center space-x-3 ${
                          isActive ? 'text-green-600' : isCompleted ? 'text-gray-600' : 'text-gray-400'
                        }`}>
                          <div className={`p-2 rounded-lg transition-colors ${
                            isActive ? 'bg-green-100' : isCompleted ? 'bg-gray-100' : 'bg-gray-50'
                          }`}>
                            {isCompleted ? (
                              <CheckCircle className="h-5 w-5" />
                            ) : (
                              <Icon className="h-5 w-5" />
                            )}
                          </div>
                          <div>
                            <div className={`font-medium ${isActive ? 'text-green-700' : ''}`}>
                              {stepLabels[step]}
                            </div>
                          </div>
                        </div>
                      </button>
                      {index < steps.length - 1 && (
                        <ChevronRight className="h-5 w-5 text-gray-400 mx-2 flex-shrink-0" />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {/* Step Content */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8">
              {/* General Step */}
              {currentStep === 'general' && (
                <div className="space-y-6">
                  <div className="mb-6">
                    <h2 className="text-2xl font-bold text-gray-900">General Settings</h2>
                    <p className="text-gray-600 mt-1">Configure basic assessment settings</p>
                  </div>

                  {/* Title */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Assessment Title *
                    </label>
                    <input
                      type="text"
                      value={generalData.title}
                      onChange={(e) => handleGeneralChange('title', e.target.value)}
                      className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                        errors.title ? 'border-red-300' : 'border-gray-300'
                      }`}
                      placeholder="Enter assessment title"
                    />
                    {errors.title && (
                      <p className="mt-1 text-sm text-red-600">{errors.title}</p>
                    )}
                  </div>

                  {/* Description */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Description
                    </label>
                    <textarea
                      value={generalData.description}
                      onChange={(e) => handleGeneralChange('description', e.target.value)}
                      rows={3}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="Enter assessment description (optional)"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Subject */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Subject *
                      </label>
                      <select
                        value={generalData.subjectId || ''}
                        onChange={(e) => handleGeneralChange('subjectId', Number(e.target.value))}
                        className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                          errors.subjectId ? 'border-red-300' : 'border-gray-300'
                        }`}
                      >
                        <option value="">Select a subject</option>
                        {subjects.map((subject) => (
                          <option key={subject.id} value={subject.id}>
                            {subject.name}
                          </option>
                        ))}
                      </select>
                      {errors.subjectId && (
                        <p className="mt-1 text-sm text-red-600">{errors.subjectId}</p>
                      )}
                    </div>

                    {/* Grade */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Grade/Class *
                      </label>
                      <select
                        value={generalData.gradeId || ''}
                        onChange={(e) => handleGeneralChange('gradeId', Number(e.target.value))}
                        className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                          errors.gradeId ? 'border-red-300' : 'border-gray-300'
                        }`}
                      >
                        <option value="">Select a grade</option>
                        {grades.map((grade) => (
                          <option key={grade.id} value={grade.id}>
                            {grade.display_name}
                          </option>
                        ))}
                      </select>
                      {errors.gradeId && (
                        <p className="mt-1 text-sm text-red-600">{errors.gradeId}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Time Limit - Optional (will be auto-computed from questions + buffer) */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        <div className="flex items-center space-x-2">
                          <Clock className="h-4 w-4" />
                          <span>Time Limit (minutes) <span className="text-gray-500 font-normal">(Optional)</span></span>
                        </div>
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="180"
                        value={generalData.timeLimitMinutes ?? ''}
                        onChange={(e) => handleGeneralChange('timeLimitMinutes', e.target.value === '' ? null : Number(e.target.value))}
                        placeholder="Auto-computed from questions"
                        className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                          errors.timeLimitMinutes ? 'border-red-300' : 'border-gray-300'
                        }`}
                      />
                      {errors.timeLimitMinutes && (
                        <p className="mt-1 text-sm text-red-600">{errors.timeLimitMinutes}</p>
                      )}
                      <p className="mt-1 text-xs text-gray-500">
                        Leave empty to auto-compute from question times + buffer. Set manually to use as target.
                      </p>
                    </div>

                    {/* Question Count */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        <div className="flex items-center space-x-2">
                          <Hash className="h-4 w-4" />
                          <span>Number of Questions *</span>
                        </div>
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={generalData.questionCount}
                        onChange={(e) => handleGeneralChange('questionCount', Number(e.target.value))}
                        className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                          errors.questionCount ? 'border-red-300' : 'border-gray-300'
                        }`}
                      />
                      {errors.questionCount && (
                        <p className="mt-1 text-sm text-red-600">{errors.questionCount}</p>
                      )}
                    </div>
                  </div>

                  {/* Duration buffer (Standard mode) - optional grade-based buffer for computed duration */}
                  {mode === 'Standard' && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Duration buffer (%)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="20"
                        step="5"
                        value={generalData.bufferPercent}
                        onChange={(e) => handleGeneralChange('bufferPercent', Math.min(20, Math.max(0, Number(e.target.value) || 0)))}
                        className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      />
                      <p className="mt-1 text-xs text-gray-500">
                        Optional 0–20% added to sum of question times (e.g. 10% for pacing). Shown when selecting questions.
                      </p>
                    </div>
                  )}

                  {/* Difficulty Level (Growth Metric Score) - Only for Adaptive Mode */}
                  {mode === 'Adaptive' && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Difficulty Level (Growth Metric Score) *
                      </label>
                      <input
                        type="number"
                        min="100"
                        max="350"
                        value={generalData.difficultyLevel}
                        onChange={(e) => handleGeneralChange('difficultyLevel', Number(e.target.value))}
                        className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                          errors.difficultyLevel ? 'border-red-300' : 'border-gray-300'
                        }`}
                      />
                      {errors.difficultyLevel && (
                        <p className="mt-1 text-sm text-red-600">{errors.difficultyLevel}</p>
                      )}
                      <p className="mt-1 text-xs text-gray-500">
                        Recommended range: 100-350. This is the starting difficulty for adaptive assessments.
                      </p>
                    </div>
                  )}

                  {/* Assessment Period and Year (Standard Mode Only) */}
                  {mode === 'Standard' && (
                    <div className="space-y-4 border-t pt-6">
                      <h3 className="text-lg font-semibold text-gray-900">Assessment Period</h3>
                      
                      {/* Assessment Period */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Assessment Period *
                        </label>
                        <div className="flex space-x-4">
                          <label className="flex items-center">
                            <input
                              type="radio"
                              value="BOY"
                              checked={generalData.assessmentPeriod === 'BOY'}
                              onChange={(e) => handleGeneralChange('assessmentPeriod', e.target.value)}
                              className="mr-2"
                            />
                            <span>Beginning of Year (BOY)</span>
                          </label>
                          <label className="flex items-center">
                            <input
                              type="radio"
                              value="EOY"
                              checked={generalData.assessmentPeriod === 'EOY'}
                              onChange={(e) => handleGeneralChange('assessmentPeriod', e.target.value)}
                              className="mr-2"
                            />
                            <span>End of Year (EOY)</span>
                          </label>
                        </div>
                        {errors.assessmentPeriod && (
                          <p className="mt-1 text-sm text-red-600">{errors.assessmentPeriod}</p>
                        )}
                      </div>

                      {/* Year */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Year *
                        </label>
                        <input
                          type="number"
                          min="2000"
                          max="2100"
                          value={generalData.year || ''}
                          onChange={(e) => handleGeneralChange('year', Number(e.target.value))}
                          className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                            errors.year ? 'border-red-300' : 'border-gray-300'
                          }`}
                          placeholder={new Date().getFullYear().toString()}
                        />
                        {errors.year && (
                          <p className="mt-1 text-sm text-red-600">{errors.year}</p>
                        )}
                        <p className="mt-1 text-xs text-gray-500">
                          Academic year for this assessment
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Behavior Settings (Standard Mode Only) */}
                  {mode === 'Standard' && (
                    <div className="space-y-4 border-t pt-6">
                      <h3 className="text-lg font-semibold text-gray-900">Question Behavior</h3>
                      
                      {/* Question Sequence */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Question Sequence
                        </label>
                        <div className="flex space-x-4">
                          <label className="flex items-center">
                            <input
                              type="radio"
                              value="fixed"
                              checked={generalData.questionSequence === 'fixed'}
                              onChange={(e) => handleGeneralChange('questionSequence', e.target.value)}
                              className="mr-2"
                            />
                            <span>Fixed Sequence</span>
                          </label>
                          <label className="flex items-center">
                            <input
                              type="radio"
                              value="random"
                              checked={generalData.questionSequence === 'random'}
                              onChange={(e) => handleGeneralChange('questionSequence', e.target.value)}
                              className="mr-2"
                            />
                            <span>Random Sequence</span>
                          </label>
                        </div>
                      </div>

                      {/* Option Sequence */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Option Sequence (A, B, C, D)
                        </label>
                        <div className="flex space-x-4">
                          <label className="flex items-center">
                            <input
                              type="radio"
                              value="fixed"
                              checked={generalData.optionSequence === 'fixed'}
                              onChange={(e) => handleGeneralChange('optionSequence', e.target.value)}
                              className="mr-2"
                            />
                            <span>Fixed Order</span>
                          </label>
                          <label className="flex items-center">
                            <input
                              type="radio"
                              value="random"
                              checked={generalData.optionSequence === 'random'}
                              onChange={(e) => handleGeneralChange('optionSequence', e.target.value)}
                              className="mr-2"
                            />
                            <span>Random Order</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Navigation Buttons */}
                  <div className="flex items-center justify-end space-x-3 pt-6 border-t">
                    <button
                      type="button"
                      onClick={() => navigate('/admin', { state: { activeTab: 'configs' } })}
                      className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 flex items-center space-x-2"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Questions Step (Standard Mode Only) */}
              {currentStep === 'questions' && mode === 'Standard' && (
                <div className="space-y-6">
                  <div className="mb-6">
                    <h2 className="text-2xl font-bold text-gray-900">Manage Questions</h2>
                    <p className="text-gray-600 mt-1">
                      Select {generalData.questionCount} question(s) from the question bank
                    </p>
                  </div>

                  {errors.questions && (
                    <div className="bg-red-50 border border-red-200 rounded-md p-4">
                      <p className="text-sm text-red-600">{errors.questions}</p>
                    </div>
                  )}

                  {questionsLoading ? (
                    <div className="flex justify-center py-12">
                      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <p className="text-sm text-gray-600">
                          Selected: {selectedQuestions.length} / {generalData.questionCount}
                        </p>
                        <button
                          type="button"
                          onClick={loadQuestions}
                          className="text-sm text-blue-600 hover:text-blue-700"
                        >
                          Refresh Questions
                        </button>
                      </div>

                      {/* Live duration meter (from per-question expected time) */}
                      {selectedQuestions.length > 0 && (() => {
                        // Compute sum of expected times for selected questions
                        const computedSec = selectedQuestions.reduce((sum, qId) => {
                          const q = availableQuestions.find(qq => qq.id === qId);
                          return sum + (Number((q as Question & { expectedTimeSec?: number }).expectedTimeSec) || 30);
                        }, 0);
                        
                        // Calculate buffer amount
                        const bufferPercent = generalData.bufferPercent ?? 0;
                        const bufferSec = Math.round(computedSec * (bufferPercent / 100));
                        
                        // Final duration = computed + buffer
                        const finalDurationSec = computedSec + bufferSec;
                        
                        // Target (if set manually)
                        const targetSec = generalData.timeLimitMinutes ? generalData.timeLimitMinutes * 60 : null;
                        const overBySec = targetSec ? finalDurationSec - targetSec : 0;
                        const underBySec = targetSec ? targetSec - finalDurationSec : 0;
                        
                        const formatMin = (sec: number) => {
                          const mins = sec / 60;
                          if (mins < 1) return `${sec}s`;
                          return mins % 1 === 0 ? `${Math.round(mins)} min` : `${mins.toFixed(1)} min`;
                        };
                        
                        return (
                          <div className="rounded-lg border-2 border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 p-5 space-y-3 shadow-sm">
                            <div className="flex items-center space-x-2 text-base font-semibold text-gray-800">
                              <Clock className="h-5 w-5 text-blue-600" />
                              <span>Assessment Duration</span>
                            </div>
                            
                            {/* Final Duration - Prominent Display */}
                            <div className="bg-white rounded-lg p-4 border border-blue-200">
                              <div className="text-xs text-gray-500 mb-1">Final Duration</div>
                              <div className="text-2xl font-bold text-blue-700">
                                {formatMin(finalDurationSec)}
                              </div>
                              <div className="text-xs text-gray-600 mt-1">
                                = {formatMin(computedSec)} (questions) + {formatMin(bufferSec)} ({bufferPercent}% buffer)
                              </div>
                            </div>
                            
                            {/* Breakdown */}
                            <div className="grid grid-cols-2 gap-3 text-sm">
                              <div className="bg-white/60 rounded px-3 py-2">
                                <div className="text-xs text-gray-500">Sum of Question Times</div>
                                <div className="font-medium text-gray-700">{formatMin(computedSec)}</div>
                              </div>
                              {bufferPercent > 0 && (
                                <div className="bg-white/60 rounded px-3 py-2">
                                  <div className="text-xs text-gray-500">Buffer ({bufferPercent}%)</div>
                                  <div className="font-medium text-gray-700">+{formatMin(bufferSec)}</div>
                                </div>
                              )}
                            </div>
                            
                            {/* Target comparison (only if target is set) */}
                            {targetSec && (
                              <div className="bg-white/60 rounded px-3 py-2 text-sm">
                                <div className="flex items-center justify-between">
                                  <span className="text-gray-600">Target:</span>
                                  <span className="font-medium text-gray-700">{formatMin(targetSec)}</span>
                                </div>
                                {overBySec > 60 && (
                                  <div className="mt-2 flex items-center gap-2 text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2 text-xs">
                                    <span>⚠️ Over target by ~{formatMin(overBySec)}. Consider fewer questions or increase target.</span>
                                  </div>
                                )}
                                {underBySec > 60 && finalDurationSec < targetSec * 0.8 && (
                                  <div className="mt-2 flex items-center gap-2 text-blue-700 bg-blue-50 border border-blue-200 rounded px-3 py-2 text-xs">
                                    <span>ℹ️ Under target by ~{formatMin(underBySec)}. You may add more questions or reduce target.</span>
                                  </div>
                                )}
                                {Math.abs(overBySec) <= 60 && (
                                  <div className="mt-2 flex items-center gap-2 text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2 text-xs">
                                    <span>✓ Duration matches target</span>
                                  </div>
                                )}
                              </div>
                            )}
                            
                            {/* Info when no target is set */}
                            {!targetSec && (
                              <div className="text-xs text-gray-600 bg-white/60 rounded px-3 py-2">
                                💡 No target set. Duration will be auto-computed as <strong>{formatMin(finalDurationSec)}</strong> when creating the assessment.
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Filters Section */}
                      <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 space-y-4">
                        <div className="flex items-center space-x-2 mb-3">
                          <Filter className="h-4 w-4 text-gray-600" />
                          <h3 className="text-sm font-semibold text-gray-700">Filters</h3>
                        </div>
                        
                        <div className="space-y-4">
                          {/* Question Type Filter - Multi-select with icon buttons in one line */}
                          <div>
                            <label className="block text-xs font-medium text-gray-700 mb-3">
                              Question Type
                            </label>
                            <div className="flex flex-wrap gap-2">
                              {[
                                { value: 'MCQ', label: 'Multiple Choice', icon: List },
                                { value: 'TrueFalse', label: 'True/False', icon: CheckCircle2 },
                                { value: 'ShortAnswer', label: 'Short Answer', icon: Type },
                                { value: 'Essay', label: 'Essay', icon: FileText },
                                { value: 'Matching', label: 'Matching', icon: ArrowLeftRight },
                                { value: 'FillInBlank', label: 'Fill in Blank', icon: Droplets },
                                { value: 'MultipleSelect', label: 'Multiple Select', icon: List }
                              ].map((type) => {
                                const Icon = type.icon;
                                const isSelected = filterQuestionType.includes(type.value);
                                return (
                                  <button
                                    key={type.value}
                                    type="button"
                                    onClick={() => {
                                      if (isSelected) {
                                        setFilterQuestionType(filterQuestionType.filter(t => t !== type.value));
                                      } else {
                                        setFilterQuestionType([...filterQuestionType, type.value]);
                                      }
                                    }}
                                    className={`flex flex-col items-center justify-center p-3 border-2 rounded-lg transition-all cursor-pointer ${
                                      isSelected
                                        ? 'border-blue-500 bg-blue-50'
                                        : 'border-gray-200 hover:border-blue-300 hover:bg-gray-50'
                                    }`}
                                  >
                                    <Icon className={`h-5 w-5 mb-1 ${isSelected ? 'text-blue-600' : 'text-gray-600'}`} />
                                    <span className={`text-xs font-medium ${isSelected ? 'text-blue-700' : 'text-gray-700'}`}>
                                      {type.label}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* DOK Level and Difficulty Level Filters - Side by side */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {/* DOK Level Filter */}
                            <div>
                              <label className="block text-xs font-medium text-gray-700 mb-2">
                                DOK Level
                              </label>
                              <select
                                value={filterDokLevel}
                                onChange={(e) => setFilterDokLevel(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                              >
                                <option value="all">All Levels</option>
                                <option value="1">DOK Level 1</option>
                                <option value="2">DOK Level 2</option>
                                <option value="3">DOK Level 3</option>
                                <option value="4">DOK Level 4</option>
                              </select>
                            </div>

                            {/* Growth Metric Difficulty Filter - Dropdown */}
                            <div>
                              <label className="block text-xs font-medium text-gray-700 mb-2">
                                Growth Metric Difficulty
                              </label>
                              <select
                                value={filterDifficulty}
                                onChange={(e) => setFilterDifficulty(e.target.value === 'all' ? 'all' : e.target.value)}
                                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                              >
                                <option value="all">All Ranges</option>
                                <option value="100-150">100-150</option>
                                <option value="151-200">151-200</option>
                                <option value="201-250">201-250</option>
                                <option value="251-300">251-300</option>
                                <option value="301-350">301-350</option>
                              </select>
                            </div>
                          </div>
                        </div>

                        {/* Clear Filters Button */}
                        {(filterQuestionType.length > 0 || filterDokLevel !== 'all' || filterDifficulty !== 'all') && (
                          <div className="pt-2 border-t border-gray-200">
                            <button
                              type="button"
                              onClick={() => {
                                setFilterQuestionType([]);
                                setFilterDokLevel('all');
                                setFilterDifficulty('all');
                              }}
                              className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                            >
                              Clear All Filters
                            </button>
                          </div>
                        )}
                      </div>

                      {availableQuestions.length === 0 ? (
                        <div className="text-center py-12 bg-gray-50 rounded-lg">
                          <p className="text-gray-600">No questions available for this subject and grade.</p>
                          <p className="text-sm text-gray-500 mt-2">
                            Please select a subject and grade in the General step.
                          </p>
                        </div>
                      ) : (() => {
                        // Apply filters to available questions
                        const filteredQuestions = availableQuestions.filter((question) => {
                          // Question Type Filter - Multi-select
                          if (filterQuestionType.length > 0) {
                            if (!question.questionType || !filterQuestionType.includes(question.questionType)) {
                              return false;
                            }
                          }

                          // DOK Level Filter
                          if (filterDokLevel !== 'all') {
                            // Only apply DOK filter to ShortAnswer and Essay questions
                            if (question.questionType === 'ShortAnswer' || question.questionType === 'Essay') {
                              if (question.dokLevel !== filterDokLevel) {
                                return false;
                              }
                            } else {
                              // For other question types, if DOK filter is set, exclude them
                              // (since they don't have DOK levels)
                              return false;
                            }
                          }

                          // Growth Metric Difficulty Filter - Single select dropdown
                          if (filterDifficulty !== 'all') {
                            const difficulty = question.difficultyLevel;
                            let matchesRange = false;
                            
                            if (filterDifficulty === '100-150' && difficulty >= 100 && difficulty <= 150) {
                              matchesRange = true;
                            } else if (filterDifficulty === '151-200' && difficulty >= 151 && difficulty <= 200) {
                              matchesRange = true;
                            } else if (filterDifficulty === '201-250' && difficulty >= 201 && difficulty <= 250) {
                              matchesRange = true;
                            } else if (filterDifficulty === '251-300' && difficulty >= 251 && difficulty <= 300) {
                              matchesRange = true;
                            } else if (filterDifficulty === '301-350' && difficulty >= 301 && difficulty <= 350) {
                              matchesRange = true;
                            }
                            
                            if (!matchesRange) {
                              return false;
                            }
                          }

                          return true;
                        });

                        // Helper functions for question display - Updated to match filter ranges
                        const getDifficultyColor = (level: number) => {
                          if (level >= 100 && level <= 150) return 'bg-red-100 text-red-800';
                          if (level >= 151 && level <= 200) return 'bg-orange-100 text-orange-800';
                          if (level >= 201 && level <= 250) return 'bg-yellow-100 text-yellow-800';
                          if (level >= 251 && level <= 300) return 'bg-green-100 text-green-800';
                          if (level >= 301 && level <= 350) return 'bg-blue-100 text-blue-800';
                          // Fallback for values outside range
                          if (level < 100) return 'bg-gray-100 text-gray-800';
                          return 'bg-purple-100 text-purple-800';
                        };
                        
                        const getQuestionTypeColor = (type?: string) => {
                          if (!type || type === 'MCQ') return 'bg-blue-100 text-blue-800';
                          if (type === 'MultipleSelect') return 'bg-indigo-100 text-indigo-800';
                          if (type === 'ShortAnswer') return 'bg-purple-100 text-purple-800';
                          if (type === 'Essay') return 'bg-orange-100 text-orange-800';
                          if (type === 'FillInBlank') return 'bg-pink-100 text-pink-800';
                          if (type === 'TrueFalse') return 'bg-cyan-100 text-cyan-800';
                          if (type === 'Matching') return 'bg-teal-100 text-teal-800';
                          return 'bg-gray-100 text-gray-800';
                        };
                        
                        const getQuestionTypeName = (type?: string) => {
                          if (!type || type === 'MCQ') return 'MCQ';
                          if (type === 'MultipleSelect') return 'Multiple Select';
                          if (type === 'ShortAnswer') return 'Short Answer';
                          if (type === 'Essay') return 'Essay';
                          if (type === 'FillInBlank') return 'Fill in Blanks';
                          if (type === 'TrueFalse') return 'True/False';
                          if (type === 'Matching') return 'Matching';
                          return type;
                        };

                        return filteredQuestions.length === 0 ? (
                          <div className="text-center py-12 bg-gray-50 rounded-lg">
                            <p className="text-gray-600">No questions match the selected filters.</p>
                            <p className="text-sm text-gray-500 mt-2">
                              Try adjusting your filter criteria or{' '}
                              <button
                                type="button"
                                onClick={() => {
                                  setFilterQuestionType([]);
                                  setFilterDokLevel('all');
                                  setFilterDifficulty('all');
                                }}
                                className="text-blue-600 hover:text-blue-700 underline"
                              >
                                clear all filters
                              </button>
                              .
                            </p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 gap-4 max-h-[600px] overflow-y-auto pr-2">
                            <div className="text-xs text-gray-500 mb-2">
                              Showing {filteredQuestions.length} of {availableQuestions.length} question(s)
                            </div>
                            {filteredQuestions.map((question) => {
                              const isSelected = selectedQuestions.includes(question.id);
                              
                              return (
                                <div
                                  key={question.id}
                                  onClick={() => toggleQuestionSelection(question.id)}
                                  className={`p-5 border-2 rounded-lg cursor-pointer transition-all ${
                                    isSelected
                                      ? 'border-green-500 bg-green-50 shadow-md'
                                      : 'border-gray-200 hover:border-blue-300 hover:shadow-sm'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-4">
                                    <div className="flex-1 min-w-0">
                                      {/* Badges Row */}
                                      <div className="flex items-center flex-wrap gap-2 mb-3">
                                        {isSelected && (
                                          <CheckCircle className="h-5 w-5 text-green-600 flex-shrink-0" />
                                        )}
                                        
                                        {/* Difficulty Level Pill */}
                                        <span className={`px-3 py-1 rounded-full text-xs font-medium ${getDifficultyColor(question.difficultyLevel)}`}>
                                          Growth Metric: {question.difficultyLevel}
                                        </span>
                                        
                                        {/* Question Type Pill */}
                                        {question.questionType && (
                                          <span className={`px-3 py-1 rounded-full text-xs font-medium ${getQuestionTypeColor(question.questionType)}`}>
                                            {getQuestionTypeName(question.questionType)}
                                          </span>
                                        )}
                                        
                                        {/* DOK Level Pill - Only for ShortAnswer and Essay */}
                                        {(question.questionType === 'ShortAnswer' || question.questionType === 'Essay') && question.dokLevel && (
                                          <span className="px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800">
                                            DOK: {question.dokLevel}
                                          </span>
                                        )}
                                        {/* Per-question expected time */}
                                        <span className="px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700" title="Expected time to answer">
                                          {(question as Question & { expectedTimeSec?: number }).expectedTimeSec ?? 30}s
                                        </span>
                                      </div>
                                      
                                      {/* Question Text with Rich Text Rendering */}
                                      <div 
                                        className="text-gray-900 font-medium mb-2 prose prose-sm max-w-none question-rich-text"
                                        dangerouslySetInnerHTML={{ __html: question.questionText }}
                                        style={{
                                          wordBreak: 'break-word'
                                        }}
                                      />
                                      
                                      {/* Show description for ShortAnswer/Essay */}
                                      {(question.questionType === 'ShortAnswer' || question.questionType === 'Essay') && question.questionMetadata?.description && (
                                        <div className="mt-3 p-2 bg-blue-50 border border-blue-200 rounded text-xs text-blue-800">
                                          <span className="font-medium">Instructions: </span>
                                          {question.questionMetadata.description}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Navigation Buttons */}
                  <div className="flex items-center justify-between pt-6 border-t">
                    <button
                      type="button"
                      onClick={handlePrevious}
                      className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 flex items-center space-x-2"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span>Previous</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 flex items-center space-x-2"
                    >
                      <span>Next</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Assign to Step */}
              {currentStep === 'assign' && (
                <div className="space-y-6">
                  <div className="mb-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-2xl font-bold text-gray-900">Assign to Schools & Classes</h2>
                        <p className="text-gray-600 mt-1">Select schools, classes, and set availability dates (optional)</p>
                      </div>
                      {mode === 'Standard' && selectedQuestions.length > 0 && (
                        <button
                          type="button"
                          onClick={handleExportPDF}
                          className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 flex items-center space-x-2"
                        >
                          <FileDown className="h-4 w-4" />
                          <span>Export PDF</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Schools Selection */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Select Schools (Optional)
                    </label>
                    {errors.schools && (
                      <p className="mb-2 text-sm text-red-600">{errors.schools}</p>
                    )}
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-h-48 overflow-y-auto border border-gray-200 rounded-md p-4">
                      {schools.map((school) => (
                        <label key={school.id} className="flex items-center space-x-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={assignData.selectedSchools.includes(school.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                handleAssignChange('selectedSchools', [...assignData.selectedSchools, school.id]);
                              } else {
                                handleAssignChange('selectedSchools', assignData.selectedSchools.filter(id => id !== school.id));
                              }
                            }}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-sm text-gray-700">{school.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Grades Selection */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Select Grades/Classes (Optional)
                    </label>
                    {errors.grades && (
                      <p className="mb-2 text-sm text-red-600">{errors.grades}</p>
                    )}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 max-h-48 overflow-y-auto border border-gray-200 rounded-md p-4">
                      {grades.map((grade) => (
                        <label key={grade.id} className="flex items-center space-x-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={assignData.selectedGrades.includes(grade.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                handleAssignChange('selectedGrades', [...assignData.selectedGrades, grade.id]);
                              } else {
                                handleAssignChange('selectedGrades', assignData.selectedGrades.filter(id => id !== grade.id));
                              }
                            }}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-sm text-gray-700">{grade.display_name}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Specific Students Selection */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Or Select Specific Students (Optional)
                    </label>
                    <p className="text-xs text-gray-500 mb-2">
                      Select individual students instead of schools/grades. Students will be filtered by selected schools/grades if any are chosen.
                    </p>
                    <div className="border border-gray-200 rounded-md p-4">
                      {/* Search */}
                      <input
                        type="text"
                        placeholder="Search students by name or username..."
                        value={studentSearchQuery}
                        onChange={(e) => setStudentSearchQuery(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md mb-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />

                      {/* Student List */}
                      <div className="max-h-64 overflow-y-auto space-y-2">
                        {filteredStudents.length === 0 ? (
                          <p className="text-sm text-gray-500 text-center py-4">
                            {studentSearchQuery ? 'No students found matching your search' : 'No students available'}
                          </p>
                        ) : (
                          filteredStudents.map((student) => (
                            <label key={student.id} className="flex items-center space-x-3 p-2 hover:bg-gray-50 rounded cursor-pointer">
                              <input
                                type="checkbox"
                                checked={assignData.selectedStudents.includes(student.id)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    handleAssignChange('selectedStudents', [...assignData.selectedStudents, student.id]);
                                  } else {
                                    handleAssignChange('selectedStudents', assignData.selectedStudents.filter(id => id !== student.id));
                                  }
                                }}
                                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                              />
                              <div className="flex-1">
                                <div className="text-sm font-medium text-gray-900">
                                  {student.first_name && student.last_name
                                    ? `${student.first_name} ${student.last_name}`
                                    : student.username}
                                </div>
                                <div className="text-xs text-gray-500">
                                  @{student.username} • {student.school_name || 'N/A'} • {student.grade_name || 'N/A'}
                                </div>
                              </div>
                            </label>
                          ))
                        )}
                      </div>
                    </div>
                    {assignData.selectedStudents.length > 0 && (
                      <p className="text-sm text-gray-600 mt-2">
                        {assignData.selectedStudents.length} student(s) selected
                      </p>
                    )}
                  </div>

                  {/* Date Selection */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Start Date */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Start Date *
                      </label>
                      <p className="text-xs text-gray-500 mb-2">Assessment will be available from 00:00 (midnight) on this date</p>
                      <input
                        type="date"
                        value={assignData.startDate}
                        onChange={(e) => handleAssignChange('startDate', e.target.value)}
                        className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                          errors.startDate ? 'border-red-300' : 'border-gray-300'
                        }`}
                      />
                      {errors.startDate && (
                        <p className="mt-1 text-sm text-red-600">{errors.startDate}</p>
                      )}
                    </div>

                    {/* End Date */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        End Date (Optional - Leave blank for unlimited)
                      </label>
                      <p className="text-xs text-gray-500 mb-2">If set, assessment will be available until 23:59 on this date</p>
                      <input
                        type="date"
                        value={assignData.endDate}
                        onChange={(e) => handleAssignChange('endDate', e.target.value)}
                        className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                          errors.endDate ? 'border-red-300' : 'border-gray-300'
                        }`}
                      />
                      {errors.endDate && (
                        <p className="mt-1 text-sm text-red-600">{errors.endDate}</p>
                      )}
                    </div>
                  </div>

                  {/* Navigation Buttons */}
                  <div className="flex items-center justify-between pt-6 border-t">
                    <button
                      type="button"
                      onClick={handlePrevious}
                      className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 flex items-center space-x-2"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span>Previous</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={submitting}
                      className="px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-md hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
                    >
                      <Save className="h-4 w-4" />
                      <span>{submitting ? 'Creating...' : 'Create Assessment'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default CreateAssessmentPage;
