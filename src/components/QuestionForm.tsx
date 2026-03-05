import React, { useState, useEffect } from 'react';
import { Subject, Question, Grade, Competency, QuestionType } from '../types';
import { adminAPI, gradesAPI, competenciesAPI } from '../services/api';
import { getGradeNumber, getLexileRangeForGrade } from '../utils/lexileK12';
import { AlertCircle, Save, X, Plus, Trash2, List, CheckCircle2, Type, FileText, ArrowLeftRight, Droplets, Minus, Sparkles, CheckCircle, XCircle, Loader2, Edit, Search, Target, RefreshCw } from 'lucide-react';
import RichTextEditor from './RichTextEditor';
import CompetencySelectorModal from './CompetencySelectorModal';

interface QuestionFormProps {
  subjects: Subject[];
  selectedSubject: Subject;
  editingQuestion?: Question | null;
  onQuestionCreated: () => void;
  onQuestionUpdated: (updated?: Question) => void;
  onCancel: () => void;
}

const QuestionForm: React.FC<QuestionFormProps> = ({
  subjects,
  selectedSubject,
  editingQuestion,
  onQuestionCreated,
  onQuestionUpdated,
  onCancel
}) => {
  const [questionType, setQuestionType] = useState<QuestionType | null>(null);
  const [formData, setFormData] = useState({
    subjectId: selectedSubject.id,
    gradeId: 0,
    questionText: '',
    options: ['', '', '', ''],
    correctOptionIndex: 0,
    correctAnswer: '', // For True/False and other non-MCQ types
    correctAnswerIndices: [] as number[], // For MultipleSelect - array of correct option indices
    fillInBlanks: [] as Array<{ options: string[]; correctIndex: number }>, // For FillInBlank - array of blanks with options
    matchingPairs: [] as Array<{ leftItem: string; rightItem: string; correctMatch: number }>, // For Matching - left items, right items, and correct matches
    description: '', // For ShortAnswer and Essay - additional description/instructions
    difficultyLevel: 200,
    dokLevel: undefined as number | undefined, // Depth of Knowledge level (1-4)
    standard: '', // Standard identifier (e.g., NGSS, CGSA)
    standardFocus: '', // Sub-parameter/focus area within the standard (e.g., "evidence", "inference", "modeling")
    contentFocus: '', // Content Focus description - parameters for DOK level used in AI grading
    feedbackCorrect: '', // Feedback message shown when student answers correctly
    feedbackIncorrect: '', // Feedback message shown when student answers incorrectly
    competencies: [] as Array<{ id: number; code: string; name: string }>,
    expectedTimeSec: 30, // Per-question expected time (seconds) - mandatory for duration intelligence
    maxTimeSec: undefined as number | undefined, // Optional cap (future)
    timeSource: undefined as 'author' | 'AI' | 'empirical' | undefined,
    lexile: undefined as number | null | undefined, // K12 Lexile (single value); used for English/Reading
    status: 'Operational' as 'Draft' | 'Operational' | 'Rejected' | 'Retired'
  });
  const [grades, setGrades] = useState<Grade[]>([]);
  const [competencies, setCompetencies] = useState<Competency[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // After manual create: run alignment check and show result in modal
  const [showAlignmentModal, setShowAlignmentModal] = useState(false);
  const [alignmentChecking, setAlignmentChecking] = useState(false);
  const [alignmentResult, setAlignmentResult] = useState<{
    questionId: number;
    alignmentStatus: string;
    alignmentReason: string | null;
    suggestedDifficulty: number | null;
    suggestedDok: number | null;
    suggestedLexile: number | null;
    suggestedGrade: string | null;
    suggestedGradeId: number | null;
  } | null>(null);
  const [applySuggestions, setApplySuggestions] = useState<{ grade: boolean; difficulty: boolean; dok: boolean; lexile: boolean }>({ grade: true, difficulty: true, dok: true, lexile: true });
  const [applyingSuggestions, setApplyingSuggestions] = useState(false);
  const [alignmentModalQuestionText, setAlignmentModalQuestionText] = useState<string>('');
  const [remediationResultForCreate, setRemediationResultForCreate] = useState<{
    remediatedQuestionText: string;
    remediatedOptions?: string[] | null;
    remediatedCorrectAnswer?: string | null;
    remediatedFeedbackCorrect?: string | null;
    remediatedFeedbackIncorrect?: string | null;
  } | null>(null);
  const [remediationLoadingForCreate, setRemediationLoadingForCreate] = useState(false);
  const [applyingRemediationForCreate, setApplyingRemediationForCreate] = useState(false);

  // Duplicate question: show refactor option when create returns 409
  const [duplicateExistingId, setDuplicateExistingId] = useState<number | null>(null);
  const [refactorResultForDuplicate, setRefactorResultForDuplicate] = useState<{
    remediatedQuestionText: string;
    remediatedOptions?: string[];
    remediatedCorrectAnswer?: string;
  } | null>(null);
  const [refactorLoadingForDuplicate, setRefactorLoadingForDuplicate] = useState(false);

  // Alignment check for AI-generated question (in the generated list)
  const [alignmentCheckingGeneratedId, setAlignmentCheckingGeneratedId] = useState<number | null>(null);
  const [alignmentResultGeneratedModal, setAlignmentResultGeneratedModal] = useState<{
    questionId: number;
    alignmentStatus: string;
    alignmentReason: string | null;
    suggestedDifficulty: number | null;
    suggestedDok: number | null;
    suggestedLexile: number | null;
    suggestedGrade: string | null;
  } | null>(null);
  const [remediationResultGenerated, setRemediationResultGenerated] = useState<{
    remediatedQuestionText: string;
    remediatedOptions?: string[] | null;
    remediatedCorrectAnswer?: string | null;
    remediatedFeedbackCorrect?: string | null;
    remediatedFeedbackIncorrect?: string | null;
  } | null>(null);
  const [remediationLoadingGenerated, setRemediationLoadingGenerated] = useState(false);
  const [applyingRemediationGenerated, setApplyingRemediationGenerated] = useState(false);
  const [refactorDuplicateLoadingIdx, setRefactorDuplicateLoadingIdx] = useState<number | null>(null);

  // AI Generation state
  const [mode, setMode] = useState<'manual' | 'ai' | 'dok-wise'>('manual');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [generatedQuestions, setGeneratedQuestions] = useState<any[]>([]);
  const [editingGeneratedQuestion, setEditingGeneratedQuestion] = useState<{ question: any; index: number } | null>(null);
  const [aiFormData, setAiFormData] = useState<{
    subjectId: number;
    gradeId: number;
    questionTypes: Array<{ type: QuestionType; count: number }>;
    dokLevels: number[];
    standard: string;
    contextTopic: string;
    totalQuestions: number;
    difficultyRange: string;
    difficultyMin: number;
    difficultyMax: number;
    imagesAllowed: boolean;
    constraints: string;
    lexileMin: string;
    lexileMax: string;
    selectedCompetencies: Competency[];
  }>({
    subjectId: selectedSubject.id,
    gradeId: 0,
    questionTypes: [],
    dokLevels: [],
    standard: '',
    contextTopic: '',
    totalQuestions: 5,
    difficultyRange: '',
    difficultyMin: 125,
    difficultyMax: 275,
    imagesAllowed: true,
    constraints: '',
    lexileMin: '',
    lexileMax: '',
    selectedCompetencies: []
  });

  // Competency selector modal: 'ai' for AI/DOK-wise form, 'manual' for manual form
  const [showCompetencySelectorModal, setShowCompetencySelectorModal] = useState(false);
  const [competencyModalContext, setCompetencyModalContext] = useState<'ai' | 'manual'>('ai');

  // Question search state for DOK-wise generation
  const [questionSearchTerm, setQuestionSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<Question[]>([]);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [searchingQuestions, setSearchingQuestions] = useState(false);
  const searchDropdownRef = React.useRef<HTMLDivElement>(null);
  const [selectedQuestionDokLevel, setSelectedQuestionDokLevel] = useState<number | null>(null); // Track the DOK level of selected question
  
  // Diagnostic modal state
  const [showDiagnosticModal, setShowDiagnosticModal] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [gradesData, competenciesData] = await Promise.all([
          gradesAPI.getActive(),
          competenciesAPI.getActive()
        ]);
        setGrades(gradesData);
        setCompetencies(competenciesData);
      } catch (err) {
        console.error('Failed to fetch data:', err);
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    console.log('QuestionForm useEffect - editingQuestion:', editingQuestion);
    if (editingQuestion) {
      console.log('Setting form data for editing - ALL FIELDS:', {
        subjectId: editingQuestion.subjectId,
        gradeId: editingQuestion.gradeId,
        questionText: editingQuestion.questionText,
        options: editingQuestion.options,
        correctOptionIndex: editingQuestion.correctOptionIndex,
        difficultyLevel: editingQuestion.difficultyLevel,
        questionType: editingQuestion.questionType,
        dokLevel: editingQuestion.dokLevel,
        standard: editingQuestion.standard,
        standardFocus: editingQuestion.standardFocus,
        contentFocus: editingQuestion.contentFocus,
        feedbackCorrect: editingQuestion.feedbackCorrect,
        feedbackIncorrect: editingQuestion.feedbackIncorrect,
        expectedTimeSec: editingQuestion.expectedTimeSec,
        lexile: (editingQuestion as any).lexile ?? undefined
      });
      setQuestionType(editingQuestion.questionType || 'MCQ');
      
      // Debug log for questionType
      console.log('=== QUESTION TYPE SET ===');
      console.log('questionType:', editingQuestion.questionType || 'MCQ');
      console.log('This should enable the optional fields');
      console.log('========================');
      
      // For True/False questions, set correctAnswer from correctAnswer or derive from correctOptionIndex
      let correctAnswer = editingQuestion.correctAnswer || '';
      if (editingQuestion.questionType === 'TrueFalse' && !correctAnswer) {
        // Derive from correctOptionIndex (0 = True, 1 = False)
        correctAnswer = editingQuestion.correctOptionIndex === 0 ? 'true' : 'false';
      }
      
      // For MultipleSelect, parse correctAnswer JSON or use correctOptionIndex as fallback
      let correctAnswerIndices: number[] = [];
      if (editingQuestion.questionType === 'MultipleSelect') {
        if (editingQuestion.correctAnswer) {
          try {
            correctAnswerIndices = JSON.parse(editingQuestion.correctAnswer);
          } catch (e) {
            // Fallback: use correctOptionIndex as single correct answer
            correctAnswerIndices = [editingQuestion.correctOptionIndex];
          }
        } else {
          correctAnswerIndices = [editingQuestion.correctOptionIndex];
        }
      }
      
      // For FillInBlank, parse questionMetadata to get blanks
      let fillInBlanks: Array<{ options: string[]; correctIndex: number }> = [];
      if (editingQuestion.questionType === 'FillInBlank' && editingQuestion.questionMetadata) {
        try {
          const metadata = typeof editingQuestion.questionMetadata === 'string' 
            ? JSON.parse(editingQuestion.questionMetadata)
            : editingQuestion.questionMetadata;
          if (metadata && metadata.blanks && Array.isArray(metadata.blanks)) {
            fillInBlanks = metadata.blanks;
          }
        } catch (e) {
          console.error('Error parsing FillInBlank metadata:', e);
        }
      }
      
      // For Matching, parse questionMetadata to get matching pairs
      let matchingPairs: Array<{ leftItem: string; rightItem: string; correctMatch: number }> = [];
      if (editingQuestion.questionType === 'Matching' && editingQuestion.questionMetadata) {
        try {
          const metadata = typeof editingQuestion.questionMetadata === 'string' 
            ? JSON.parse(editingQuestion.questionMetadata)
            : editingQuestion.questionMetadata;
          if (metadata && metadata.leftItems && metadata.rightItems && metadata.correctPairs) {
            // Reconstruct pairs from leftItems, rightItems, and correctPairs
            const leftItems = metadata.leftItems;
            const rightItems = metadata.rightItems;
            const correctPairs = metadata.correctPairs; // Array of {left: index, right: index}
            
            matchingPairs = leftItems.map((leftItem: string, leftIdx: number) => {
              const pair = correctPairs.find((p: any) => p.left === leftIdx);
              const rightIdx = pair ? pair.right : -1;
              return {
                leftItem: leftItem,
                rightItem: rightIdx >= 0 ? rightItems[rightIdx] : '',
                correctMatch: rightIdx
              };
            });
          }
        } catch (e) {
          console.error('Error parsing Matching metadata:', e);
        }
      }

      setFormData({
        subjectId: editingQuestion.subjectId,
        gradeId: editingQuestion.gradeId || 0,
        questionText: editingQuestion.questionText,
        options: [...editingQuestion.options],
        correctOptionIndex: editingQuestion.correctOptionIndex,
        correctAnswer: correctAnswer,
        correctAnswerIndices: correctAnswerIndices,
        fillInBlanks: fillInBlanks,
        matchingPairs: matchingPairs,
        description: editingQuestion.questionMetadata?.description || '',
        difficultyLevel: editingQuestion.difficultyLevel,
        dokLevel: editingQuestion.dokLevel,
        standard: editingQuestion.standard || '',
        standardFocus: editingQuestion.standardFocus || '',
        contentFocus: editingQuestion.contentFocus || '',
        feedbackCorrect: editingQuestion.feedbackCorrect || '',
        feedbackIncorrect: editingQuestion.feedbackIncorrect || '',
        competencies: editingQuestion.competencies || [],
        expectedTimeSec: editingQuestion.expectedTimeSec ?? 30,
        maxTimeSec: (editingQuestion as any).maxTimeSec,
        timeSource: (editingQuestion as any).timeSource,
        lexile: (editingQuestion as any).lexile ?? undefined,
        status: ((editingQuestion as any).status as 'Draft' | 'Operational' | 'Rejected' | 'Retired') || 'Operational'
      });
      
      // Debug log for optional fields
      console.log('Editing question - Optional fields:', {
        standardFocus: editingQuestion.standardFocus,
        contentFocus: editingQuestion.contentFocus,
        feedbackCorrect: editingQuestion.feedbackCorrect,
        feedbackIncorrect: editingQuestion.feedbackIncorrect
      });
      
      // For FillInBlank, also auto-detect blanks from question text if not already set
      if (editingQuestion.questionType === 'FillInBlank' && fillInBlanks.length === 0) {
        const blankMatches = editingQuestion.questionText.match(/___|\{[0-9]+\}/g);
        const blankCount = blankMatches ? blankMatches.length : 0;
        if (blankCount > 0) {
          const autoBlanks = Array(blankCount).fill(null).map(() => ({ options: ['', ''], correctIndex: 0 }));
          setFormData(prev => ({ ...prev, fillInBlanks: autoBlanks }));
        }
      }
      
      // For Matching, initialize with at least 2 pairs if empty
      if (editingQuestion.questionType === 'Matching' && matchingPairs.length === 0) {
        setFormData(prev => ({ 
          ...prev, 
          matchingPairs: [
            { leftItem: '', rightItem: '', correctMatch: 0 },
            { leftItem: '', rightItem: '', correctMatch: 0 }
          ]
        }));
      }
    } else {
      setQuestionType(null);
      setFormData({
        subjectId: selectedSubject.id,
        gradeId: 0,
        questionText: '',
        options: ['', '', '', ''],
        correctOptionIndex: 0,
        correctAnswer: '',
        correctAnswerIndices: [],
        fillInBlanks: [],
        matchingPairs: [
          { leftItem: '', rightItem: '', correctMatch: 0 },
          { leftItem: '', rightItem: '', correctMatch: 0 }
        ],
        description: '',
        difficultyLevel: 200,
        dokLevel: undefined,
        standard: '',
        standardFocus: '',
        contentFocus: '',
        feedbackCorrect: '',
        feedbackIncorrect: '',
        competencies: [],
        expectedTimeSec: 30,
        maxTimeSec: undefined,
        timeSource: undefined,
        lexile: undefined,
        status: 'Operational'
      });
    }
  }, [editingQuestion, selectedSubject]);

  // Update AI form subject when selectedSubject changes
  useEffect(() => {
    if (selectedSubject && selectedSubject.id) {
      setAiFormData(prev => ({ ...prev, subjectId: selectedSubject.id }));
    }
  }, [selectedSubject]);

  // Autofill Lexile Min/Max from K12 chart when subject is English and grade is selected
  useEffect(() => {
    const subject = subjects.find(s => s.id === (aiFormData.subjectId || selectedSubject.id));
    const isEnglish = (subject?.name || '').toLowerCase().includes('english');
    if (!isEnglish || !aiFormData.gradeId) return;
    const grade = grades.find(g => g.id === aiFormData.gradeId);
    const gradeNum = getGradeNumber(grade);
    const range = getLexileRangeForGrade(gradeNum ?? null);
    if (range) {
      setAiFormData(prev => ({
        ...prev,
        lexileMin: String(range.min),
        lexileMax: String(range.max)
      }));
    }
  }, [aiFormData.subjectId, aiFormData.gradeId, subjects, grades, selectedSubject.id]);

  // Search questions from pool
  const handleSearchQuestions = async (searchTerm: string) => {
    if (!searchTerm || searchTerm.trim().length < 3) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }

    setSearchingQuestions(true);
    try {
      // Search questions using the admin API
      const response = await adminAPI.getQuestions(
        aiFormData.subjectId || selectedSubject.id,
        1,
        10, // Limit to 10 results
        aiFormData.gradeId || undefined,
        'Operational' // Only search operational questions
      );
      
      // Filter results by search term (case-insensitive)
      const filtered = response.questions.filter((q: Question) => {
        const questionText = q.questionText.replace(/<[^>]*>/g, '').toLowerCase(); // Strip HTML tags
        return questionText.includes(searchTerm.toLowerCase());
      });
      
      setSearchResults(filtered);
      setShowSearchResults(true);
    } catch (err) {
      console.error('Failed to search questions:', err);
      setSearchResults([]);
    } finally {
      setSearchingQuestions(false);
    }
  };

  // Handle selecting a question from search results
  const handleSelectSearchResult = (question: Question) => {
    // Strip HTML tags from question text
    const plainText = question.questionText.replace(/<[^>]*>/g, '');
    
    // Set the base question
    setAiFormData({ ...aiFormData, contextTopic: plainText });
    
    // If the question has a DOK level, mark it as selected (disabled)
    if (question.dokLevel) {
      setSelectedQuestionDokLevel(question.dokLevel);
      // Remove the selected question's DOK level from the selection if it's already selected
      const updatedDokLevels = aiFormData.dokLevels.filter(level => level !== question.dokLevel);
      setAiFormData(prev => ({ ...prev, dokLevels: updatedDokLevels }));
    }
    
    setQuestionSearchTerm('');
    setSearchResults([]);
    setShowSearchResults(false);
  };

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (questionSearchTerm) {
        handleSearchQuestions(questionSearchTerm);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [questionSearchTerm, aiFormData.subjectId, aiFormData.gradeId]);

  // Click outside to close search results
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(event.target as Node)) {
        setShowSearchResults(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setDuplicateExistingId(null);
    setRefactorResultForDuplicate(null);
    setLoading(true);

    try {
      // Validation
      if (!questionType) {
        throw new Error('Please select a question type');
      }

      // Strip HTML tags for validation (but keep rich text in storage)
      const textContent = formData.questionText.replace(/<[^>]*>/g, '').trim();
      if (!textContent) {
        throw new Error('Question text is required');
      }

      // Validate based on question type
      if (questionType === 'MCQ') {
        if (formData.options.some(option => !option.trim())) {
          throw new Error('All options must be filled');
        }
      } else if (questionType === 'TrueFalse') {
        if (!formData.correctAnswer) {
          throw new Error('Please select the correct answer (True or False)');
        }
      } else if (questionType === 'MultipleSelect') {
        if (formData.options.some(option => !option.trim())) {
          throw new Error('All options must be filled');
        }
        if (formData.correctAnswerIndices.length === 0) {
          throw new Error('Please select at least one correct answer');
        }
      } else if (questionType === 'FillInBlank') {
        // Strip HTML for blank detection
        const textContent = formData.questionText.replace(/<[^>]*>/g, '').trim();
        if (!textContent) {
          throw new Error('Question text is required');
        }
        // Count blanks in question text (___ or {0}, {1}, etc.)
        const blankMatches = textContent.match(/___|\{[0-9]+\}/g);
        const blankCount = blankMatches ? blankMatches.length : 0;
        if (blankCount === 0) {
          throw new Error('Question text must contain at least one blank (use ___ or {0}, {1}, etc.)');
        }
        if (formData.fillInBlanks.length !== blankCount) {
          throw new Error(`Number of blanks (${blankCount}) does not match configured blanks (${formData.fillInBlanks.length})`);
        }
        // Validate each blank has options and correct answer
        for (let i = 0; i < formData.fillInBlanks.length; i++) {
          const blank = formData.fillInBlanks[i];
          if (!blank.options || blank.options.length < 2) {
            throw new Error(`Blank ${i + 1} must have at least 2 options`);
          }
          if (blank.options.some(opt => !opt.trim())) {
            throw new Error(`Blank ${i + 1} has empty options`);
          }
          if (blank.correctIndex < 0 || blank.correctIndex >= blank.options.length) {
            throw new Error(`Blank ${i + 1} must have a valid correct answer selected`);
          }
        }
      } else if (questionType === 'Matching') {
        const textContent = formData.questionText.replace(/<[^>]*>/g, '').trim();
        if (!textContent) {
          throw new Error('Question text is required');
        }
        if (formData.matchingPairs.length < 2) {
          throw new Error('Matching questions must have at least 2 pairs');
        }
        // Validate each pair has both left and right items
        for (let i = 0; i < formData.matchingPairs.length; i++) {
          const pair = formData.matchingPairs[i];
          if (!pair.leftItem.trim()) {
            throw new Error(`Pair ${i + 1} left item is required`);
          }
          if (!pair.rightItem.trim()) {
            throw new Error(`Pair ${i + 1} right item is required`);
          }
          if (pair.correctMatch < 0 || pair.correctMatch >= formData.matchingPairs.length) {
            throw new Error(`Pair ${i + 1} must have a valid match selected`);
          }
        }
        // Validate all left items are unique
        const leftItems = formData.matchingPairs.map(p => p.leftItem.trim().toLowerCase());
        const uniqueLeftItems = new Set(leftItems);
        if (leftItems.length !== uniqueLeftItems.size) {
          throw new Error('Left column items must be unique');
        }
        // Validate all right items are unique
        const rightItems = formData.matchingPairs.map(p => p.rightItem.trim().toLowerCase());
        const uniqueRightItems = new Set(rightItems);
        if (rightItems.length !== uniqueRightItems.size) {
          throw new Error('Right column items must be unique');
        }
      } else if (questionType === 'ShortAnswer' || questionType === 'Essay') {
        const textContent = formData.questionText.replace(/<[^>]*>/g, '').trim();
        if (!textContent) {
          throw new Error('Question text is required');
        }
        // Description is optional but can be provided
      }

      if (formData.difficultyLevel < 100 || formData.difficultyLevel > 350) {
        throw new Error('Growth Metric Score (Difficulty level) must be between 100 and 350');
      }

      // DOK level validation
      // Required for ShortAnswer and Essay, optional for others
      if (questionType === 'ShortAnswer' || questionType === 'Essay') {
        if (formData.dokLevel === undefined || formData.dokLevel < 1 || formData.dokLevel > 4) {
          throw new Error('DOK level is required and must be between 1 and 4 for Short Answer and Essay questions');
        }
      } else if (formData.dokLevel !== undefined && (formData.dokLevel < 1 || formData.dokLevel > 4)) {
        // Optional for other types, but if provided must be valid
        throw new Error('DOK level must be between 1 and 4 if provided');
      }

      if (formData.expectedTimeSec < 1 || formData.expectedTimeSec > 3600) {
        throw new Error('Expected time must be between 1 and 3600 seconds (1 sec – 60 min)');
      }

      // Validate maxTimeSec if provided
      if (formData.maxTimeSec != null && formData.maxTimeSec !== undefined) {
        if (formData.maxTimeSec < 1 || formData.maxTimeSec > 3600) {
          throw new Error('Max time cap must be between 1 and 3600 seconds (1 sec – 60 min)');
        }
        if (formData.maxTimeSec < formData.expectedTimeSec) {
          throw new Error('Max time cap must be greater than or equal to expected time');
        }
      }

      const questionData: any = {
        subjectId: formData.subjectId,
        gradeId: formData.gradeId,
        questionText: formData.questionText, // Keep HTML for rich text
        questionType: questionType,
        difficultyLevel: formData.difficultyLevel,
        dokLevel: formData.dokLevel,
        standard: formData.standard || null,
        standardFocus: formData.standardFocus || null,
        contentFocus: formData.contentFocus || null,
        feedbackCorrect: formData.feedbackCorrect || null,
        feedbackIncorrect: formData.feedbackIncorrect || null,
        competencies: formData.competencies.length > 0 ? formData.competencies.map(c => ({ id: c.id })) : undefined,
        expectedTimeSec: formData.expectedTimeSec >= 1 ? formData.expectedTimeSec : 30,
        maxTimeSec: formData.maxTimeSec != null && formData.maxTimeSec >= 1 ? formData.maxTimeSec : undefined,
        timeSource: formData.timeSource || undefined,
        lexile: formData.lexile != null && formData.lexile >= 0 && formData.lexile <= 2000 ? formData.lexile : undefined
      };
      if (editingQuestion && formData.status) {
        questionData.status = formData.status;
      }
      
      // Debug log for optional fields
      console.log('=== SAVING QUESTION - Optional Fields ===');
      console.log('standardFocus:', formData.standardFocus);
      console.log('contentFocus:', formData.contentFocus);
      console.log('feedbackCorrect:', formData.feedbackCorrect);
      console.log('feedbackIncorrect:', formData.feedbackIncorrect);
      console.log('questionData being sent:', questionData);
      console.log('=========================================');

      // Add type-specific fields
      if (questionType === 'MCQ') {
        questionData.options = formData.options.map(opt => opt.trim());
        questionData.correctOptionIndex = formData.correctOptionIndex;
      } else if (questionType === 'TrueFalse') {
        questionData.options = ['True', 'False'];
        questionData.correctOptionIndex = formData.correctAnswer === 'true' ? 0 : 1;
        questionData.correctAnswer = formData.correctAnswer;
      } else if (questionType === 'MultipleSelect') {
        questionData.options = formData.options.map(opt => opt.trim());
        questionData.correctOptionIndex = formData.correctAnswerIndices[0] || 0; // Store first index for backward compatibility
        questionData.correctAnswer = JSON.stringify(formData.correctAnswerIndices); // Store all correct indices as JSON
        
        // Debug logging
        console.log('MultipleSelect question data being sent:', {
          correctAnswerIndices: formData.correctAnswerIndices,
          correctAnswer: questionData.correctAnswer,
          correctOptionIndex: questionData.correctOptionIndex,
          options: questionData.options
        });
      } else if (questionType === 'FillInBlank') {
        // For FillInBlank, store blanks structure in questionMetadata
        // Store correct indices for each blank in correctAnswer
        const correctIndices = formData.fillInBlanks.map(blank => blank.correctIndex);
        questionData.correctAnswer = JSON.stringify(correctIndices);
        questionData.questionMetadata = JSON.stringify({
          blanks: formData.fillInBlanks.map(blank => ({
            options: blank.options.map(opt => opt.trim()),
            correctIndex: blank.correctIndex
          }))
        });
        // Store first blank's first option index for backward compatibility
        questionData.correctOptionIndex = formData.fillInBlanks[0]?.correctIndex || 0;
        // Options can be empty or store all unique options from all blanks
        questionData.options = [];
      } else if (questionType === 'Matching') {
        // For Matching, store left items, right items, and correct pairs in questionMetadata
        const leftItems = formData.matchingPairs.map(pair => pair.leftItem.trim());
        const rightItems = formData.matchingPairs.map(pair => pair.rightItem.trim());
        const correctPairs = formData.matchingPairs.map((pair, leftIdx) => ({
          left: leftIdx,
          right: pair.correctMatch
        }));
        
        questionData.questionMetadata = JSON.stringify({
          leftItems: leftItems,
          rightItems: rightItems,
          correctPairs: correctPairs
        });
        // Store correct pairs in correctAnswer as JSON
        questionData.correctAnswer = JSON.stringify(correctPairs);
        // Store first pair's right index for backward compatibility
        questionData.correctOptionIndex = formData.matchingPairs[0]?.correctMatch || 0;
        // Options can be empty for Matching
        questionData.options = [];
      } else if (questionType === 'ShortAnswer' || questionType === 'Essay') {
        // For ShortAnswer and Essay, store description in questionMetadata
        // No correct answer (will be manually graded later with AI)
        questionData.questionMetadata = JSON.stringify({
          description: formData.description.trim(),
          maxWords: questionType === 'ShortAnswer' ? 100 : null // ShortAnswer has 100 word limit
        });
        questionData.correctAnswer = null; // No automatic validation
        questionData.correctOptionIndex = 0; // Default for backward compatibility
        questionData.options = []; // No options for these types
      }

      if (editingQuestion) {
        const response = await adminAPI.updateQuestion(editingQuestion.id, questionData);
        const updatedQuestion = (response as any)?.question as Question | undefined;
        onQuestionUpdated(updatedQuestion);
      } else {
        const createResponse = await adminAPI.createQuestion(questionData);
        const createdId = (createResponse as { question?: { id: number } })?.question?.id;
        if (createdId) {
          setAlignmentResult(null);
          setShowAlignmentModal(true);
          setAlignmentChecking(true);
          try {
            const batchResponse = await adminAPI.checkQuestionAlignmentBatch([createdId]);
            const results = (batchResponse as { results?: typeof alignmentResult[] })?.results;
            const first = results?.[0] ?? null;
            setAlignmentResult(first);
            setAlignmentModalQuestionText((formData.questionText || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
            setApplySuggestions({
              grade: !!(first as any)?.suggestedGradeId,
              difficulty: (first as any)?.suggestedDifficulty != null,
              dok: (first as any)?.suggestedDok != null,
              lexile: (first as any)?.suggestedLexile != null
            });
          } catch (alignErr) {
            setAlignmentResult({
              questionId: createdId,
              alignmentStatus: 'error',
              alignmentReason: 'Alignment check failed. You can run it later from the review screen.',
              suggestedDifficulty: null,
              suggestedDok: null,
              suggestedLexile: null,
              suggestedGrade: null,
              suggestedGradeId: null
            });
          } finally {
            setAlignmentChecking(false);
          }
          // onQuestionCreated() is called when user closes the alignment modal (Done)
        } else {
          onQuestionCreated();
        }
      }
    } catch (error: any) {
      if (error.response?.status === 409 && error.response?.data?.code === 'QUESTION_DUPLICATE') {
        setDuplicateExistingId(error.response?.data?.existingId ?? null);
        setError('This question already exists (same type, text, grade, and options). Refactor the question to make it unique.');
      } else {
        setError(error.response?.data?.error || error.message || 'Failed to save question');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRefactorDuplicateForCreate = async () => {
    if (!questionType) return;
    setRefactorLoadingForDuplicate(true);
    setError('');
    try {
      let options: string[] = [];
      let correctAnswer: string | null = null;
      if (questionType === 'MCQ' || questionType === 'MultipleSelect') {
        options = formData.options.filter(Boolean);
        if (questionType === 'MCQ') correctAnswer = String(formData.correctOptionIndex);
        else correctAnswer = JSON.stringify(formData.correctAnswerIndices);
      } else if (questionType === 'TrueFalse') {
        options = ['True', 'False'];
        correctAnswer = formData.correctAnswer || 'true';
      }
      const payload = {
        questionText: formData.questionText,
        questionType,
        options: options.length ? options : undefined,
        correctAnswer: correctAnswer ?? undefined,
        gradeId: formData.gradeId,
        subjectId: formData.subjectId || selectedSubject.id
      };
      const result = await adminAPI.refactorDuplicateQuestion(payload);
      setRefactorResultForDuplicate(result);
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to get AI refactor');
    } finally {
      setRefactorLoadingForDuplicate(false);
    }
  };

  const handleApplyRefactorForDuplicate = () => {
    if (!refactorResultForDuplicate) return;
    const result = refactorResultForDuplicate;
    setFormData(prev => {
      const next = { ...prev, questionText: result.remediatedQuestionText };
      // Always apply options when present (MCQ/MultipleSelect/TrueFalse)
      if (result.remediatedOptions && result.remediatedOptions.length > 0) {
        const opts = result.remediatedOptions.map(o => (typeof o === 'string' ? o : String(o)));
        next.options = opts.length >= 4 ? [...opts.slice(0, 4)] : [...opts, ...Array(4 - opts.length).fill('')];
        if (result.remediatedCorrectAnswer != null && result.remediatedCorrectAnswer !== '') {
          const ans = result.remediatedCorrectAnswer.trim();
          if (questionType === 'TrueFalse') next.correctAnswer = ans.toLowerCase() === 'false' ? 'false' : 'true';
          else if (questionType === 'MCQ') next.correctOptionIndex = Math.max(0, Math.min(parseInt(ans, 10) || 0, next.options.length - 1));
          else if (questionType === 'MultipleSelect') {
            try {
              const arr = JSON.parse(ans);
              next.correctAnswerIndices = Array.isArray(arr) ? arr.map((n: number) => Math.max(0, Math.min(Number(n), next.options.length - 1))) : [Math.max(0, Math.min(parseInt(ans, 10) || 0, next.options.length - 1))];
            } catch {
              next.correctAnswerIndices = [Math.max(0, Math.min(parseInt(ans, 10) || 0, next.options.length - 1))];
            }
          }
        }
      }
      return next;
    });
    setRefactorResultForDuplicate(null);
    setDuplicateExistingId(null);
    setError('');
  };

  const getDifficultyLabel = (level: number) => {
    if (level <= 150) return 'Easy';
    if (level <= 200) return 'Medium-Low';
    if (level <= 250) return 'Medium-High';
    return 'Hard';
  };

  // AI Generation handlers
  const handleGenerateQuestions = async () => {
    // Different validation for DOK-wise vs regular AI generation
    if (mode === 'dok-wise') {
      // DOK-wise validation: need grade, DOK levels, base question, and question types
      if (!aiFormData.gradeId || aiFormData.dokLevels.length === 0 || !aiFormData.contextTopic.trim() || aiFormData.questionTypes.length === 0) {
        setError('Please fill in all required fields: Grade, Question Types, DOK Levels, and Base Question');
        return;
      }
      // For English, Lexile Min/Max required
      const subjectDok = subjects.find(s => s.id === (aiFormData.subjectId || selectedSubject.id));
      const isEnglishDok = (subjectDok?.name || '').toLowerCase().includes('english');
      if (isEnglishDok) {
        const min = aiFormData.lexileMin ? parseInt(aiFormData.lexileMin, 10) : NaN;
        const max = aiFormData.lexileMax ? parseInt(aiFormData.lexileMax, 10) : NaN;
        if (isNaN(min) || isNaN(max) || min < 0 || max > 2000 || min > max) {
          setError('For English, please set both Lexile Min and Lexile Max (0–2000, Min ≤ Max). Use K12 Lexile scale.');
          return;
        }
      }
    } else {
      // Regular AI generation validation
      if (!aiFormData.gradeId || aiFormData.questionTypes.length === 0 || aiFormData.dokLevels.length === 0) {
        setError('Please fill in all required fields: Grade, Question Types, and DOK Levels');
        return;
      }

      if (aiFormData.totalQuestions < 1) {
        setError('Total questions must be at least 1');
        return;
      }

      const totalFromTypes = aiFormData.questionTypes.reduce((sum, qt) => sum + qt.count, 0);
      if (totalFromTypes !== aiFormData.totalQuestions) {
        setError(`Total questions (${aiFormData.totalQuestions}) must match sum of question type counts (${totalFromTypes})`);
        return;
      }

      // For English subject, Lexile Min/Max are required (K12 scale 0–2000)
      const subjectForAi = subjects.find(s => s.id === (aiFormData.subjectId || selectedSubject.id));
      const subjectName = subjectForAi?.name || '';
      const isEnglish = subjectName.toLowerCase().includes('english');
      if (isEnglish) {
        const min = aiFormData.lexileMin ? parseInt(aiFormData.lexileMin, 10) : NaN;
        const max = aiFormData.lexileMax ? parseInt(aiFormData.lexileMax, 10) : NaN;
        if (isNaN(min) || isNaN(max) || min < 0 || max > 2000 || min > max) {
          setError('For English, please set both Lexile Min and Lexile Max (0–2000, Min ≤ Max). Use K12 Lexile scale.');
          return;
        }
      }
    }

    if (!aiFormData.subjectId || !aiFormData.gradeId) {
      setError('Please select both Subject and Grade');
      return;
    }

    setAiGenerating(true);
    setError('');

    try {
      // For DOK-wise generation, create question types based on DOK levels and selected types
      let questionTypes = aiFormData.questionTypes;
      let totalQuestions = aiFormData.totalQuestions;
      
      if (mode === 'dok-wise') {
        // Generate questions: one per DOK level × number of selected question types
        const numTypes = aiFormData.questionTypes.length;
        const numDokLevels = aiFormData.dokLevels.length;
        totalQuestions = numTypes * numDokLevels;
        
        // Distribute questions evenly across selected types
        const countPerType = numDokLevels;
        questionTypes = aiFormData.questionTypes.map(qt => ({
          type: qt.type,
          count: countPerType
        }));
      }

      const subjectForAi = subjects.find(s => s.id === (aiFormData.subjectId || selectedSubject.id));
      const subjectNameForApi = subjectForAi?.name || '';
      const isEnglishForApi = subjectNameForApi.toLowerCase().includes('english');
      const result = await adminAPI.generateQuestions({
        subjectId: aiFormData.subjectId,
        gradeId: aiFormData.gradeId,
        questionTypes: questionTypes.map(qt => ({ type: qt.type, count: qt.count })),
        dokLevels: aiFormData.dokLevels,
        standard: aiFormData.standard || undefined,
        contextTopic: aiFormData.contextTopic || undefined,
        totalQuestions: totalQuestions,
        difficultyRange: `${aiFormData.difficultyMin}-${aiFormData.difficultyMax}`,
        imagesAllowed: aiFormData.imagesAllowed,
        constraints: aiFormData.constraints || undefined,
        lexileMin: isEnglishForApi && aiFormData.lexileMin ? parseInt(aiFormData.lexileMin, 10) : undefined,
        lexileMax: isEnglishForApi && aiFormData.lexileMax ? parseInt(aiFormData.lexileMax, 10) : undefined,
        competencyIds: aiFormData.selectedCompetencies?.length > 0 ? aiFormData.selectedCompetencies.map(c => c.id) : undefined
      });

      // Save generated questions immediately as Draft
      const savedQuestions: any[] = [];
      let saveErrors: string[] = [];
      
      for (const question of result.questions || []) {
        try {
          const questionData = convertQuestionToQuestionData(question);
          questionData.status = 'Draft'; // Save as Draft
          const created = await adminAPI.createQuestion(questionData);
          
          // Verify the question was created with Draft status
          if (!created.question || !created.question.id) {
            throw new Error('Question was not saved properly');
          }
          
          savedQuestions.push({
            ...question,
            id: created.question.id, // Store the database ID
            status: 'Draft',
            // Include all fields from created question
            ...created.question
          });
        } catch (err: any) {
          console.error('Failed to save generated question as Draft:', err);
          const errorMsg = err.response?.data?.error || err.message || 'Unknown error';
          saveErrors.push(`Question "${question.questionText?.substring(0, 50)}...": ${errorMsg}`);
          if (err.response?.status === 409 && err.response?.data?.code === 'QUESTION_DUPLICATE') {
            savedQuestions.push({
              ...question,
              duplicateFailed: true,
              existingId: err.response?.data?.existingId
            });
          }
        }
      }

      if (saveErrors.length > 0) {
        setError(`Failed to save ${saveErrors.length} question(s) as Draft:\n${saveErrors.join('\n')}`);
      }
      
      if (savedQuestions.length === 0) {
        setError('Failed to save any questions as Draft. Please try again.');
        setAiGenerating(false);
        return;
      }
      
      if (savedQuestions.length < (result.questions || []).length) {
        setError(`Warning: Only ${savedQuestions.length} of ${(result.questions || []).length} questions were saved as Draft.`);
      }

      setGeneratedQuestions(savedQuestions);
      
      // Show success message
      if (savedQuestions.length === (result.questions || []).length) {
        // All saved successfully - clear any previous errors and show success
        setError('');
     }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to generate questions');
    } finally {
      setAiGenerating(false);
    }
  };

  // Helper function to convert AI-generated question to questionData format
  const convertQuestionToQuestionData = (question: any) => {
    const questionData: any = {
      subjectId: aiFormData.subjectId,
      gradeId: aiFormData.gradeId,
      questionText: question.questionText,
      questionType: question.questionType,
      difficultyLevel: question.difficultyLevel || 200,
      dokLevel: question.dokLevel,
      standard: question.standard || null,
      standardFocus: question.standardFocus || null,
      contentFocus: question.contentFocus || null,
      feedbackCorrect: question.feedbackCorrect || null,
      feedbackIncorrect: question.feedbackIncorrect || null,
      expectedTimeSec: question.expectedTimeSec || 30,
      maxTimeSec: question.maxTimeSec,
      timeSource: question.timeSource || 'AI',
      lexile: question.lexile != null && !isNaN(Number(question.lexile)) ? Number(question.lexile) : undefined,
      competencies: (() => {
        const selectedIds = aiFormData.selectedCompetencies?.length > 0
          ? new Set(aiFormData.selectedCompetencies.map(c => c.id))
          : null;
        let ids = Array.isArray(question.competencyIds) ? question.competencyIds : [];
        if (selectedIds && ids.length > 0) ids = ids.filter((id: number) => selectedIds.has(Number(id)));
        ids = ids.slice(0, 3).map((id: number) => Number(id));
        if (ids.length > 0) return ids.map((id: number) => ({ id }));
        if (aiFormData.selectedCompetencies?.length > 0)
          return aiFormData.selectedCompetencies.slice(0, 3).map(c => ({ id: c.id }));
        return [];
      })()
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

  const handleApproveQuestion = async (question: any, index: number) => {
    try {
      setLoading(true);
      
      // Get the latest question data from state (in case it was edited)
      const latestQuestion = generatedQuestions[index] || question;
      
      if (!latestQuestion.id) {
        // If question wasn't saved yet, save it first
        const questionData = convertQuestionToQuestionData(latestQuestion);
        questionData.status = 'Operational';
        await adminAPI.createQuestion(questionData);
      } else {
        // Update status to Operational with the latest data
        const questionData = convertQuestionToQuestionData(latestQuestion);
        await adminAPI.updateQuestion(latestQuestion.id, {
          ...questionData,
          status: 'Operational'
        });
      }
      
      // Check if this was the last question before removing
      const wasLastQuestion = generatedQuestions.length === 1;
      
      // Remove approved question from generated list (but don't close modal)
      setGeneratedQuestions(prev => prev.filter((_, i) => i !== index));
      
      // Only call onQuestionCreated if this was the last question
      if (wasLastQuestion) {
        onQuestionCreated();
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to approve question');
    } finally {
      setLoading(false);
    }
  };

  // Approve all generated questions
  const handleApproveAllQuestions = async () => {
    if (generatedQuestions.length === 0) {
      alert('No questions to approve');
      return;
    }

    if (!confirm(`Approve all ${generatedQuestions.length} generated question(s)?`)) {
      return;
    }

    try {
      setLoading(true);
      let successCount = 0;
      let failCount = 0;

      // Process all questions
      for (let i = 0; i < generatedQuestions.length; i++) {
        try {
          const question = generatedQuestions[i];
          if (!question.id) {
            // If question wasn't saved yet, save it first
            const questionData = convertQuestionToQuestionData(question);
            questionData.status = 'Operational';
            await adminAPI.createQuestion(questionData);
          } else {
            // Update status to Operational
            const questionData = convertQuestionToQuestionData(question);
            await adminAPI.updateQuestion(question.id, {
              ...questionData,
              status: 'Operational'
            });
          }
          successCount++;
        } catch (err: any) {
          console.error(`Failed to approve question ${i + 1}:`, err);
          failCount++;
        }
      }

      // Clear generated questions
      setGeneratedQuestions([]);
      
      // Call onQuestionCreated to refresh the list
      onQuestionCreated();
      
      if (failCount > 0) {
        alert(`Approved ${successCount} question(s). ${failCount} failed.`);
      } else {
        alert(`Successfully approved ${successCount} question(s).`);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to approve some questions');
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
        
        // Fetch the updated question from the database to ensure we have the latest data
        const response = await adminAPI.getQuestions(
          editedQuestion.subjectId || aiFormData.subjectId,
          1,
          1,
          editedQuestion.gradeId || aiFormData.gradeId,
          'Draft'
        );
        
        // Find the updated question in the response
        const updatedQuestion = response.questions.find((q: any) => q.id === editedQuestion.id);
        
        if (updatedQuestion) {
          // Update in local state with the fresh data from database
          const updatedQuestions = [...generatedQuestions];
          updatedQuestions[editingGeneratedQuestion.index] = updatedQuestion;
          setGeneratedQuestions(updatedQuestions);
        } else {
          // Fallback: update with edited data if fetch fails
          const updatedQuestions = [...generatedQuestions];
          updatedQuestions[editingGeneratedQuestion.index] = editedQuestion;
          setGeneratedQuestions(updatedQuestions);
        }
      } else {
        // If no ID, just update local state (question not saved yet)
        const updatedQuestions = [...generatedQuestions];
        updatedQuestions[editingGeneratedQuestion.index] = editedQuestion;
        setGeneratedQuestions(updatedQuestions);
      }
      
      setEditingGeneratedQuestion(null);
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to save edited question');
    } finally {
      setLoading(false);
    }
  };

  const handleRejectQuestion = async (question: any, index: number) => {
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
      
      // Remove from generated list (hidden from frontend)
      setGeneratedQuestions(prev => prev.filter((_, i) => i !== index));
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to reject question');
    } finally {
      setLoading(false);
    }
  };

  const handleCheckAlignmentGenerated = async (question: any) => {
    if (!question?.id) return;
    setAlignmentCheckingGeneratedId(question.id);
    setAlignmentResultGeneratedModal(null);
    try {
      const res = await adminAPI.checkQuestionAlignmentBatch([question.id]);
      const results = (res as { results?: typeof alignmentResultGeneratedModal[] })?.results ?? [];
      const first = results[0] ?? null;
      setAlignmentResultGeneratedModal(first);
    } catch (err: any) {
      setAlignmentResultGeneratedModal({
        questionId: question.id,
        alignmentStatus: 'error',
        alignmentReason: err.response?.data?.error || err.message || 'Alignment check failed.',
        suggestedDifficulty: null,
        suggestedDok: null,
        suggestedLexile: null,
        suggestedGrade: null
      });
    } finally {
      setAlignmentCheckingGeneratedId(null);
    }
  };

  const handleRefactorDuplicateGenerated = async (idx: number) => {
    const question = generatedQuestions[idx];
    if (!question || !question.duplicateFailed) return;
    setRefactorDuplicateLoadingIdx(idx);
    setError('');
    try {
      const payload = {
        questionText: question.questionText,
        questionType: question.questionType || 'MCQ',
        options: Array.isArray(question.options) && question.options.length > 0 ? question.options : undefined,
        correctAnswer: question.correctAnswer != null ? (typeof question.correctAnswer === 'string' ? question.correctAnswer : JSON.stringify(question.correctAnswer)) : undefined,
        gradeId: question.gradeId,
        subjectId: question.subjectId
      };
      const result = await adminAPI.refactorDuplicateQuestion(payload);
      setGeneratedQuestions(prev => prev.map((q, i) =>
        i === idx
          ? {
              ...q,
              questionText: result.remediatedQuestionText,
              options: result.remediatedOptions ?? q.options,
              correctAnswer: result.remediatedCorrectAnswer ?? q.correctAnswer,
              duplicateFailed: false
            }
          : q
      ));
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to refactor duplicate');
    } finally {
      setRefactorDuplicateLoadingIdx(null);
    }
  };

  const questionTypeOptions: QuestionType[] = ['MCQ', 'MultipleSelect', 'TrueFalse', 'FillInBlank', 'Matching', 'ShortAnswer', 'Essay'];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-lg font-semibold text-gray-900">
          {editingQuestion ? 'Edit Question' : 'Add New Question'}
        </h3>
        <div className="flex items-center space-x-2">
          {/* {editingQuestion && (
            <button
              type="button"
              onClick={() => setShowDiagnosticModal(true)}
              className="px-3 py-1.5 bg-yellow-500 text-white text-sm rounded-lg hover:bg-yellow-600 transition-colors flex items-center space-x-1"
            >
              <AlertCircle className="h-4 w-4" />
              <span>Diagnostic</span>
            </button>
          )} */}
          <button
            onClick={onCancel}
            className="text-gray-500 hover:text-gray-700 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Diagnostic Modal - NEW IMPROVED VERSION */}
      {showDiagnosticModal && editingQuestion && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-5xl w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <AlertCircle className="h-6 w-6 text-white" />
                <h2 className="text-xl font-bold text-white">Optional Fields Diagnostic & Fixer</h2>
              </div>
              <button
                onClick={() => setShowDiagnosticModal(false)}
                className="text-white hover:text-gray-200 transition-colors"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Quick Status */}
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border-2 border-blue-200 rounded-lg p-4">
                <h3 className="font-bold text-blue-900 mb-2 text-lg">📊 Current Status</h3>
                <div className="grid grid-cols-2 gap-4">
                  {[
                    { name: 'Standard Focus', key: 'standardFocus', value: editingQuestion.standardFocus },
                    { name: 'Content Focus', key: 'contentFocus', value: editingQuestion.contentFocus },
                    { name: 'Feedback Correct', key: 'feedbackCorrect', value: editingQuestion.feedbackCorrect },
                    { name: 'Feedback Incorrect', key: 'feedbackIncorrect', value: editingQuestion.feedbackIncorrect }
                  ].map((field) => {
                    const hasValue = field.value !== null && field.value !== undefined && field.value !== '';
                    return (
                      <div key={field.key} className={`p-3 rounded-lg border-2 ${hasValue ? 'bg-green-50 border-green-300' : 'bg-red-50 border-red-300'}`}>
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-gray-900">{field.name}</span>
                          {hasValue ? (
                            <CheckCircle className="h-5 w-5 text-green-600" />
                          ) : (
                            <XCircle className="h-5 w-5 text-red-600" />
                          )}
                        </div>
                        <div className="text-xs mt-1 text-gray-600">
                          {hasValue ? 'Has data in database' : 'Empty in database'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Test & Fix Section */}
              <div className="bg-yellow-50 border-2 border-yellow-300 rounded-lg p-5">
                <h3 className="font-bold text-yellow-900 mb-3 text-lg flex items-center">
                  <Sparkles className="h-5 w-5 mr-2" />
                  Quick Fix: Add Test Data to Database
                </h3>
                <p className="text-sm text-yellow-800 mb-4">
                  Click the button below to directly add test data to the database for question {editingQuestion.id}. This will help verify if the fields are working.
                </p>
                <button
                  onClick={async () => {
                    try {
                      const response = await fetch(`/api/admin/questions/${editingQuestion.id}`, {
                        method: 'PUT',
                        headers: {
                          'Content-Type': 'application/json',
                          'Authorization': `Bearer ${localStorage.getItem('token')}`
                        },
                        body: JSON.stringify({
                          ...editingQuestion,
                          standardFocus: 'TEST: evidence and inference',
                          contentFocus: 'TEST: Students should demonstrate understanding of textual evidence',
                          feedbackCorrect: 'TEST: Excellent work! You got it right.',
                          feedbackIncorrect: 'TEST: Not quite. Review the material again.'
                        })
                      });
                      
                      if (response.ok) {
                        alert('✅ Test data added successfully! Close this modal and refresh the page (Ctrl+F5), then edit this question again to see the data.');
                      } else {
                        const error = await response.json();
                        alert(`❌ Failed to add test data: ${error.error || 'Unknown error'}`);
                      }
                    } catch (err: any) {
                      alert(`❌ Error: ${err.message}`);
                    }
                  }}
                  className="w-full px-4 py-3 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 transition-colors font-semibold flex items-center justify-center space-x-2"
                >
                  <Sparkles className="h-5 w-5" />
                  <span>Add Test Data to Database Now</span>
                </button>
                <p className="text-xs text-yellow-700 mt-2">
                  This will add "TEST:" prefix to all optional fields so you can easily identify them.
                </p>
              </div>

              {/* Manual Test Section */}
              <div className="bg-blue-50 border-2 border-blue-300 rounded-lg p-5">
                <h3 className="font-bold text-blue-900 mb-3 text-lg">🧪 Manual Test</h3>
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-blue-900 mb-1">Test Standard Focus:</label>
                    <input
                      type="text"
                      placeholder="Type something here to test..."
                      className="w-full px-3 py-2 border border-blue-300 rounded-lg"
                      onChange={(e) => {
                        console.log('✅ Input is working! You typed:', e.target.value);
                        setFormData({ ...formData, standardFocus: e.target.value });
                      }}
                    />
                    <p className="text-xs text-blue-700 mt-1">Type here and check browser console (F12) to see if input is working</p>
                  </div>
                  
                  <button
                    onClick={() => {
                      console.log('=== CURRENT FORM DATA ===');
                      console.log('standardFocus:', formData.standardFocus);
                      console.log('contentFocus:', formData.contentFocus);
                      console.log('feedbackCorrect:', formData.feedbackCorrect);
                      console.log('feedbackIncorrect:', formData.feedbackIncorrect);
                      console.log('========================');
                      alert('Form data logged to console. Press F12 to view.');
                    }}
                    className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    Check Current Form Values (Console)
                  </button>
                </div>
              </div>

              {/* Instructions */}
              <div className="bg-green-50 border-2 border-green-300 rounded-lg p-5">
                <h3 className="font-bold text-green-900 mb-3 text-lg">📋 Step-by-Step Fix</h3>
                <ol className="list-decimal list-inside space-y-2 text-sm text-green-800">
                  <li className="font-medium">Click "Add Test Data to Database Now" button above</li>
                  <li className="font-medium">Close this modal</li>
                  <li className="font-medium">Refresh the page (Ctrl+F5 or Cmd+R)</li>
                  <li className="font-medium">Click Edit on this question again</li>
                  <li className="font-medium">Scroll down to see the optional fields - they should now have "TEST:" data</li>
                  <li className="font-medium">If you see the data, the fields are working! You can now edit them normally.</li>
                </ol>
              </div>

              {/* Debug Info */}
              <details className="border-2 border-gray-300 rounded-lg">
                <summary className="cursor-pointer p-4 font-semibold text-gray-900 hover:bg-gray-50 flex items-center justify-between">
                  <span>🔧 Advanced Debug Info</span>
                  <span className="text-xs text-gray-500">Click to expand</span>
                </summary>
                <div className="p-4 border-t border-gray-200 bg-gray-50 space-y-3">
                  <div className="text-sm">
                    <strong>Question ID:</strong> {editingQuestion.id}<br/>
                    <strong>Question Type:</strong> {editingQuestion.questionType}<br/>
                    <strong>Created:</strong> {editingQuestion.createdAt}
                  </div>
                  
                  <div className="space-y-2">
                    <strong className="text-sm">Database Values:</strong>
                    <div className="bg-white p-3 rounded border text-xs font-mono">
                      standardFocus: {editingQuestion.standardFocus || 'null'}<br/>
                      contentFocus: {editingQuestion.contentFocus || 'null'}<br/>
                      feedbackCorrect: {editingQuestion.feedbackCorrect || 'null'}<br/>
                      feedbackIncorrect: {editingQuestion.feedbackIncorrect || 'null'}
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    <strong className="text-sm">Form State Values:</strong>
                    <div className="bg-white p-3 rounded border text-xs font-mono">
                      standardFocus: {formData.standardFocus || 'empty'}<br/>
                      contentFocus: {formData.contentFocus || 'empty'}<br/>
                      feedbackCorrect: {formData.feedbackCorrect || 'empty'}<br/>
                      feedbackIncorrect: {formData.feedbackIncorrect || 'empty'}
                    </div>
                  </div>
                </div>
              </details>
            </div>

            <div className="sticky bottom-0 bg-gray-100 border-t-2 border-gray-300 px-6 py-4 flex justify-end">
              <button
                onClick={() => setShowDiagnosticModal(false)}
                className="px-6 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mode Tabs */}
      {!editingQuestion && (
        <div className="mb-6 border-b border-gray-200">
          <div className="flex space-x-4">
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors ${
                mode === 'manual'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              Manual Creation
            </button>
            <button
              type="button"
              onClick={() => setMode('ai')}
              className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors flex items-center space-x-2 ${
                mode === 'ai'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <Sparkles className="h-4 w-4" />
              <span>AI Generation</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('dok-wise')}
              className={`px-4 py-2 font-medium text-sm border-b-2 transition-colors flex items-center space-x-2 ${
                mode === 'dok-wise'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <Sparkles className="h-4 w-4" />
              <span>DOK-wise Generation</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center space-x-2 text-red-700">
          <AlertCircle className="h-5 w-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {duplicateExistingId != null && mode === 'manual' && !editingQuestion && (
        <div className="mb-4 p-4 bg-amber-50 border border-amber-200 rounded-lg">
          <p className="text-amber-800 font-medium mb-2">This question already exists (same type, text, grade, and options).</p>
          <p className="text-sm text-amber-700 mb-3">Refactor the question to make it unique, or edit the form and try again.</p>
          {!refactorResultForDuplicate ? (
            <button
              type="button"
              disabled={refactorLoadingForDuplicate}
              onClick={handleRefactorDuplicateForCreate}
              className="px-3 py-1.5 text-sm font-medium rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 disabled:opacity-50 flex items-center gap-1.5"
            >
              {refactorLoadingForDuplicate ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {refactorLoadingForDuplicate ? 'Generating…' : 'Refactor question (AI)'}
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-sm font-medium text-amber-800">Refactored question (apply to form and save again):</p>
              <div className="p-3 bg-white rounded border border-amber-200 prose prose-sm max-w-none text-gray-800" dangerouslySetInnerHTML={{ __html: refactorResultForDuplicate.remediatedQuestionText }} />
              {refactorResultForDuplicate.remediatedOptions && refactorResultForDuplicate.remediatedOptions.length > 0 && (
                <ul className="list-disc list-inside text-sm text-gray-700">
                  {refactorResultForDuplicate.remediatedOptions.map((opt, i) => (
                    <li key={i}>{opt}</li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                onClick={handleApplyRefactorForDuplicate}
                className="px-3 py-1.5 text-sm font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700"
              >
                Apply refactor
              </button>
            </div>
          )}
        </div>
      )}

      {/* AI Generation Mode */}
      {mode === 'ai' && !editingQuestion && (
        <div className="space-y-6">
          {/* AI Generation Form */}
          <div className="bg-gradient-to-br from-purple-50 to-indigo-50 border border-purple-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center space-x-2 text-purple-700">
              <Sparkles className="h-5 w-5" />
              <h4 className="text-lg font-semibold">AI Question Generator</h4>
            </div>
            <p className="text-sm text-gray-600">
              Generate multiple questions simultaneously based on your specifications. Questions will be created as drafts for your review.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Subject */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Subject *</label>
                <select
                  value={aiFormData.subjectId || selectedSubject.id}
                  onChange={(e) => setAiFormData({ ...aiFormData, subjectId: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Grade */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Grade *</label>
                <select
                  value={aiFormData.gradeId || ''}
                  onChange={(e) => setAiFormData({ ...aiFormData, gradeId: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Select a grade</option>
                  {grades.map((grade) => (
                    <option key={grade.id} value={grade.id}>
                      {grade.display_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Total Questions */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Total Questions *</label>
              <input
                type="number"
                min={1}
                max={50}
                value={aiFormData.totalQuestions}
                onChange={(e) => setAiFormData({ ...aiFormData, totalQuestions: Number(e.target.value) })}
                className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Question Types Distribution */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Question Types Distribution *</label>
              <p className="text-xs text-gray-500 mb-3">Select question types and their counts (must sum to total questions)</p>
              <div className="space-y-2">
                {aiFormData.questionTypes.map((qt, idx) => (
                  <div key={idx} className="flex items-center space-x-2">
                    <select
                      value={qt.type}
                      onChange={(e) => {
                        const newTypes = [...aiFormData.questionTypes];
                        newTypes[idx].type = e.target.value as QuestionType;
                        setAiFormData({ ...aiFormData, questionTypes: newTypes });
                      }}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg"
                    >
                      {questionTypeOptions.map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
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
                      className="w-20 px-3 py-2 border border-gray-300 rounded-lg"
                      placeholder="Count"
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
                  className="flex items-center space-x-2 text-blue-600 hover:text-blue-800 text-sm"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Question Type</span>
                </button>
              </div>
              <p className="text-xs text-gray-500 mt-2">
                Total: {aiFormData.questionTypes.reduce((sum, qt) => sum + qt.count, 0)} / {aiFormData.totalQuestions}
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
                      className="rounded border-gray-300 text-blue-600"
                    />
                    <span className="text-sm">DOK {level}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Standard Framework - select competencies via modal */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Standard Framework (Optional)</label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCompetencyModalContext('ai');
                    setShowCompetencySelectorModal(true);
                  }}
                  className="inline-flex items-center px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:ring-2 focus:ring-blue-500"
                >
                  <Target className="h-4 w-4 mr-2" />
                  {aiFormData.selectedCompetencies.length > 0
                    ? `Change (${aiFormData.selectedCompetencies.length} selected)`
                    : 'Select competencies'}
                </button>
                {aiFormData.selectedCompetencies.length > 0 && (
                  <span className="text-sm text-gray-600">
                    {aiFormData.selectedCompetencies.map(c => c.code).join(', ')}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-gray-500">
                Link generated questions to competencies (e.g. CCSS, NGSS). Saved to the question–competency table.
              </p>
            </div>

            {/* Context/Topic */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Context/Topic *</label>
              <textarea
                value={aiFormData.contextTopic}
                onChange={(e) => setAiFormData({ ...aiFormData, contextTopic: e.target.value })}
                placeholder="e.g., fractions in real-world contexts, ecosystems and energy flow"
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Optional Fields */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Difficulty Range (100 – 350)</label>
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs text-gray-500 mb-1">
                      <span>Min</span>
                      <span className="font-medium text-gray-700">{aiFormData.difficultyMin}</span>
                    </div>
                    <input
                      type="range"
                      min={100}
                      max={350}
                      value={aiFormData.difficultyMin}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setAiFormData(prev => ({
                          ...prev,
                          difficultyMin: Math.min(v, prev.difficultyMax)
                        }));
                      }}
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-gray-500 mb-1">
                      <span>Max</span>
                      <span className="font-medium text-gray-700">{aiFormData.difficultyMax}</span>
                    </div>
                    <input
                      type="range"
                      min={100}
                      max={350}
                      value={aiFormData.difficultyMax}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setAiFormData(prev => ({
                          ...prev,
                          difficultyMax: Math.max(v, prev.difficultyMin)
                        }));
                      }}
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-amber-500"
                    />
                  </div>
                </div>
                <p className="mt-2 text-xs text-gray-500">Set min and max growth metric (difficulty) for generated questions.</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Constraints (Optional)</label>
                <input
                  type="text"
                  value={aiFormData.constraints}
                  onChange={(e) => setAiFormData({ ...aiFormData, constraints: e.target.value })}
                  placeholder="e.g., religion, politics, violence (comma-separated)"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
                <p className="mt-1 text-xs text-gray-500">
                  Enter words or topics to completely avoid (comma-separated). AI will strictly exclude any questions containing these words or related concepts.
                </p>
              </div>
            </div>

            {/* Lexile range (required for English) - K12 scale 0–1700L typical */}
            {subjects.find(s => s.id === (aiFormData.subjectId || selectedSubject.id))?.name?.toLowerCase().includes('english') && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-gray-200 pt-4 mt-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Lexile Min (required for English) *</label>
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    value={aiFormData.lexileMin}
                    onChange={(e) => setAiFormData({ ...aiFormData, lexileMin: e.target.value })}
                    placeholder="e.g., 400"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="mt-1 text-xs text-gray-500">K12 At Benchmark for selected grade; edit if needed. Each question gets one Lexile value in this range.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Lexile Max (required for English) *</label>
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    value={aiFormData.lexileMax}
                    onChange={(e) => setAiFormData({ ...aiFormData, lexileMax: e.target.value })}
                    placeholder="e.g., 600"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerateQuestions}
              disabled={aiGenerating}
              className="w-full px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 flex items-center justify-center space-x-2"
            >
              {aiGenerating ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Generating Questions...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" />
                  <span>Generate Questions</span>
                </>
              )}
            </button>
          </div>

          {/* Generated Questions Review */}
          {generatedQuestions.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-lg font-semibold text-gray-900">
                    Generated Questions (Draft) ({generatedQuestions.length})
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    ✓ All questions saved as Draft in database. After refresh, manage them in Questions List with Draft filter.
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  {generatedQuestions.length > 0 && (
                    <button
                      type="button"
                      onClick={handleApproveAllQuestions}
                      disabled={loading}
                      className="flex items-center space-x-1 px-3 py-1.5 bg-green-600 text-white text-xs font-medium rounded hover:bg-green-700 transition-colors disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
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
                <div key={question.id || idx} className="border border-gray-200 rounded-lg p-4 bg-white">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center space-x-2 flex-wrap gap-2">
                      {question.id && (
                        <span className="px-2 py-1 bg-yellow-100 text-yellow-800 text-xs font-medium rounded" title="Saved in database">
                          Saved as Draft
                        </span>
                      )}
                      {!question.id && !question.duplicateFailed && (
                        <span className="px-2 py-1 bg-yellow-100 text-yellow-800 text-xs font-medium rounded" title="Not saved yet">
                          ⚠ Not Saved
                        </span>
                      )}
                      {question.duplicateFailed && (
                        <span className="px-2 py-1 bg-amber-100 text-amber-800 text-xs font-medium rounded" title="Duplicate - not saved">
                          Duplicate – not saved
                        </span>
                      )}
                      <span className="px-2 py-1 bg-blue-100 text-blue-800 text-xs font-medium rounded">
                        {question.questionType}
                      </span>
                      <span className="px-2 py-1 bg-gray-100 text-gray-800 text-xs font-medium rounded">
                        DOK {question.dokLevel}
                      </span>
                      <span className="px-2 py-1 bg-purple-100 text-purple-800 text-xs font-medium rounded">
                        {question.expectedTimeSec}s
                      </span>
                      <span className="px-2 py-1 bg-purple-100 text-purple-800 text-xs font-medium rounded border border-purple-300">
                        AI
                      </span>
                    </div>
                    <div className="flex space-x-2">
                      {question.duplicateFailed && (
                        <button
                          type="button"
                          onClick={() => handleRefactorDuplicateGenerated(idx)}
                          disabled={refactorDuplicateLoadingIdx !== null}
                          className="p-2 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors disabled:opacity-50 flex items-center gap-1"
                          title="Refactor question (AI)"
                        >
                          {refactorDuplicateLoadingIdx === idx ? <Loader2 className="h-5 w-5 animate-spin" /> : <RefreshCw className="h-5 w-5" />}
                          <span className="text-xs">Refactor (AI)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingGeneratedQuestion({ question, index: idx })}
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Edit question"
                      >
                        <Edit className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApproveQuestion(question, idx)}
                        disabled={loading}
                        className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-50"
                        title="Approve and Save"
                      >
                        <CheckCircle className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectQuestion(question, idx)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Reject"
                      >
                        <XCircle className="h-5 w-5" />
                      </button>
                      {question.id && (
                        <button
                          type="button"
                          onClick={() => handleCheckAlignmentGenerated(question)}
                          disabled={alignmentCheckingGeneratedId === question.id}
                          className="p-2 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors disabled:opacity-50"
                          title="Check alignment"
                        >
                          {alignmentCheckingGeneratedId === question.id ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : (
                            <Target className="h-5 w-5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="prose prose-sm max-w-none mb-3" dangerouslySetInnerHTML={{ __html: question.questionText }} />
                  {question.description && (
                    <p className="text-sm text-gray-600 mb-2">Instructions: {question.description}</p>
                  )}
                  {question.options && question.options.length > 0 && (
                    <div className="mt-2">
                      <p className="text-xs font-medium text-gray-700 mb-1">Options:</p>
                      <ul className="space-y-1">
                        {question.options.map((opt: string, optIdx: number) => {
                          // Determine if this option is correct
                          let isCorrect = false;
                          
                          if (question.questionType === 'MCQ') {
                            // For MCQ, check correctAnswer or correctOptionIndex
                            isCorrect = question.correctAnswer === optIdx || question.correctOptionIndex === optIdx;
                          } else if (question.questionType === 'TrueFalse') {
                            // For TrueFalse, check if correctAnswer matches 'true'/'false' or index
                            if (question.correctAnswer === 'true' || question.correctAnswer === true) {
                              isCorrect = optIdx === 0;
                            } else if (question.correctAnswer === 'false' || question.correctAnswer === false) {
                              isCorrect = optIdx === 1;
                            } else {
                              // Fallback to correctOptionIndex
                              isCorrect = question.correctOptionIndex === optIdx;
                            }
                          } else if (question.questionType === 'MultipleSelect') {
                            // For MultipleSelect, check correctAnswerIndices array or parse correctAnswer JSON
                            if (Array.isArray(question.correctAnswerIndices)) {
                              isCorrect = question.correctAnswerIndices.includes(optIdx);
                            } else if (question.correctAnswer) {
                              try {
                                const indices = typeof question.correctAnswer === 'string' 
                                  ? JSON.parse(question.correctAnswer) 
                                  : question.correctAnswer;
                                isCorrect = Array.isArray(indices) && indices.includes(optIdx);
                              } catch (e) {
                                // Fallback to correctOptionIndex
                                isCorrect = question.correctOptionIndex === optIdx;
                              }
                            } else {
                              isCorrect = question.correctOptionIndex === optIdx;
                            }
                          }
                          
                          return (
                            <li 
                              key={optIdx} 
                              className={`px-3 py-2 rounded-md ${
                                isCorrect 
                                  ? 'bg-green-100 text-green-800 font-semibold border border-green-300' 
                                  : 'bg-gray-50 text-gray-700'
                              }`}
                            >
                              <span className="flex items-center">
                                {isCorrect && <CheckCircle className="h-4 w-4 mr-2 text-green-600" />}
                                {opt}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  {question.standard && (
                    <p className="text-xs text-gray-500 mt-2">Standard: {question.standard}</p>
                  )}
                  {question.standardFocus && (
                    <p className="text-xs text-gray-500">Focus: {question.standardFocus}</p>
                  )}
                  {(question.feedbackCorrect || question.feedbackIncorrect) && (
                    <div className="mt-2 space-y-1">
                      {question.feedbackCorrect && (
                        <div className="bg-green-50 border border-green-200 rounded p-2 text-xs">
                          <p className="font-medium text-green-800 mb-1">✓ Correct Feedback:</p>
                          <p className="text-green-700">{question.feedbackCorrect}</p>
                        </div>
                      )}
                      {question.feedbackIncorrect && (
                        <div className="bg-red-50 border border-red-200 rounded p-2 text-xs">
                          <p className="font-medium text-red-800 mb-1">✗ Incorrect Feedback:</p>
                          <p className="text-red-700">{question.feedbackIncorrect}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DOK-wise Generation Mode */}
      {mode === 'dok-wise' && !editingQuestion && (
        <div className="space-y-6">
          {/* DOK-wise Generation Form */}
          <div className="bg-gradient-to-br from-indigo-50 to-blue-50 border border-indigo-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center space-x-2 text-indigo-700">
              <Sparkles className="h-5 w-5" />
              <h4 className="text-lg font-semibold">DOK-wise Question Generator</h4>
            </div>
            <p className="text-sm text-gray-600">
              Enter a base question and AI will generate variations adapted to each selected DOK level. Perfect for creating the same question at different cognitive complexity levels.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Subject */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Subject *</label>
                <select
                  value={aiFormData.subjectId || selectedSubject.id}
                  onChange={(e) => setAiFormData({ ...aiFormData, subjectId: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Grade */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Grade *</label>
                <select
                  value={aiFormData.gradeId || ''}
                  onChange={(e) => setAiFormData({ ...aiFormData, gradeId: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Select a grade</option>
                  {grades.map((grade) => (
                    <option key={grade.id} value={grade.id}>
                      {grade.display_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Question Search - Search from existing questions */}
            <div className="relative" ref={searchDropdownRef}>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Search Existing Questions (Optional)
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={questionSearchTerm}
                  onChange={(e) => setQuestionSearchTerm(e.target.value)}
                  onFocus={() => {
                    if (searchResults.length > 0) {
                      setShowSearchResults(true);
                    }
                  }}
                  placeholder="Search for questions in your question pool..."
                  className="w-full px-3 py-2 pl-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
                />
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                {searchingQuestions && (
                  <Loader2 className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-indigo-600 animate-spin" />
                )}
              </div>
              <p className="mt-1 text-xs text-gray-500">
                Search and select an existing question to use as your base question
              </p>

              {/* Search Results Dropdown */}
              {showSearchResults && searchResults.length > 0 && (
                <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                  {searchResults.map((question) => (
                    <button
                      key={question.id}
                      type="button"
                      onClick={() => handleSelectSearchResult(question)}
                      className="w-full text-left px-4 py-3 hover:bg-indigo-50 border-b border-gray-100 last:border-b-0 transition-colors"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div 
                            className="text-sm text-gray-900 line-clamp-2"
                            dangerouslySetInnerHTML={{ __html: question.questionText }}
                          />
                          <div className="flex items-center space-x-2 mt-1">
                            <span className="text-xs px-2 py-0.5 bg-blue-100 text-blue-700 rounded">
                              {question.questionType}
                            </span>
                            {question.dokLevel && (
                              <span className="text-xs px-2 py-0.5 bg-gray-100 text-gray-700 rounded">
                                DOK {question.dokLevel}
                              </span>
                            )}
                            {question.gradeName && (
                              <span className="text-xs text-gray-500">
                                {question.gradeName}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {showSearchResults && searchResults.length === 0 && questionSearchTerm.length >= 3 && !searchingQuestions && (
                <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg p-4">
                  <p className="text-sm text-gray-500 text-center">No questions found matching "{questionSearchTerm}"</p>
                </div>
              )}
            </div>

            {/* Base Question Input */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-medium text-gray-700">
                  Base Question/Topic *
                </label>
                {selectedQuestionDokLevel && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedQuestionDokLevel(null);
                      setAiFormData({ ...aiFormData, contextTopic: '' });
                    }}
                    className="text-xs text-red-600 hover:text-red-800 flex items-center space-x-1"
                  >
                    <X className="h-3 w-3" />
                    <span>Clear & Reset DOK</span>
                  </button>
                )}
              </div>
              <textarea
                value={aiFormData.contextTopic}
                onChange={(e) => setAiFormData({ ...aiFormData, contextTopic: e.target.value })}
                placeholder="e.g., Explain the Pythagorean theorem&#10;e.g., What is photosynthesis?&#10;e.g., Describe the water cycle"
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
              <p className="mt-1 text-xs text-gray-500">
                Enter a question or topic. AI will generate variations adapted to each selected DOK level below.
              </p>
            </div>

            {/* Question Type Selection */}
            <div className="space-y-3">
              <label className="block text-sm font-medium text-gray-700">
                Select Question Type *
              </label>
              <p className="text-xs text-gray-500 mb-3">
                Choose which question types to generate. AI will create questions in the selected formats.
              </p>
              <div className="grid grid-cols-4 md:grid-cols-7 gap-3">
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
                  const isSelected = aiFormData.questionTypes.some(qt => qt.type === type.value);
                  return (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          // Remove this type
                          setAiFormData({
                            ...aiFormData,
                            questionTypes: aiFormData.questionTypes.filter(qt => qt.type !== type.value)
                          });
                        } else {
                          // Add this type with count 1
                          setAiFormData({
                            ...aiFormData,
                            questionTypes: [...aiFormData.questionTypes, { type: type.value as QuestionType, count: 1 }]
                          });
                        }
                      }}
                      className={`flex flex-col items-center justify-center p-4 border-2 rounded-lg transition-all cursor-pointer ${
                        isSelected
                          ? 'border-indigo-500 bg-indigo-50'
                          : 'border-gray-200 hover:border-indigo-300 hover:bg-gray-50'
                      }`}
                    >
                      <Icon className={`h-6 w-6 mb-2 ${isSelected ? 'text-indigo-600' : 'text-gray-600'}`} />
                      <span className={`text-xs font-medium ${isSelected ? 'text-indigo-700' : 'text-gray-700'}`}>
                        {type.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              {aiFormData.questionTypes.length > 0 && (
                <p className="text-xs text-indigo-600 font-medium mt-2">
                  {aiFormData.questionTypes.length} question type(s) selected
                </p>
              )}
            </div>

            {/* DOK Level Selection */}
            <div className="space-y-3 mt-6">
              <h5 className="text-md font-semibold text-gray-800">Select DOK Levels to Generate *</h5>
              <p className="text-sm text-gray-600">
                Choose which cognitive complexity levels you want questions for. AI will adapt your base question to each level.
              </p>
              {selectedQuestionDokLevel && (
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                  <p className="text-sm text-yellow-800">
                    <span className="font-semibold">Note:</span> DOK Level {selectedQuestionDokLevel} is disabled because the selected question already exists at this level. Select other DOK levels to generate variations.
                  </p>
                </div>
              )}
              
              <div className="space-y-2">
                {/* DOK Level 1 */}
                <label className={`flex items-start space-x-3 p-4 border-2 rounded-lg transition-all ${
                  selectedQuestionDokLevel === 1
                    ? 'border-gray-300 bg-gray-100 cursor-not-allowed opacity-60'
                    : 'border-gray-200 hover:border-indigo-300 cursor-pointer'
                }`}>
                  <input
                    type="checkbox"
                    checked={selectedQuestionDokLevel === 1 || aiFormData.dokLevels.includes(1)}
                    disabled={selectedQuestionDokLevel === 1}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setAiFormData({
                          ...aiFormData,
                          dokLevels: [...aiFormData.dokLevels, 1].sort()
                        });
                      } else {
                        setAiFormData({
                          ...aiFormData,
                          dokLevels: aiFormData.dokLevels.filter(l => l !== 1)
                        });
                      }
                    }}
                    className="mt-1 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                  <div className="flex-1">
                    <div className={`font-semibold ${selectedQuestionDokLevel === 1 ? 'text-gray-500' : 'text-gray-900'}`}>
                      DOK Level 1 - Recall {selectedQuestionDokLevel === 1 && <span className="text-xs font-normal">(Already exists)</span>}
                    </div>
                    <div className={`text-sm ${selectedQuestionDokLevel === 1 ? 'text-gray-500' : 'text-gray-600'}`}>
                      Remember facts, terms, basic concepts. Simple recall and recognition.
                    </div>
                    <div className={`text-xs mt-1 ${selectedQuestionDokLevel === 1 ? 'text-gray-400' : 'text-gray-500'}`}>
                      Example: Multiple choice, True/False questions
                    </div>
                  </div>
                </label>

                {/* DOK Level 2 */}
                <label className={`flex items-start space-x-3 p-4 border-2 rounded-lg transition-all ${
                  selectedQuestionDokLevel === 2
                    ? 'border-gray-300 bg-gray-100 cursor-not-allowed opacity-60'
                    : 'border-gray-200 hover:border-indigo-300 cursor-pointer'
                }`}>
                  <input
                    type="checkbox"
                    checked={selectedQuestionDokLevel === 2 || aiFormData.dokLevels.includes(2)}
                    disabled={selectedQuestionDokLevel === 2}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setAiFormData({
                          ...aiFormData,
                          dokLevels: [...aiFormData.dokLevels, 2].sort()
                        });
                      } else {
                        setAiFormData({
                          ...aiFormData,
                          dokLevels: aiFormData.dokLevels.filter(l => l !== 2)
                        });
                      }
                    }}
                    className="mt-1 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                  <div className="flex-1">
                    <div className={`font-semibold ${selectedQuestionDokLevel === 2 ? 'text-gray-500' : 'text-gray-900'}`}>
                      DOK Level 2 - Skill/Concept {selectedQuestionDokLevel === 2 && <span className="text-xs font-normal">(Already exists)</span>}
                    </div>
                    <div className={`text-sm ${selectedQuestionDokLevel === 2 ? 'text-gray-500' : 'text-gray-600'}`}>
                      Apply skills and concepts. Use information in a new way.
                    </div>
                    <div className={`text-xs mt-1 ${selectedQuestionDokLevel === 2 ? 'text-gray-400' : 'text-gray-500'}`}>
                      Example: Apply formulas, classify, organize, compare
                    </div>
                  </div>
                </label>

                {/* DOK Level 3 */}
                <label className={`flex items-start space-x-3 p-4 border-2 rounded-lg transition-all ${
                  selectedQuestionDokLevel === 3
                    ? 'border-gray-300 bg-gray-100 cursor-not-allowed opacity-60'
                    : 'border-gray-200 hover:border-indigo-300 cursor-pointer'
                }`}>
                  <input
                    type="checkbox"
                    checked={selectedQuestionDokLevel === 3 || aiFormData.dokLevels.includes(3)}
                    disabled={selectedQuestionDokLevel === 3}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setAiFormData({
                          ...aiFormData,
                          dokLevels: [...aiFormData.dokLevels, 3].sort()
                        });
                      } else {
                        setAiFormData({
                          ...aiFormData,
                          dokLevels: aiFormData.dokLevels.filter(l => l !== 3)
                        });
                      }
                    }}
                    className="mt-1 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                  <div className="flex-1">
                    <div className={`font-semibold ${selectedQuestionDokLevel === 3 ? 'text-gray-500' : 'text-gray-900'}`}>
                      DOK Level 3 - Strategic Thinking {selectedQuestionDokLevel === 3 && <span className="text-xs font-normal">(Already exists)</span>}
                    </div>
                    <div className={`text-sm ${selectedQuestionDokLevel === 3 ? 'text-gray-500' : 'text-gray-600'}`}>
                      Reasoning, planning, using evidence. Requires deeper thinking and explanation.
                    </div>
                    <div className={`text-xs mt-1 ${selectedQuestionDokLevel === 3 ? 'text-gray-400' : 'text-gray-500'}`}>
                      Example: Explain reasoning, support with evidence, analyze
                    </div>
                  </div>
                </label>

                {/* DOK Level 4 */}
                <label className={`flex items-start space-x-3 p-4 border-2 rounded-lg transition-all ${
                  selectedQuestionDokLevel === 4
                    ? 'border-gray-300 bg-gray-100 cursor-not-allowed opacity-60'
                    : 'border-gray-200 hover:border-indigo-300 cursor-pointer'
                }`}>
                  <input
                    type="checkbox"
                    checked={selectedQuestionDokLevel === 4 || aiFormData.dokLevels.includes(4)}
                    disabled={selectedQuestionDokLevel === 4}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setAiFormData({
                          ...aiFormData,
                          dokLevels: [...aiFormData.dokLevels, 4].sort()
                        });
                      } else {
                        setAiFormData({
                          ...aiFormData,
                          dokLevels: aiFormData.dokLevels.filter(l => l !== 4)
                        });
                      }
                    }}
                    className="mt-1 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                  <div className="flex-1">
                    <div className={`font-semibold ${selectedQuestionDokLevel === 4 ? 'text-gray-500' : 'text-gray-900'}`}>
                      DOK Level 4 - Extended Thinking {selectedQuestionDokLevel === 4 && <span className="text-xs font-normal">(Already exists)</span>}
                    </div>
                    <div className={`text-sm ${selectedQuestionDokLevel === 4 ? 'text-gray-500' : 'text-gray-600'}`}>
                      Complex reasoning, investigation, research. Requires extended time and multiple steps.
                    </div>
                    <div className={`text-xs mt-1 ${selectedQuestionDokLevel === 4 ? 'text-gray-400' : 'text-gray-500'}`}>
                      Example: Design experiments, critique, synthesize information
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Optional Settings */}
            <div className="space-y-4 mt-6 pt-6 border-t border-gray-200">
              <h5 className="text-md font-semibold text-gray-800">Optional Settings</h5>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Standard Framework - select competencies via modal */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Standard Framework</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCompetencyModalContext('ai');
                        setShowCompetencySelectorModal(true);
                      }}
                      className="inline-flex items-center px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:ring-2 focus:ring-blue-500"
                    >
                      <Target className="h-4 w-4 mr-2" />
                      {aiFormData.selectedCompetencies.length > 0
                        ? `Change (${aiFormData.selectedCompetencies.length} selected)`
                        : 'Select competencies'}
                    </button>
                    {aiFormData.selectedCompetencies.length > 0 && (
                      <span className="text-sm text-gray-600">
                        {aiFormData.selectedCompetencies.map(c => c.code).join(', ')}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    Link generated questions to competencies. Saved to the question–competency table.
                  </p>
                </div>

                {/* Difficulty Range */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Difficulty Range (100 – 350)</label>
                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between text-xs text-gray-500 mb-1">
                        <span>Min</span>
                        <span className="font-medium text-gray-700">{aiFormData.difficultyMin}</span>
                      </div>
                      <input
                        type="range"
                        min={100}
                        max={350}
                        value={aiFormData.difficultyMin}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setAiFormData(prev => ({
                            ...prev,
                            difficultyMin: Math.min(v, prev.difficultyMax)
                          }));
                        }}
                        className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-gray-500 mb-1">
                        <span>Max</span>
                        <span className="font-medium text-gray-700">{aiFormData.difficultyMax}</span>
                      </div>
                      <input
                        type="range"
                        min={100}
                        max={350}
                        value={aiFormData.difficultyMax}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setAiFormData(prev => ({
                            ...prev,
                            difficultyMax: Math.max(v, prev.difficultyMin)
                          }));
                        }}
                        className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-amber-500"
                      />
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">Set min and max growth metric (difficulty) for generated questions.</p>
                </div>
              </div>

              {/* Constraints */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Content Constraints</label>
                <input
                  type="text"
                  value={aiFormData.constraints}
                  onChange={(e) => setAiFormData({ ...aiFormData, constraints: e.target.value })}
                  placeholder="e.g., religion, politics, violence (comma-separated)"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
                <p className="mt-1 text-xs text-gray-500">
                  Topics to avoid (comma-separated). AI will exclude these from generated questions.
                </p>
              </div>

              {/* Lexile range (required for English) - K12 scale */}
              {subjects.find(s => s.id === (aiFormData.subjectId || selectedSubject.id))?.name?.toLowerCase().includes('english') && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Lexile Min (required for English) *</label>
                    <input
                      type="number"
                      min={0}
                      max={2000}
                      value={aiFormData.lexileMin}
                      onChange={(e) => setAiFormData({ ...aiFormData, lexileMin: e.target.value })}
                      placeholder="e.g., 400"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Lexile Max (required for English) *</label>
                    <input
                      type="number"
                      min={0}
                      max={2000}
                      value={aiFormData.lexileMax}
                      onChange={(e) => setAiFormData({ ...aiFormData, lexileMax: e.target.value })}
                      placeholder="e.g., 600"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Generate Button */}
            <button
              type="button"
              onClick={handleGenerateQuestions}
              disabled={aiGenerating || aiFormData.dokLevels.length === 0 || !aiFormData.gradeId || !aiFormData.contextTopic.trim() || aiFormData.questionTypes.length === 0}
              className="w-full px-4 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2 font-medium"
            >
              {aiGenerating ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Generating DOK-wise Questions...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" />
                  <span>Generate {aiFormData.questionTypes.length * aiFormData.dokLevels.length} Question{(aiFormData.questionTypes.length * aiFormData.dokLevels.length) !== 1 ? 's' : ''}</span>
                </>
              )}
            </button>
            
            {/* Validation Messages */}
            {(aiFormData.dokLevels.length === 0 || !aiFormData.gradeId || !aiFormData.contextTopic.trim() || aiFormData.questionTypes.length === 0) && (
              <div className="space-y-1">
                {aiFormData.questionTypes.length === 0 && (
                  <p className="text-sm text-red-600 text-center">
                    • Please select at least one question type
                  </p>
                )}
                {aiFormData.dokLevels.length === 0 && (
                  <p className="text-sm text-red-600 text-center">
                    • Please select at least one DOK level
                  </p>
                )}
                {!aiFormData.gradeId && (
                  <p className="text-sm text-red-600 text-center">
                    • Please select a grade
                  </p>
                )}
                {!aiFormData.contextTopic.trim() && (
                  <p className="text-sm text-red-600 text-center">
                    • Please enter a base question or topic
                  </p>
                )}
              </div>
            )}
            
            {/* Info Box */}
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <div className="flex items-start space-x-2">
                <Sparkles className="h-5 w-5 text-blue-600 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-blue-900">
                  <p className="font-medium mb-1">How it works:</p>
                  <ol className="list-decimal list-inside space-y-1 text-blue-800">
                    <li>Enter your base question (e.g., "Explain the Pythagorean theorem")</li>
                    <li>Select which question types you want (Multiple Choice, True/False, etc.)</li>
                    <li>Select which DOK levels you want (1-4)</li>
                    <li>AI generates questions for each combination (e.g., 2 types × 3 DOK levels = 6 questions)</li>
                    <li>Each question is adapted to the cognitive complexity of that DOK level</li>
                    <li>All questions are saved as Draft for your review</li>
                  </ol>
                </div>
              </div>
            </div>
          </div>

          {/* Generated Questions Review - Same as AI mode */}
          {generatedQuestions.length > 0 && (

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-lg font-semibold text-gray-900">
                    Generated Questions (Draft) ({generatedQuestions.length})
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    ✓ All questions saved as Draft in database. After refresh, manage them in Questions List with Draft filter.
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  {generatedQuestions.length > 0 && (
                    <button
                      type="button"
                      onClick={handleApproveAllQuestions}
                      disabled={loading}
                      className="flex items-center space-x-1 px-3 py-1.5 bg-green-600 text-white text-xs font-medium rounded hover:bg-green-700 transition-colors disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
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
                <div key={question.id || idx} className="border border-gray-200 rounded-lg p-4 bg-white">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center space-x-2 flex-wrap gap-2">
                      {question.id && (
                        <span className="px-2 py-1 bg-yellow-100 text-yellow-800 text-xs font-medium rounded" title="Saved in database">
                          Saved as Draft
                        </span>
                      )}
                      {!question.id && !question.duplicateFailed && (
                        <span className="px-2 py-1 bg-yellow-100 text-yellow-800 text-xs font-medium rounded" title="Not saved yet">
                          ⚠ Not Saved
                        </span>
                      )}
                      {question.duplicateFailed && (
                        <span className="px-2 py-1 bg-amber-100 text-amber-800 text-xs font-medium rounded" title="Duplicate - not saved">
                          Duplicate – not saved
                        </span>
                      )}
                      <span className="px-2 py-1 bg-blue-100 text-blue-800 text-xs font-medium rounded">
                        {question.questionType}
                      </span>
                      <span className="px-2 py-1 bg-gray-100 text-gray-800 text-xs font-medium rounded">
                        DOK {question.dokLevel}
                      </span>
                      <span className="px-2 py-1 bg-purple-100 text-purple-800 text-xs font-medium rounded">
                        {question.expectedTimeSec}s
                      </span>
                      <span className="px-2 py-1 bg-purple-100 text-purple-800 text-xs font-medium rounded border border-purple-300">
                        AI
                      </span>
                    </div>
                    <div className="flex space-x-2">
                      {question.duplicateFailed && (
                        <button
                          type="button"
                          onClick={() => handleRefactorDuplicateGenerated(idx)}
                          disabled={refactorDuplicateLoadingIdx !== null}
                          className="p-2 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors disabled:opacity-50 flex items-center gap-1"
                          title="Refactor question (AI)"
                        >
                          {refactorDuplicateLoadingIdx === idx ? <Loader2 className="h-5 w-5 animate-spin" /> : <RefreshCw className="h-5 w-5" />}
                          <span className="text-xs">Refactor (AI)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingGeneratedQuestion({ question, index: idx })}
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Edit question"
                      >
                        <Edit className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApproveQuestion(question, idx)}
                        disabled={loading}
                        className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-50"
                        title="Approve and Save"
                      >
                        <CheckCircle className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectQuestion(question, idx)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Reject"
                      >
                        <XCircle className="h-5 w-5" />
                      </button>
                      {question.id && (
                        <button
                          type="button"
                          onClick={() => handleCheckAlignmentGenerated(question)}
                          disabled={alignmentCheckingGeneratedId === question.id}
                          className="p-2 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors disabled:opacity-50"
                          title="Check alignment"
                        >
                          {alignmentCheckingGeneratedId === question.id ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : (
                            <Target className="h-5 w-5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="prose prose-sm max-w-none mb-3" dangerouslySetInnerHTML={{ __html: question.questionText }} />
                  {question.description && (
                    <p className="text-sm text-gray-600 mb-2">Instructions: {question.description}</p>
                  )}
                  {question.options && question.options.length > 0 && (
                    <div className="mt-2">
                      <p className="text-xs font-medium text-gray-700 mb-1">Options:</p>
                      <ul className="space-y-1">
                        {question.options.map((opt: string, optIdx: number) => {
                          // Determine if this option is correct
                          let isCorrect = false;
                          
                          if (question.questionType === 'MCQ') {
                            isCorrect = question.correctAnswer === optIdx || question.correctOptionIndex === optIdx;
                          } else if (question.questionType === 'TrueFalse') {
                            if (question.correctAnswer === 'true' || question.correctAnswer === true) {
                              isCorrect = optIdx === 0;
                            } else if (question.correctAnswer === 'false' || question.correctAnswer === false) {
                              isCorrect = optIdx === 1;
                            } else {
                              isCorrect = question.correctOptionIndex === optIdx;
                            }
                          } else if (question.questionType === 'MultipleSelect') {
                            if (Array.isArray(question.correctAnswerIndices)) {
                              isCorrect = question.correctAnswerIndices.includes(optIdx);
                            } else if (question.correctAnswer) {
                              try {
                                const indices = typeof question.correctAnswer === 'string' 
                                  ? JSON.parse(question.correctAnswer) 
                                  : question.correctAnswer;
                                isCorrect = Array.isArray(indices) && indices.includes(optIdx);
                              } catch (e) {
                                isCorrect = question.correctOptionIndex === optIdx;
                              }
                            } else {
                              isCorrect = question.correctOptionIndex === optIdx;
                            }
                          }
                          
                          return (
                            <li 
                              key={optIdx} 
                              className={`px-3 py-2 rounded-md ${
                                isCorrect 
                                  ? 'bg-green-100 text-green-800 font-semibold border border-green-300' 
                                  : 'bg-gray-50 text-gray-700'
                              }`}
                            >
                              <span className="flex items-center">
                                {isCorrect && <CheckCircle className="h-4 w-4 mr-2 text-green-600" />}
                                {opt}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  {question.standard && (
                    <p className="text-xs text-gray-500 mt-2">Standard: {question.standard}</p>
                  )}
                  {question.standardFocus && (
                    <p className="text-xs text-gray-500">Focus: {question.standardFocus}</p>
                  )}
                  {(question.feedbackCorrect || question.feedbackIncorrect) && (
                    <div className="mt-2 space-y-1">
                      {question.feedbackCorrect && (
                        <div className="bg-green-50 border border-green-200 rounded p-2 text-xs">
                          <p className="font-medium text-green-800 mb-1">✓ Correct Feedback:</p>
                          <p className="text-green-700">{question.feedbackCorrect}</p>
                        </div>
                      )}
                      {question.feedbackIncorrect && (
                        <div className="bg-red-50 border border-red-200 rounded p-2 text-xs">
                          <p className="font-medium text-red-800 mb-1">✗ Incorrect Feedback:</p>
                          <p className="text-red-700">{question.feedbackIncorrect}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
        </div>
      )}
      </div>
      )}

      {/* Alignment check result modal (after manual create) */}
      {showAlignmentModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <h2 className="text-lg font-semibold text-gray-900">Question reviewed by AI</h2>
              <button
                type="button"
                onClick={() => { setShowAlignmentModal(false); setRemediationResultForCreate(null); onQuestionCreated(); }}
                className="p-1 text-gray-500 hover:text-gray-700 rounded"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {alignmentChecking ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
                  <span className="ml-2 text-gray-600">Analyzing question...</span>
                </div>
              ) : alignmentResult ? (
                <>
                  <div className="pb-3 border-b border-gray-200 space-y-2">
                    <p className="text-sm text-gray-600">
                      <span className="font-medium text-gray-700">Question ID:</span> {alignmentResult.questionId}
                    </p>
                    {alignmentModalQuestionText && (
                      <p className="text-sm text-gray-700">
                        <span className="font-medium text-gray-700">Question:</span>{' '}
                        <span className="text-gray-600">{alignmentModalQuestionText.length > 300 ? alignmentModalQuestionText.slice(0, 300) + '…' : alignmentModalQuestionText}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-medium px-2 py-1 rounded ${
                      alignmentResult.alignmentStatus === 'aligned' ? 'bg-green-100 text-green-800' :
                      alignmentResult.alignmentStatus === 'warning' ? 'bg-amber-100 text-amber-800' :
                      alignmentResult.alignmentStatus === 'misaligned' ? 'bg-red-100 text-red-800' :
                      'bg-gray-100 text-gray-800'
                    }`}>
                      {alignmentResult.alignmentStatus === 'aligned' ? 'Aligned' :
                       alignmentResult.alignmentStatus === 'warning' ? 'Warning' :
                       alignmentResult.alignmentStatus === 'misaligned' ? 'Misaligned' : alignmentResult.alignmentStatus}
                    </span>
                  </div>
                  {alignmentResult.alignmentReason && (
                    <p className="text-sm text-gray-700">{alignmentResult.alignmentReason}</p>
                  )}
                  {(alignmentResult.suggestedDifficulty != null || alignmentResult.suggestedDok != null || alignmentResult.suggestedLexile != null || alignmentResult.suggestedGrade != null) && (
                    <div className="space-y-2 text-sm">
                      <p className="font-medium text-gray-700 mb-2">Choose which suggestions to apply:</p>
                      {alignmentResult.suggestedGrade != null && alignmentResult.suggestedGradeId != null && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={applySuggestions.grade}
                            onChange={(e) => setApplySuggestions(s => ({ ...s, grade: e.target.checked }))}
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-gray-600">Suggested grade: <strong>{alignmentResult.suggestedGrade}</strong></span>
                        </label>
                      )}
                      {alignmentResult.suggestedDifficulty != null && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={applySuggestions.difficulty}
                            onChange={(e) => setApplySuggestions(s => ({ ...s, difficulty: e.target.checked }))}
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-gray-600">Suggested difficulty: <strong>{alignmentResult.suggestedDifficulty}</strong></span>
                        </label>
                      )}
                      {alignmentResult.suggestedDok != null && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={applySuggestions.dok}
                            onChange={(e) => setApplySuggestions(s => ({ ...s, dok: e.target.checked }))}
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-gray-600">Suggested DOK: <strong>{alignmentResult.suggestedDok}</strong></span>
                        </label>
                      )}
                      {alignmentResult.suggestedLexile != null && (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={applySuggestions.lexile}
                            onChange={(e) => setApplySuggestions(s => ({ ...s, lexile: e.target.checked }))}
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-gray-600">Suggested Lexile: <strong>{alignmentResult.suggestedLexile}L</strong></span>
                        </label>
                      )}
                    </div>
                  )}
                  {(alignmentResult.alignmentStatus === 'misaligned' || alignmentResult.alignmentStatus === 'warning') && (
                    <div className="pt-3 border-t border-gray-200">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!alignmentResult?.questionId) return;
                          setRemediationLoadingForCreate(true);
                            setRemediationResultForCreate(null);
                          try {
                            const data = await adminAPI.remediateQuestion(alignmentResult.questionId);
                            if (data && (data as { canRefactor?: boolean }).canRefactor === false && (data as { reason?: string }).reason) {
                              alert((data as { reason: string }).reason + '\n\nPlease apply the alignment suggestions (Grade, Difficulty, DOK, Lexile) instead.');
                              return;
                            }
                            setRemediationResultForCreate(data as { remediatedQuestionText: string; remediatedOptions?: string[] | null; remediatedCorrectAnswer?: string | null; remediatedFeedbackCorrect?: string | null; remediatedFeedbackIncorrect?: string | null });
                          } catch (e: any) {
                            alert(e.response?.data?.error || e.message || 'Remediation failed');
                          } finally {
                            setRemediationLoadingForCreate(false);
                          }
                        }}
                        disabled={remediationLoadingForCreate}
                        className="px-3 py-1.5 text-sm font-medium rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 disabled:opacity-50 flex items-center gap-2"
                      >
                        {remediationLoadingForCreate ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                        {remediationLoadingForCreate ? 'Generating...' : 'Refactor question (AI remediation)'}
                      </button>
                      {remediationResultForCreate && (
                        <div className="mt-3 p-3 bg-gray-50 rounded-lg space-y-2">
                          <p className="text-xs font-medium text-gray-600 uppercase">Refactored question</p>
                          <div className="prose prose-sm max-w-none text-gray-800" dangerouslySetInnerHTML={{ __html: remediationResultForCreate.remediatedQuestionText }} />
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : null}
            </div>
            <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setShowAlignmentModal(false); setRemediationResultForCreate(null); onQuestionCreated(); }}
                className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Done
              </button>
              {remediationResultForCreate && alignmentResult && !alignmentChecking && (
                <button
                  type="button"
                  disabled={applyingRemediationForCreate}
                  onClick={async () => {
                    if (!alignmentResult?.questionId || !remediationResultForCreate) return;
                    setApplyingRemediationForCreate(true);
                    try {
                      const q = await adminAPI.getQuestion(alignmentResult.questionId);
                      const payload: any = {
                        subjectId: q.subjectId,
                        gradeId: q.gradeId,
                        questionText: remediationResultForCreate.remediatedQuestionText,
                        questionType: q.questionType,
                        options: remediationResultForCreate.remediatedOptions ?? q.options,
                        correctOptionIndex: q.correctOptionIndex,
                        correctAnswer: remediationResultForCreate.remediatedCorrectAnswer ?? q.correctAnswer,
                        questionMetadata: q.questionMetadata,
                        difficultyLevel: q.difficultyLevel,
                        dokLevel: q.dokLevel,
                        competencies: (q.competencies || []).map((c: any) => ({ id: c.id })),
                        expectedTimeSec: q.expectedTimeSec ?? 30,
                        feedbackCorrect: remediationResultForCreate.remediatedFeedbackCorrect ?? q.feedbackCorrect,
                        feedbackIncorrect: remediationResultForCreate.remediatedFeedbackIncorrect ?? q.feedbackIncorrect,
                        lexile: (q as any).lexile ?? null
                      };
                      if (q.standard != null) payload.standard = q.standard;
                      if (q.standardFocus != null) payload.standardFocus = q.standardFocus;
                      if (q.contentFocus != null) payload.contentFocus = q.contentFocus;
                      if ((q as any).maxTimeSec != null) payload.maxTimeSec = (q as any).maxTimeSec;
                      if ((q as any).timeSource != null) payload.timeSource = (q as any).timeSource;
                      await adminAPI.updateQuestion(alignmentResult.questionId, payload);
                      setShowAlignmentModal(false);
                      setRemediationResultForCreate(null);
                      onQuestionCreated();
                    } catch (err: any) {
                      alert(err.response?.data?.error || err.message || 'Failed to apply remediation');
                    } finally {
                      setApplyingRemediationForCreate(false);
                    }
                  }}
                  className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 flex items-center gap-2"
                >
                  {applyingRemediationForCreate ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Apply remediation
                </button>
              )}
              {alignmentResult && !alignmentChecking && (applySuggestions.grade || applySuggestions.difficulty || applySuggestions.dok || applySuggestions.lexile) && (
                <button
                  type="button"
                  disabled={applyingSuggestions}
                  onClick={async () => {
                    if (!alignmentResult?.questionId) return;
                    setApplyingSuggestions(true);
                    try {
                      const q = await adminAPI.getQuestion(alignmentResult.questionId);
                      const payload: any = {
                        subjectId: q.subjectId,
                        gradeId: applySuggestions.grade && alignmentResult.suggestedGradeId != null ? alignmentResult.suggestedGradeId : q.gradeId,
                        questionText: q.questionText,
                        questionType: q.questionType,
                        options: q.options,
                        correctOptionIndex: q.correctOptionIndex,
                        correctAnswer: q.correctAnswer,
                        questionMetadata: q.questionMetadata,
                        difficultyLevel: applySuggestions.difficulty && alignmentResult.suggestedDifficulty != null ? alignmentResult.suggestedDifficulty : q.difficultyLevel,
                        dokLevel: applySuggestions.dok && alignmentResult.suggestedDok != null ? alignmentResult.suggestedDok : q.dokLevel,
                        competencies: (q.competencies || []).map((c: any) => ({ id: c.id })),
                        expectedTimeSec: q.expectedTimeSec ?? 30,
                        lexile: applySuggestions.lexile && alignmentResult.suggestedLexile != null ? alignmentResult.suggestedLexile : (q as any).lexile ?? null
                      };
                      if (q.standard != null) payload.standard = q.standard;
                      if (q.standardFocus != null) payload.standardFocus = q.standardFocus;
                      if (q.contentFocus != null) payload.contentFocus = q.contentFocus;
                      if (q.feedbackCorrect != null) payload.feedbackCorrect = q.feedbackCorrect;
                      if (q.feedbackIncorrect != null) payload.feedbackIncorrect = q.feedbackIncorrect;
                      if ((q as any).maxTimeSec != null) payload.maxTimeSec = (q as any).maxTimeSec;
                      if ((q as any).timeSource != null) payload.timeSource = (q as any).timeSource;
                      await adminAPI.updateQuestion(alignmentResult.questionId, payload);
                      setShowAlignmentModal(false);
                      onQuestionCreated();
                    } catch (err: any) {
                      alert(err.response?.data?.error || err.message || 'Failed to apply suggestions');
                    } finally {
                      setApplyingSuggestions(false);
                    }
                  }}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {applyingSuggestions ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Apply selected
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Alignment check result modal for generated (draft) question */}
      {alignmentResultGeneratedModal !== null && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <h2 className="text-lg font-semibold text-gray-900">Question reviewed by AI</h2>
              <button
                type="button"
                onClick={() => { setAlignmentResultGeneratedModal(null); setRemediationResultGenerated(null); }}
                className="p-1 text-gray-500 hover:text-gray-700 rounded"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="pb-3 border-b border-gray-200 space-y-2">
                <p className="text-sm text-gray-600">
                  <span className="font-medium text-gray-700">Question ID:</span> {alignmentResultGeneratedModal.questionId}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-sm font-medium px-2 py-1 rounded ${
                  alignmentResultGeneratedModal.alignmentStatus === 'aligned' ? 'bg-green-100 text-green-800' :
                  alignmentResultGeneratedModal.alignmentStatus === 'warning' ? 'bg-amber-100 text-amber-800' :
                  alignmentResultGeneratedModal.alignmentStatus === 'misaligned' ? 'bg-red-100 text-red-800' :
                  alignmentResultGeneratedModal.alignmentStatus === 'error' ? 'bg-red-100 text-red-800' :
                  'bg-gray-100 text-gray-800'
                }`}>
                  {alignmentResultGeneratedModal.alignmentStatus === 'aligned' ? 'Aligned' :
                   alignmentResultGeneratedModal.alignmentStatus === 'warning' ? 'Warning' :
                   alignmentResultGeneratedModal.alignmentStatus === 'misaligned' ? 'Misaligned' :
                   alignmentResultGeneratedModal.alignmentStatus === 'error' ? 'Error' : alignmentResultGeneratedModal.alignmentStatus}
                </span>
              </div>
              {alignmentResultGeneratedModal.alignmentReason && (
                <p className="text-sm text-gray-700">{alignmentResultGeneratedModal.alignmentReason}</p>
              )}
              {(alignmentResultGeneratedModal.suggestedDifficulty != null || alignmentResultGeneratedModal.suggestedDok != null || alignmentResultGeneratedModal.suggestedLexile != null || alignmentResultGeneratedModal.suggestedGrade != null) && (
                <div className="space-y-2 text-sm">
                  <p className="font-medium text-gray-700">Suggestions:</p>
                  {alignmentResultGeneratedModal.suggestedGrade != null && (
                    <p className="text-gray-600">Suggested grade: <strong>{alignmentResultGeneratedModal.suggestedGrade}</strong></p>
                  )}
                  {alignmentResultGeneratedModal.suggestedDifficulty != null && (
                    <p className="text-gray-600">Suggested difficulty: <strong>{alignmentResultGeneratedModal.suggestedDifficulty}</strong></p>
                  )}
                  {alignmentResultGeneratedModal.suggestedDok != null && (
                    <p className="text-gray-600">Suggested DOK: <strong>{alignmentResultGeneratedModal.suggestedDok}</strong></p>
                  )}
                  {alignmentResultGeneratedModal.suggestedLexile != null && (
                    <p className="text-gray-600">Suggested Lexile: <strong>{alignmentResultGeneratedModal.suggestedLexile}L</strong></p>
                  )}
                </div>
              )}
              {(alignmentResultGeneratedModal.alignmentStatus === 'misaligned' || alignmentResultGeneratedModal.alignmentStatus === 'warning') && (
                <div className="pt-3 border-t border-gray-200">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!alignmentResultGeneratedModal?.questionId) return;
                      setRemediationLoadingGenerated(true);
                      setRemediationResultGenerated(null);
                      try {
                        const data = await adminAPI.remediateQuestion(alignmentResultGeneratedModal.questionId);
                        if (data && (data as { canRefactor?: boolean }).canRefactor === false && (data as { reason?: string }).reason) {
                          alert((data as { reason: string }).reason + '\n\nPlease apply the alignment suggestions (Grade, Difficulty, DOK, Lexile) instead.');
                          return;
                        }
                        setRemediationResultGenerated(data as { remediatedQuestionText: string; remediatedOptions?: string[] | null; remediatedCorrectAnswer?: string | null; remediatedFeedbackCorrect?: string | null; remediatedFeedbackIncorrect?: string | null });
                      } catch (e: any) {
                        alert(e.response?.data?.error || e.message || 'Remediation failed');
                      } finally {
                        setRemediationLoadingGenerated(false);
                      }
                    }}
                    disabled={remediationLoadingGenerated}
                    className="px-3 py-1.5 text-sm font-medium rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 disabled:opacity-50 flex items-center gap-2"
                  >
                    {remediationLoadingGenerated ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    {remediationLoadingGenerated ? 'Generating...' : 'Refactor question (AI remediation)'}
                  </button>
                  {remediationResultGenerated && (
                    <div className="mt-3 p-3 bg-gray-50 rounded-lg space-y-2">
                      <p className="text-xs font-medium text-gray-600 uppercase">Refactored question</p>
                      <div className="prose prose-sm max-w-none text-gray-800" dangerouslySetInnerHTML={{ __html: remediationResultGenerated.remediatedQuestionText }} />
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex justify-end gap-2">
              {remediationResultGenerated && (
                <button
                  type="button"
                  disabled={applyingRemediationGenerated}
                  onClick={async () => {
                    if (!alignmentResultGeneratedModal?.questionId || !remediationResultGenerated) return;
                    setApplyingRemediationGenerated(true);
                    try {
                      const q = await adminAPI.getQuestion(alignmentResultGeneratedModal.questionId);
                      const payload: any = {
                        subjectId: q.subjectId,
                        gradeId: q.gradeId,
                        questionText: remediationResultGenerated.remediatedQuestionText,
                        questionType: q.questionType,
                        options: remediationResultGenerated.remediatedOptions ?? q.options,
                        correctOptionIndex: q.correctOptionIndex,
                        correctAnswer: remediationResultGenerated.remediatedCorrectAnswer ?? q.correctAnswer,
                        questionMetadata: q.questionMetadata,
                        difficultyLevel: q.difficultyLevel,
                        dokLevel: q.dokLevel,
                        competencies: (q.competencies || []).map((c: any) => ({ id: c.id })),
                        expectedTimeSec: q.expectedTimeSec ?? 30,
                        feedbackCorrect: remediationResultGenerated.remediatedFeedbackCorrect ?? q.feedbackCorrect,
                        feedbackIncorrect: remediationResultGenerated.remediatedFeedbackIncorrect ?? q.feedbackIncorrect,
                        lexile: (q as any).lexile ?? null
                      };
                      if (q.standard != null) payload.standard = q.standard;
                      if (q.standardFocus != null) payload.standardFocus = q.standardFocus;
                      if (q.contentFocus != null) payload.contentFocus = q.contentFocus;
                      if ((q as any).maxTimeSec != null) payload.maxTimeSec = (q as any).maxTimeSec;
                      if ((q as any).timeSource != null) payload.timeSource = (q as any).timeSource;
                      await adminAPI.updateQuestion(alignmentResultGeneratedModal.questionId, payload);
                      setGeneratedQuestions(prev => prev.map(qu => qu.id === alignmentResultGeneratedModal.questionId
                        ? { ...qu, questionText: remediationResultGenerated.remediatedQuestionText, options: remediationResultGenerated.remediatedOptions ?? qu.options, correctAnswer: remediationResultGenerated.remediatedCorrectAnswer ?? qu.correctAnswer, feedbackCorrect: remediationResultGenerated.remediatedFeedbackCorrect ?? qu.feedbackCorrect, feedbackIncorrect: remediationResultGenerated.remediatedFeedbackIncorrect ?? qu.feedbackIncorrect }
                        : qu));
                      setAlignmentResultGeneratedModal(null);
                      setRemediationResultGenerated(null);
                    } catch (err: any) {
                      alert(err.response?.data?.error || err.message || 'Failed to apply remediation');
                    } finally {
                      setApplyingRemediationGenerated(false);
                    }
                  }}
                  className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50 flex items-center gap-2"
                >
                  {applyingRemediationGenerated ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Apply remediation
                </button>
              )}
              <button
                type="button"
                onClick={() => { setAlignmentResultGeneratedModal(null); setRemediationResultGenerated(null); }}
                className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Creation Mode */}
      {mode === 'manual' && (
      <form onSubmit={handleSubmit} className="space-y-6">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Subject *
          </label>
          <select
            value={formData.subjectId}
            onChange={(e) => setFormData({ ...formData, subjectId: Number(e.target.value) })}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            required
          >
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-gray-500">
            Select the subject for this question
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Grade *
          </label>
          <select
            value={formData.gradeId === 0 ? '' : formData.gradeId}
            onChange={(e) => setFormData({ ...formData, gradeId: Number(e.target.value) })}
            required
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          >
            <option value="">Select a grade</option>
            {grades.map((grade) => (
              <option key={grade.id} value={grade.id}>
                {grade.display_name}
              </option>
            ))}
          </select>
        </div>

        {/* Question Type Selector */}
        {!questionType && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-3">
              Select Question Type *
            </label>
            <div className="grid grid-cols-4 md:grid-cols-7 gap-3">
              {/* Multiple Choice */}
              <button
                type="button"
                onClick={() => setQuestionType('MCQ')}
                className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all cursor-pointer"
              >
                <List className="h-6 w-6 text-blue-600 mb-2" />
                <span className="text-xs font-medium text-gray-700">Multiple Choice</span>
              </button>

              {/* True/False */}
              <button
                type="button"
                onClick={() => setQuestionType('TrueFalse')}
                className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all cursor-pointer"
              >
                <CheckCircle2 className="h-6 w-6 text-blue-600 mb-2" />
                <span className="text-xs font-medium text-gray-700">True/False</span>
              </button>

              {/* Short Answer */}
              <button
                type="button"
                onClick={() => setQuestionType('ShortAnswer')}
                className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all cursor-pointer"
              >
                <Type className="h-6 w-6 text-blue-600 mb-2" />
                <span className="text-xs font-medium text-gray-700">Short Answer</span>
              </button>

              {/* Essay */}
              <button
                type="button"
                onClick={() => setQuestionType('Essay')}
                className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all cursor-pointer"
              >
                <FileText className="h-6 w-6 text-blue-600 mb-2" />
                <span className="text-xs font-medium text-gray-700">Essay</span>
              </button>

              {/* Matching */}
              <button
                type="button"
                onClick={() => {
                  setQuestionType('Matching');
                  // Initialize with 2 pairs if empty
                  if (formData.matchingPairs.length === 0) {
                    setFormData({
                      ...formData,
                      matchingPairs: [
                        { leftItem: '', rightItem: '', correctMatch: 0 },
                        { leftItem: '', rightItem: '', correctMatch: 0 }
                      ]
                    });
                  }
                }}
                className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all cursor-pointer"
              >
                <ArrowLeftRight className="h-6 w-6 text-blue-600 mb-2" />
                <span className="text-xs font-medium text-gray-700">Matching</span>
              </button>

              {/* Fill in Blank */}
              <button
                type="button"
                onClick={() => setQuestionType('FillInBlank')}
                className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all cursor-pointer"
              >
                <Droplets className="h-6 w-6 text-blue-600 mb-2" />
                <span className="text-xs font-medium text-gray-700">Fill in Blank</span>
              </button>

              {/* Multiple Select */}
              <button
                type="button"
                onClick={() => setQuestionType('MultipleSelect')}
                className="flex flex-col items-center justify-center p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 transition-all cursor-pointer"
              >
                <List className="h-6 w-6 text-blue-600 mb-2" />
                <span className="text-xs font-medium text-gray-700">Multiple Select</span>
              </button>
            </div>
          </div>
        )}

        {/* Selected Question Type Display */}
        {questionType && (
          <div className="flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-lg">
            <div className="flex items-center space-x-3">
              {questionType === 'MCQ' && <List className="h-5 w-5 text-blue-600" />}
              {questionType === 'TrueFalse' && <CheckCircle2 className="h-5 w-5 text-blue-600" />}
              {questionType === 'MultipleSelect' && <List className="h-5 w-5 text-blue-600" />}
              {questionType === 'FillInBlank' && <Droplets className="h-5 w-5 text-blue-600" />}
              {questionType === 'Matching' && <ArrowLeftRight className="h-5 w-5 text-blue-600" />}
              {questionType === 'ShortAnswer' && <Type className="h-5 w-5 text-blue-600" />}
              {questionType === 'Essay' && <FileText className="h-5 w-5 text-blue-600" />}
              <span className="text-sm font-medium text-gray-900">
                Question Type: {questionType === 'MCQ' ? 'Multiple Choice' : questionType === 'TrueFalse' ? 'True/False' : questionType === 'MultipleSelect' ? 'Multiple Select' : questionType === 'FillInBlank' ? 'Fill in the Blanks' : questionType === 'Matching' ? 'Matching' : questionType === 'ShortAnswer' ? 'Short Answer' : questionType === 'Essay' ? 'Essay' : questionType}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setQuestionType(null);
                setFormData({
                  ...formData,
                  options: ['', '', '', ''],
                  correctOptionIndex: 0,
                  correctAnswer: '',
                  correctAnswerIndices: [],
                  fillInBlanks: [],
                  matchingPairs: [],
                  description: '',
                  dokLevel: undefined
                });
              }}
              className="text-sm text-blue-600 hover:text-blue-800 font-medium"
            >
              Change Type
            </button>
          </div>
        )}

        {questionType && questionType !== 'FillInBlank' && questionType !== 'Matching' && questionType !== 'ShortAnswer' && questionType !== 'Essay' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Question Text *
            </label>
            <RichTextEditor
              value={formData.questionText}
              onChange={(value) => setFormData({ ...formData, questionText: value })}
              placeholder="Enter the question text... You can add images, videos, audio, and format text."
              height="250px"
            />
            <p className="mt-2 text-sm text-gray-500">
              Tip: Use the toolbar to add images, videos, audio, and format your question text.
            </p>
          </div>
        )}

        {/* Answer Options - Conditional Rendering */}
        {questionType === 'MCQ' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Answer Options
            </label>
            <div className="space-y-3">
              {formData.options.map((option, index) => (
                <div key={index} className="flex items-center space-x-3">
                  <input
                    type="radio"
                    name="correctOption"
                    checked={formData.correctOptionIndex === index}
                    onChange={() => setFormData({ ...formData, correctOptionIndex: index })}
                    className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300"
                  />
                  <span className="text-sm font-medium text-gray-500 w-8">
                    {String.fromCharCode(65 + index)}.
                  </span>
                  <input
                    type="text"
                    value={option}
                    onChange={(e) => {
                      const newOptions = [...formData.options];
                      newOptions[index] = e.target.value;
                      setFormData({ ...formData, options: newOptions });
                    }}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={`Option ${String.fromCharCode(65 + index)}`}
                    required
                  />
                </div>
              ))}
            </div>
            <p className="mt-2 text-sm text-gray-600">
              Select the radio button for the correct answer
            </p>
          </div>
        )}

        {questionType === 'TrueFalse' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Correct Answer *
            </label>
            <div className="space-y-3">
              <label className="flex items-center space-x-3 p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 cursor-pointer transition-all">
                <input
                  type="radio"
                  name="trueFalseAnswer"
                  value="true"
                  checked={formData.correctAnswer === 'true'}
                  onChange={(e) => setFormData({ ...formData, correctAnswer: e.target.value })}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300"
                  required
                />
                <CheckCircle2 className="h-5 w-5 text-green-600" />
                <span className="text-sm font-medium text-gray-900">True</span>
              </label>
              <label className="flex items-center space-x-3 p-4 border-2 border-gray-200 rounded-lg hover:border-blue-500 hover:bg-blue-50 cursor-pointer transition-all">
                <input
                  type="radio"
                  name="trueFalseAnswer"
                  value="false"
                  checked={formData.correctAnswer === 'false'}
                  onChange={(e) => setFormData({ ...formData, correctAnswer: e.target.value })}
                  className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300"
                  required
                />
                <X className="h-5 w-5 text-red-600" />
                <span className="text-sm font-medium text-gray-900">False</span>
              </label>
            </div>
            <p className="mt-2 text-sm text-gray-600">
              Select the correct answer for this True/False question
            </p>
          </div>
        )}

        {questionType === 'MultipleSelect' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Answer Options
            </label>
            <div className="space-y-3">
              {formData.options.map((option, index) => (
                <div key={index} className="flex items-center space-x-3">
                  <input
                    type="checkbox"
                    checked={formData.correctAnswerIndices.includes(index)}
                    onChange={(e) => {
                      const newIndices = e.target.checked
                        ? [...formData.correctAnswerIndices, index]
                        : formData.correctAnswerIndices.filter(i => i !== index);
                      setFormData({ ...formData, correctAnswerIndices: newIndices });
                    }}
                    className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                  />
                  <span className="text-sm font-medium text-gray-500 w-8">
                    {String.fromCharCode(65 + index)}.
                  </span>
                  <input
                    type="text"
                    value={option}
                    onChange={(e) => {
                      const newOptions = [...formData.options];
                      newOptions[index] = e.target.value;
                      setFormData({ ...formData, options: newOptions });
                    }}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder={`Option ${String.fromCharCode(65 + index)}`}
                    required
                  />
                </div>
              ))}
            </div>
            <p className="mt-2 text-sm text-gray-600">
              Select all correct answers using checkboxes. All selected answers must be correct for the question to be marked correct.
            </p>
            {formData.correctAnswerIndices.length > 0 && (
              <p className="mt-1 text-sm text-blue-600 font-medium">
                {formData.correctAnswerIndices.length} correct answer(s) selected
              </p>
            )}
          </div>
        )}

        {questionType === 'FillInBlank' && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Question Text with Blanks *
              </label>
              <textarea
                value={formData.questionText}
                onChange={(e) => {
                  const text = e.target.value;
                  // Count blanks (___ or {0}, {1}, etc.)
                  const blankMatches = text.match(/___|\{[0-9]+\}/g);
                  const blankCount = blankMatches ? blankMatches.length : 0;
                  
                  // Auto-create blanks if count increased
                  let newBlanks = [...formData.fillInBlanks];
                  while (newBlanks.length < blankCount) {
                    newBlanks.push({ options: ['', ''], correctIndex: 0 });
                  }
                  // Remove extra blanks if count decreased
                  if (newBlanks.length > blankCount) {
                    newBlanks = newBlanks.slice(0, blankCount);
                  }
                  
                  setFormData({ ...formData, questionText: text, fillInBlanks: newBlanks });
                }}
                rows={4}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent font-mono"
                placeholder="Example: 8 is divisible by ___ and ___.&#10;Or: She {0} reading a book while her brother {1} outside."
                required
              />
              <p className="mt-2 text-sm text-gray-600">
                Use <code className="bg-gray-100 px-1 py-0.5 rounded">___</code> or <code className="bg-gray-100 px-1 py-0.5 rounded">{'{0}'}</code>, <code className="bg-gray-100 px-1 py-0.5 rounded">{'{1}'}</code>, etc. to mark blanks
              </p>
              {formData.questionText && (
                <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <p className="text-sm font-medium text-blue-900 mb-1">Detected Blanks: {formData.fillInBlanks.length}</p>
                  <p className="text-sm text-blue-800">
                    Configure options for each blank below
                  </p>
                </div>
              )}
            </div>

            {formData.fillInBlanks.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-3">
                  Configure Options for Each Blank
                </label>
                <div className="space-y-4">
                  {formData.fillInBlanks.map((blank, blankIndex) => (
                    <div key={blankIndex} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="text-sm font-semibold text-gray-900">
                          Blank #{blankIndex + 1}
                        </h4>
                        {formData.fillInBlanks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const newBlanks = formData.fillInBlanks.filter((_, i) => i !== blankIndex);
                              setFormData({ ...formData, fillInBlanks: newBlanks });
                            }}
                            className="text-red-600 hover:text-red-800 transition-colors"
                            title="Remove this blank"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      
                      <div className="space-y-2">
                        {blank.options.map((option, optionIndex) => (
                          <div key={optionIndex} className="flex items-center space-x-3">
                            <input
                              type="radio"
                              name={`blank-${blankIndex}-correct`}
                              checked={blank.correctIndex === optionIndex}
                              onChange={() => {
                                const newBlanks = [...formData.fillInBlanks];
                                newBlanks[blankIndex].correctIndex = optionIndex;
                                setFormData({ ...formData, fillInBlanks: newBlanks });
                              }}
                              className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300"
                            />
                            <input
                              type="text"
                              value={option}
                              onChange={(e) => {
                                const newBlanks = [...formData.fillInBlanks];
                                newBlanks[blankIndex].options[optionIndex] = e.target.value;
                                setFormData({ ...formData, fillInBlanks: newBlanks });
                              }}
                              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                              placeholder={`Option ${optionIndex + 1}`}
                              required
                            />
                            {blank.options.length > 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const newBlanks = [...formData.fillInBlanks];
                                  newBlanks[blankIndex].options = newBlanks[blankIndex].options.filter((_, i) => i !== optionIndex);
                                  // Adjust correctIndex if needed
                                  if (newBlanks[blankIndex].correctIndex >= newBlanks[blankIndex].options.length) {
                                    newBlanks[blankIndex].correctIndex = newBlanks[blankIndex].options.length - 1;
                                  }
                                  setFormData({ ...formData, fillInBlanks: newBlanks });
                                }}
                                className="text-red-600 hover:text-red-800 transition-colors"
                                title="Remove this option"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const newBlanks = [...formData.fillInBlanks];
                            newBlanks[blankIndex].options.push('');
                            setFormData({ ...formData, fillInBlanks: newBlanks });
                          }}
                          className="flex items-center space-x-2 text-sm text-blue-600 hover:text-blue-800 transition-colors mt-2"
                        >
                          <Plus className="h-4 w-4" />
                          <span>Add Option</span>
                        </button>
                      </div>
                      <p className="mt-2 text-xs text-gray-600">
                        Select the radio button for the correct answer for this blank
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {questionType === 'Matching' && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Question Text *
              </label>
              <RichTextEditor
                value={formData.questionText}
                onChange={(value) => setFormData({ ...formData, questionText: value })}
                placeholder="Enter the question text (e.g., 'Match the following words with their meanings')... You can add images, videos, audio, and format text."
                height="200px"
              />
              <p className="mt-2 text-sm text-gray-500">
                Tip: Use the toolbar to add images, videos, audio, and format your question text.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-3">
                Matching Pairs *
              </label>
              <div className="space-y-4">
                {formData.matchingPairs.map((pair, pairIndex) => (
                  <div key={pairIndex} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-sm font-semibold text-gray-900">
                        Pair #{pairIndex + 1}
                      </h4>
                      {formData.matchingPairs.length > 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            const newPairs = formData.matchingPairs.filter((_, i) => i !== pairIndex);
                            // Reset correctMatch indices for remaining pairs
                            const updatedPairs = newPairs.map((p) => ({
                              ...p,
                              correctMatch: p.correctMatch >= newPairs.length ? 0 : p.correctMatch
                            }));
                            setFormData({ ...formData, matchingPairs: updatedPairs });
                          }}
                          className="text-red-600 hover:text-red-800 transition-colors"
                          title="Remove this pair"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Left Column Item */}
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Column A (Left Item) *
                        </label>
                        <input
                          type="text"
                          value={pair.leftItem}
                          onChange={(e) => {
                            const newPairs = [...formData.matchingPairs];
                            newPairs[pairIndex].leftItem = e.target.value;
                            setFormData({ ...formData, matchingPairs: newPairs });
                          }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder={`Left item ${pairIndex + 1}`}
                          required
                        />
                      </div>
                      
                      {/* Right Column Item */}
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Column B (Right Item) *
                        </label>
                        <input
                          type="text"
                          value={pair.rightItem}
                          onChange={(e) => {
                            const newPairs = [...formData.matchingPairs];
                            newPairs[pairIndex].rightItem = e.target.value;
                            setFormData({ ...formData, matchingPairs: newPairs });
                          }}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          placeholder={`Right item ${pairIndex + 1}`}
                          required
                        />
                      </div>
                    </div>
                    
                    {/* Match Selection */}
                    <div className="mt-3">
                      <label className="block text-xs font-medium text-gray-600 mb-1">
                        Correct Match: This left item matches with which right item? *
                      </label>
                      <select
                        value={pair.correctMatch}
                        onChange={(e) => {
                          const newPairs = [...formData.matchingPairs];
                          newPairs[pairIndex].correctMatch = Number(e.target.value);
                          setFormData({ ...formData, matchingPairs: newPairs });
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        required
                      >
                        <option value="">Select match...</option>
                        {formData.matchingPairs.map((_, rightIdx) => (
                          <option key={rightIdx} value={rightIdx}>
                            {formData.matchingPairs[rightIdx].rightItem || `Right item ${rightIdx + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
                
                <button
                  type="button"
                  onClick={() => {
                    const newPairs = [...formData.matchingPairs];
                    newPairs.push({ leftItem: '', rightItem: '', correctMatch: 0 });
                    setFormData({ ...formData, matchingPairs: newPairs });
                  }}
                  className="flex items-center space-x-2 text-sm text-blue-600 hover:text-blue-800 transition-colors mt-2"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Pair</span>
                </button>
              </div>
              <p className="mt-2 text-sm text-gray-600">
                Add pairs for Column A and Column B. Select which right item matches each left item.
              </p>
            </div>
          </div>
        )}

        {(questionType === 'ShortAnswer' || questionType === 'Essay') && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Question Text *
              </label>
              <RichTextEditor
                value={formData.questionText}
                onChange={(value) => setFormData({ ...formData, questionText: value })}
                placeholder="Enter the question text... You can add images, videos, audio, and format text."
                height="250px"
              />
              <p className="mt-2 text-sm text-gray-500">
                Tip: Use the toolbar to add images, videos, audio, and format your question text.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Description / Instructions
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={2}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                placeholder={questionType === 'ShortAnswer' ? 'Additional instructions (e.g., "Answer in 2-3 sentences", "Maximum 100 words")' : 'Additional instructions (e.g., "Write a detailed essay", "Include examples")'}
              />
              {questionType === 'ShortAnswer' && (
                <p className="mt-2 text-sm text-gray-600">
                  <span className="font-medium">Note:</span> Short Answer questions have a maximum limit of 100 words. Answers will be automatically graded by AI based on Question and Description provided.
                </p>
              )}
              {questionType === 'Essay' && (
                <p className="mt-2 text-sm text-gray-600">
                  <span className="font-medium">Note:</span> Essay questions have no word limit. Answers will be automatically graded by AI based on Question and Description provided.
                </p>
              )}
            </div>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Growth Metric Score (Difficulty Level): {formData.difficultyLevel} ({getDifficultyLabel(formData.difficultyLevel)})
          </label>
          <input
            type="range"
            min="100"
            max="350"
            value={formData.difficultyLevel}
            onChange={(e) => setFormData({ ...formData, difficultyLevel: Number(e.target.value) })}
            className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer slider disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={!questionType}
          />
          <div className="flex justify-between text-xs text-gray-500 mt-1">
            <span>100 (Easy)</span>
            <span>200 (Medium)</span>
            <span>350 (Hard)</span>
          </div>
          <p className="mt-2 text-sm text-gray-500">
            Growth Metric Score is required for all question types and indicates the difficulty level.
          </p>
        </div>

        {/* Per-question expected time (duration intelligence) */}
        {questionType && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Expected time to answer (seconds) *
              </label>
              <input
                type="number"
                min={1}
                max={3600}
                value={formData.expectedTimeSec}
                onChange={(e) => setFormData({ ...formData, expectedTimeSec: Math.min(3600, Math.max(1, Number(e.target.value) || 30)) })}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={!questionType}
              />
              <p className="mt-2 text-sm text-gray-500">
                Recommended time for a student to answer (e.g. 30 for MCQ/True–False, 60–120 for Short Answer/Essay). Used to compute assessment duration when building tests.
              </p>
            </div>
          </div>
        )}

        {/* Lexile (K12 reading level) - optional; recommended for English */}
        {questionType && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Lexile (optional){selectedSubject?.name?.toLowerCase() === 'english' ? ' — recommended for English' : ''}
            </label>
            <input
              type="number"
              min={0}
              max={2000}
              value={formData.lexile ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                setFormData({ ...formData, lexile: v === '' ? undefined : Math.min(2000, Math.max(0, Number(v) || 0)) });
              }}
              placeholder="e.g. 500 (K12 scale 0–1700L)"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={!questionType}
            />
            <p className="mt-2 text-sm text-gray-500">
              Single Lexile measure for this question (K12 scale). Used for filtering and readability; optional for manual entry.
            </p>
          </div>
        )}

        {/* DOK Level - Available for all question types */}
        {questionType && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              DOK Level (Depth of Knowledge) {questionType === 'ShortAnswer' || questionType === 'Essay' ? '*' : ''}
            </label>
            <select
              value={formData.dokLevel === undefined ? '' : formData.dokLevel}
              onChange={(e) => setFormData({ ...formData, dokLevel: e.target.value === '' ? undefined : Number(e.target.value) })}
              required={questionType === 'ShortAnswer' || questionType === 'Essay'}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={!questionType}
            >
              <option value="">Select DOK Level</option>
              <option value="1">Level 1 - Recall (Remember facts, terms, basic concepts)</option>
              <option value="2">Level 2 - Skill/Concept (Apply skills and concepts)</option>
              <option value="3">Level 3 - Strategic Thinking (Reasoning, planning, using evidence)</option>
              <option value="4">Level 4 - Extended Thinking (Complex reasoning, investigation, research)</option>
            </select>
            <p className="mt-2 text-sm text-gray-500">
              Select the Depth of Knowledge level for this question. {questionType === 'ShortAnswer' || questionType === 'Essay' ? 'DOK level is required for Short Answer and Essay questions.' : 'DOK level is optional but recommended for better question categorization.'}
            </p>
          </div>
        )}

        {/* Status - Only when editing a question */}
        {editingQuestion && questionType && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Status
            </label>
            <select
              value={formData.status || 'Operational'}
              onChange={(e) => setFormData({ ...formData, status: e.target.value as 'Draft' | 'Operational' | 'Rejected' | 'Retired' })}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            >
              <option value="Draft">Draft</option>
              <option value="Operational">Operational</option>
              <option value="Rejected">Rejected</option>
              <option value="Retired">Retired</option>
            </select>
            <p className="mt-2 text-sm text-gray-500">
              Question lifecycle status. Operational questions are available for assessments; Draft are not yet published; Rejected/Retired are excluded from use.
            </p>
          </div>
        )}

        {/* Standard Focus (Sub-parameter) - Available for all question types */}
        {questionType && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Standard Focus (Optional)
            </label>
            <input
              type="text"
              value={formData.standardFocus || ''}
              onChange={(e) => {
                console.log('✏️ Standard Focus changed:', e.target.value);
                console.log('Current formData.standardFocus:', formData.standardFocus);
                setFormData({ ...formData, standardFocus: e.target.value });
              }}
              onBlur={() => {
                console.log('✅ Standard Focus onBlur - Final value:', formData.standardFocus);
              }}
              placeholder="e.g., evidence, inference, modeling, procedural fluency"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <p className="mt-2 text-sm text-gray-500">
              Sub-parameter/focus area within the standard. Examples: "evidence" for CCSS ELA Reading, "modeling" for CCSS Math, "data reasoning" for NGSS. Helps with categorization and reporting. Optional field.
            </p>
          </div>
        )}

        {/* Content Focus - Available for all question types */}
        {questionType && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Content Focus (Optional)
            </label>
            <textarea
              value={formData.contentFocus || ''}
              onChange={(e) => {
                console.log('✏️ Content Focus changed:', e.target.value);
                setFormData({ ...formData, contentFocus: e.target.value });
              }}
              onBlur={() => {
                console.log('✅ Content Focus onBlur - Final value:', formData.contentFocus);
              }}
              placeholder="Enter content focus description - parameters for DOK level used in AI grading"
              rows={3}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
            <p className="mt-2 text-sm text-gray-500">
              Enter the content focus description. This field works with DOK level to provide parameters for AI grading. Optional field.
            </p>
          </div>
        )}

        {/* Feedback Fields - Available for all question types */}
        {questionType && (
          <>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Feedback for Correct Answer (Optional)
              </label>
              <textarea
                value={formData.feedbackCorrect || ''}
                onChange={(e) => {
                  console.log('✏️ Feedback Correct changed:', e.target.value);
                  setFormData({ ...formData, feedbackCorrect: e.target.value });
                }}
                onBlur={() => {
                  console.log('✅ Feedback Correct onBlur - Final value:', formData.feedbackCorrect);
                }}
                placeholder="Encouraging feedback shown when student answers correctly..."
                rows={2}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <p className="mt-2 text-sm text-gray-500">
                Optional feedback message displayed when the student answers correctly. Helps reinforce learning.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Feedback for Incorrect Answer (Optional)
              </label>
              <textarea
                value={formData.feedbackIncorrect || ''}
                onChange={(e) => {
                  console.log('✏️ Feedback Incorrect changed:', e.target.value);
                  setFormData({ ...formData, feedbackIncorrect: e.target.value });
                }}
                onBlur={() => {
                  console.log('✅ Feedback Incorrect onBlur - Final value:', formData.feedbackIncorrect);
                }}
                placeholder="Constructive feedback explaining common misconceptions..."
                rows={2}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
              <p className="mt-2 text-sm text-gray-500">
                Optional feedback message displayed when the student answers incorrectly. Use this to explain common misconceptions or guide students toward the correct understanding.
              </p>
            </div>
          </>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Competencies
          </label>
          <div className="space-y-3">
            {formData.competencies.map((comp, index) => (
              <div key={index} className="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg">
                <div className="flex-1">
                  <div className="text-sm font-medium text-gray-900">
                    {comp.code} - {comp.name}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const newCompetencies = formData.competencies.filter((_, i) => i !== index);
                    setFormData({ ...formData, competencies: newCompetencies });
                  }}
                  className="p-1 text-red-600 hover:text-red-800 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            
            <div className="flex items-center space-x-3">
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    const competencyId = Number(e.target.value);
                    const competency = competencies.find(c => c.id === competencyId);
                    if (competency && !formData.competencies.find(c => c.id === competencyId)) {
                      const newCompetency = {
                        id: competency.id,
                        code: competency.code,
                        name: competency.name
                      };
                      setFormData({
                        ...formData,
                        competencies: [...formData.competencies, newCompetency]
                      });
                    }
                    e.target.value = '';
                  }
                }}
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={!questionType}
              >
                <option value="">Add a competency</option>
                {competencies
                  .filter(comp => !formData.competencies.find(c => c.id === comp.id))
                  .map((competency) => (
                    <option key={competency.id} value={competency.id}>
                      {competency.code} - {competency.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className="p-2 text-blue-600 hover:text-blue-800 transition-colors"
                title="Add competency"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          <p className="mt-1 text-sm text-gray-600">
            Link this question to specific competencies (optional)
          </p>
        </div>

         {/* Advanced Timing Options (Optional) */}
         <div className="border-t border-gray-200 pt-4 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-medium text-gray-700">Advanced Timing (Optional)</h4>
                <span className="text-xs text-gray-500">Future-ready fields</span>
              </div>

              {/* Max Time Cap */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Max time cap (seconds) <span className="text-gray-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={3600}
                  value={formData.maxTimeSec ?? ''}
                  onChange={(e) => setFormData({ 
                    ...formData, 
                    maxTimeSec: e.target.value === '' ? undefined : Math.min(3600, Math.max(1, Number(e.target.value) || 0))
                  })}
                  placeholder="Leave empty for no cap"  
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={!questionType}
                />
                <p className="mt-2 text-sm text-gray-500">
                  Optional cap for section-timed modes. If set, this question cannot exceed this time limit. Leave empty if not applicable.
                </p>
              </div>

              {/* Time Source */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Time source <span className="text-gray-500 font-normal">(Optional)</span>
                </label>
                <select
                  value={formData.timeSource ?? ''}
                  onChange={(e) => setFormData({ 
                    ...formData, 
                    timeSource: e.target.value === '' ? undefined : (e.target.value as 'author' | 'AI' | 'empirical')
                  })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={!questionType}
                >
                  <option value="">Select source (optional)</option>
                  <option value="author">Author - Set by question creator</option>
                  <option value="AI">AI - Estimated by AI system</option>
                  <option value="empirical">Empirical - Based on actual student data</option>
                </select>
                <p className="mt-2 text-sm text-gray-500">
                  Optional field indicating how the expected time was determined. Useful for tracking and improving time estimates.
                </p>
              </div>
            </div>

    
        <div className="flex justify-end space-x-3 pt-4">
          <button
            type="button"
            onClick={onCancel}
            className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || !questionType}
            className="flex items-center space-x-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading ? (
              <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></div>
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>{editingQuestion ? 'Update' : 'Create'} Question</span>
          </button>
        </div>
      </form>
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
                question={{
                  ...editingGeneratedQuestion.question,
                  // Ensure correctAnswer is properly set for different question types
                  correctAnswer: editingGeneratedQuestion.question.correctAnswer !== undefined 
                    ? editingGeneratedQuestion.question.correctAnswer 
                    : (editingGeneratedQuestion.question.correctOptionIndex !== undefined 
                      ? editingGeneratedQuestion.question.correctOptionIndex 
                      : 0),
                  correctAnswerIndices: editingGeneratedQuestion.question.correctAnswerIndices || 
                    (editingGeneratedQuestion.question.correctAnswer && 
                     editingGeneratedQuestion.question.questionType === 'MultipleSelect'
                      ? (typeof editingGeneratedQuestion.question.correctAnswer === 'string' 
                        ? JSON.parse(editingGeneratedQuestion.question.correctAnswer) 
                        : editingGeneratedQuestion.question.correctAnswer)
                      : [])
                }}
                onSave={(editedQuestion) => {
                  handleSaveEditedQuestion(editedQuestion);
                }}
                onCancel={() => setEditingGeneratedQuestion(null)}
              />
            </div>
          </div>
        </div>
      )}
      {/* Competency selector modal for Standard Framework (AI and manual form) */}
      <CompetencySelectorModal
        isOpen={showCompetencySelectorModal}
        onClose={() => setShowCompetencySelectorModal(false)}
        onSelect={(competencies) => {
          if (competencyModalContext === 'ai') {
            setAiFormData(prev => ({ ...prev, selectedCompetencies: competencies }));
          } else {
            setFormData(prev => ({
              ...prev,
              competencies: competencies.map(c => ({ id: c.id, code: c.code, name: c.name }))
            }));
          }
          setShowCompetencySelectorModal(false);
        }}
        selectedCompetencies={competencyModalContext === 'ai' ? aiFormData.selectedCompetencies : formData.competencies as Competency[]}
      />
    </div>
  );
};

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
    // Adjust correctAnswer if the removed option was selected or if it's after the selected option
    let newCorrectAnswer = editedQuestion.correctAnswer;
    if (typeof newCorrectAnswer === 'number') {
      if (newCorrectAnswer === index) {
        // If we're removing the selected option, select the first option
        newCorrectAnswer = 0;
      } else if (newCorrectAnswer > index) {
        // If the selected option is after the removed one, decrement the index
        newCorrectAnswer = newCorrectAnswer - 1;
      }
    }
    setEditedQuestion((prev: any) => ({ 
      ...prev, 
      options: newOptions,
      correctAnswer: newCorrectAnswer,
      correctOptionIndex: typeof newCorrectAnswer === 'number' ? newCorrectAnswer : 0
    }));
  };

  const handleCorrectAnswerChange = (value: any) => {
    setEditedQuestion((prev: any) => ({ ...prev, correctAnswer: value }));
  };

  // Helper to check if an option is correct
  const isOptionCorrect = (index: number) => {
    if (editedQuestion.questionType === 'MCQ') {
      // For MCQ, check correctAnswer (index) or correctOptionIndex
      return editedQuestion.correctAnswer === index || editedQuestion.correctOptionIndex === index;
    } else if (editedQuestion.questionType === 'TrueFalse') {
      // For TrueFalse, check if correctAnswer matches 'true'/'false' or index
      if (editedQuestion.correctAnswer === 'true' || editedQuestion.correctAnswer === true) {
        return index === 0;
      } else if (editedQuestion.correctAnswer === 'false' || editedQuestion.correctAnswer === false) {
        return index === 1;
      }
      // Fallback to correctOptionIndex
      return editedQuestion.correctOptionIndex === index;
    } else if (editedQuestion.questionType === 'MultipleSelect') {
      // For MultipleSelect, check correctAnswerIndices array or parse correctAnswer JSON
      if (editedQuestion.correctAnswerIndices && Array.isArray(editedQuestion.correctAnswerIndices)) {
        return editedQuestion.correctAnswerIndices.includes(index);
      }
      if (editedQuestion.correctAnswer) {
        try {
          const indices = typeof editedQuestion.correctAnswer === 'string' 
            ? JSON.parse(editedQuestion.correctAnswer) 
            : editedQuestion.correctAnswer;
          return Array.isArray(indices) && indices.includes(index);
        } catch (e) {
          return false;
        }
      }
      return false;
    }
    return false;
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
                  checked={isOptionCorrect(index)}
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

      {/* Lexile (Optional) - K12 reading level */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Lexile (optional)</label>
        <input
          type="number"
          min={0}
          max={2000}
          value={editedQuestion.lexile ?? ''}
          onChange={(e) => {
            const v = e.target.value;
            handleChange('lexile', v === '' ? undefined : Math.min(2000, Math.max(0, Number(v) || 0)));
          }}
          className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          placeholder="e.g. 500 (K12 0–1700L)"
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
          onClick={() => {
            // Ensure correctOptionIndex is synchronized with correctAnswer before saving
            const questionToSave = { ...editedQuestion };
            
            // For MCQ and TrueFalse, sync correctOptionIndex with correctAnswer
            if (editedQuestion.questionType === 'MCQ') {
              questionToSave.correctOptionIndex = typeof editedQuestion.correctAnswer === 'number' 
                ? editedQuestion.correctAnswer 
                : 0;
            } else if (editedQuestion.questionType === 'TrueFalse') {
              if (editedQuestion.correctAnswer === 'true' || editedQuestion.correctAnswer === true) {
                questionToSave.correctOptionIndex = 0;
                questionToSave.correctAnswer = 'true';
              } else {
                questionToSave.correctOptionIndex = 1;
                questionToSave.correctAnswer = 'false';
              }
            } else if (editedQuestion.questionType === 'MultipleSelect') {
              // For MultipleSelect, ensure correctAnswer is a JSON string
              if (Array.isArray(editedQuestion.correctAnswer)) {
                questionToSave.correctAnswer = JSON.stringify(editedQuestion.correctAnswer);
                questionToSave.correctOptionIndex = editedQuestion.correctAnswer[0] || 0;
              } else if (typeof editedQuestion.correctAnswer === 'string') {
                try {
                  const indices = JSON.parse(editedQuestion.correctAnswer);
                  questionToSave.correctOptionIndex = indices[0] || 0;
                } catch (e) {
                  questionToSave.correctOptionIndex = 0;
                }
              }
            }
            
            onSave(questionToSave);
          }}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700"
        >
          Save Changes
        </button>
      </div>
    </div>
  );
};

export default QuestionForm;