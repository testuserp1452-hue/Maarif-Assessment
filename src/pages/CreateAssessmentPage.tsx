import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Grade, Subject, School, Question, Blueprint, BlueprintRequirement, QuestionType, Competency } from '../types';
import { gradesAPI, subjectsAPI, schoolsAPI, adminAPI, assignmentsAPI, studentsAPI, teacherDashboardAPI, schoolDashboardAPI } from '../services/api';
import Navigation from '../components/Navigation';
import AdminSidebar from '../components/AdminSidebar';
import TeacherSidebar from '../components/TeacherSidebar';
import RichTextEditor from '../components/RichTextEditor';
import { ArrowLeft, Clock, Hash, Save, Zap, List, Info, FileQuestion, Users, ChevronRight, CheckCircle, FileDown, Filter, CheckCircle2, Type, FileText, ArrowLeftRight, Droplets, Sparkles, Loader2, X, Plus, Edit, CheckCircle2 as CheckCircleIcon, Tag, BookOpen, Search, ChevronDown, ChevronUp, Target, CheckCircle as CheckCircleIcon2, RefreshCw } from 'lucide-react';
import AssessmentWarnings from '../components/AssessmentWarnings';
import ItemSwapSuggestions from '../components/ItemSwapSuggestions';
import CompetencySelectorModal from '../components/CompetencySelectorModal';
import StandardFocusSelectorModal from '../components/StandardFocusSelectorModal';
import { exportAssessmentToPDF } from '../utils/pdfExport';
import { exportOfflineAssessmentZip } from '../utils/offlineAssessmentExport';
import { getGradeNumber, getLexileRangeForGrade } from '../utils/lexileK12';

type AssessmentMode = 'Standard' | 'Adaptive';

type Step = 'general' | 'questions' | 'assign';

// Edit Generated Question Form Component
const EditGeneratedQuestionForm = ({ question, onSave, onCancel }: { question: any; onSave: (edited: any) => void; onCancel: () => void }) => {
  const [editedQuestion, setEditedQuestion] = useState<any>({ ...question });

  const handleChange = (field: string, value: any) => {
    setEditedQuestion((prev: any) => ({ ...prev, [field]: value }));
  };

  const handleOptionChange = (index: number, value: string) => {
    const newOptions = [...(editedQuestion.options || [])];
    newOptions[index] = value;
    setEditedQuestion((prev: any) => ({ ...prev, options: newOptions }));
  };

  const handleAddOption = () => {
    const newOptions = [...(editedQuestion.options || []), ''];
    setEditedQuestion((prev: any) => ({ ...prev, options: newOptions }));
  };

  const handleRemoveOption = (index: number) => {
    const newOptions = editedQuestion.options.filter((_: any, i: number) => i !== index);
    setEditedQuestion((prev: any) => ({ ...prev, options: newOptions }));
  };

  const handleCorrectAnswerChange = (value: any) => {
    setEditedQuestion((prev: any) => ({ ...prev, correctAnswer: value }));
  };

  return (
    <div className="space-y-4">
      {/* Question Type */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Question Type</label>
        <input
          type="text"
          value={editedQuestion.questionType || ''}
          disabled
          className="w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-50 text-gray-600"
        />
      </div>

      {/* DOK Level */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">DOK Level</label>
        <select
          value={editedQuestion.dokLevel || 1}
          onChange={(e) => handleChange('dokLevel', parseInt(e.target.value))}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        >
          <option value={1}>1 - Recall</option>
          <option value={2}>2 - Skill/Concept</option>
          <option value={3}>3 - Strategic Thinking</option>
          <option value={4}>4 - Extended Thinking</option>
        </select>
      </div>

      {/* Question Text */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Question Text</label>
        <RichTextEditor
          value={editedQuestion.questionText || ''}
          onChange={(value) => handleChange('questionText', value)}
          placeholder="Enter question text... You can add images, videos, audio, and format text."
        />
      </div>

      {/* Options (for MCQ, MultipleSelect, TrueFalse) */}
      {(editedQuestion.questionType === 'MCQ' || editedQuestion.questionType === 'MultipleSelect' || editedQuestion.questionType === 'TrueFalse') && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Options</label>
          <div className="space-y-2">
            {(editedQuestion.options || []).map((option: string, index: number) => (
              <div key={index} className="flex items-center space-x-2">
                <input
                  type="radio"
                  name="correctAnswer"
                  checked={editedQuestion.correctAnswer === index || editedQuestion.correctAnswer === (index === 0 ? 'true' : 'false')}
                  onChange={() => {
                    if (editedQuestion.questionType === 'TrueFalse') {
                      handleCorrectAnswerChange(index === 0 ? 'true' : 'false');
                    } else {
                      handleCorrectAnswerChange(index);
                    }
                  }}
                  className="text-blue-600 focus:ring-blue-500"
                />
                <input
                  type="text"
                  value={option}
                  onChange={(e) => handleOptionChange(index, e.target.value)}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder={`Option ${index + 1}`}
                />
                {editedQuestion.questionType !== 'TrueFalse' && editedQuestion.options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(index)}
                    className="text-red-600 hover:text-red-800"
                  >
                    <X className="h-5 w-5" />
                  </button>
                )}
              </div>
            ))}
            {editedQuestion.questionType !== 'TrueFalse' && (
              <button
                type="button"
                onClick={handleAddOption}
                className="flex items-center space-x-1 text-sm text-blue-600 hover:text-blue-800"
              >
                <Plus className="h-4 w-4" />
                <span>Add Option</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Fill in Blank */}
      {editedQuestion.questionType === 'FillInBlank' && editedQuestion.fillInBlanks && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Fill-in Blanks</label>
          <div className="space-y-2">
            {editedQuestion.fillInBlanks.map((blank: any, index: number) => (
              <div key={index} className="flex items-center space-x-2">
                <input
                  type="text"
                  value={blank.text || ''}
                  onChange={(e) => {
                    const newBlanks = [...editedQuestion.fillInBlanks];
                    newBlanks[index] = { ...blank, text: e.target.value };
                    setEditedQuestion((prev: any) => ({ ...prev, fillInBlanks: newBlanks }));
                  }}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder={`Blank ${index + 1}`}
                />
                <input
                  type="number"
                  value={blank.correctIndex || 0}
                  onChange={(e) => {
                    const newBlanks = [...editedQuestion.fillInBlanks];
                    newBlanks[index] = { ...blank, correctIndex: parseInt(e.target.value) };
                    setEditedQuestion((prev: any) => ({ ...prev, fillInBlanks: newBlanks }));
                  }}
                  className="w-20 px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="Correct"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Matching Pairs */}
      {editedQuestion.questionType === 'Matching' && editedQuestion.matchingPairs && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Matching Pairs</label>
          <div className="space-y-2">
            {editedQuestion.matchingPairs.map((pair: any, index: number) => (
              <div key={index} className="flex items-center space-x-2">
                <input
                  type="text"
                  value={pair.leftItem || ''}
                  onChange={(e) => {
                    const newPairs = [...editedQuestion.matchingPairs];
                    newPairs[index] = { ...pair, leftItem: e.target.value };
                    setEditedQuestion((prev: any) => ({ ...prev, matchingPairs: newPairs }));
                  }}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder={`Left item ${index + 1}`}
                />
                <span className="text-gray-500">→</span>
                <input
                  type="text"
                  value={pair.rightItem || ''}
                  onChange={(e) => {
                    const newPairs = [...editedQuestion.matchingPairs];
                    newPairs[index] = { ...pair, rightItem: e.target.value };
                    setEditedQuestion((prev: any) => ({ ...prev, matchingPairs: newPairs }));
                  }}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder={`Right item ${index + 1}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Standard */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Standard</label>
        <input
          type="text"
          value={editedQuestion.standard || ''}
          onChange={(e) => handleChange('standard', e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          placeholder="e.g., CCSS.ELA-LITERACY.RL.3.1"
        />
      </div>

      {/* Standard Focus */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Standard Focus (Optional)</label>
        <input
          type="text"
          value={editedQuestion.standardFocus || ''}
          onChange={(e) => handleChange('standardFocus', e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          placeholder="e.g., evidence, inference, modeling"
        />
        <p className="mt-1 text-xs text-gray-500">Sub-parameter/focus area within the standard</p>
      </div>

      {/* Content Focus */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Content Focus</label>
        <input
          type="text"
          value={editedQuestion.contentFocus || ''}
          onChange={(e) => handleChange('contentFocus', e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          placeholder="e.g., Main idea, Character analysis"
        />
      </div>

      {/* Feedback Correct */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Feedback for Correct Answer (Optional)</label>
        <textarea
          value={editedQuestion.feedbackCorrect || ''}
          onChange={(e) => handleChange('feedbackCorrect', e.target.value)}
          rows={2}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          placeholder="Encouraging feedback shown when student answers correctly..."
        />
      </div>

      {/* Feedback Incorrect */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Feedback for Incorrect Answer (Optional)</label>
        <textarea
          value={editedQuestion.feedbackIncorrect || ''}
          onChange={(e) => handleChange('feedbackIncorrect', e.target.value)}
          rows={2}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          placeholder="Constructive feedback explaining common misconceptions..."
        />
      </div>

      {/* Expected Time */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Expected Time (seconds)</label>
        <input
          type="number"
          value={editedQuestion.expectedTimeSec || 30}
          onChange={(e) => handleChange('expectedTimeSec', parseInt(e.target.value) || 30)}
          min={1}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
      </div>

      {/* Max Time (Optional) */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Max Time (seconds) - Optional</label>
        <input
          type="number"
          value={editedQuestion.maxTimeSec || ''}
          onChange={(e) => handleChange('maxTimeSec', e.target.value ? parseInt(e.target.value) : undefined)}
          min={editedQuestion.expectedTimeSec || 30}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          placeholder="Optional"
        />
      </div>

      {/* Description (for ShortAnswer/Essay) */}
      {(editedQuestion.questionType === 'ShortAnswer' || editedQuestion.questionType === 'Essay') && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Description/Instructions</label>
          <textarea
            value={editedQuestion.description || ''}
            onChange={(e) => handleChange('description', e.target.value)}
            rows={3}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="Additional instructions for students..."
          />
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex items-center justify-end space-x-3 pt-4 border-t">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => onSave(editedQuestion)}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700"
        >
          Save Changes
        </button>
      </div>
    </div>
  );
};

interface GeneralFormData {
  title: string;
  description: string;
  subjectId: number;
  gradeId: number;
  purpose?: 'EXAM' | 'PRACTICE';
  /** Optional time limit. If not set, will be auto-computed from question times + buffer */
  timeLimitMinutes: number | null;
  questionCount: number;
  difficultyLevel: number;
  questionSequence: 'fixed' | 'random';
  optionSequence: 'fixed' | 'random';
  assessmentPeriod?: 'BOY' | 'EOY' | 'Other'; // Only for Standard mode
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
  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;
  const isTeacherMode = (user?.role || '').toLowerCase() === 'teacher';
  const isSchoolMode = (user?.role || '').toLowerCase() === 'school';
  const isScopeLimited = isTeacherMode || isSchoolMode;

  const navigate = useNavigate();
  const [mode, setMode] = useState<AssessmentMode | null>(null);
  const [currentStep, setCurrentStep] = useState<Step>('general');
  const [grades, setGrades] = useState<Grade[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [studentsLoading, setStudentsLoading] = useState(false);
  
  // Form data
  const [generalData, setGeneralData] = useState<GeneralFormData>({
    title: '',
    description: '',
    subjectId: 0,
    gradeId: 0,
    // Default purpose based on current auth role (avoid JSON.parse(null) type issues)
    purpose: isTeacherMode ? 'PRACTICE' : 'EXAM',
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
  
  // AI Generation state
  const [aiGenerating, setAiGenerating] = useState(false);
  const [showAiGenerator, setShowAiGenerator] = useState(false);
  const [generatedQuestions, setGeneratedQuestions] = useState<any[]>([]);
  const [editingGeneratedQuestion, setEditingGeneratedQuestion] = useState<{ question: any; index: number } | null>(null);
  const [refactorDuplicateLoadingIdx, setRefactorDuplicateLoadingIdx] = useState<number | null>(null);
  const [aiFormData, setAiFormData] = useState({
    questionTypes: [] as Array<{ type: string; count: number }>,
    dokLevels: [] as number[],
    standard: '',
    contextTopic: '',
    difficultyRange: '',
    constraints: '',
    lexileMin: '' as string,
    lexileMax: '' as string
  });
  
  // Search and Filter states
  const [searchTerm, setSearchTerm] = useState<string>(''); // Search term for question text
  const [filtersExpanded, setFiltersExpanded] = useState<boolean>(false); // Whether filters section is expanded
  const [filterQuestionType, setFilterQuestionType] = useState<string[]>([]); // Array of selected question types
  const [filterDokLevel, setFilterDokLevel] = useState<number | 'all'>('all'); // 'all', 1, 2, 3, 4
  const [filterDifficulty, setFilterDifficulty] = useState<string | 'all'>('all'); // 'all' or difficulty range like '100-150'
  const [filterExpectedTimeMin, setFilterExpectedTimeMin] = useState<string>(''); // Min expected time (seconds)
  const [filterExpectedTimeMax, setFilterExpectedTimeMax] = useState<string>(''); // Max expected time (seconds)
  const [filterTimeSource, setFilterTimeSource] = useState<string | 'all'>('all'); // 'all', 'author', 'AI', 'empirical'
  const [filterLexileMin, setFilterLexileMin] = useState<string>(''); // Lexile min (English)
  const [filterLexileMax, setFilterLexileMax] = useState<string>(''); // Lexile max (English)
  
  // Blueprint state
  const [showBlueprintBuilder, setShowBlueprintBuilder] = useState<boolean>(false);
  const [blueprint, setBlueprint] = useState<Blueprint | null>(null);
  const [blueprintSuggestions, setBlueprintSuggestions] = useState<Record<string, Question[]>>({}); // Map requirement ID to suggested questions

  // Teacher safety rails: lock purpose to PRACTICE and remove AI/Blueprint UI state.
  useEffect(() => {
    if (!isTeacherMode) return;
    setGeneralData(prev => ({ ...prev, purpose: 'PRACTICE' }));
    setShowAiGenerator(false);
    setShowBlueprintBuilder(false);
    setBlueprint(null);
    setBlueprintSuggestions({});
  }, [isTeacherMode]);
  
  // Add state for context tracking
  const [modalContext, setModalContext] = useState<'blueprint' | 'ai' | 'filter'>('blueprint');
  
  // Competency selector state
  const [showCompetencySelector, setShowCompetencySelector] = useState<boolean>(false);
  const [selectedCompetencies, setSelectedCompetencies] = useState<Competency[]>([]);
  const [aiSelectedCompetencies, setAiSelectedCompetencies] = useState<Competency[]>([]);
  
  // Standard focus selector state
  const [showStandardFocusSelector, setShowStandardFocusSelector] = useState<boolean>(false);
  const [selectedFocusAreas, setSelectedFocusAreas] = useState<string[]>([]);
  const [aiSelectedFocusAreas, setAiSelectedFocusAreas] = useState<string[]>([]);
  
  // Filter-specific selector state
  const [filterSelectedCompetencies, setFilterSelectedCompetencies] = useState<Competency[]>([]);
  const [filterSelectedFocusAreas, setFilterSelectedFocusAreas] = useState<string[]>([]);
  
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
  const [showSuccessPopup, setShowSuccessPopup] = useState(false);
  const [createdAssignmentId, setCreatedAssignmentId] = useState<number | null>(null);
  
  // Alert Modal state
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [alertMessage, setAlertMessage] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (mode === 'Standard' && (currentStep as Step) === 'questions' && generalData.subjectId && generalData.gradeId) {
      loadQuestions();
    }
  }, [mode, currentStep, generalData.subjectId, generalData.gradeId]);

  // Auto-select grade in Assign step based on General Settings
  useEffect(() => {
    if (currentStep === 'assign' && generalData.gradeId) {
      // Automatically select the grade from General Settings
      if (!assignData.selectedGrades.includes(generalData.gradeId)) {
        setAssignData(prev => ({
          ...prev,
          selectedGrades: [generalData.gradeId]
        }));
      }
    }
  }, [currentStep, generalData.gradeId]);

  // Autofill Lexile Min/Max from K12 chart when subject is English and grade is selected (Create Assessment AI generator)
  useEffect(() => {
    const subjectName = subjects.find(s => s.id === generalData.subjectId)?.name || '';
    if (!subjectName.toLowerCase().includes('english') || !generalData.gradeId) return;
    const grade = grades.find(g => g.id === generalData.gradeId);
    const gradeNum = getGradeNumber(grade);
    const range = getLexileRangeForGrade(gradeNum ?? null);
    if (range) {
      setAiFormData(prev => ({
        ...prev,
        lexileMin: String(range.min),
        lexileMax: String(range.max)
      }));
    }
  }, [generalData.subjectId, generalData.gradeId, subjects, grades]);

  // Filter students based on search query and selected schools/grades
  useEffect(() => {
    // When admin in Assign step, we fetch server-scoped roster (optionally with q), so don't override it here.
    if (!isTeacherMode && currentStep === 'assign') return;
    let filtered = students;

    // Always filter by the grade selected in General Settings
    if (generalData.gradeId) {
      filtered = filtered.filter(s => (s.grade_id || s.gradeId) === generalData.gradeId);
    }

    // Filter by selected schools
    if (assignData.selectedSchools.length > 0) {
      filtered = filtered.filter(s => assignData.selectedSchools.includes(s.school_id || s.schoolId));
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
  }, [studentSearchQuery, assignData.selectedSchools, assignData.selectedGrades, students, generalData.gradeId]);

  // Server-scoped roster fetch (fixes "limit stuck" + makes search actually work within the selected school/grade).
  useEffect(() => {
    const fetchRoster = async () => {
      // Only apply server-scoped fetching for admin Assign step.
      if (isTeacherMode) return;
      if (currentStep !== 'assign') return;
      if (!generalData.gradeId) return;

      const schoolIds = assignData.selectedSchools.length ? assignData.selectedSchools : undefined;
      const gradeIds = assignData.selectedGrades.length ? assignData.selectedGrades : [generalData.gradeId];
      const q = studentSearchQuery.trim() ? studentSearchQuery.trim().replace(/^@/, '') : undefined;

      setStudentsLoading(true);
      try {
        const roster = await studentsAPI.getRoster({ schoolIds, gradeIds, q });
        const rosterList = Array.isArray(roster) ? roster : (roster?.students || []);
        setStudents(rosterList);
        setFilteredStudents(rosterList);
      } catch (e) {
        console.error('Error fetching roster:', e);
        setStudents([]);
        setFilteredStudents([]);
      } finally {
        setStudentsLoading(false);
      }
    };

    // Debounce search so we don't call the API on every keystroke.
    const timer = window.setTimeout(fetchRoster, 250);
    return () => window.clearTimeout(timer);
  }, [currentStep, isTeacherMode, assignData.selectedSchools, assignData.selectedGrades, generalData.gradeId, studentSearchQuery]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [gradesData, subjectsData, schoolsResponse, studentsData] = await Promise.all([
        gradesAPI.getActive(),
        subjectsAPI.getAll(),
        schoolsAPI.getAll(1, 1000), // Get all schools with large limit
        isTeacherMode
          ? teacherDashboardAPI.getStudents(null, null, null)
          : isSchoolMode
            ? schoolDashboardAPI.getStudents()
            : studentsAPI.getAll(1, 10000) // Get all students with large limit
      ]);
      
      let allowedGrades = gradesData;
      let allowedSubjectIds: Set<number> | null = null;
      if (isTeacherMode) {
        try {
          const dashboard = await teacherDashboardAPI.getDashboard();
          const assignedGradeIds = dashboard.assigned_grades.map((g: { id: any; }) => g.id);
          allowedGrades = gradesData.filter(g => assignedGradeIds.includes(g.id));

          if (Array.isArray(dashboard?.available_subjects) && dashboard.available_subjects.length > 0) {
            allowedSubjectIds = new Set(dashboard.available_subjects.map((s: any) => s.id));
          }
        } catch (e) { console.error('Failed to fetch dashboard for grades', e); }
      }
      setGrades(allowedGrades);
      if (allowedSubjectIds) {
        setSubjects(subjectsData.filter(s => allowedSubjectIds!.has(s.id)));
      } else {
        setSubjects(subjectsData);
      }
      // Handle paginated response structure
      const schoolsData = Array.isArray(schoolsResponse) ? schoolsResponse : (schoolsResponse.schools || []);
      const scopeSchoolId = user?.school_id != null ? Number(user.school_id) : null;
      const scopedSchools = (isScopeLimited && scopeSchoolId != null)
        ? schoolsData.filter((s: any) => Number(s.id) === scopeSchoolId)
        : schoolsData;
      setSchools(scopedSchools);

      // Lock assignment scope to the logged-in school (teacher/school roles only).
      if (isScopeLimited && scopeSchoolId != null) {
        setAssignData(prev => ({
          ...prev,
          selectedSchools: [scopeSchoolId]
        }));
      }
      
      // Handle students data (teacher endpoint returns a different shape than admin endpoint)
      const rawStudentsList = studentsData.students || [];

      const gradeNameMap = new Map<number, string>(
        allowedGrades.map((g: any) => [Number(g.id), g.display_name ?? g.name ?? ''])
      );
      const scopeSchoolName =
        scopeSchoolId != null ? (schoolsData.find((sch: any) => Number(sch.id) === Number(scopeSchoolId))?.name ?? '') : '';

      const studentsList = isTeacherMode
        ? rawStudentsList.map((s: any) => ({
            ...s,
            first_name: s.first_name ?? s.firstName ?? '',
            last_name: s.last_name ?? s.lastName ?? '',
            grade_id: s.grade_id ?? s.gradeId ?? s.grade?.id ?? null,
            grade_name: s.grade_name ?? s.gradeName ?? s.grade?.name ?? null,
            school_id: s.school_id ?? s.schoolId ?? (user?.school_id != null ? Number(user.school_id) : null),
            school_name:
              s.school_name ??
              s.schoolName ??
              schoolsData.find((sch: any) => Number(sch.id) === Number(user?.school_id))?.name ??
              null
          }))
        : isSchoolMode
          ? rawStudentsList.map((s: any) => ({
              id: s.id,
              username: s.username,
              first_name: s.firstName ?? s.first_name ?? '',
              last_name: s.lastName ?? s.last_name ?? '',
              school_id: s.schoolId ?? s.school_id ?? scopeSchoolId,
              school_name: s.schoolName ?? s.school_name ?? scopeSchoolName,
              grade_id: s.gradeId ?? s.grade_id ?? null,
              grade_name: s.gradeName ?? s.grade_name ?? gradeNameMap.get(Number(s.gradeId)) ?? null,
              grade_section_id: s.gradeSectionId ?? s.grade_section_id ?? 0
            }))
          : rawStudentsList;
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

  const handleModeSelect = (selectedMode: AssessmentMode) => {
    setMode(selectedMode);
    setCurrentStep('general');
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
    if (mode === 'Standard' && generalData.purpose !== 'PRACTICE') {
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

  const handleCreateDraftAndNavigate = async () => {
    setSubmitting(true);
    try {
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
        assign: {
          selectedSchools: [],
          selectedGrades: [],
          selectedStudents: [],
          startDate: '',
          endDate: '',
          startTime: '',
          endTime: ''
        },
        is_active: 0 // Set as draft
      };

      const response = await (isTeacherMode ? teacherDashboardAPI.createAssignment : assignmentsAPI.create)(assignmentData);
      
      // Debug: Log the actual response structure
      console.log('API Response:', response);
      
      // Store the created assignment ID for later use in assign step
      // The response structure might be different than expected
      const assignmentId = response?.assignment?.id || response?.id || response?.data?.assignment?.id || response?.data?.id;
      console.log('Extracted Assignment ID:', assignmentId);
      
      if (!assignmentId) {
        throw new Error('Failed to get assignment ID from response');
      }
      
      setCreatedAssignmentId(assignmentId);
      
      // Navigate to role-appropriate dashboard area
      if (isSchoolMode) {
        navigate('/school?tab=assessmentList');
      } else {
        navigate(
          isTeacherMode ? '/teacher?tab=reports' : '/admin',
          isTeacherMode ? {} : { state: { activeTab: 'configs' } }
        );
      }
      
    } catch (error: any) {
      console.error('Error creating draft assessment:', error);
      const errorMessage = error.response?.data?.error || 'Failed to create draft assessment';
      alert(errorMessage);
    } finally {
      setSubmitting(false);
    }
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
    if ((currentStep as Step) === 'questions' && !validateQuestions()) {
      return;
    }
    
    // Just move to next step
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
      
      const selectedStudentRecords = students.filter(s => assignData.selectedStudents.includes(s.id));
      if (selectedStudentRecords.length > 0) {
        await exportOfflineAssessmentZip(
          selectedQuestionsData,
          {
            title: metadata.title,
            subject: metadata.subject,
            grade: metadata.grade,
            timeLimitMinutes: metadata.timeLimitMinutes,
            questionCount: metadata.questionCount,
            assignmentId: createdAssignmentId
          },
          selectedStudentRecords
        );
      } else {
        await exportAssessmentToPDF(selectedQuestionsData, metadata);
      }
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

      if (createdAssignmentId) {
        // Activate existing draft assignment
        const assignmentData = {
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
          },
          is_active: 1 // Set as active
        };

        console.log('Activating draft assignment with data:', assignmentData);
        await (isTeacherMode ? teacherDashboardAPI.updateAssignment : assignmentsAPI.update)(createdAssignmentId, assignmentData);
      } else {
        // Create new assignment (direct creation without draft)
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
          },
          is_active: 1 // Set as active
        };

        await (isTeacherMode ? teacherDashboardAPI.createAssignment : assignmentsAPI.create)(assignmentData);
      }
      
      setShowSuccessPopup(true);
      setTimeout(() => {
        if (isSchoolMode) {
          navigate('/school?tab=assessmentList');
        } else {
          navigate(
            isTeacherMode ? '/teacher?tab=reports' : '/admin',
            isTeacherMode ? {} : { state: { activeTab: 'configs' } }
          );
        }
      }, 2000);
    } catch (error: any) {
      console.error('Error creating/activating assessment:', error);
      const errorMessage = error.response?.data?.error || 'Failed to create/activate assessment';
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
          setAlertMessage(`You can only select ${generalData.questionCount} question(s)`);
          setShowAlertModal(true);
          return prev;
        }
        return [...prev, questionId];
      }
    });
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

    const subjectName = subjects.find(s => s.id === generalData.subjectId)?.name || '';
    const isEnglish = subjectName.toLowerCase().includes('english');
    if (isEnglish) {
      const min = aiFormData.lexileMin ? parseInt(aiFormData.lexileMin, 10) : NaN;
      const max = aiFormData.lexileMax ? parseInt(aiFormData.lexileMax, 10) : NaN;
      if (isNaN(min) || isNaN(max) || min < 0 || max > 2000 || min > max) {
        alert('For English, please set both Lexile Min and Lexile Max (0–2000, Min ≤ Max).');
        return;
      }
    }

    setAiGenerating(true);
    try {
      const result = await adminAPI.generateQuestions({
        subjectId: generalData.subjectId,
        gradeId: generalData.gradeId,
        questionTypes: aiFormData.questionTypes,
        dokLevels: aiFormData.dokLevels,
        standard: aiSelectedCompetencies.length > 0 
          ? aiSelectedCompetencies.map(c => c.code).join(', ') 
          : undefined,
        contextTopic: aiFormData.contextTopic || `${generalData.assessmentPeriod || 'Assessment'} - ${subjectName || 'General'}`,
        totalQuestions: remainingQuestions,
        difficultyRange: aiFormData.difficultyRange || undefined,
        imagesAllowed: false, // No images for now
        constraints: aiFormData.constraints || undefined,
        lexileMin: isEnglish && aiFormData.lexileMin ? parseInt(aiFormData.lexileMin, 10) : undefined,
        lexileMax: isEnglish && aiFormData.lexileMax ? parseInt(aiFormData.lexileMax, 10) : undefined
      });

      // Save generated questions immediately as Draft
      const savedQuestions: any[] = [];
      for (const question of result.questions || []) {
        try {
          const questionData = convertQuestionToQuestionData(question);
          questionData.status = 'Draft'; // Save as Draft
          const created = await adminAPI.createQuestion(questionData);
          savedQuestions.push({
            ...question,
            id: created.question.id, // Store the database ID
            status: 'Draft'
          });
        } catch (err: any) {
          console.error('Failed to save generated question as Draft:', err);
          if (err.response?.status === 409 && err.response?.data?.code === 'QUESTION_DUPLICATE') {
            savedQuestions.push({
              ...question,
              duplicateFailed: true,
              existingId: err.response?.data?.existingId
            });
          } else {
            savedQuestions.push(question);
          }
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
      standard: question.standard || (aiSelectedCompetencies.length > 0 
        ? aiSelectedCompetencies.map(c => c.code).join(', ') 
        : null),
      standardFocus: question.standardFocus || null,
      contentFocus: question.contentFocus || null,
      feedbackCorrect: question.feedbackCorrect || null,
      feedbackIncorrect: question.feedbackIncorrect || null,
      expectedTimeSec: question.expectedTimeSec || 30,
      maxTimeSec: question.maxTimeSec,
      timeSource: 'AI',
      lexile: question.lexile != null && !isNaN(Number(question.lexile)) ? Number(question.lexile) : undefined,
      competencies: aiSelectedCompetencies.length > 0
        ? aiSelectedCompetencies.map(comp => ({ id: comp.id }))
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
      // AI might return fillInBlanks array OR questionMetadata with blanks structure
      let fillInBlanks: Array<{ options: string[]; correctIndex: number }> = [];
      
      // First, try to get from fillInBlanks array
      if (question.fillInBlanks && Array.isArray(question.fillInBlanks)) {
        fillInBlanks = question.fillInBlanks.filter((b: any) => 
          b && Array.isArray(b.options) && b.options.length >= 2 && typeof b.correctIndex === 'number'
        );
      }
      
      // If not found, try to parse from questionMetadata
      if (fillInBlanks.length === 0 && question.questionMetadata) {
        try {
          const metadata = typeof question.questionMetadata === 'string' 
            ? JSON.parse(question.questionMetadata)
            : question.questionMetadata;
          
          if (metadata && metadata.blanks) {
            // Check if blanks is array of objects with options
            if (Array.isArray(metadata.blanks)) {
              // Check if it's array of objects with options (correct format)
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
              } else {
                // If blanks is just array of strings (placeholders), we can't auto-generate options
                // This is an error - AI should provide options
                console.error('FillInBlank questionMetadata contains only placeholders, not options structure');
                throw new Error('FillInBlank question must include options for each blank. The AI-generated question is missing the required options structure.');
              }
            }
          }
        } catch (e) {
          console.error('Error parsing questionMetadata for FillInBlank:', e);
          // Re-throw if it's our custom error, otherwise let validation handle it
          if (e instanceof Error && e.message.includes('missing the required options')) {
            throw e;
          }
        }
      }
      
      // Validate we have at least one blank with 2+ options
      if (fillInBlanks.length === 0) {
        throw new Error('FillInBlank questions must have at least one blank with at least 2 options each');
      }
      
      // Validate each blank has at least 2 options
      for (let i = 0; i < fillInBlanks.length; i++) {
        const blank = fillInBlanks[i];
        if (!Array.isArray(blank.options) || blank.options.length < 2) {
          throw new Error(`Blank ${i + 1} must have at least 2 options`);
        }
        if (typeof blank.correctIndex !== 'number' || blank.correctIndex < 0 || blank.correctIndex >= blank.options.length) {
          // Auto-fix: set to 0 if invalid
          blank.correctIndex = 0;
        }
      }
      
      questionData.questionMetadata = JSON.stringify({ blanks: fillInBlanks });
      questionData.correctAnswer = JSON.stringify(fillInBlanks.map((b: any) => b.correctIndex));
      questionData.options = [];
      questionData.correctOptionIndex = 0;
    } else if (question.questionType === 'Matching') {
      // Validate and process matching pairs
      // AI might return matchingPairs as array OR questionMetadata with leftItems/rightItems
      let matchingPairs: Array<{ leftItem: string; rightItem: string; correctMatch: number }> = [];
      
      // First, try to get from matchingPairs array
      if (question.matchingPairs && Array.isArray(question.matchingPairs)) {
        matchingPairs = question.matchingPairs.filter((p: any) => 
          p && p.leftItem && p.rightItem && p.leftItem.trim() && p.rightItem.trim()
        );
      }
      
      // If not found, try to parse from questionMetadata
      if (matchingPairs.length === 0 && question.questionMetadata) {
        try {
          const metadata = typeof question.questionMetadata === 'string' 
            ? JSON.parse(question.questionMetadata)
            : question.questionMetadata;
          
          if (metadata && metadata.leftItems && metadata.rightItems && Array.isArray(metadata.leftItems) && Array.isArray(metadata.rightItems)) {
            const leftItems = metadata.leftItems;
            const rightItems = metadata.rightItems;
            const correctPairs = metadata.correctPairs || [];
            
            // Reconstruct matchingPairs from leftItems/rightItems
            matchingPairs = leftItems.map((leftItem: string, leftIdx: number) => {
              const pair = correctPairs.find((p: any) => p.left === leftIdx);
              const rightIdx = pair ? pair.right : leftIdx; // Default to same index if not found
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
      
      // Validate correctMatch - should be index of right item (0-based)
      const correctPairs = matchingPairs.map((p: any, idx: number) => {
        let correctMatch = p.correctMatch;
        // If correctMatch is not a number, try to find the index in rightItems
        if (typeof correctMatch !== 'number') {
          // Try to find by matching the rightItem text
          const matchIndex = rightItems.findIndex((item: string) => 
            item.toLowerCase() === String(correctMatch).toLowerCase()
          );
          correctMatch = matchIndex >= 0 ? matchIndex : idx; // Default to same index if not found
        }
        // Ensure correctMatch is within bounds
        if (correctMatch < 0 || correctMatch >= rightItems.length) {
          correctMatch = idx; // Default to same index if out of bounds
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

  const handleRefactorDuplicateGenerated = async (idx: number) => {
    const question = generatedQuestions[idx];
    if (!question || !question.duplicateFailed) return;
    setRefactorDuplicateLoadingIdx(idx);
    try {
      const payload = {
        questionText: question.questionText,
        questionType: question.questionType || 'MCQ',
        options: Array.isArray(question.options) && question.options.length > 0 ? question.options : undefined,
        correctAnswer: question.correctAnswer != null ? (typeof question.correctAnswer === 'string' ? question.correctAnswer : JSON.stringify(question.correctAnswer)) : undefined,
        gradeId: generalData.gradeId,
        subjectId: generalData.subjectId
      };
      const result = await adminAPI.refactorDuplicateQuestion(payload);
      setGeneratedQuestions(prev => prev.map((q, i) =>
        i === idx
          ? { ...q, questionText: result.remediatedQuestionText, options: result.remediatedOptions ?? q.options, correctAnswer: result.remediatedCorrectAnswer ?? q.correctAnswer, duplicateFailed: false }
          : q
      ));
    } catch (err: any) {
      alert(err.response?.data?.error || err.message || 'Failed to refactor duplicate');
    } finally {
      setRefactorDuplicateLoadingIdx(null);
    }
  };

  // Approve and update status to Operational, then select it
  const handleApproveGeneratedQuestion = async (question: any, index: number) => {
    try {
      setLoading(true);
      
      if (!question.id) {
        // If question wasn't saved yet, save it first
        const questionData = convertQuestionToQuestionData(question);
        questionData.status = 'Operational';
        const created = await adminAPI.createQuestion(questionData);
        question.id = created.question.id;
      } else {
        // Update status to Operational
        const questionData = convertQuestionToQuestionData(question);
        await adminAPI.updateQuestion(question.id, {
          ...questionData,
          status: 'Operational'
        });
      }
      
      // Fetch updated question and add to available questions
      const updated = await adminAPI.getQuestion(question.id);
      const newQuestion: Question = {
        ...updated,
        expectedTimeSec: question.expectedTimeSec || 30
      };
      setAvailableQuestions(prev => [...prev, newQuestion]);
      toggleQuestionSelection(question.id);
      
      // Remove from generated list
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

      let skippedDuplicates = 0;
      // Process all questions
      for (let i = 0; i < generatedQuestions.length; i++) {
        const question = generatedQuestions[i];
        if (question.duplicateFailed) {
          skippedDuplicates++;
          continue;
        }
        if (!question.id) {
          // If question wasn't saved yet, save it first
          const questionData = convertQuestionToQuestionData(question);
          questionData.status = 'Operational';
          const created = await adminAPI.createQuestion(questionData);
          question.id = created.question.id;
        } else {
          // Update status to Operational
          const questionData = convertQuestionToQuestionData(question);
          await adminAPI.updateQuestion(question.id, {
            ...questionData,
            status: 'Operational'
          });
        }
        
        approvedIds.push(question.id);
        
        // Fetch updated question and add to available questions
        const updated = await adminAPI.getQuestion(question.id);
        const newQuestion: Question = {
          ...updated,
          expectedTimeSec: question.expectedTimeSec || 30
        };
        setAvailableQuestions(prev => [...prev, newQuestion]);
      }

      // Select all approved questions (up to questionCount limit)
      const questionsToSelect = approvedIds.slice(0, generalData.questionCount - selectedQuestions.length);
      setSelectedQuestions(prev => [...prev, ...questionsToSelect]);
      
      // Remove only approved questions from the list (leave duplicates so user can refactor)
      setGeneratedQuestions(prev => prev.filter(q => !approvedIds.includes(q.id)));
      
      let msg = `Successfully approved ${approvedIds.length} question(s). ${questionsToSelect.length} added to selection.`;
      if (skippedDuplicates > 0) msg += ` ${skippedDuplicates} duplicate(s) remain — refactor them first.`;
      alert(msg);
    } catch (error: any) {
      alert(error.response?.data?.error || error.message || 'Failed to approve some questions');
    } finally {
      setLoading(false);
    }
  };

  // Reject generated question (mark as Rejected, remove from frontend)
  const handleRejectGeneratedQuestion = async (question: any, index: number) => {
    try {
      setLoading(true);
      
      if (question.id) {
        // Update status to Rejected in database
        const questionData = convertQuestionToQuestionData(question);
        await adminAPI.updateQuestion(question.id, {
          ...questionData,
          status: 'Rejected'
        });
      }
      // Note: If question wasn't saved yet, we just remove it from frontend
      // (it was never in the database, so no need to mark as Rejected)
      
      // Remove from generated list (hidden from frontend)
      setGeneratedQuestions(prev => prev.filter((_, i) => i !== index));
    } catch (error: any) {
      alert(error.response?.data?.error || error.message || 'Failed to reject question');
    } finally {
      setLoading(false);
    }
  };

  // Save edited question
  const handleSaveEditedQuestion = async (editedQuestion: any) => {
    if (!editingGeneratedQuestion) return;
    
    try {
      setLoading(true);
      
      // If question has an ID, update it in the database
      if (editedQuestion.id) {
        const questionData = convertQuestionToQuestionData(editedQuestion);
        await adminAPI.updateQuestion(editedQuestion.id, {
          ...questionData,
          status: editedQuestion.status || 'Draft'
        });
      }
      
      // Update in local state
      const updatedQuestions = [...generatedQuestions];
      updatedQuestions[editingGeneratedQuestion.index] = editedQuestion;
      setGeneratedQuestions(updatedQuestions);
      setEditingGeneratedQuestion(null);
    } catch (error: any) {
      alert(error.response?.data?.error || error.message || 'Failed to save edited question');
    } finally {
      setLoading(false);
    }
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
          {isTeacherMode
            ? <TeacherSidebar activeView="reports" onViewChange={() => {}} sidebarOpen={false} setSidebarOpen={() => {}} />
            : isSchoolMode
              ? null
              : <AdminSidebar />}

          {/* Main Content Area */}
          <main className={`flex-1 ${isSchoolMode ? '' : 'ml-64'} min-h-[calc(100vh-4rem)] bg-gray-50`}>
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
        {isTeacherMode
          ? <TeacherSidebar activeView="reports" onViewChange={() => {}} sidebarOpen={false} setSidebarOpen={() => {}} />
          : isSchoolMode
            ? null
            : <AdminSidebar />}

        {/* Main Content Area */}
        <main className={`flex-1 ${isSchoolMode ? '' : 'ml-64'} min-h-[calc(100vh-4rem)] bg-gray-50`}>
          <div className="w-full px-6 py-8">
            <button
              onClick={() => {
                if (isSchoolMode) {
                  navigate('/school?tab=assessmentList');
                  return;
                }
                navigate(
                  isTeacherMode ? '/teacher?tab=reports' : '/admin',
                  isTeacherMode ? {} : { state: { activeTab: 'configs' } }
                );
              }}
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
                            <div className="text-sm text-gray-500">Create Practice Assessmnent for your Students</div>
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
                      onClick={() => {
                        if (isSchoolMode) {
                          navigate('/school?tab=assessmentList');
                          return;
                        }
                        navigate(
                          isTeacherMode ? '/teacher?tab=reports' : '/admin',
                          isTeacherMode ? {} : { state: { activeTab: 'configs' } }
                        );
                      }}
                      className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 flex items-center space-x-2"
                    >
                      <span>{(currentStep as Step) === 'questions' ? 'Create Assignment as Draft' : 'Next'}</span>
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Questions Step (Standard Mode Only) */}
              {(currentStep as Step) === 'questions' && mode === 'Standard' && (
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
                          {selectedQuestions.length < generalData.questionCount ? (
                            !isTeacherMode ? (
                              <button
                                type="button"
                                onClick={() => setShowAiGenerator(!showAiGenerator)}
                                className="flex items-center space-x-2 px-3 py-1.5 text-sm font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded-md hover:bg-purple-100 transition-colors"
                              >
                                <Sparkles className="h-4 w-4" />
                                <span>
                                  {showAiGenerator ? 'Hide' : 'Generate'} AI Questions ({generalData.questionCount - selectedQuestions.length} needed)
                                </span>
                              </button>
                            ) : null
                          ) : (
                            <div className="flex items-center space-x-2 px-3 py-1.5 text-sm font-medium text-green-700 bg-green-50 border border-green-200 rounded-md">
                              <CheckCircle className="h-4 w-4" />
                              <span>All {generalData.questionCount} questions selected</span>
                            </div>
                          )}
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
                              {blueprint.requirements.map((req) => {
                                const selectedForReq = selectedQuestions.filter(qId => {
                                  const q = availableQuestions.find(qq => qq.id === qId);
                                  if (!q) return false;
                                  // Check if question matches this requirement
                                  const standardMatch = req.standard ? (q.standard?.includes(req.standard) || false) : true; // If no standard specified, any question matches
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
                                            const newReq = blueprint.requirements.filter(r => r.id !== req.id);
                                            setBlueprint(newReq.length > 0 ? { ...blueprint, requirements: newReq, totalQuestions: newReq.reduce((sum, r) => sum + r.count, 0) } : null);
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
                                    {/* Progress Bar */}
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
                                  <label className="block text-xs font-medium text-gray-700 mb-1">Competencies (Optional)</label>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModalContext('blueprint');
                                      setShowCompetencySelector(true);
                                    }}
                                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white hover:bg-gray-50 text-left flex items-center justify-between"
                                  >
                                    <span className={selectedCompetencies.length === 0 ? "text-gray-400" : "text-gray-900"}>
                                      {selectedCompetencies.length === 0 
                                        ? "Click to select competencies..." 
                                        : `${selectedCompetencies.length} competenc${selectedCompetencies.length !== 1 ? 'ies' : 'y'} selected`}
                                    </span>
                                    <BookOpen className="h-4 w-4 text-gray-400" />
                                  </button>
                                  {selectedCompetencies.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-1">
                                      {selectedCompetencies.slice(0, 3).map((comp) => (
                                        <span key={comp.id} className="px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded">
                                          {comp.code}
                                        </span>
                                      ))}
                                      {selectedCompetencies.length > 3 && (
                                        <span className="px-2 py-1 bg-gray-100 text-gray-600 text-xs rounded">
                                          +{selectedCompetencies.length - 3} more
                                        </span>
                                      )}
                                    </div>
                                  )}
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
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-xs font-medium text-gray-700 mb-1">Difficulty Range (Min: 100 Max: 350)</label>
                                  <div className="flex items-center space-x-2">
                                    <input
                                      type="number"
                                      id="newReqDiffMin"
                                      min="100"
                                      max="350"
                                      placeholder="Min"
                                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                    <span className="text-gray-500">-</span>
                                    <input
                                      type="number"
                                      id="newReqDiffMax"
                                      min="100"
                                      max="350"
                                      placeholder="Max"
                                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-xs font-medium text-gray-700 mb-1">Standard Focus (Optional)</label>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setModalContext('blueprint');
                                      setShowStandardFocusSelector(true);
                                    }}
                                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md bg-white hover:bg-gray-50 text-left flex items-center justify-between"
                                  >
                                    <span className={selectedFocusAreas.length === 0 ? "text-gray-400" : "text-gray-900"}>
                                      {selectedFocusAreas.length === 0 
                                        ? "Click to select focus areas..." 
                                        : `${selectedFocusAreas.length} focu${selectedFocusAreas.length !== 1 ? 's' : ''} selected`}
                                    </span>
                                    <Tag className="h-4 w-4 text-gray-400" />
                                  </button>
                                  {selectedFocusAreas.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-1">
                                      {selectedFocusAreas.slice(0, 3).map((focus) => (
                                        <span key={focus} className="px-2 py-1 bg-green-100 text-green-800 text-xs rounded">
                                          {focus}
                                        </span>
                                      ))}
                                      {selectedFocusAreas.length > 3 && (
                                        <span className="px-2 py-1 bg-gray-100 text-gray-600 text-xs rounded">
                                          +{selectedFocusAreas.length - 3} more
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const countInput = document.getElementById('newReqCount') as HTMLInputElement;
                                  const dokSelect = document.getElementById('newReqDok') as HTMLSelectElement;
                                  const typeSelect = document.getElementById('newReqType') as HTMLSelectElement;
                                  const diffMinInput = document.getElementById('newReqDiffMin') as HTMLInputElement;
                                  const diffMaxInput = document.getElementById('newReqDiffMax') as HTMLInputElement;

                                  const count = countInput?.value ? parseInt(countInput.value) : 0;

                                  if (!count || count < 1) {
                                    alert('Please provide a number of questions (at least 1)');
                                    return;
                                  }

                                  if (selectedCompetencies.length === 0 && !selectedFocusAreas.length && !dokSelect?.value && !typeSelect?.value && !diffMinInput?.value && !diffMaxInput?.value) {
                                    alert('Please select at least one criteria (competencies, focus areas, DOK level, question type, or difficulty range)');
                                    return;
                                  }

                                  // Create a single requirement with all selected criteria
                                  const newReq: BlueprintRequirement = {
                                    id: `req-${Date.now()}-${Math.random()}`,
                                    standard: selectedCompetencies.length > 0 ? selectedCompetencies.map(c => c.code).join(', ') : undefined,
                                    count: count, // Use the full count for the single requirement
                                    dokLevel: dokSelect?.value ? parseInt(dokSelect.value) : undefined,
                                    questionType: typeSelect?.value ? (typeSelect.value as QuestionType) : undefined,
                                    difficultyRange: (diffMinInput?.value && diffMaxInput?.value)
                                      ? { min: parseInt(diffMinInput.value), max: parseInt(diffMaxInput.value) }
                                      : undefined,
                                    standardFocus: selectedFocusAreas.length > 0 
                                      ? selectedFocusAreas.join(', ') 
                                      : undefined
                                  };

                                  const updatedBlueprint: Blueprint = blueprint || {
                                    id: `blueprint-${Date.now()}`,
                                    name: `Blueprint for ${generalData.title || 'Assessment'}`,
                                    requirements: [],
                                    totalQuestions: 0
                                  };

                                  updatedBlueprint.requirements.push(newReq);
                                  updatedBlueprint.totalQuestions = updatedBlueprint.requirements.reduce((sum, r) => sum + r.count, 0);

                                  setBlueprint(updatedBlueprint);

                                  // Clear form and reset selections
                                  countInput.value = '';
                                  dokSelect.value = '';
                                  typeSelect.value = '';
                                  diffMinInput.value = '';
                                  diffMaxInput.value = '';
                                  setSelectedCompetencies([]);
                                  setSelectedFocusAreas([]);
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
                                  // Generate suggestions for each requirement
                                  const suggestions: Record<string, Question[]> = {};
                                  
                                  blueprint.requirements.forEach(req => {
                                    const matchingQuestions = availableQuestions.filter(q => {
                                      // Exclude already selected questions
                                      if (selectedQuestions.includes(q.id)) return false;
                                      
                                      // Check if question matches ANY of the selected competencies (OR logic) - only if standard is specified
                                      if (req.standard) {
                                        const selectedCompetencyCodes = req.standard.split(',').map(code => code.trim());
                                        const standardMatch = selectedCompetencyCodes.some(compCode => 
                                          q.standard?.includes(compCode.trim()) || false
                                        );
                                        if (!standardMatch) return false;
                                      }
                                      
                                      // Check DOK level
                                      if (req.dokLevel) {
                                        if (Array.isArray(req.dokLevel)) {
                                          if (!req.dokLevel.includes(q.dokLevel || 0)) return false;
                                        } else {
                                          if (q.dokLevel !== req.dokLevel) return false;
                                        }
                                      }
                                      
                                      // Check question type
                                      if (req.questionType) {
                                        if (Array.isArray(req.questionType)) {
                                          if (!req.questionType.includes(q.questionType || 'MCQ')) return false;
                                        } else {
                                          if (q.questionType !== req.questionType) return false;
                                        }
                                      }
                                      
                                      // Check difficulty range
                                      if (req.difficultyRange) {
                                        if (q.difficultyLevel < req.difficultyRange.min || q.difficultyLevel > req.difficultyRange.max) {
                                          return false;
                                        }
                                      }
                                      
                                      // Check standard focus - handle multiple focus areas with OR logic
                                      if (req.standardFocus) {
                                        const selectedFocusAreas = req.standardFocus.split(',').map(area => area.trim().toLowerCase());
                                        const focusMatch = selectedFocusAreas.some(focusArea => 
                                          q.standardFocus?.toLowerCase().includes(focusArea) || false
                                        );
                                        if (!focusMatch) return false;
                                      }
                                      
                                      return true;
                                    });
                                    
                                    // Sort by relevance (exact standard match first, then by difficulty)
                                    matchingQuestions.sort((a, b) => {
                                      const aExactMatch = req.standard && a.standard === req.standard ? 1 : 0;
                                      const bExactMatch = req.standard && b.standard === req.standard ? 1 : 0;
                                      if (aExactMatch !== bExactMatch) return bExactMatch - aExactMatch;
                                      return a.difficultyLevel - b.difficultyLevel;
                                    });
                                    
                                    suggestions[req.id] = matchingQuestions.slice(0, req.count * 2); // Suggest 2x needed for options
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

                      {/* Blueprint Suggestions */}
                      {blueprint && Object.keys(blueprintSuggestions).length > 0 && (
                        <div className="bg-blue-50 border-2 border-blue-200 rounded-lg p-5 space-y-4">
                          <div className="flex items-center justify-between">
                            <h3 className="text-lg font-semibold text-gray-900 flex items-center space-x-2">
                              <Target className="h-5 w-5 text-blue-600" />
                              <span>Blueprint Suggestions</span>
                            </h3>
                            <button
                              type="button"
                              onClick={() => setBlueprintSuggestions({})}
                              className="text-gray-500 hover:text-gray-700"
                            >
                              <X className="h-5 w-5" />
                            </button>
                          </div>
                          
                          {blueprint.requirements.map(req => {
                            const suggestions = blueprintSuggestions[req.id] || [];
                            const selectedForReq = selectedQuestions.filter(qId => {
                              const q = availableQuestions.find(qq => qq.id === qId);
                              if (!q) return false;
                              const standardMatch = req.standard ? (q.standard?.includes(req.standard) || false) : true; // If no standard specified, any question matches
                              const dokMatch = !req.dokLevel || (Array.isArray(req.dokLevel) 
                                ? req.dokLevel.includes(q.dokLevel || 0)
                                : q.dokLevel === req.dokLevel);
                              return standardMatch && dokMatch;
                            }).length;
                            
                            if (suggestions.length === 0) {
                              return (
                                <div key={req.id} className="bg-white rounded-lg p-4 border border-blue-200">
                                  <p className="text-sm text-gray-600">
                                    <span className="font-medium">{req.standard || 'General Requirements'}</span>: No matching questions found. Try adjusting filters or requirements.
                                  </p>
                                </div>
                              );
                            }
                            
                            return (
                              <div key={req.id} className="bg-white rounded-lg p-4 border border-blue-200">
                                <div className="flex items-center justify-between mb-3">
                                  <div>
                                    <h4 className="font-medium text-gray-900">
                                      {req.standard || 'General Requirements'}
                                    </h4>
                                    <p className="text-xs text-gray-500">
                                      Need {req.count} questions • Found {suggestions.length} suggestions • Selected {selectedForReq}/{req.count}
                                    </p>
                                  </div>
                                  {selectedForReq < req.count && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        // Auto-select questions up to requirement count
                                        const toSelect = suggestions
                                          .filter(q => !selectedQuestions.includes(q.id))
                                          .slice(0, req.count - selectedForReq)
                                          .map(q => q.id);
                                        
                                        if (toSelect.length > 0) {
                                          setSelectedQuestions([...selectedQuestions, ...toSelect]);
                                        }
                                      }}
                                      className="px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded hover:bg-blue-700"
                                    >
                                      Select {Math.min(req.count - selectedForReq, suggestions.length)} Questions
                                    </button>
                                  )}
                                </div>
                                <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto">
                                  {suggestions.slice(0, req.count * 2).map(q => {
                                    const isSelected = selectedQuestions.includes(q.id);
                                    return (
                                      <div
                                        key={q.id}
                                        onClick={() => {
                                          if (isSelected) {
                                            setSelectedQuestions(selectedQuestions.filter(id => id !== q.id));
                                          } else {
                                            if (selectedQuestions.length < generalData.questionCount) {
                                              setSelectedQuestions([...selectedQuestions, q.id]);
                                            } else {
                                              setAlertMessage(`You can only select ${generalData.questionCount} questions total.`);
                                              setShowAlertModal(true);
                                            }
                                          }
                                        }}
                                        className={`p-3 border-2 rounded-lg cursor-pointer transition-all ${
                                          isSelected
                                            ? 'border-green-500 bg-green-50'
                                            : 'border-gray-200 hover:border-blue-300 hover:bg-blue-50'
                                        }`}
                                      >
                                        <div className="flex items-start justify-between">
                                          <div className="flex-1">
                                            <div className="flex items-center space-x-2 mb-1">
                                              {isSelected && <CheckCircleIcon2 className="h-4 w-4 text-green-600" />}
                                              <span className="text-xs font-medium text-gray-600">{q.questionType}</span>
                                              {q.dokLevel && <span className="text-xs text-gray-500">DOK {q.dokLevel}</span>}
                                              <span className="text-xs text-gray-500">{q.expectedTimeSec}s</span>
                                            </div>
                                            <p className="text-sm text-gray-900 line-clamp-2">{q.questionText?.replace(/<[^>]*>/g, '').substring(0, 100)}...</p>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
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
                            {selectedQuestions.length > 0 && (
                              <span className="text-xs text-gray-500 ml-2">
                                ({selectedQuestions.length} already selected, {generalData.questionCount - selectedQuestions.length} remaining)
                              </span>
                            )}
                          </p>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Question Types Distribution */}
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">
                                Question Types Distribution *
                              </label>
                              <p className="text-xs text-gray-500 mb-2">Must sum to {generalData.questionCount - selectedQuestions.length} (remaining questions needed)</p>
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
                              <p className="text-xs text-gray-500 mt-1">
                                Total: {aiFormData.questionTypes.reduce((sum, qt) => sum + qt.count, 0)} / {generalData.questionCount - selectedQuestions.length} (remaining needed)
                              </p>
                            </div>

                            {/* DOK Levels */}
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
                            {/* Standard */}
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">Competencies (Optional)</label>
                              <button
                                type="button"
                                onClick={() => {
                                  setModalContext('ai');
                                  setShowCompetencySelector(true);
                                }}
                                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md bg-white hover:bg-gray-50 text-left flex items-center justify-between"
                              >
                                <span className={aiSelectedCompetencies.length === 0 ? "text-gray-400" : "text-gray-900"}>
                                  {aiSelectedCompetencies.length === 0 
                                    ? "Click to select competencies..." 
                                    : `${aiSelectedCompetencies.length} competenc${aiSelectedCompetencies.length !== 1 ? 'ies' : 'y'} selected`}
                                </span>
                                <BookOpen className="h-4 w-4 text-gray-400" />
                              </button>
                              {aiSelectedCompetencies.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1">
                                  {aiSelectedCompetencies.slice(0, 3).map((comp) => (
                                    <span key={comp.id} className="px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded">
                                      {comp.code}
                                    </span>
                                  ))}
                                  {aiSelectedCompetencies.length > 3 && (
                                    <span className="px-2 py-1 bg-gray-100 text-gray-600 text-xs rounded">
                                      +{aiSelectedCompetencies.length - 3} more
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Context/Topic */}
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

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {/* Difficulty Range */}
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">Difficulty Range (Min: 100 Max: 350)</label>
                              <input
                                type="text"
                                value={aiFormData.difficultyRange}
                                onChange={(e) => setAiFormData({ ...aiFormData, difficultyRange: e.target.value })}
                                placeholder="e.g., 125-275"
                                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md"
                              />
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
                          </div>

                          {/* Lexile range (required for English) - K12 scale typically 0–1700L */}
                          {subjects.find(s => s.id === generalData.subjectId)?.name?.toLowerCase().includes('english') && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t pt-4 mt-4">
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">Lexile Min (required for English)</label>
                                <input
                                  type="number"
                                  min={0}
                                  max={2000}
                                  value={aiFormData.lexileMin}
                                  onChange={(e) => setAiFormData({ ...aiFormData, lexileMin: e.target.value })}
                                  placeholder="e.g., 400"
                                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md"
                                />
                                <p className="mt-1 text-xs text-gray-500">K12 At Benchmark for selected grade; edit if needed. Each question will get one Lexile value in this range.</p>
                              </div>
                              <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">Lexile Max (required for English)</label>
                                <input
                                  type="number"
                                  min={0}
                                  max={2000}
                                  value={aiFormData.lexileMax}
                                  onChange={(e) => setAiFormData({ ...aiFormData, lexileMax: e.target.value })}
                                  placeholder="e.g., 600"
                                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md"
                                />
                              </div>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={handleGenerateQuestions}
                            disabled={aiGenerating}
                            className="w-full px-4 py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700 disabled:opacity-50 flex items-center justify-center space-x-2"
                          >
                            {aiGenerating ? (
                              <>
                                <Loader2 className="h-5 w-5 animate-spin" />
                                <span>Generating Questions...</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="h-5 w-5" />
                                <span>Generate {generalData.questionCount - selectedQuestions.length} Question(s)</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {/* Generated Questions Review */}
                      {generatedQuestions.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between mb-3">
                            <div>
                              <h4 className="text-sm font-semibold text-gray-900">
                                Generated Questions ({generatedQuestions.length})
                              </h4>
                              <p className="text-xs text-gray-500 mt-1">
                                Questions are saved as Draft. After refresh, manage them in Questions List with Draft filter.
                              </p>
                            </div>
                            <div className="flex items-center space-x-2">
                              {generatedQuestions.length > 0 && (
                                <button
                                  type="button"
                                  onClick={handleApproveAllGeneratedQuestions}
                                  className="flex items-center space-x-1 px-3 py-1.5 bg-green-600 text-white text-xs font-medium rounded hover:bg-green-700 transition-colors"
                                >
                                  <CheckCircleIcon className="h-4 w-4" />
                                  <span>Approve All</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setGeneratedQuestions([])}
                                className="text-xs text-gray-500 hover:text-gray-700"
                              >
                                Clear All
                              </button>
                            </div>
                          </div>
                          {generatedQuestions.map((question, idx) => (
                            <div
                              key={idx}
                              className="border-2 border-purple-200 rounded-lg p-4 bg-white hover:border-purple-400 transition-colors"
                            >
                              <div className="flex items-start justify-between mb-2">
                                <div className="flex items-center space-x-2">
                                  {question.duplicateFailed && (
                                    <span className="px-2 py-1 bg-amber-100 text-amber-800 text-xs font-medium rounded">
                                      Duplicate – not saved
                                    </span>
                                  )}
                                  <span className="px-2 py-1 bg-purple-100 text-purple-800 text-xs font-medium rounded">
                                    {question.questionType}
                                  </span>
                                  <span className="px-2 py-1 bg-gray-100 text-gray-800 text-xs font-medium rounded">
                                    DOK {question.dokLevel}
                                  </span>
                                  <span className="px-2 py-1 bg-blue-100 text-blue-800 text-xs font-medium rounded">
                                    {question.expectedTimeSec}s
                                  </span>
                                </div>
                                <div className="flex items-center space-x-2">
                                  {question.duplicateFailed && (
                                    <button
                                      type="button"
                                      onClick={(e) => { e.stopPropagation(); handleRefactorDuplicateGenerated(idx); }}
                                      disabled={refactorDuplicateLoadingIdx !== null}
                                      className="flex items-center gap-1 px-2 py-1 text-amber-700 hover:bg-amber-50 rounded text-xs font-medium disabled:opacity-50"
                                      title="Refactor question (AI)"
                                    >
                                      {refactorDuplicateLoadingIdx === idx ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                                      Refactor (AI)
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingGeneratedQuestion({ question, index: idx });
                                    }}
                                    className="text-blue-600 hover:text-blue-800 p-1"
                                    title="Edit question"
                                  >
                                    <Edit className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRejectGeneratedQuestion(question, idx);
                                    }}
                                    className="text-red-600 hover:text-red-800 p-1"
                                    title="Reject question"
                                  >
                                    <X className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                              <div className="prose prose-sm max-w-none mb-2" dangerouslySetInnerHTML={{ __html: question.questionText }} />
                              {question.options && question.options.length > 0 && (
                                <div className="mt-2 text-xs text-gray-600">
                                  <span className="font-medium">Options:</span> {question.options.slice(0, 2).join(', ')}
                                  {question.options.length > 2 && ` +${question.options.length - 2} more`}
                                </div>
                              )}
                              {(question.standard || question.standardFocus) && (
                                <div className="mt-2 text-xs text-gray-500 space-y-1">
                                  {question.standard && (
                                    <p><span className="font-medium">Standard:</span> {question.standard}</p>
                                  )}
                                  {question.standardFocus && (
                                    <p><span className="font-medium">Standard Focus:</span> {question.standardFocus}</p>
                                  )}
                                </div>
                              )}
                              {(question.feedbackCorrect || question.feedbackIncorrect) && (
                                <div className="mt-2 text-xs space-y-1">
                                  {question.feedbackCorrect && (
                                    <div className="bg-green-50 border border-green-200 rounded p-2">
                                      <p className="font-medium text-green-800 mb-1">✓ Correct Feedback:</p>
                                      <p className="text-green-700">{question.feedbackCorrect}</p>
                                    </div>
                                  )}
                                  {question.feedbackIncorrect && (
                                    <div className="bg-red-50 border border-red-200 rounded p-2">
                                      <p className="font-medium text-red-800 mb-1">✗ Incorrect Feedback:</p>
                                      <p className="text-red-700">{question.feedbackIncorrect}</p>
                                    </div>
                                  )}
                                </div>
                              )}
                              <div className="flex items-center space-x-2 mt-3">
                                <button
                                  type="button"
                                  onClick={() => handleApproveGeneratedQuestion(question, idx)}
                                  className="flex items-center space-x-1 px-3 py-1.5 bg-purple-600 text-white text-xs font-medium rounded hover:bg-purple-700 transition-colors"
                                >
                                  <CheckCircleIcon className="h-3 w-3" />
                                  <span>Approve & Select</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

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
                            {targetSec && (() => {
                              const toleranceSec = 30; // ±30 seconds tolerance for "matches target"
                              const diffSec = Math.abs(finalDurationSec - targetSec);
                              const isWithinTolerance = diffSec <= toleranceSec;
                              
                              return (
                                <div className="bg-white/60 rounded px-3 py-2 text-sm">
                                  <div className="flex items-center justify-between">
                                    <span className="text-gray-600">Target:</span>
                                    <span className="font-medium text-gray-700">{formatMin(targetSec)}</span>
                                  </div>
                                  {isWithinTolerance ? (
                                    <div className="mt-2 flex items-center gap-2 text-green-700 bg-green-50 border border-green-200 rounded px-3 py-2 text-xs">
                                      <span>✓ Duration matches target (within ±{toleranceSec}s)</span>
                                    </div>
                                  ) : overBySec > toleranceSec ? (
                                    <div className="mt-2 flex items-center gap-2 text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2 text-xs">
                                      <span>⚠️ Over target by ~{formatMin(overBySec)}. Consider fewer questions or increase target.</span>
                                    </div>
                                  ) : underBySec > toleranceSec ? (
                                    <div className="mt-2 flex items-center gap-2 text-blue-700 bg-blue-50 border border-blue-200 rounded px-3 py-2 text-xs">
                                      <span>ℹ️ Under target by ~{formatMin(underBySec)}. You may add more questions or reduce target.</span>
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })()}
                            
                            {/* Info when no target is set */}
                            {!targetSec && (
                              <div className="text-xs text-gray-600 bg-white/60 rounded px-3 py-2">
                                💡 No target set. Duration will be auto-computed as <strong>{formatMin(finalDurationSec)}</strong> when creating the assessment.
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Intelligent Warnings */}
                      {selectedQuestions.length > 0 && (() => {
                        const selectedQuestionsData = availableQuestions.filter(q => selectedQuestions.includes(q.id));
                        const computedSec = selectedQuestionsData.reduce((sum, q) => sum + (q.expectedTimeSec ?? 30), 0);
                        const targetSec = generalData.timeLimitMinutes ? generalData.timeLimitMinutes * 60 : null;
                        
                        return (
                          <div className="mt-4">
                            <AssessmentWarnings
                              selectedQuestions={selectedQuestionsData}
                              targetDurationSec={targetSec}
                              computedDurationSec={computedSec}
                              bufferPercent={generalData.bufferPercent ?? 0}
                            />

                            {/* Item Swap Suggestions */}
                            {targetSec && selectedQuestions.length > 0 && (
                              <ItemSwapSuggestions
                                selectedQuestions={selectedQuestionsData}
                                availableQuestions={availableQuestions}
                                targetDurationSec={targetSec}
                                computedDurationSec={computedSec}
                                bufferPercent={generalData.bufferPercent ?? 0}
                                onSwap={(removeId, addId) => {
                                  // If removeId is -1, it means "add only" (no removal)
                                  if (removeId === -1) {
                                    // Just add the question
                                    if (addId !== null) {
                                      setSelectedQuestions(prev => {
                                        if (prev.length >= generalData.questionCount) {
                                          setAlertMessage(`You can only select ${generalData.questionCount} question(s). Remove a question first.`);
                                          setShowAlertModal(true);
                                          return prev;
                                        }
                                        return [...prev, addId];
                                      });
                                    }
                                  } else {
                                    // Remove the question
                                    setSelectedQuestions(prev => prev.filter(id => id !== removeId));
                                    
                                    // Add the new question if provided
                                    if (addId !== null) {
                                      setSelectedQuestions(prev => {
                                        if (prev.length >= generalData.questionCount) {
                                          // If at limit, replace instead of add
                                          return prev.map(id => id === removeId ? addId : id);
                                        }
                                        return [...prev, addId];
                                      });
                                    }
                                  }
                                }}
                              />
                            )}
                          </div>
                        );
                      })()}

                      {/* Search Bar */}
                      <div className="mb-4">
                        <div className="flex items-center space-x-2 mb-2">
                          <Search className="h-4 w-4 text-gray-500" />
                          <span className="text-sm font-medium text-gray-700">Search Questions</span>
                        </div>
                        <div className="relative">
                          <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Search by question text, standard, standard focus, or content focus..."
                            className="w-full pl-10 pr-10 py-2.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          />
                          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                          {searchTerm && (
                            <button
                              type="button"
                              onClick={() => setSearchTerm('')}
                              className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Filters Section - Collapsible */}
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
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalContext('filter');
                                    setShowCompetencySelector(true);
                                  }}
                                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md bg-white hover:bg-gray-50 text-left flex items-center justify-between"
                                >
                                  <span className={filterSelectedCompetencies.length === 0 ? "text-gray-400" : "text-gray-900"}>
                                    {filterSelectedCompetencies.length === 0 
                                      ? "Click to select standards..." 
                                      : `${filterSelectedCompetencies.length} standard${filterSelectedCompetencies.length !== 1 ? 's' : ''} selected`}
                                  </span>
                                  <BookOpen className="h-4 w-4 text-gray-400" />
                                </button>
                                {filterSelectedCompetencies.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-1">
                                    {filterSelectedCompetencies.slice(0, 3).map((comp) => (
                                      <span key={comp.id} className="px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded">
                                        {comp.code}
                                      </span>
                                    ))}
                                    {filterSelectedCompetencies.length > 3 && (
                                      <span className="px-2 py-1 bg-gray-100 text-gray-600 text-xs rounded">
                                        +{filterSelectedCompetencies.length - 3} more
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Standard Focus Filter */}
                              <div>
                                <label className="block text-xs font-medium text-gray-700 mb-2">
                                  <div className="flex items-center space-x-1">
                                    <Tag className="h-3 w-3" />
                                    <span>Standard Focus</span>
                                  </div>
                                </label>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalContext('filter');
                                    setShowStandardFocusSelector(true);
                                  }}
                                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md bg-white hover:bg-gray-50 text-left flex items-center justify-between"
                                >
                                  <span className={filterSelectedFocusAreas.length === 0 ? "text-gray-400" : "text-gray-900"}>
                                    {filterSelectedFocusAreas.length === 0 
                                      ? "Click to select focus areas..." 
                                      : `${filterSelectedFocusAreas.length} focu${filterSelectedFocusAreas.length !== 1 ? 's' : ''} selected`}
                                  </span>
                                  <Tag className="h-4 w-4 text-gray-400" />
                                </button>
                                {filterSelectedFocusAreas.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-1">
                                    {filterSelectedFocusAreas.slice(0, 3).map((focus) => (
                                      <span key={focus} className="px-2 py-1 bg-green-100 text-green-800 text-xs rounded">
                                        {focus}
                                      </span>
                                    ))}
                                    {filterSelectedFocusAreas.length > 3 && (
                                      <span className="px-2 py-1 bg-gray-100 text-gray-600 text-xs rounded">
                                        +{filterSelectedFocusAreas.length - 3} more
                                      </span>
                                    )}
                                  </div>
                                )}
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
                                  <option value="none">Not Set</option>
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

                        {/* Clear Filters Button */}
                        {(searchTerm || filterQuestionType.length > 0 || filterDokLevel !== 'all' || filterDifficulty !== 'all' || filterSelectedCompetencies.length > 0 || filterSelectedFocusAreas.length > 0 || filterExpectedTimeMin !== '' || filterExpectedTimeMax !== '' || filterTimeSource !== 'all' || filterLexileMin !== '' || filterLexileMax !== '') && (
                          <div className="pt-2 border-t border-gray-200">
                            <button
                              type="button"
                              onClick={() => {
                                setSearchTerm('');
                                setFilterQuestionType([]);
                                setFilterDokLevel('all');
                                setFilterDifficulty('all');
                                setFilterSelectedCompetencies([]);
                                setFilterSelectedFocusAreas([]);
                                setFilterExpectedTimeMin('');
                                setFilterExpectedTimeMax('');
                                setFilterTimeSource('all');
                                setFilterLexileMin('');
                                setFilterLexileMax('');
                              }}
                              className="text-sm text-blue-600 hover:text-blue-800 flex items-center space-x-1"
                            >
                              <X className="h-4 w-4" />
                              <span>Clear All Filters</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Selected Questions Counter - Highlighted */}
                      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border-2 border-blue-300 rounded-lg p-4 mb-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-3">
                            <div className="bg-blue-500 text-white rounded-full w-10 h-10 flex items-center justify-center font-bold text-lg">
                              {selectedQuestions.length}
                            </div>
                            <div>
                              <p className="text-lg font-bold text-gray-900">
                                Selected: {selectedQuestions.length} / {generalData.questionCount}
                              </p>
                              <p className="text-sm text-gray-600">
                                {generalData.questionCount - selectedQuestions.length > 0 
                                  ? `${generalData.questionCount - selectedQuestions.length} more question${generalData.questionCount - selectedQuestions.length !== 1 ? 's' : ''} needed`
                                  : 'All questions selected ✓'}
                              </p>
                            </div>
                          </div>
                          {selectedQuestions.length === generalData.questionCount && (
                            <div className="flex items-center space-x-2 px-4 py-2 bg-green-100 border border-green-300 rounded-lg">
                              <CheckCircle className="h-5 w-5 text-green-600" />
                              <span className="text-sm font-semibold text-green-700">Complete</span>
                            </div>
                          )}
                        </div>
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
                          // Search Filter - Search by question text
                          if (searchTerm) {
                            const searchLower = searchTerm.toLowerCase().trim();
                            const questionTextMatch = question.questionText?.toLowerCase().includes(searchLower) || false;
                            const standardMatch = question.standard?.toLowerCase().includes(searchLower) || false;
                            const standardFocusMatch = question.standardFocus ? question.standardFocus.toLowerCase().includes(searchLower) : false;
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

                          // Standard Filter
                          if (filterSelectedCompetencies.length > 0) {
                            const questionStandard = question.standard || '';
                            const selectedCompetencyCodes = filterSelectedCompetencies.map(c => c.code);
                            const standardMatch = selectedCompetencyCodes.some(code => 
                              questionStandard.toLowerCase().includes(code.toLowerCase())
                            );
                            if (!standardMatch) {
                              return false;
                            }
                          }

                          // Standard Focus Filter
                          if (filterSelectedFocusAreas.length > 0) {
                            const questionStandardFocus = question.standardFocus || '';
                            
                            const focusMatch = filterSelectedFocusAreas.some(focusArea => {
                              const focusLower = focusArea.toLowerCase().trim();
                              const questionLower = questionStandardFocus.toLowerCase().trim();
                              
                              // Direct string match - simple and reliable
                              return questionLower.includes(focusLower);
                            });
                            if (!focusMatch) {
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
                              Showing <b className='text-sm'>{filteredQuestions.length}</b> of {availableQuestions.length} question(s)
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
                                          {question.expectedTimeSec ?? 30}s
                                        </span>
                                        {/* Lexile (English) */}
                                        {subjects.find(s => s.id === generalData.subjectId)?.name?.toLowerCase().includes('english') && (question as any).lexile != null && (
                                          <span className="px-3 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-800" title="K12 Lexile">
                                            {(question as any).lexile}L
                                          </span>
                                        )}
                                        {/* AI Badge */}
                                        {question.timeSource === 'AI' && (
                                          <span className="px-3 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-800 border border-purple-300">
                                            AI
                                          </span>
                                        )}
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
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={handleCreateDraftAndNavigate}
                        disabled={submitting}
                        className="px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-md hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
                      >
                        <span>{submitting ? 'Creating Draft...' : 'Create Assignment as Draft'}</span>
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
                  {!isScopeLimited ? (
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
                  ) : (
                    <div className="bg-blue-50 border border-blue-200 rounded-md p-4">
                      <div className="text-sm font-medium text-blue-800">
                        {isTeacherMode ? 'School scope' : 'Assessment scope'}
                      </div>
                      <div className="text-sm text-blue-700 mt-1">
                        {isTeacherMode
                          ? 'Your practice assignments are limited to your school only.'
                          : 'Your assessments are limited to your school only.'}
                      </div>
                    </div>
                  )}

                  {/* Grades Selection */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Select Grades/Classes
                    </label>
                    <p className="text-xs text-gray-500 mb-2">
                      Grade selected from General Settings is automatically chosen. Other grades are disabled.
                    </p>
                    {errors.grades && (
                      <p className="mb-2 text-sm text-red-600">{errors.grades}</p>
                    )}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 max-h-48 overflow-y-auto border border-gray-200 rounded-md p-4">
                      {grades.map((grade) => {
                        const isSelectedGrade = grade.id === generalData.gradeId;
                        const isDisabled = !isSelectedGrade;
                        
                        return (
                          <label 
                            key={grade.id} 
                            className={`flex items-center space-x-2 ${isDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
                          >
                            <input
                              type="checkbox"
                              checked={assignData.selectedGrades.includes(grade.id)}
                              disabled={isDisabled}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  handleAssignChange('selectedGrades', [...assignData.selectedGrades, grade.id]);
                                } else {
                                  handleAssignChange('selectedGrades', assignData.selectedGrades.filter(id => id !== grade.id));
                                }
                              }}
                              className={`rounded border-gray-300 text-blue-600 focus:ring-blue-500 ${isDisabled ? 'cursor-not-allowed' : ''}`}
                            />
                            <span className={`text-sm ${isDisabled ? 'text-gray-400' : 'text-gray-700'}`}>
                              {grade.display_name}
                              {isSelectedGrade && <span className="ml-1 text-xs text-blue-600">(Selected in General)</span>}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Specific Students Selection */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Or Select Specific Students (Optional)
                    </label>
                    <p className="text-xs text-gray-500 mb-2">
                      Showing students from {grades.find(g => g.id === generalData.gradeId)?.display_name || 'selected grade'} only. 
                      You can further filter by selecting schools above.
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
                        {studentsLoading ? (
                          <p className="text-sm text-gray-500 text-center py-4">Loading students...</p>
                        ) : filteredStudents.length === 0 ? (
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
                      <span>{submitting ? 'Assigning...' : 'Assign and Activate'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* Edit Generated Question Modal */}
        {editingGeneratedQuestion && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
              <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900">Edit Generated Question</h3>
                <button
                  type="button"
                  onClick={() => setEditingGeneratedQuestion(null)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              
              <div className="p-6 space-y-4">
                <EditGeneratedQuestionForm
                  question={editingGeneratedQuestion.question}
                  onSave={(editedQuestion) => {
                    handleSaveEditedQuestion(editedQuestion);
                  }}
                  onCancel={() => setEditingGeneratedQuestion(null)}
                />
              </div>
            </div>
          </div>
        )}
          </div>
        </main>
      </div>

      {/* Success Popup */}
      {showSuccessPopup && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-sm mx-4 transform transition-all">
            <div className="flex items-center justify-center w-12 h-12 bg-green-100 rounded-full mx-auto mb-4">
              <CheckCircle className="h-6 w-6 text-green-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 text-center mb-2">
              Assignment Created Successfully!
            </h3>
            <p className="text-sm text-gray-600 text-center">
              Your assignment has been created and is ready for students.
            </p>
          </div>
        </div>
      )}

      {/* Alert Modal */}
      {showAlertModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full transform transition-all animate-fadeIn">
            {/* Header */}
            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-4 rounded-t-2xl">
              <div className="flex items-center space-x-3">
                <div className="flex-shrink-0">
                  <div className="w-10 h-10 bg-white bg-opacity-20 rounded-full flex items-center justify-center">
                    <Info className="h-6 w-6 text-white" />
                  </div>
                </div>
                <h3 className="text-xl font-bold text-white">
                  localhost:5173 says
                </h3>
              </div>
            </div>

            {/* Content */}
            <div className="px-6 py-8">
              <p className="text-gray-700 text-lg text-center leading-relaxed">
                {alertMessage}
              </p>
            </div>

            {/* Footer */}
            <div className="px-6 pb-6 flex justify-center">
              <button
                onClick={() => setShowAlertModal(false)}
                className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-full shadow-lg hover:shadow-xl transform hover:scale-105 transition-all duration-200 focus:outline-none focus:ring-4 focus:ring-blue-300"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Competency Selector Modal */}
      <CompetencySelectorModal
        isOpen={showCompetencySelector}
        onClose={() => setShowCompetencySelector(false)}
        onSelect={(competencies) => {
          // Handle selection based on context
          if (modalContext === 'filter') {
            setFilterSelectedCompetencies(competencies);
          } else if (modalContext === 'ai') {
            setAiSelectedCompetencies(competencies);
          } else {
            setSelectedCompetencies(competencies);
          }
        }}
        selectedCompetencies={
          modalContext === 'filter' ? filterSelectedCompetencies :
          modalContext === 'ai' ? aiSelectedCompetencies :
          selectedCompetencies
        }
      />

      {/* Standard Focus Selector Modal */}
      <StandardFocusSelectorModal
        isOpen={showStandardFocusSelector}
        onClose={() => setShowStandardFocusSelector(false)}
        onSelect={(focusAreas) => {
          // Handle selection based on context
          if (modalContext === 'filter') {
            setFilterSelectedFocusAreas(focusAreas);
          } else if (modalContext === 'ai') {
            setAiSelectedFocusAreas(focusAreas);
          } else {
            setSelectedFocusAreas(focusAreas);
          }
        }}
        selectedFocusAreas={
          modalContext === 'filter' ? filterSelectedFocusAreas :
          modalContext === 'ai' ? aiSelectedFocusAreas :
          selectedFocusAreas
        }
        subjectId={generalData.subjectId}
        gradeId={generalData.gradeId}
      />
    </div>
  );
};

export default CreateAssessmentPage;
