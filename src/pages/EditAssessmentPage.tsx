import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Grade, Subject, School, Question } from '../types';
import { gradesAPI, subjectsAPI, schoolsAPI, adminAPI, assignmentsAPI, studentsAPI, teacherDashboardAPI } from '../services/api';
import Navigation from '../components/Navigation';
import AdminSidebar from '../components/AdminSidebar';
import TeacherSidebar from '../components/TeacherSidebar';
import { ArrowLeft, Clock, Hash, Save, Info, FileQuestion, Users, ChevronRight, CheckCircle, Loader2, Search, X, CheckCircle2, Sparkles, Target, Plus, Filter, ChevronUp, ChevronDown, List, Type, FileText, ArrowLeftRight, Droplets, BookOpen, Tag } from 'lucide-react';
import AssessmentWarnings from '../components/AssessmentWarnings';

type AssessmentMode = 'Standard' | 'Adaptive';
type Step = 'general' | 'questions' | 'assign';

interface GeneralFormData {
  title: string;
  description: string;
  subjectId: number;
  gradeId: number;
  purpose?: 'EXAM' | 'PRACTICE';
  timeLimitMinutes: number | null;
  questionCount: number;
  difficultyLevel: number;
  questionSequence: 'fixed' | 'random';
  optionSequence: 'fixed' | 'random';
  assessmentPeriod?: 'BOY' | 'EOY' | 'Other';
  year?: number;
  bufferPercent: number;
}

interface AssignFormData {
  selectedSchools: number[];
  selectedGrades: number[];
  selectedStudents: number[];
  startDate: string;
  endDate: string;
}

const EditAssessmentPage: React.FC = () => {
  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;
  const isTeacherMode = (user?.role || '').toLowerCase() === 'teacher';

  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const assignmentId = parseInt(id || '0');

  const [mode, setMode] = useState<AssessmentMode>('Adaptive');
  const [currentStep, setCurrentStep] = useState<Step>('general');
  const [grades, setGrades] = useState<Grade[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  
  const [generalData, setGeneralData] = useState<GeneralFormData>({
    title: '',
    description: '',
    subjectId: 0,
    gradeId: 0,
    purpose: isTeacherMode ? 'PRACTICE' : 'EXAM',
    timeLimitMinutes: null,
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
  
  // Search and Filter states
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filtersExpanded, setFiltersExpanded] = useState<boolean>(false);
  const [filterQuestionType, setFilterQuestionType] = useState<string[]>([]);
  const [filterDokLevel, setFilterDokLevel] = useState<number | 'all'>('all');
  const [filterDifficulty, setFilterDifficulty] = useState<string | 'all'>('all');
  const [filterStandard, setFilterStandard] = useState<string>('');
  const [filterStandardFocus, setFilterStandardFocus] = useState<string>('');
  const [filterExpectedTimeMin, setFilterExpectedTimeMin] = useState<string>('');
  const [filterExpectedTimeMax, setFilterExpectedTimeMax] = useState<string>('');
  const [filterTimeSource, setFilterTimeSource] = useState<string | 'all'>('all');
  const [filterLexileMin, setFilterLexileMin] = useState<string>('');
  const [filterLexileMax, setFilterLexileMax] = useState<string>('');

  // AI Generation state
  const [aiGenerating, setAiGenerating] = useState(false);
  const [showAiGenerator, setShowAiGenerator] = useState(false);
  const [generatedQuestions, setGeneratedQuestions] = useState<any[]>([]);
  const [editingGeneratedQuestion, setEditingGeneratedQuestion] = useState<{ question: any; index: number } | null>(null);
  const [aiFormData, setAiFormData] = useState({
    questionTypes: [] as Array<{ type: string; count: number }>,
    dokLevels: [] as number[],
    standard: '',
    contextTopic: '',
    difficultyRange: '',
    constraints: ''
  });

  // Blueprint state
  const [showBlueprintBuilder, setShowBlueprintBuilder] = useState<boolean>(false);
  const [blueprint, setBlueprint] = useState<any>(null);
  const [blueprintSuggestions, setBlueprintSuggestions] = useState<Record<string, Question[]>>({});

  // Teacher safety rails: lock purpose to PRACTICE and remove AI/Blueprint UI state.
  useEffect(() => {
    if (!isTeacherMode) return;
    setGeneralData(prev => ({ ...prev, purpose: 'PRACTICE' }));
    setShowAiGenerator(false);
    setShowBlueprintBuilder(false);
    setBlueprint(null);
    setBlueprintSuggestions({});
  }, [isTeacherMode]);
  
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
  const [showSuccessPopup, setShowSuccessPopup] = useState(false);

  useEffect(() => {
    loadData();
  }, [assignmentId]);

  useEffect(() => {
    if (mode === 'Standard' && currentStep === 'questions' && generalData.subjectId && generalData.gradeId) {
      loadQuestions();
    }
  }, [mode, currentStep, generalData.subjectId, generalData.gradeId]);

  useEffect(() => {
    let filtered = students;

    if (assignData.selectedSchools.length > 0) {
      filtered = filtered.filter(s => assignData.selectedSchools.includes(s.school_id || s.schoolId));
    }

    if (assignData.selectedGrades.length > 0) {
      filtered = filtered.filter(s => assignData.selectedGrades.includes(s.grade_id || s.gradeId));
    }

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
      const [gradesData, subjectsData, schoolsResponse, studentsData, assignmentData] = await Promise.all([
        gradesAPI.getActive(),
        subjectsAPI.getAll(),
        schoolsAPI.getAll(1, 1000),
        isTeacherMode ? teacherDashboardAPI.getStudents(null, null, null) : studentsAPI.getAll(1, 10000),
        assignmentsAPI.getById(assignmentId)
      ]);
      
      
      let allowedGrades = gradesData;
      if (isTeacherMode) {
        try {
          const dashboard = await teacherDashboardAPI.getDashboard();
          const assignedGradeIds = dashboard.assigned_grades.map((g: { id: any; }) => g.id);
          allowedGrades = gradesData.filter(g => assignedGradeIds.includes(g.id));
        } catch (e) { console.error('Failed to fetch dashboard for grades', e); }
      }
      setGrades(allowedGrades);
      setSubjects(subjectsData);
      const schoolsData = Array.isArray(schoolsResponse) ? schoolsResponse : (schoolsResponse.schools || []);
      setSchools(schoolsData);
      const rawStudentsList = studentsData.students || [];
      const studentsList = isTeacherMode
        ? rawStudentsList.map((s: any) => ({
            ...s,
            first_name: s.first_name ?? s.firstName ?? '',
            last_name: s.last_name ?? s.lastName ?? '',
            grade_id: s.grade_id ?? s.gradeId ?? s.grade?.id ?? null,
            grade_name: s.grade_name ?? s.gradeName ?? s.grade?.name ?? null,
            school_id: s.school_id ?? s.schoolId ?? (user?.school_id != null ? Number(user.school_id) : null),
            school_name: s.school_name ?? s.schoolName ?? schoolsData.find((sch: any) => Number(sch.id) === Number(user?.school_id))?.name ?? null
          }))
        : rawStudentsList;
      setStudents(studentsList);
      setFilteredStudents(studentsList);
      
      // Populate form with assignment data
      if (assignmentData) {
        setMode(assignmentData.mode || 'Adaptive');
        
        setGeneralData({
          title: assignmentData.name || '',
          description: assignmentData.description || '',
          subjectId: assignmentData.subjectId || 0,
          gradeId: assignmentData.gradeId || 0,
          purpose: assignmentData.purpose || 'EXAM',
          timeLimitMinutes: assignmentData.timeLimitMinutes || null,
          questionCount: assignmentData.totalQuestions || 10,
          difficultyLevel: assignmentData.difficultyLevel || 225,
          questionSequence: assignmentData.questionSequence || 'fixed',
          optionSequence: assignmentData.optionSequence || 'fixed',
          bufferPercent: assignmentData.bufferPercent || 10,
          assessmentPeriod: assignmentData.assessmentPeriod,
          year: assignmentData.year || new Date().getFullYear()
        });
        
        // Set selected questions
        if (assignmentData.questions && Array.isArray(assignmentData.questions)) {
          const questionIds = assignmentData.questions.map((q: any) => q.questionId || q.id);
          setSelectedQuestions(questionIds);
        }

        // Set assignment data (schools, grades, dates, students)
        if (assignmentData.selectedSchools || assignmentData.selectedGrades || assignmentData.selectedStudents || assignmentData.startDate || assignmentData.endDate) {
          setAssignData({
            selectedSchools: assignmentData.selectedSchools || [],
            selectedGrades: assignmentData.selectedGrades || [],
            selectedStudents: assignmentData.selectedStudents || [],
            startDate: assignmentData.startDate ? new Date(assignmentData.startDate).toISOString().split('T')[0] : '',
            endDate: assignmentData.endDate ? new Date(assignmentData.endDate).toISOString().split('T')[0] : ''
          });
        }
      }
    } catch (error) {
      console.error('Error loading data:', error);
      alert('Failed to load assignment data');
    } finally {
      setLoading(false);
    }
  };

  const loadQuestions = async () => {
    if (!generalData.subjectId || !generalData.gradeId) return;
    
    try {
      setQuestionsLoading(true);
      // Fetch all questions including Draft (AI-generated questions are saved as Draft)
      const response = await (isTeacherMode ? teacherDashboardAPI : adminAPI).getQuestions(generalData.subjectId, 1, 100, generalData.gradeId, 'all');
      setAvailableQuestions(response.questions || []);
    } catch (error) {
      console.error('Error loading questions:', error);
      setAvailableQuestions([]);
    } finally {
      setQuestionsLoading(false);
    }
  };

  const handleGeneralChange = (field: keyof GeneralFormData, value: any) => {
    // Teachers cannot change purpose (always PRACTICE).
    if (isTeacherMode && field === 'purpose') return;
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
    if (!generalData.questionCount || generalData.questionCount < 1) {
      newErrors.questionCount = 'Question count must be at least 1';
    }
    if (mode === 'Adaptive') {
      if (generalData.difficultyLevel < 100 || generalData.difficultyLevel > 350) {
        newErrors.difficultyLevel = 'Difficulty level must be between 100 and 350';
      }
    }
    if (mode === 'Standard' && generalData.purpose !== 'PRACTICE') {
      if (!generalData.assessmentPeriod) {
        newErrors.assessmentPeriod = 'Assessment period is required for Standard assignments';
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
    const newErrors: Record<string, string> = {};

    if (assignData.startDate && assignData.endDate) {
      const start = new Date(assignData.startDate);
      const end = new Date(assignData.endDate);
      if (end <= start) {
        newErrors.endDate = 'End date must be after start date';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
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

  const handleSubmit = async () => {
    if (!validateGeneral()) {
      setCurrentStep('general');
      return;
    }
    if (mode === 'Standard' && !validateQuestions()) {
      setCurrentStep('questions');
      return;
    }
    if (!validateAssign()) return;

    setSubmitting(true);
    try {
      let finalTimeLimitMinutes = generalData.timeLimitMinutes;
      if (mode === 'Standard' && (!finalTimeLimitMinutes || finalTimeLimitMinutes === null) && selectedQuestions.length > 0) {
        const computedSec = selectedQuestions.reduce((sum, qId) => {
          const q = availableQuestions.find(qq => qq.id === qId);
          return sum + (Number((q as Question & { expectedTimeSec?: number }).expectedTimeSec) || 30);
        }, 0);
        const bufferPercent = generalData.bufferPercent ?? 0;
        const finalDurationSec = computedSec + Math.round(computedSec * (bufferPercent / 100));
        finalTimeLimitMinutes = Math.ceil(finalDurationSec / 60);
      }

      const assignmentData = {
        mode,
        general: {
          ...generalData,
          timeLimitMinutes: finalTimeLimitMinutes ?? (mode === 'Adaptive' ? 30 : null),
          startTime: assignData.startDate ? '00:00' : '',
          endTime: assignData.endDate ? '23:59' : ''
        },
        questions: mode === 'Standard' ? selectedQuestions : [],
        assign: {
          selectedSchools: assignData.selectedSchools,
          selectedGrades: assignData.selectedGrades,
          selectedStudents: assignData.selectedStudents,
          startDate: assignData.startDate,
          endDate: assignData.endDate,
          startTime: assignData.startDate ? '00:00' : '',
          endTime: assignData.endDate ? '23:59' : ''
        }
      };

      await (isTeacherMode ? teacherDashboardAPI.updateAssignment : assignmentsAPI.update)(assignmentId, assignmentData);
      
      setShowSuccessPopup(true);
      setTimeout(() => {
        navigate(isTeacherMode ? '/teacher?tab=reports' : '/admin', isTeacherMode ? {} : { state: { activeTab: 'configs' } });
      }, 2000);
    } catch (error: any) {
      console.error('Error updating assessment:', error);
      alert(error.response?.data?.error || 'Failed to update assessment');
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

  const toggleSchool = (schoolId: number) => {
    setAssignData(prev => ({
      ...prev,
      selectedSchools: prev.selectedSchools.includes(schoolId)
        ? prev.selectedSchools.filter(id => id !== schoolId)
        : [...prev.selectedSchools, schoolId]
    }));
  };

  const toggleGrade = (gradeId: number) => {
    setAssignData(prev => ({
      ...prev,
      selectedGrades: prev.selectedGrades.includes(gradeId)
        ? prev.selectedGrades.filter(id => id !== gradeId)
        : [...prev.selectedGrades, gradeId]
    }));
  };

  const toggleStudent = (studentId: number) => {
    setAssignData(prev => ({
      ...prev,
      selectedStudents: prev.selectedStudents.includes(studentId)
        ? prev.selectedStudents.filter(id => id !== studentId)
        : [...prev.selectedStudents, studentId]
    }));
  };

  const selectAllFilteredStudents = () => {
    const filteredIds = filteredStudents.map(s => s.id);
    setAssignData(prev => ({
      ...prev,
      selectedStudents: Array.from(new Set([...prev.selectedStudents, ...filteredIds]))
    }));
  };

  const clearAllStudentSelections = () => {
    setAssignData(prev => ({ ...prev, selectedStudents: [] }));
  };

  // AI Generation handler
  const handleGenerateQuestions = async () => {
    if (!generalData.subjectId || !generalData.gradeId) {
      alert('Please complete the General step first');
      return;
    }

    // Calculate remaining questions needed
    const remainingQuestions = generalData.questionCount - selectedQuestions.length;
    
    if (remainingQuestions <= 0) {
      alert('All required questions have already been selected. You cannot generate more questions.');
      return;
    }

    if (aiFormData.questionTypes.length === 0 || aiFormData.dokLevels.length === 0) {
      alert('Please select at least one question type and DOK level');
      return;
    }

    const totalFromTypes = aiFormData.questionTypes.reduce((sum, qt) => sum + qt.count, 0);
    if (totalFromTypes !== remainingQuestions) {
      alert(`Question type counts (${totalFromTypes}) must match remaining questions needed (${remainingQuestions})`);
      return;
    }

    setAiGenerating(true);
    try {
      const result = await adminAPI.generateQuestions({
        subjectId: generalData.subjectId,
        gradeId: generalData.gradeId,
        questionTypes: aiFormData.questionTypes,
        dokLevels: aiFormData.dokLevels,
        standard: aiFormData.standard || undefined,
        contextTopic: aiFormData.contextTopic || `${generalData.assessmentPeriod || 'Assessment'} - ${subjects.find(s => s.id === generalData.subjectId)?.name || 'General'}`,
        totalQuestions: remainingQuestions,
        difficultyRange: aiFormData.difficultyRange || undefined,
        imagesAllowed: false,
        constraints: aiFormData.constraints || undefined
      });

      // Save generated questions immediately as Draft
      const savedQuestions: any[] = [];
      for (const question of result.questions || []) {
        try {
          const questionData = convertQuestionToQuestionData(question);
          questionData.status = 'Draft';
          const created = await adminAPI.createQuestion(questionData);
          savedQuestions.push({
            ...question,
            id: created.question.id,
            status: 'Draft'
          });
        } catch (err: any) {
          console.error('Failed to save generated question as Draft:', err);
          savedQuestions.push(question);
        }
      }

      setGeneratedQuestions(savedQuestions);
      setShowAiGenerator(false);
    } catch (error: any) {
      alert(error.response?.data?.error || error.message || 'Failed to generate questions');
    } finally {
      setAiGenerating(false);
    }
  };

  // Helper function to convert AI-generated question to questionData format
  const convertQuestionToQuestionData = (question: any) => {
    const questionData: any = {
      subjectId: generalData.subjectId,
      gradeId: generalData.gradeId,
      questionText: question.questionText,
      questionType: question.questionType,
      difficultyLevel: question.difficultyLevel || generalData.difficultyLevel || 200,
      dokLevel: question.dokLevel,
      standard: question.standard || aiFormData.standard || null,
      standardFocus: question.standardFocus || null,
      contentFocus: question.contentFocus || null,
      feedbackCorrect: question.feedbackCorrect || null,
      feedbackIncorrect: question.feedbackIncorrect || null,
      expectedTimeSec: question.expectedTimeSec || 30,
      maxTimeSec: question.maxTimeSec,
      timeSource: 'AI',
      competencies: question.competencyIds && Array.isArray(question.competencyIds) && question.competencyIds.length > 0
        ? question.competencyIds
            .filter((id: number) => id && Number(id) > 0)
            .map((id: number) => ({ id: Number(id) }))
        : []
    };

    // Add type-specific fields
    if (question.questionType === 'MCQ' || question.questionType === 'MultipleSelect') {
      questionData.options = question.options || [];
      questionData.correctOptionIndex = question.correctAnswer !== undefined ? question.correctAnswer : 0;
      if (question.questionType === 'MultipleSelect') {
        questionData.correctAnswer = JSON.stringify(question.correctAnswerIndices || [question.correctAnswer]);
      }
    } else if (question.questionType === 'TrueFalse') {
      questionData.options = ['True', 'False'];
      questionData.correctOptionIndex = question.correctAnswer === 'true' || question.correctAnswer === true ? 0 : 1;
      questionData.correctAnswer = question.correctAnswer === 'true' || question.correctAnswer === true ? 'true' : 'false';
    } else if (question.questionType === 'FillInBlank') {
      let fillInBlanks: Array<{ options: string[]; correctIndex: number }> = [];
      
      if (question.fillInBlanks && Array.isArray(question.fillInBlanks)) {
        fillInBlanks = question.fillInBlanks.filter((b: any) => 
          b && Array.isArray(b.options) && b.options.length >= 2 && typeof b.correctIndex === 'number'
        );
      }
      
      if (fillInBlanks.length === 0 && question.questionMetadata) {
        try {
          const metadata = typeof question.questionMetadata === 'string' 
            ? JSON.parse(question.questionMetadata)
            : question.questionMetadata;
          
          if (metadata && metadata.blanks) {
            if (Array.isArray(metadata.blanks)) {
              const firstBlank = metadata.blanks[0];
              if (firstBlank && typeof firstBlank === 'object' && Array.isArray(firstBlank.options)) {
                fillInBlanks = metadata.blanks
                  .filter((b: any) => {
                    return typeof b === 'object' && b !== null && Array.isArray(b.options) && b.options.length >= 2;
                  })
                  .map((b: any) => ({
                    options: Array.isArray(b.options) ? b.options : [],
                    correctIndex: typeof b.correctIndex === 'number' ? b.correctIndex : 0
                  }));
              }
            }
          }
        } catch (e) {
          console.error('Error parsing questionMetadata for FillInBlank:', e);
        }
      }
      
      if (fillInBlanks.length === 0) {
        throw new Error('FillInBlank questions must have at least one blank with at least 2 options each');
      }
      
      for (let i = 0; i < fillInBlanks.length; i++) {
        const blank = fillInBlanks[i];
        if (!Array.isArray(blank.options) || blank.options.length < 2) {
          throw new Error(`Blank ${i + 1} must have at least 2 options`);
        }
        if (typeof blank.correctIndex !== 'number' || blank.correctIndex < 0 || blank.correctIndex >= blank.options.length) {
          blank.correctIndex = 0;
        }
      }
      
      questionData.questionMetadata = JSON.stringify({ blanks: fillInBlanks });
      questionData.correctAnswer = JSON.stringify(fillInBlanks.map((b: any) => b.correctIndex));
      questionData.options = [];
      questionData.correctOptionIndex = 0;
    } else if (question.questionType === 'Matching') {
      let matchingPairs: Array<{ leftItem: string; rightItem: string; correctMatch: number }> = [];
      
      if (question.matchingPairs && Array.isArray(question.matchingPairs)) {
        matchingPairs = question.matchingPairs.filter((p: any) => 
          p && p.leftItem && p.rightItem && p.leftItem.trim() && p.rightItem.trim()
        );
      }
      
      if (matchingPairs.length === 0 && question.questionMetadata) {
        try {
          const metadata = typeof question.questionMetadata === 'string' 
            ? JSON.parse(question.questionMetadata)
            : question.questionMetadata;
          
          if (metadata && metadata.leftItems && metadata.rightItems && Array.isArray(metadata.leftItems) && Array.isArray(metadata.rightItems)) {
            const leftItems = metadata.leftItems;
            const rightItems = metadata.rightItems;
            const correctPairs = metadata.correctPairs || [];
            
            matchingPairs = leftItems.map((leftItem: string, leftIdx: number) => {
              const pair = correctPairs.find((p: any) => p.left === leftIdx);
              const rightIdx = pair ? pair.right : leftIdx;
              return {
                leftItem: String(leftItem).trim(),
                rightItem: rightIdx >= 0 && rightIdx < rightItems.length ? String(rightItems[rightIdx]).trim() : '',
                correctMatch: rightIdx
              };
            }).filter((p: any) => p.leftItem && p.rightItem);
          }
        } catch (e) {
          console.error('Error parsing questionMetadata for Matching:', e);
        }
      }
      
      if (matchingPairs.length < 2) {
        throw new Error('Matching questions must have at least 2 valid pairs with both leftItem and rightItem');
      }
      
      const leftItems = matchingPairs.map((p: any) => p.leftItem.trim());
      const rightItems = matchingPairs.map((p: any) => p.rightItem.trim());
      
      const correctPairs = matchingPairs.map((p: any, idx: number) => {
        let correctMatch = p.correctMatch;
        if (typeof correctMatch !== 'number') {
          const matchIndex = rightItems.findIndex((item: string) => 
            item.toLowerCase() === String(correctMatch).toLowerCase()
          );
          correctMatch = matchIndex >= 0 ? matchIndex : idx;
        }
        if (correctMatch < 0 || correctMatch >= rightItems.length) {
          correctMatch = idx;
        }
        return { left: idx, right: correctMatch };
      });
      
      questionData.questionMetadata = JSON.stringify({
        leftItems,
        rightItems,
        correctPairs
      });
      questionData.correctAnswer = JSON.stringify(correctPairs);
      questionData.options = [];
      questionData.correctOptionIndex = 0;
    } else if (question.questionType === 'ShortAnswer' || question.questionType === 'Essay') {
      questionData.questionMetadata = JSON.stringify({ description: question.description || '' });
      questionData.options = [];
      questionData.correctOptionIndex = 0;
    }

    return questionData;
  };

  // Approve and update status to Operational, then select it
  const handleApproveGeneratedQuestion = async (question: any, index: number) => {
    try {
      setLoading(true);
      
      if (!question.id) {
        const questionData = convertQuestionToQuestionData(question);
        questionData.status = 'Operational';
        const created = await adminAPI.createQuestion(questionData);
        question.id = created.question.id;
      } else {
        const questionData = convertQuestionToQuestionData(question);
        await adminAPI.updateQuestion(question.id, {
          ...questionData,
          status: 'Operational'
        });
      }
      
      const updated = await adminAPI.getQuestion(question.id);
      const newQuestion: Question = {
        ...updated,
        expectedTimeSec: question.expectedTimeSec || 30
      };
      setAvailableQuestions(prev => [...prev, newQuestion]);
      toggleQuestionSelection(question.id);
      
      setGeneratedQuestions(prev => prev.filter((_, i) => i !== index));
    } catch (error: any) {
      alert(error.response?.data?.error || error.message || 'Failed to approve question');
    } finally {
      setLoading(false);
    }
  };

  // Approve all generated questions
  const handleApproveAllGeneratedQuestions = async () => {
    if (generatedQuestions.length === 0) {
      alert('No questions to approve');
      return;
    }

    if (!confirm(`Approve all ${generatedQuestions.length} generated question(s)?`)) {
      return;
    }

    try {
      setLoading(true);
      const approvedIds: number[] = [];

      for (let i = 0; i < generatedQuestions.length; i++) {
        const question = generatedQuestions[i];
        if (!question.id) {
          const questionData = convertQuestionToQuestionData(question);
          questionData.status = 'Operational';
          const created = await adminAPI.createQuestion(questionData);
          question.id = created.question.id;
        } else {
          const questionData = convertQuestionToQuestionData(question);
          await adminAPI.updateQuestion(question.id, {
            ...questionData,
            status: 'Operational'
          });
        }
        
        approvedIds.push(question.id);
        
        const updated = await adminAPI.getQuestion(question.id);
        const newQuestion: Question = {
          ...updated,
          expectedTimeSec: question.expectedTimeSec || 30
        };
        setAvailableQuestions(prev => [...prev, newQuestion]);
      }

      const questionsToSelect = approvedIds.slice(0, generalData.questionCount - selectedQuestions.length);
      setSelectedQuestions(prev => [...prev, ...questionsToSelect]);
      
      setGeneratedQuestions([]);
      
      alert(`Successfully approved ${approvedIds.length} question(s). ${questionsToSelect.length} added to selection.`);
    } catch (error: any) {
      alert(error.response?.data?.error || error.message || 'Failed to approve some questions');
    } finally {
      setLoading(false);
    }
  };

  // Reject generated question
  const handleRejectGeneratedQuestion = async (question: any, index: number) => {
    try {
      setLoading(true);
      
      if (question.id) {
        const questionData = convertQuestionToQuestionData(question);
        await adminAPI.updateQuestion(question.id, {
          ...questionData,
          status: 'Rejected'
        });
      }
      
      setGeneratedQuestions(prev => prev.filter((_, i) => i !== index));
    } catch (error: any) {
      alert(error.response?.data?.error || error.message || 'Failed to reject question');
    } finally {
      setLoading(false);
    }
  };

  const filteredQuestions = availableQuestions.filter(question => {
    // Search Filter
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase();
      const questionTextMatch = question.questionText?.toLowerCase().includes(searchLower) || false;
      const standardMatch = question.standard?.toLowerCase().includes(searchLower) || false;
      const standardFocusMatch = question.standardFocus?.toLowerCase().includes(searchLower) || false;
      const contentFocusMatch = question.contentFocus?.toLowerCase().includes(searchLower) || false;
      
      if (!questionTextMatch && !standardMatch && !standardFocusMatch && !contentFocusMatch) {
        return false;
      }
    }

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
        return false;
      }
    }

    // Growth Metric Difficulty Filter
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

    // Standard Filter
    if (filterStandard) {
      const questionStandard = question.standard || '';
      if (!questionStandard.toLowerCase().includes(filterStandard.toLowerCase())) {
        return false;
      }
    }

    // Standard Focus Filter
    if (filterStandardFocus) {
      const questionStandardFocus = question.standardFocus || '';
      if (!questionStandardFocus.toLowerCase().includes(filterStandardFocus.toLowerCase())) {
        return false;
      }
    }

    // Expected Time Range Filter
    if (filterExpectedTimeMin || filterExpectedTimeMax) {
      const expectedTime = question.expectedTimeSec ?? 30;
      const minTime = filterExpectedTimeMin ? Number(filterExpectedTimeMin) : 0;
      const maxTime = filterExpectedTimeMax ? Number(filterExpectedTimeMax) : Infinity;
      if (expectedTime < minTime || expectedTime > maxTime) {
        return false;
      }
    }

    // Time Source Filter
    if (filterTimeSource !== 'all') {
      const questionTimeSource = question.timeSource || null;
      if (filterTimeSource === 'none' && questionTimeSource !== null) {
        return false;
      }
      if (filterTimeSource !== 'none' && questionTimeSource !== filterTimeSource) {
        return false;
      }
    }

    // Lexile range filter (when subject is English)
    const subjectNameForFilter = subjects.find(s => s.id === generalData.subjectId)?.name || '';
    if (subjectNameForFilter.toLowerCase().includes('english') && (filterLexileMin !== '' || filterLexileMax !== '')) {
      const lexile = (question as any).lexile;
      if (lexile == null) return false;
      const num = Number(lexile);
      if (isNaN(num)) return false;
      const min = filterLexileMin !== '' ? Number(filterLexileMin) : 0;
      const max = filterLexileMax !== '' ? Number(filterLexileMax) : Infinity;
      if (num < min || num > max) return false;
    }

    return true;
  });

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="fixed top-0 left-0 right-0 z-50">
          <Navigation />
        </div>
        <div className="flex pt-16">
          {isTeacherMode ? <TeacherSidebar activeView="reports" onViewChange={() => {}} sidebarOpen={false} setSidebarOpen={() => {}} /> : <AdminSidebar />}
          <main className="flex-1 ml-64 min-h-[calc(100vh-4rem)] bg-gray-50 flex items-center justify-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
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
      <div className="fixed top-0 left-0 right-0 z-50">
        <Navigation />
      </div>
      <div className="flex pt-16">
        {isTeacherMode ? <TeacherSidebar activeView="reports" onViewChange={() => {}} sidebarOpen={false} setSidebarOpen={() => {}} /> : <AdminSidebar />}
        <main className="flex-1 ml-64 min-h-[calc(100vh-4rem)] bg-gray-50">
          <div className="w-full px-6 py-8">
            <button
              onClick={() => navigate(isTeacherMode ? '/teacher?tab=reports' : '/admin', isTeacherMode ? {} : { state: { activeTab: 'configs' } })}
              className="flex items-center space-x-2 text-gray-600 hover:text-gray-900 mb-6"
            >
              <ArrowLeft className="h-5 w-5" />
              <span>Back to Assessments</span>
            </button>

            {/* Multi-Step Workflow */}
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
                      {/* Purpose */}
                      <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Assessment Purpose *
                        </label>
                        {isTeacherMode ? (
                          <div className="flex space-x-6">
                            <div className="flex items-center p-3 border rounded-lg bg-gray-50 flex-1">
                              <div className="flex flex-col">
                                <div className="font-medium text-gray-900">Practice</div>
                                <div className="text-sm text-gray-500">Teachers can only create practice assessments.</div>
                              </div>
                              <input type="hidden" name="purpose" value="PRACTICE" />
                            </div>
                          </div>
                        ) : (
                          <div className="flex space-x-6">
                            <label className="flex items-center p-3 border rounded-lg cursor-pointer hover:bg-gray-50 flex-1">
                              <input
                                type="radio"
                                name="purpose"
                                value="EXAM"
                                checked={generalData.purpose === 'EXAM' || !generalData.purpose}
                                onChange={(e) => handleGeneralChange('purpose', e.target.value)}
                                className="mr-3 h-5 w-5 text-blue-600 focus:ring-blue-500"
                              />
                              <div>
                                <div className="font-medium text-gray-900">Exam (Default)</div>
                                <div className="text-sm text-gray-500">Real assessment. Impacts growth metrics and competencies.</div>
                              </div>
                            </label>
                            <label className="flex items-center p-3 border rounded-lg cursor-pointer hover:bg-gray-50 flex-1">
                              <input
                                type="radio"
                                name="purpose"
                                value="PRACTICE"
                                checked={generalData.purpose === 'PRACTICE'}
                                onChange={(e) => handleGeneralChange('purpose', e.target.value)}
                                className="mr-3 h-5 w-5 text-blue-600 focus:ring-blue-500"
                              />
                              <div>
                                <div className="font-medium text-gray-900">Practice</div>
                                <div className="text-sm text-gray-500">Safe sandbox. Answers revealed at the end, excluded from analytics.</div>
                              </div>
                            </label>
                          </div>
                        )}
                      </div>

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
                      {/* Time Limit */}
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

                    {/* Duration buffer (Standard mode) */}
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
                          Optional 0–20% added to sum of question times (e.g. 10% for pacing).
                        </p>
                      </div>
                    )}

                    {/* Difficulty Level (Adaptive Mode) */}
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

                    {/* Assessment Period and Year (Standard Mode Only, except Practice) */}
                    {mode === 'Standard' && generalData.purpose !== 'PRACTICE' && (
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
                            <label className="flex items-center">
                              <input
                                type="radio"
                                value="Other"
                                checked={generalData.assessmentPeriod === 'Other'}
                                onChange={(e) => handleGeneralChange('assessmentPeriod', e.target.value)}
                                className="mr-2"
                              />
                              <span>Other (Mid-term, etc.)</span>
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
                        onClick={() => navigate(isTeacherMode ? '/teacher?tab=reports' : '/admin', isTeacherMode ? {} : { state: { activeTab: 'configs' } })}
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
                          <div className="flex items-center space-x-3">
                            {selectedQuestions.length >= generalData.questionCount ? (
                              <div className="flex items-center space-x-2 px-3 py-1.5 text-sm font-medium text-green-700 bg-green-50 border border-green-200 rounded-md">
                                <CheckCircle className="h-4 w-4" />
                                <span>All {generalData.questionCount} questions selected</span>
                              </div>
                            ) : null}
                            <button
                              type="button"
                              onClick={loadQuestions}
                              className="text-sm text-blue-600 hover:text-blue-700"
                            >
                              Refresh Questions
                            </button>
                            {!isTeacherMode && (
<button
                              type="button"
                              onClick={() => setShowBlueprintBuilder(!showBlueprintBuilder)}
                              className="flex items-center space-x-2 px-3 py-1.5 text-sm font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100 transition-colors"
                            >
                              <Target className="h-4 w-4" />
                              <span>{showBlueprintBuilder ? 'Hide' : 'Show'} Blueprint</span>
                            </button>
)}
                            {!isTeacherMode && selectedQuestions.length < generalData.questionCount && (
                              <button
                                type="button"
                                onClick={() => setShowAiGenerator(!showAiGenerator)}
                                className="flex items-center space-x-2 px-3 py-1.5 text-sm font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded-md hover:bg-purple-100 transition-colors"
                              >
                                <Sparkles className="h-4 w-4" />
                                <span>{showAiGenerator ? 'Hide' : 'AI'} Generate</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Blueprint Builder */}
                        {showBlueprintBuilder && (
                          <div className="bg-gradient-to-br from-indigo-50 to-purple-50 border-2 border-indigo-200 rounded-lg p-5 space-y-4">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center space-x-2">
                                <Target className="h-5 w-5 text-indigo-600" />
                                <h3 className="text-lg font-semibold text-gray-900">Blueprint Builder</h3>
                              </div>
                              <button
                                type="button"
                                onClick={() => setShowBlueprintBuilder(false)}
                                className="text-gray-500 hover:text-gray-700"
                              >
                                <X className="h-5 w-5" />
                              </button>
                            </div>
                            <p className="text-sm text-gray-600">
                              Define requirements for question selection. The system will automatically suggest questions matching each requirement.
                            </p>

                            {/* Blueprint Requirements List */}
                            {blueprint && blueprint.requirements.length > 0 && (
                              <div className="space-y-3">
                                <h4 className="text-sm font-semibold text-gray-700">Blueprint Requirements:</h4>
                                {blueprint.requirements.map((req: any) => {
                                  const selectedForReq = selectedQuestions.filter(qId => {
                                    const q = availableQuestions.find(qq => qq.id === qId);
                                    if (!q) return false;
                                    const standardMatch = q.standard?.includes(req.standard) || false;
                                    const dokMatch = !req.dokLevel || (Array.isArray(req.dokLevel) 
                                      ? req.dokLevel.includes(q.dokLevel || 0)
                                      : q.dokLevel === req.dokLevel);
                                    const typeMatch = !req.questionType || (Array.isArray(req.questionType)
                                      ? req.questionType.includes(q.questionType || 'MCQ')
                                      : q.questionType === req.questionType);
                                    const difficultyMatch = !req.difficultyRange || (
                                      q.difficultyLevel >= req.difficultyRange.min &&
                                      q.difficultyLevel <= req.difficultyRange.max
                                    );
                                    const focusMatch = !req.standardFocus || q.standardFocus?.toLowerCase().includes(req.standardFocus.toLowerCase());
                                    
                                    return standardMatch && dokMatch && typeMatch && difficultyMatch && focusMatch;
                                  }).length;
                                  
                                  return (
                                    <div key={req.id} className="bg-white rounded-lg p-4 border border-indigo-200">
                                      <div className="flex items-center justify-between mb-2">
                                        <div className="flex items-center space-x-2">
                                          <span className="font-medium text-gray-900">{req.standard}</span>
                                          <span className="text-sm text-gray-500">({req.count} questions needed)</span>
                                        </div>
                                        <div className="flex items-center space-x-2">
                                          <div className={`px-2 py-1 rounded text-xs font-medium ${
                                            selectedForReq >= req.count 
                                              ? 'bg-green-100 text-green-800' 
                                              : selectedForReq > 0
                                              ? 'bg-yellow-100 text-yellow-800'
                                              : 'bg-gray-100 text-gray-800'
                                          }`}>
                                            {selectedForReq} / {req.count}
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const newReq = blueprint.requirements.filter((r: any) => r.id !== req.id);
                                              setBlueprint(newReq.length > 0 ? { ...blueprint, requirements: newReq, totalQuestions: newReq.reduce((sum: number, r: any) => sum + r.count, 0) } : null);
                                            }}
                                            className="text-red-600 hover:text-red-800"
                                          >
                                            <X className="h-4 w-4" />
                                          </button>
                                        </div>
                                      </div>
                                      <div className="flex flex-wrap gap-2 text-xs text-gray-600">
                                        {req.dokLevel && (
                                          <span className="px-2 py-1 bg-blue-50 rounded">
                                            DOK: {Array.isArray(req.dokLevel) ? req.dokLevel.join(', ') : req.dokLevel}
                                          </span>
                                        )}
                                        {req.questionType && (
                                          <span className="px-2 py-1 bg-purple-50 rounded">
                                            Type: {Array.isArray(req.questionType) ? req.questionType.join(', ') : req.questionType}
                                          </span>
                                        )}
                                        {req.difficultyRange && (
                                          <span className="px-2 py-1 bg-orange-50 rounded">
                                            Difficulty: {req.difficultyRange.min}-{req.difficultyRange.max}
                                          </span>
                                        )}
                                        {req.standardFocus && (
                                          <span className="px-2 py-1 bg-green-50 rounded">
                                            Focus: {req.standardFocus}
                                          </span>
                                        )}
                                      </div>
                                      <div className="mt-2">
                                        <div className="w-full bg-gray-200 rounded-full h-2">
                                          <div
                                            className={`h-2 rounded-full transition-all ${
                                              selectedForReq >= req.count
                                                ? 'bg-green-500'
                                                : selectedForReq > 0
                                                ? 'bg-yellow-500'
                                                : 'bg-gray-300'
                                            }`}
                                            style={{ width: `${Math.min(100, (selectedForReq / req.count) * 100)}%` }}
                                          />
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Add Requirement Form */}
                            <div className="bg-white rounded-lg p-4 border border-indigo-200">
                              <h4 className="text-sm font-semibold text-gray-700 mb-3">Add Requirement</h4>
                              <div className="space-y-3">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Standard Code *</label>
                                    <input
                                      type="text"
                                      id="newReqStandard"
                                      placeholder="e.g., RL.4.1, CCSS.ELA-LITERACY.RL.4.1"
                                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Number of Questions *</label>
                                    <input
                                      type="number"
                                      id="newReqCount"
                                      min="1"
                                      placeholder="e.g., 10"
                                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                  </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">DOK Level (Optional)</label>
                                    <select
                                      id="newReqDok"
                                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    >
                                      <option value="">Any DOK Level</option>
                                      <option value="1">DOK Level 1</option>
                                      <option value="2">DOK Level 2</option>
                                      <option value="3">DOK Level 3</option>
                                      <option value="4">DOK Level 4</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Question Type (Optional)</label>
                                    <select
                                      id="newReqType"
                                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    >
                                      <option value="">Any Type</option>
                                      <option value="MCQ">MCQ</option>
                                      <option value="MultipleSelect">Multiple Select</option>
                                      <option value="TrueFalse">True/False</option>
                                      <option value="ShortAnswer">Short Answer</option>
                                      <option value="Essay">Essay</option>
                                      <option value="Matching">Matching</option>
                                      <option value="FillInBlank">Fill in Blank</option>
                                    </select>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const standardInput = document.getElementById('newReqStandard') as HTMLInputElement;
                                    const countInput = document.getElementById('newReqCount') as HTMLInputElement;
                                    const dokSelect = document.getElementById('newReqDok') as HTMLSelectElement;
                                    const typeSelect = document.getElementById('newReqType') as HTMLSelectElement;

                                    const standard = standardInput?.value.trim();
                                    const count = countInput?.value ? parseInt(countInput.value) : 0;

                                    if (!standard || !count || count < 1) {
                                      alert('Please provide a standard code and number of questions (at least 1)');
                                      return;
                                    }

                                    const newReq = {
                                      id: `req-${Date.now()}-${Math.random()}`,
                                      standard,
                                      count,
                                      dokLevel: dokSelect?.value ? parseInt(dokSelect.value) : undefined,
                                      questionType: typeSelect?.value || undefined
                                    };

                                    const updatedBlueprint = blueprint || {
                                      id: `blueprint-${Date.now()}`,
                                      name: `Blueprint for ${generalData.title || 'Assessment'}`,
                                      requirements: [],
                                      totalQuestions: 0
                                    };

                                    updatedBlueprint.requirements.push(newReq);
                                    updatedBlueprint.totalQuestions = updatedBlueprint.requirements.reduce((sum: number, r: any) => sum + r.count, 0);

                                    setBlueprint(updatedBlueprint);

                                    standardInput.value = '';
                                    countInput.value = '';
                                    dokSelect.value = '';
                                    typeSelect.value = '';
                                  }}
                                  className="w-full px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors text-sm font-medium"
                                >
                                  <Plus className="h-4 w-4 inline mr-2" />
                                  Add Requirement
                                </button>
                              </div>
                            </div>

                            {/* Auto-Suggest Questions Button */}
                            {blueprint && blueprint.requirements.length > 0 && (
                              <div className="flex items-center justify-between bg-white rounded-lg p-4 border border-indigo-200">
                                <div>
                                  <p className="text-sm font-medium text-gray-900">Blueprint Total: {blueprint.totalQuestions} questions</p>
                                  <p className="text-xs text-gray-500 mt-1">
                                    Selected: {selectedQuestions.length} / {generalData.questionCount} (Blueprint: {blueprint.totalQuestions})
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const suggestions: Record<string, Question[]> = {};
                                    
                                    blueprint.requirements.forEach((req: any) => {
                                      const matchingQuestions = availableQuestions.filter(q => {
                                        if (selectedQuestions.includes(q.id)) return false;
                                        const standardMatch = q.standard?.includes(req.standard) || false;
                                        if (!standardMatch) return false;
                                        if (req.dokLevel) {
                                          if (Array.isArray(req.dokLevel)) {
                                            if (!req.dokLevel.includes(q.dokLevel || 0)) return false;
                                          } else {
                                            if (q.dokLevel !== req.dokLevel) return false;
                                          }
                                        }
                                        if (req.questionType) {
                                          if (Array.isArray(req.questionType)) {
                                            if (!req.questionType.includes(q.questionType || 'MCQ')) return false;
                                          } else {
                                            if (q.questionType !== req.questionType) return false;
                                          }
                                        }
                                        return true;
                                      });
                                      
                                      matchingQuestions.sort((a, b) => {
                                        const aExactMatch = a.standard === req.standard ? 1 : 0;
                                        const bExactMatch = b.standard === req.standard ? 1 : 0;
                                        if (aExactMatch !== bExactMatch) return bExactMatch - aExactMatch;
                                        return a.difficultyLevel - b.difficultyLevel;
                                      });
                                      
                                      suggestions[req.id] = matchingQuestions.slice(0, req.count * 2);
                                    });
                                    
                                    setBlueprintSuggestions(suggestions);
                                  }}
                                  className="flex items-center space-x-2 px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors text-sm font-medium"
                                >
                                  <Sparkles className="h-4 w-4" />
                                  <span>Auto-Suggest Questions</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* AI Question Generator */}
                        {showAiGenerator && selectedQuestions.length < generalData.questionCount && (
                          <div className="bg-gradient-to-br from-purple-50 to-indigo-50 border-2 border-purple-200 rounded-lg p-5 space-y-4">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center space-x-2">
                                <Sparkles className="h-5 w-5 text-purple-600" />
                                <h3 className="text-lg font-semibold text-gray-900">AI Question Generator</h3>
                              </div>
                              <button
                                type="button"
                                onClick={() => setShowAiGenerator(false)}
                                className="text-gray-500 hover:text-gray-700"
                              >
                                <X className="h-5 w-5" />
                              </button>
                            </div>
                            <p className="text-sm text-gray-600">
                              Generate {generalData.questionCount - selectedQuestions.length} question(s) based on your assessment metadata:
                              <span className="font-medium ml-1">
                                {subjects.find(s => s.id === generalData.subjectId)?.name} • {grades.find(g => g.id === generalData.gradeId)?.display_name} • {generalData.assessmentPeriod || 'Assessment'}
                              </span>
                            </p>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                  Question Types Distribution *
                                </label>
                                <p className="text-xs text-gray-500 mb-2">Must sum to {generalData.questionCount - selectedQuestions.length}</p>
                                <div className="space-y-2">
                                  {aiFormData.questionTypes.map((qt, idx) => (
                                    <div key={idx} className="flex items-center space-x-2">
                                      <select
                                        value={qt.type}
                                        onChange={(e) => {
                                          const newTypes = [...aiFormData.questionTypes];
                                          newTypes[idx].type = e.target.value;
                                          setAiFormData({ ...aiFormData, questionTypes: newTypes });
                                        }}
                                        className="flex-1 px-2 py-1.5 text-sm border border-gray-300 rounded-md"
                                      >
                                        <option value="MCQ">MCQ</option>
                                        <option value="MultipleSelect">Multiple Select</option>
                                        <option value="TrueFalse">True/False</option>
                                        <option value="FillInBlank">Fill in Blank</option>
                                        <option value="Matching">Matching</option>
                                        <option value="ShortAnswer">Short Answer</option>
                                        <option value="Essay">Essay</option>
                                      </select>
                                      <input
                                        type="number"
                                        min={1}
                                        value={qt.count}
                                        onChange={(e) => {
                                          const newTypes = [...aiFormData.questionTypes];
                                          newTypes[idx].count = Number(e.target.value);
                                          setAiFormData({ ...aiFormData, questionTypes: newTypes });
                                        }}
                                        className="w-20 px-2 py-1.5 text-sm border border-gray-300 rounded-md"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAiFormData({
                                            ...aiFormData,
                                            questionTypes: aiFormData.questionTypes.filter((_, i) => i !== idx)
                                          });
                                        }}
                                        className="text-red-600 hover:text-red-800"
                                      >
                                        <X className="h-4 w-4" />
                                      </button>
                                    </div>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAiFormData({
                                        ...aiFormData,
                                        questionTypes: [...aiFormData.questionTypes, { type: 'MCQ', count: 1 }]
                                      });
                                    }}
                                    className="flex items-center space-x-1 text-sm text-purple-600 hover:text-purple-800"
                                  >
                                    <Plus className="h-4 w-4" />
                                    <span>Add Type</span>
                                  </button>
                                </div>
                              </div>

                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">DOK Levels *</label>
                                <div className="flex flex-wrap gap-2">
                                  {[1, 2, 3, 4].map(level => (
                                    <label key={level} className="flex items-center space-x-2 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={aiFormData.dokLevels.includes(level)}
                                        onChange={(e) => {
                                          if (e.target.checked) {
                                            setAiFormData({
                                              ...aiFormData,
                                              dokLevels: [...aiFormData.dokLevels, level]
                                            });
                                          } else {
                                            setAiFormData({
                                              ...aiFormData,
                                              dokLevels: aiFormData.dokLevels.filter(l => l !== level)
                                            });
                                          }
                                        }}
                                        className="rounded border-gray-300 text-purple-600"
                                      />
                                      <span className="text-sm">DOK {level}</span>
                                    </label>
                                  ))}
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">Standard Framework (Optional)</label>
                                <input
                                  type="text"
                                  value={aiFormData.standard}
                                  onChange={(e) => setAiFormData({ ...aiFormData, standard: e.target.value })}
                                  placeholder="e.g., CCSS.ELA.RL.4.1"
                                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md"
                                />
                              </div>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">Context/Topic (Optional)</label>
                                <input
                                  type="text"
                                  value={aiFormData.contextTopic}
                                  onChange={(e) => setAiFormData({ ...aiFormData, contextTopic: e.target.value })}
                                  placeholder="e.g., fractions, ecosystems"
                                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md"
                                />
                              </div>
                            </div>

                            {/* Constraints */}
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">Constraints (Optional)</label>
                              <input
                                type="text"
                                value={aiFormData.constraints}
                                onChange={(e) => setAiFormData({ ...aiFormData, constraints: e.target.value })}
                                placeholder="e.g., religion, politics, violence (comma-separated)"
                                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md"
                              />
                              <p className="mt-1 text-xs text-gray-500">
                                Enter words or topics to completely avoid (comma-separated). AI will strictly exclude any questions containing these words or related concepts.
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={handleGenerateQuestions}
                              disabled={aiGenerating}
                              className="w-full px-4 py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700 transition-colors text-sm font-medium disabled:opacity-50 flex items-center justify-center space-x-2"
                            >
                              {aiGenerating ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                  <span>Generating...</span>
                                </>
                              ) : (
                                <>
                                  <Sparkles className="h-4 w-4" />
                                  <span>Generate Questions</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}

                        {/* Generated Questions Review */}
                        {generatedQuestions.length > 0 && (
                          <div className="bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-200 rounded-lg p-5 space-y-4">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center space-x-2">
                                <CheckCircle className="h-5 w-5 text-amber-600" />
                                <h3 className="text-lg font-semibold text-gray-900">Generated Questions Review</h3>
                                <span className="px-2 py-1 bg-amber-100 text-amber-800 rounded text-xs font-medium">
                                  {generatedQuestions.length} pending
                                </span>
                              </div>
                              <div className="flex items-center space-x-2">
                                <button
                                  type="button"
                                  onClick={handleApproveAllGeneratedQuestions}
                                  className="px-3 py-1.5 text-sm font-medium text-green-700 bg-green-50 border border-green-200 rounded-md hover:bg-green-100"
                                >
                                  Approve All
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setGeneratedQuestions([])}
                                  className="text-gray-500 hover:text-gray-700"
                                >
                                  <X className="h-5 w-5" />
                                </button>
                              </div>
                            </div>
                            <p className="text-sm text-gray-600">
                              Review and approve AI-generated questions. Approved questions will be added to the question bank and selected for this assessment.
                            </p>

                            <div className="space-y-3 max-h-[400px] overflow-y-auto">
                              {generatedQuestions.map((question, index) => (
                                <div key={index} className="bg-white rounded-lg p-4 border border-amber-200">
                                  <div className="flex items-start justify-between">
                                    <div className="flex-1">
                                      <div className="flex items-center space-x-2 mb-2">
                                        <span className={`text-xs px-2 py-0.5 rounded ${
                                          question.questionType === 'MCQ' ? 'bg-blue-100 text-blue-700' :
                                          question.questionType === 'TrueFalse' ? 'bg-green-100 text-green-700' :
                                          'bg-gray-100 text-gray-700'
                                        }`}>
                                          {question.questionType}
                                        </span>
                                        <span className="text-xs text-gray-500">DOK {question.dokLevel || 1}</span>
                                        <span className="text-xs px-2 py-0.5 bg-amber-100 text-amber-700 rounded">Draft</span>
                                      </div>
                                      <p className="text-sm text-gray-900" dangerouslySetInnerHTML={{ __html: question.questionText }} />
                                      {question.options && question.options.length > 0 && (
                                        <div className="mt-2 space-y-1">
                                          {question.options.map((opt: string, idx: number) => (
                                            <div key={idx} className="text-xs text-gray-600 flex items-center space-x-2">
                                              <span className="font-medium">{String.fromCharCode(65 + idx)}.</span>
                                              <span dangerouslySetInnerHTML={{ __html: opt }} />
                                              {idx === (question.correctAnswer !== undefined ? question.correctAnswer : question.correctOptionIndex) && (
                                                <CheckCircle className="h-3 w-3 text-green-500" />
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                    <div className="flex items-center space-x-2 ml-4">
                                      <button
                                        type="button"
                                        onClick={() => handleApproveGeneratedQuestion(question, index)}
                                        className="p-2 text-green-600 hover:bg-green-50 rounded-md"
                                        title="Approve"
                                      >
                                        <CheckCircle className="h-5 w-5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRejectGeneratedQuestion(question, index)}
                                        className="p-2 text-red-600 hover:bg-red-50 rounded-md"
                                        title="Reject"
                                      >
                                        <X className="h-5 w-5" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Live duration meter */}
                        {selectedQuestions.length > 0 && (() => {
                          const computedSec = selectedQuestions.reduce((sum, qId) => {
                            const q = availableQuestions.find(qq => qq.id === qId);
                            return sum + (Number(q?.expectedTimeSec) || 30);
                          }, 0);
                          
                          const bufferPercent = generalData.bufferPercent ?? 0;
                          const bufferSec = Math.round(computedSec * (bufferPercent / 100));
                          const finalDurationSec = computedSec + bufferSec;
                          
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
                              
                              <div className="bg-white rounded-lg p-4 border border-blue-200">
                                <div className="text-xs text-gray-500 mb-1">Final Duration</div>
                                <div className="text-2xl font-bold text-blue-700">
                                  {formatMin(finalDurationSec)}
                                </div>
                                <div className="text-xs text-gray-600 mt-1">
                                  = {formatMin(computedSec)} (questions) + {formatMin(bufferSec)} ({bufferPercent}% buffer)
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Assessment Warnings */}
                        {selectedQuestions.length > 0 && (
                          <AssessmentWarnings
                            selectedQuestions={availableQuestions.filter(q => selectedQuestions.includes(q.id))}
                            targetDurationSec={generalData.timeLimitMinutes ? generalData.timeLimitMinutes * 60 : null}
                            computedDurationSec={selectedQuestions.reduce((sum, qId) => {
                              const q = availableQuestions.find(qq => qq.id === qId);
                              return sum + (Number(q?.expectedTimeSec) || 30);
                            }, 0)}
                            bufferPercent={generalData.bufferPercent}
                          />
                        )}

                        {/* Search and Filters */}
                        <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 space-y-4">
                          {/* Header with Toggle Button */}
                          <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center space-x-2">
                              <Filter className="h-4 w-4 text-gray-600" />
                              <h3 className="text-sm font-semibold text-gray-700">Filters</h3>
                            </div>
                            <button
                              type="button"
                              onClick={() => setFiltersExpanded(!filtersExpanded)}
                              className="flex items-center space-x-1 text-xs text-gray-600 hover:text-gray-800 transition-colors"
                            >
                              <span>{filtersExpanded ? 'Show Less' : 'Show More'}</span>
                              {filtersExpanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                          </div>

                          {/* Search - Always Visible */}
                          <div className="relative">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                            <input
                              type="text"
                              placeholder="Search questions..."
                              value={searchTerm}
                              onChange={(e) => setSearchTerm(e.target.value)}
                              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            />
                          </div>
                          
                          {/* Question Type Filter - Always Visible */}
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

                          {/* Advanced Filters - Collapsible */}
                          {filtersExpanded && (
                            <div className="space-y-4 pt-4 border-t border-gray-200">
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

                              {/* Advanced Filters - Standard, Standard Focus, Time */}
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-gray-200">
                                {/* Standard Filter */}
                                <div>
                                  <label className="block text-xs font-medium text-gray-700 mb-2">
                                    <div className="flex items-center space-x-1">
                                      <BookOpen className="h-3 w-3" />
                                      <span>Standard Code</span>
                                    </div>
                                  </label>
                                  <input
                                    type="text"
                                    value={filterStandard}
                                    onChange={(e) => setFilterStandard(e.target.value)}
                                    placeholder="e.g., CCSS.ELA-LITERACY.RL.4.1"
                                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                  />
                                </div>

                                {/* Standard Focus Filter */}
                                <div>
                                  <label className="block text-xs font-medium text-gray-700 mb-2">
                                    <div className="flex items-center space-x-1">
                                      <Tag className="h-3 w-3" />
                                      <span>Standard Focus</span>
                                    </div>
                                  </label>
                                  <input
                                    type="text"
                                    value={filterStandardFocus}
                                    onChange={(e) => setFilterStandardFocus(e.target.value)}
                                    placeholder="e.g., evidence, inference, modeling"
                                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                  />
                                </div>

                                {/* Expected Time Range */}
                                <div>
                                  <label className="block text-xs font-medium text-gray-700 mb-2">
                                    <div className="flex items-center space-x-1">
                                      <Clock className="h-3 w-3" />
                                      <span>Expected Time (seconds)</span>
                                    </div>
                                  </label>
                                  <div className="flex items-center space-x-2">
                                    <input
                                      type="number"
                                      min="1"
                                      value={filterExpectedTimeMin}
                                      onChange={(e) => setFilterExpectedTimeMin(e.target.value)}
                                      placeholder="Min"
                                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                    />
                                    <span className="text-gray-500">-</span>
                                    <input
                                      type="number"
                                      min="1"
                                      value={filterExpectedTimeMax}
                                      onChange={(e) => setFilterExpectedTimeMax(e.target.value)}
                                      placeholder="Max"
                                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                    />
                                  </div>
                                </div>

                                {/* Time Source Filter */}
                                <div>
                                  <label className="block text-xs font-medium text-gray-700 mb-2">
                                    Time Source
                                  </label>
                                  <select
                                    value={filterTimeSource}
                                    onChange={(e) => setFilterTimeSource(e.target.value)}
                                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                  >
                                    <option value="all">All Sources</option>
                                    <option value="author">Author</option>
                                    <option value="AI">AI</option>
                                    <option value="empirical">Empirical</option>
                                    <option value="none">None</option>
                                  </select>
                                </div>

                                {/* Lexile range (English only) */}
                                {subjects.find(s => s.id === generalData.subjectId)?.name?.toLowerCase().includes('english') && (
                                  <>
                                    <div>
                                      <label className="block text-xs font-medium text-gray-700 mb-2">
                                        Lexile Min
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        max={2000}
                                        value={filterLexileMin}
                                        onChange={(e) => setFilterLexileMin(e.target.value)}
                                        placeholder="Min"
                                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-xs font-medium text-gray-700 mb-2">
                                        Lexile Max
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        max={2000}
                                        value={filterLexileMax}
                                        onChange={(e) => setFilterLexileMax(e.target.value)}
                                        placeholder="Max"
                                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                      />
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Questions List */}
                        <div className="space-y-2 max-h-[500px] overflow-y-auto">
                          {filteredQuestions.map((question, index) => {
                            const isSelected = selectedQuestions.includes(question.id);
                            return (
                              <div
                                key={question.id}
                                onClick={() => toggleQuestionSelection(question.id)}
                                className={`p-4 border rounded-lg cursor-pointer transition-colors ${
                                  isSelected 
                                    ? 'border-blue-500 bg-blue-50' 
                                    : 'border-gray-200 hover:bg-gray-50'
                                }`}
                              >
                                <div className="flex items-start space-x-3">
                                  <div className={`flex-shrink-0 w-6 h-6 rounded border-2 flex items-center justify-center ${
                                    isSelected 
                                      ? 'border-blue-500 bg-blue-500' 
                                      : 'border-gray-300'
                                  }`}>
                                    {isSelected && <CheckCircle2 className="h-4 w-4 text-white" />}
                                  </div>
                                  <div className="flex-1">
                                    <div className="flex items-center space-x-2 mb-1">
                                      <span className="text-xs font-medium text-gray-500">Q{index + 1}</span>
                                      <span className={`text-xs px-2 py-0.5 rounded ${
                                        question.questionType === 'MCQ' ? 'bg-blue-100 text-blue-700' :
                                        question.questionType === 'TrueFalse' ? 'bg-green-100 text-green-700' :
                                        question.questionType === 'FillInBlank' ? 'bg-purple-100 text-purple-700' :
                                        'bg-gray-100 text-gray-700'
                                      }`}>
                                        {question.questionType}
                                      </span>
                                      <span className="text-xs text-gray-500">DOK {question.dokLevel || 1}</span>
                                      {question.expectedTimeSec && (
                                        <span className="text-xs text-gray-500 flex items-center">
                                          <Clock className="h-3 w-3 mr-1" />
                                          {question.expectedTimeSec}s
                                        </span>
                                      )}
                                      {question.timeSource === 'AI' && (
                                        <span className="text-xs px-2 py-0.5 rounded bg-purple-100 text-purple-700 border border-purple-300">
                                          AI
                                        </span>
                                      )}
                                      {subjects.find(s => s.id === generalData.subjectId)?.name?.toLowerCase().includes('english') && (question as any).lexile != null && (
                                        <span className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-800" title="K12 Lexile">
                                          {(question as any).lexile}L
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-sm text-gray-900 line-clamp-2" dangerouslySetInnerHTML={{ __html: question.questionText }} />
                                    {question.standard && (
                                      <p className="text-xs text-gray-500 mt-1">{question.standard}</p>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {filteredQuestions.length === 0 && (
                          <div className="text-center py-12 text-gray-500">
                            <FileQuestion className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                            <p>No questions match your filters.</p>
                          </div>
                        )}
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

                {/* Assign Step */}
                {currentStep === 'assign' && (
                  <div className="space-y-6">
                    <div className="mb-6">
                      <h2 className="text-2xl font-bold text-gray-900">Assign to Students</h2>
                      <p className="text-gray-600 mt-1">Select schools, grades, or specific students</p>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {/* Schools */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Schools</label>
                        <div className="border border-gray-200 rounded-lg p-3 max-h-48 overflow-y-auto space-y-2">
                          {schools.map(school => (
                            <label key={school.id} className="flex items-center space-x-2 cursor-pointer hover:bg-gray-50 p-1 rounded">
                              <input
                                type="checkbox"
                                checked={assignData.selectedSchools.includes(school.id)}
                                onChange={() => toggleSchool(school.id)}
                                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                              />
                              <span className="text-sm text-gray-700">{school.name}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      {/* Grades */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Grades</label>
                        <div className="border border-gray-200 rounded-lg p-3 max-h-48 overflow-y-auto space-y-2">
                          {grades.map(grade => (
                            <label key={grade.id} className="flex items-center space-x-2 cursor-pointer hover:bg-gray-50 p-1 rounded">
                              <input
                                type="checkbox"
                                checked={assignData.selectedGrades.includes(grade.id)}
                                onChange={() => toggleGrade(grade.id)}
                                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                              />
                              <span className="text-sm text-gray-700">{grade.display_name}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      {/* Dates */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Start Date</label>
                        <input
                          type="date"
                          value={assignData.startDate}
                          onChange={(e) => handleAssignChange('startDate', e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">End Date</label>
                        <input
                          type="date"
                          value={assignData.endDate}
                          onChange={(e) => handleAssignChange('endDate', e.target.value)}
                          className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                            errors.endDate ? 'border-red-300' : 'border-gray-300'
                          }`}
                        />
                        {errors.endDate && <p className="mt-1 text-sm text-red-600">{errors.endDate}</p>}
                      </div>
                    </div>

                    {/* Students Search & Selection */}
                    <div className="mt-6">
                      <div className="flex items-center justify-between mb-2">
                        <label className="block text-sm font-medium text-gray-700">
                          Specific Students (Optional)
                          <span className="text-gray-400 font-normal ml-2">
                            {assignData.selectedStudents.length} selected
                          </span>
                        </label>
                        <div className="flex space-x-2">
                          <button
                            onClick={selectAllFilteredStudents}
                            className="text-xs text-blue-600 hover:text-blue-800"
                          >
                            Select All Filtered
                          </button>
                          <span className="text-gray-300">|</span>
                          <button
                            onClick={clearAllStudentSelections}
                            className="text-xs text-red-600 hover:text-red-800"
                          >
                            Clear All
                          </button>
                        </div>
                      </div>
                      
                      <div className="relative mb-3">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                        <input
                          type="text"
                          placeholder="Search students by name or username..."
                          value={studentSearchQuery}
                          onChange={(e) => setStudentSearchQuery(e.target.value)}
                          className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        />
                      </div>

                      <div className="border border-gray-200 rounded-lg max-h-64 overflow-y-auto">
                        {filteredStudents.length === 0 ? (
                          <p className="p-4 text-sm text-gray-500 text-center">No students found</p>
                        ) : (
                          <div className="divide-y divide-gray-100">
                            {filteredStudents.map(student => (
                              <label key={student.id} className="flex items-center space-x-3 p-3 hover:bg-gray-50 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={assignData.selectedStudents.includes(student.id)}
                                  onChange={() => toggleStudent(student.id)}
                                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                />
                                <div className="flex-1">
                                  <p className="text-sm font-medium text-gray-900">
                                    {student.first_name} {student.last_name}
                                  </p>
                                  <p className="text-xs text-gray-500">{student.username}</p>
                                </div>
                              </label>
                            ))}
                          </div>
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
                        className="px-6 py-2 text-sm font-medium text-white bg-green-600 rounded-md hover:bg-green-700 disabled:opacity-50 flex items-center space-x-2"
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Saving...</span>
                          </>
                        ) : (
                          <>
                            <Save className="h-4 w-4" />
                            <span>Save Changes</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          </div>
        </main>
      </div>

      {/* Success Popup */}
      {showSuccessPopup && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-sm mx-4 text-center">
            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle className="h-6 w-6 text-green-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Assignment Updated!</h3>
            <p className="text-gray-600 text-sm">
              The assignment has been successfully updated.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default EditAssessmentPage;
