import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Question, Grade, Competency } from '../types';
import { adminAPI, gradesAPI } from '../services/api';
import { Edit, Trash2, AlertTriangle, Filter, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, List, CheckCircle2, Type, FileText, ArrowLeftRight, Droplets, Search, X, CheckCircle, XCircle, Clock, Tag, BookOpen, RefreshCw, Loader2, Target } from 'lucide-react';
import CompetencySelectorModal from './CompetencySelectorModal';

interface QuestionListProps {
  questions: Question[];
  onEdit: (question: Question) => Promise<void>;
  onDelete: () => void;
  currentPage: number;
  totalPages: number;
  totalQuestions: number;
  onPageChange: (page: number) => void;
  selectedGrade: number | null;
  onGradeChange: (gradeId: number | null) => void;
  subjectId?: number; // Add subjectId to fetch all questions when filters are active
  subjectName?: string; // Used to show Lexile filter/column for English
}

const QuestionList: React.FC<QuestionListProps> = ({ 
  questions, 
  onEdit, 
  onDelete, 
  currentPage, 
  totalPages, 
  totalQuestions, 
  onPageChange,
  selectedGrade,
  onGradeChange,
  subjectId,
  subjectName
}) => {
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [approvingQuestionId, setApprovingQuestionId] = useState<number | null>(null);
  const [rejectingQuestionId, setRejectingQuestionId] = useState<number | null>(null);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [allQuestions, setAllQuestions] = useState<Question[]>([]); // Store all questions when filters are active
  const [loadingAllQuestions, setLoadingAllQuestions] = useState(false);
  const [clientSidePage, setClientSidePage] = useState(1);
  const questionsPerPage = 20;
  const searchInputRef = useRef<HTMLInputElement>(null);

  
  // Temporary filter states (for UI inputs) - these don't trigger filtering until Apply is clicked
  const [tempSearchTerm, setTempSearchTerm] = useState('');
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [tempFilterQuestionType, setTempFilterQuestionType] = useState<string[]>([]);
  const [tempFilterDokLevel, setTempFilterDokLevel] = useState<number | 'all'>('all');
  const [tempFilterDifficulty, setTempFilterDifficulty] = useState<string | 'all'>('all');
  const [tempFilterStatus, setTempFilterStatus] = useState<string>('all');
  const [tempFilterCompetencies, setTempFilterCompetencies] = useState<Competency[]>([]);
  const [tempFilterStandardFocus, setTempFilterStandardFocus] = useState<string>('');
  const [tempFilterExpectedTimeMin, setTempFilterExpectedTimeMin] = useState<string>('');
  const [tempFilterExpectedTimeMax, setTempFilterExpectedTimeMax] = useState<string>('');
  const [tempFilterTimeSource, setTempFilterTimeSource] = useState<string | 'all'>('all');
  const [tempFilterLexileMin, setTempFilterLexileMin] = useState<string>('');
  const [tempFilterLexileMax, setTempFilterLexileMax] = useState<string>('');
  const [showCompetencySelector, setShowCompetencySelector] = useState(false);

  // Applied filter states (for actual filtering) - these trigger the filtering
  const [searchTerm, setSearchTerm] = useState('');
  const [filterQuestionType, setFilterQuestionType] = useState<string[]>([]);
  const [filterDokLevel, setFilterDokLevel] = useState<number | 'all'>('all');
  const [filterDifficulty, setFilterDifficulty] = useState<string | 'all'>('all'); // 'all' or difficulty range like '100-150'
  const [filterStatus, setFilterStatus] = useState<string>('all'); // '' = default (exclude Rejected), 'all' = show all, 'Draft'/'Operational' = filter by status
  const [filterCompetencies, setFilterCompetencies] = useState<Competency[]>([]); // Competency filter - array of selected competencies
  const [filterStandardFocus, setFilterStandardFocus] = useState<string>(''); // Standard focus filter
  const [filterExpectedTimeMin, setFilterExpectedTimeMin] = useState<string>(''); // Min expected time (seconds)
  const [filterExpectedTimeMax, setFilterExpectedTimeMax] = useState<string>(''); // Max expected time (seconds)
  const [filterTimeSource, setFilterTimeSource] = useState<string | 'all'>('all'); // 'all', 'author', 'AI', 'empirical'
  const [filterLexileMin, setFilterLexileMin] = useState<string>(''); // Lexile min (for English)
  const [filterLexileMax, setFilterLexileMax] = useState<string>(''); // Lexile max (for English)
  const isEnglishSubject = (subjectName || '').toLowerCase().includes('english');
  const [selectedForAlignment, setSelectedForAlignment] = useState<Set<number>>(new Set());
  const [alignmentChecking, setAlignmentChecking] = useState(false);
  const [alignmentBatchResults, setAlignmentBatchResults] = useState<Array<{
    questionId: number;
    alignmentStatus: string;
    alignmentReason: string | null;
    suggestedDifficulty: number | null;
    suggestedDok: number | null;
    suggestedLexile: number | null;
    suggestedGrade: string | null;
    suggestedGradeId: number | null;
  }> | null>(null);
  const [alignmentApplySelections, setAlignmentApplySelections] = useState<Record<number, { grade: boolean; difficulty: boolean; dok: boolean; lexile: boolean }>>({});
  const [alignmentApplyingId, setAlignmentApplyingId] = useState<number | null>(null);
  const [alignmentAppliedIds, setAlignmentAppliedIds] = useState<Set<number>>(new Set());
  const ALIGNMENT_BATCH_MAX = 50;

  const [remediationByQuestionId, setRemediationByQuestionId] = useState<Record<number, {
    remediatedQuestionText: string;
    remediatedOptions?: string[] | null;
    remediatedCorrectAnswer?: string | null;
    remediatedFeedbackCorrect?: string | null;
    remediatedFeedbackIncorrect?: string | null;
  }>>({});
  const [remediationLoadingQuestionId, setRemediationLoadingQuestionId] = useState<number | null>(null);
  const [applyingRemediationQuestionId, setApplyingRemediationQuestionId] = useState<number | null>(null);

  // Bulk delete: selection mode and selected question ids
  const [isDeleteSelectionMode, setIsDeleteSelectionMode] = useState(false);
  const [selectedForDelete, setSelectedForDelete] = useState<Set<number>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const questionsForAlignmentLookup = useMemo(() => {
    const map = new Map<number, Question>();
    questions.forEach(q => { if (q.id) map.set(q.id, q); });
    allQuestions.forEach(q => { if (q.id) map.set(q.id, q); });
    return map;
  }, [questions, allQuestions]);
  // Check if filters are active
  // Check if filters are active (using applied filters)
  const hasActiveFilters = searchTerm || filterQuestionType.length > 0 || filterDokLevel !== 'all' || filterDifficulty !== 'all' || filterStatus !== 'all' || filterCompetencies.length > 0 || filterStandardFocus !== '' || filterExpectedTimeMin !== '' || filterExpectedTimeMax !== '' || filterTimeSource !== 'all' || filterLexileMin !== '' || filterLexileMax !== '';

  // Check if temporary filters differ from applied filters (to show Apply button)
  const hasFilterChanges = 
    tempSearchTerm !== searchTerm ||
    JSON.stringify(tempFilterQuestionType.sort()) !== JSON.stringify(filterQuestionType.sort()) ||
    tempFilterDokLevel !== filterDokLevel ||
    tempFilterDifficulty !== filterDifficulty ||
    tempFilterStatus !== filterStatus ||
    JSON.stringify(tempFilterCompetencies.map(c => c.id).sort()) !== JSON.stringify(filterCompetencies.map(c => c.id).sort()) ||
    tempFilterStandardFocus !== filterStandardFocus ||
    tempFilterExpectedTimeMin !== filterExpectedTimeMin ||
    tempFilterExpectedTimeMax !== filterExpectedTimeMax ||
    tempFilterTimeSource !== filterTimeSource ||
    tempFilterLexileMin !== filterLexileMin ||
    tempFilterLexileMax !== filterLexileMax;

  // Apply filters function - copies temporary states to applied states
  const handleApplyFilters = () => {
    setSearchTerm(tempSearchTerm);
    setFilterQuestionType(tempFilterQuestionType);
    setFilterDokLevel(tempFilterDokLevel);
    setFilterDifficulty(tempFilterDifficulty);
    setFilterStatus(tempFilterStatus);
    setFilterCompetencies(tempFilterCompetencies);
    setFilterStandardFocus(tempFilterStandardFocus);
    setFilterExpectedTimeMin(tempFilterExpectedTimeMin);
    setFilterExpectedTimeMax(tempFilterExpectedTimeMax);
    setFilterTimeSource(tempFilterTimeSource);
    setFilterLexileMin(tempFilterLexileMin);
    setFilterLexileMax(tempFilterLexileMax);
    setClientSidePage(1); // Reset to first page when applying filters
  };

  const handleDelete = async (questionId: number) => {
    setDeleting(true);
    try {
      await adminAPI.deleteQuestion(questionId);
      setDeleteConfirm(null);
      onDelete();
    } catch (error) {
      console.error('Failed to delete question:', error);
    } finally {
      setDeleting(false);
    }
  };

  const toggleDeleteSelectionMode = () => {
    setIsDeleteSelectionMode(prev => !prev);
    if (selectedForDelete.size > 0) setSelectedForDelete(new Set());
  };

  const toggleSelectedForDelete = (questionId: number) => {
    setSelectedForDelete(prev => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  };

  const handleSelectAllForDelete = () => {
    if (selectedForDelete.size === displayQuestions.length) {
      setSelectedForDelete(new Set());
    } else {
      setSelectedForDelete(new Set(displayQuestions.map((q: Question) => q.id!).filter(Boolean)));
    }
  };

  const handleBulkDeleteQuestions = async () => {
    if (selectedForDelete.size === 0) return;
    const count = selectedForDelete.size;
    if (!window.confirm(`Are you sure you want to delete ${count} question${count > 1 ? 's' : ''}? This will remove them from the database and cannot be undone. Questions that have been used in assessments cannot be deleted.`)) return;
    setBulkDeleting(true);
    try {
      const ids = Array.from(selectedForDelete);
      const results = await Promise.allSettled(ids.map(id => adminAPI.deleteQuestion(id)));
      const succeeded: number[] = [];
      const failed: number[] = [];
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') succeeded.push(ids[index]);
        else failed.push(ids[index]);
      });
      onDelete();
      if (failed.length === 0) {
        setSelectedForDelete(new Set());
        setIsDeleteSelectionMode(false);
        alert(`Successfully deleted ${succeeded.length} question(s).`);
      } else {
        setSelectedForDelete(new Set(failed));
        if (succeeded.length > 0) {
          alert(`Deleted ${succeeded.length} question(s). ${failed.length} could not be deleted because they have been used in assessments (student responses exist). The ones that could not be deleted remain selected.`);
        } else {
          alert(`None of the selected questions could be deleted. They have been used in assessments and have student responses. Only questions that have never been used in an assessment can be deleted.`);
        }
      }
    } catch (err) {
      console.error('Bulk delete error:', err);
      alert('An error occurred while deleting questions. Please try again.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const toggleSelectedForAlignment = (questionId: number) => {
    setSelectedForAlignment(prev => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else if (next.size < ALIGNMENT_BATCH_MAX) next.add(questionId);
      return next;
    });
  };

  const handleCheckAlignmentForSelected = async () => {
    const ids = Array.from(selectedForAlignment);
    if (ids.length === 0) return;
    setAlignmentChecking(true);
    setAlignmentBatchResults(null);
    try {
      const res = await adminAPI.checkQuestionAlignmentBatch(ids.slice(0, ALIGNMENT_BATCH_MAX));
      const results = (res as { results?: typeof alignmentBatchResults })?.results ?? [];
      setAlignmentBatchResults(results);
      setAlignmentAppliedIds(new Set());
      const initial: Record<number, { grade: boolean; difficulty: boolean; dok: boolean; lexile: boolean }> = {};
      results.forEach((r: typeof results[0]) => {
        initial[r.questionId] = {
          grade: !!r.suggestedGradeId,
          difficulty: r.suggestedDifficulty != null,
          dok: r.suggestedDok != null,
          lexile: r.suggestedLexile != null
        };
      });
      setAlignmentApplySelections(initial);
      setSelectedForAlignment(new Set());
    } catch (err: any) {
      console.error('Alignment check failed:', err);
      alert(err.response?.data?.error || 'Alignment check failed. Try again.');
    } finally {
      setAlignmentChecking(false);
    }
  };

  const closeAlignmentResultsModal = async () => {
    setAlignmentBatchResults(null);
    setAlignmentApplySelections({});
    setAlignmentAppliedIds(new Set());
    setRemediationByQuestionId({});
    onDelete(); // refresh list so alignment badges / status update
    if (hasActiveFilters && subjectId) await fetchAllQuestions();
  };

  const handleApplyAlignmentForQuestion = async (r: NonNullable<typeof alignmentBatchResults>[0]) => {
    const sel = alignmentApplySelections[r.questionId];
    if (!sel || (!sel.grade && !sel.difficulty && !sel.dok && !sel.lexile)) return;
    setAlignmentApplyingId(r.questionId);
    try {
      const q = await adminAPI.getQuestion(r.questionId);
      const payload: any = {
        subjectId: q.subjectId,
        gradeId: sel.grade && r.suggestedGradeId != null ? r.suggestedGradeId : q.gradeId,
        questionText: q.questionText,
        questionType: q.questionType,
        options: q.options,
        correctOptionIndex: q.correctOptionIndex,
        correctAnswer: q.correctAnswer,
        questionMetadata: q.questionMetadata,
        difficultyLevel: sel.difficulty && r.suggestedDifficulty != null ? r.suggestedDifficulty : q.difficultyLevel,
        dokLevel: sel.dok && r.suggestedDok != null ? r.suggestedDok : q.dokLevel,
        competencies: (q.competencies || []).map((c: any) => ({ id: c.id })),
        expectedTimeSec: q.expectedTimeSec ?? 30,
        lexile: sel.lexile && r.suggestedLexile != null ? r.suggestedLexile : (q as any).lexile ?? null,
        status: 'Operational' as const
      };
      if (q.standard != null) payload.standard = q.standard;
      if (q.standardFocus != null) payload.standardFocus = q.standardFocus;
      if (q.contentFocus != null) payload.contentFocus = q.contentFocus;
      if (q.feedbackCorrect != null) payload.feedbackCorrect = q.feedbackCorrect;
      if (q.feedbackIncorrect != null) payload.feedbackIncorrect = q.feedbackIncorrect;
      if ((q as any).maxTimeSec != null) payload.maxTimeSec = (q as any).maxTimeSec;
      if ((q as any).timeSource != null) payload.timeSource = (q as any).timeSource;
      await adminAPI.updateQuestion(r.questionId, payload);
      setAlignmentAppliedIds(prev => new Set(prev).add(r.questionId));
      onDelete();
      if (hasActiveFilters && subjectId) await fetchAllQuestions();
    } catch (err: any) {
      alert(err.response?.data?.error || err.message || 'Failed to apply suggestions');
    } finally {
      setAlignmentApplyingId(null);
    }
  };

  const handleGetRemediationForQuestion = async (questionId: number) => {
    setRemediationLoadingQuestionId(questionId);
    try {
      const data = await adminAPI.remediateQuestion(questionId);
      if (data && (data as { canRefactor?: boolean }).canRefactor === false && (data as { reason?: string }).reason) {
        alert((data as { reason: string }).reason + '\n\nPlease apply the alignment suggestions (Grade, Difficulty, DOK, Lexile) instead.');
        return;
      }
      setRemediationByQuestionId(prev => ({ ...prev, [questionId]: data as { remediatedQuestionText: string; remediatedOptions?: string[] | null; remediatedCorrectAnswer?: string | null; remediatedFeedbackCorrect?: string | null; remediatedFeedbackIncorrect?: string | null } }));
    } catch (e: any) {
      alert(e.response?.data?.error || e.message || 'Remediation failed');
    } finally {
      setRemediationLoadingQuestionId(null);
    }
  };

  const handleApplyRemediationForQuestion = async (r: NonNullable<typeof alignmentBatchResults>[0]) => {
    const remediation = remediationByQuestionId[r.questionId];
    if (!remediation) return;
    setApplyingRemediationQuestionId(r.questionId);
    try {
      const q = await adminAPI.getQuestion(r.questionId);
      const payload: any = {
        subjectId: q.subjectId,
        gradeId: q.gradeId,
        questionText: remediation.remediatedQuestionText,
        questionType: q.questionType,
        options: remediation.remediatedOptions ?? q.options,
        correctOptionIndex: q.correctOptionIndex,
        correctAnswer: remediation.remediatedCorrectAnswer ?? q.correctAnswer,
        questionMetadata: q.questionMetadata,
        difficultyLevel: q.difficultyLevel,
        dokLevel: q.dokLevel,
        competencies: (q.competencies || []).map((c: any) => ({ id: c.id })),
        expectedTimeSec: q.expectedTimeSec ?? 30,
        feedbackCorrect: remediation.remediatedFeedbackCorrect ?? q.feedbackCorrect,
        feedbackIncorrect: remediation.remediatedFeedbackIncorrect ?? q.feedbackIncorrect,
        lexile: (q as any).lexile ?? null
      };
      if (q.standard != null) payload.standard = q.standard;
      if (q.standardFocus != null) payload.standardFocus = q.standardFocus;
      if (q.contentFocus != null) payload.contentFocus = q.contentFocus;
      if ((q as any).maxTimeSec != null) payload.maxTimeSec = (q as any).maxTimeSec;
      if ((q as any).timeSource != null) payload.timeSource = (q as any).timeSource;
      await adminAPI.updateQuestion(r.questionId, payload);
      setRemediationByQuestionId(prev => { const next = { ...prev }; delete next[r.questionId]; return next; });
      setAlignmentAppliedIds(prev => new Set(prev).add(r.questionId));
      onDelete();
      if (hasActiveFilters && subjectId) await fetchAllQuestions();
    } catch (err: any) {
      alert(err.response?.data?.error || err.message || 'Failed to apply remediation');
    } finally {
      setApplyingRemediationQuestionId(null);
    }
  };

  const handleApproveDraft = async (question: Question) => {
    if (!question.id) return;
    
    setApprovingQuestionId(question.id);
    try {
      // Update status to Operational - include all fields to preserve question data
      const updateData: any = {
        subjectId: question.subjectId,
        gradeId: question.gradeId,
        questionText: question.questionText,
        questionType: question.questionType,
        options: question.options,
        questionMetadata: question.questionMetadata,
        difficultyLevel: question.difficultyLevel,
        dokLevel: question.dokLevel,
        competencies: question.competencies?.map(c => ({ id: c.id })),
        status: 'Operational' as const
      };
      if ((question as any).lexile != null) updateData.lexile = (question as any).lexile;
      
      // Handle correctOptionIndex and correctAnswer based on question type
      if (question.questionType === 'MultipleSelect') {
        // For MultipleSelect: correctAnswer should be JSON string, correctOptionIndex should be first index
        if (question.correctAnswer) {
          let correctIndices: number[];
          try {
            // Parse correctAnswer if it's a string
            if (typeof question.correctAnswer === 'string') {
              correctIndices = JSON.parse(question.correctAnswer);
            } else if (Array.isArray(question.correctAnswer)) {
              correctIndices = question.correctAnswer;
            } else {
              // Fallback: use correctOptionIndex if it's a valid number
              correctIndices = [typeof question.correctOptionIndex === 'number' ? question.correctOptionIndex : 0];
            }
            
            // Ensure it's an array
            if (!Array.isArray(correctIndices) || correctIndices.length === 0) {
              correctIndices = [0];
            }
            
            updateData.correctAnswer = JSON.stringify(correctIndices);
            updateData.correctOptionIndex = correctIndices[0] || 0;
          } catch (e) {
            // If parsing fails, use correctOptionIndex as fallback
            const fallbackIndex = typeof question.correctOptionIndex === 'number' && question.correctOptionIndex >= 0 
              ? question.correctOptionIndex 
              : 0;
            updateData.correctAnswer = JSON.stringify([fallbackIndex]);
            updateData.correctOptionIndex = fallbackIndex;
          }
        } else {
          // No correctAnswer, use correctOptionIndex as fallback
          const fallbackIndex = typeof question.correctOptionIndex === 'number' && question.correctOptionIndex >= 0 
            ? question.correctOptionIndex 
            : 0;
          updateData.correctAnswer = JSON.stringify([fallbackIndex]);
          updateData.correctOptionIndex = fallbackIndex;
        }
      } else {
        // For other question types, use correctOptionIndex and correctAnswer as-is
        updateData.correctOptionIndex = question.correctOptionIndex;
        if (question.correctAnswer !== undefined) {
          updateData.correctAnswer = question.correctAnswer;
        }
      }
      
      // Include optional fields if they exist
      if (question.standard !== undefined) updateData.standard = question.standard;
      if (question.standardFocus !== undefined) updateData.standardFocus = question.standardFocus;
      if (question.contentFocus !== undefined) updateData.contentFocus = question.contentFocus;
      if (question.feedbackCorrect !== undefined) updateData.feedbackCorrect = question.feedbackCorrect;
      if (question.feedbackIncorrect !== undefined) updateData.feedbackIncorrect = question.feedbackIncorrect;
      if (question.expectedTimeSec !== undefined) updateData.expectedTimeSec = question.expectedTimeSec;
      if (question.maxTimeSec !== undefined) updateData.maxTimeSec = question.maxTimeSec;
      if (question.timeSource !== undefined) updateData.timeSource = question.timeSource;
      
      await adminAPI.updateQuestion(question.id, updateData);
      
      // Refresh the list so the question shows as Operational immediately
      onDelete();
      if (hasActiveFilters && subjectId) await fetchAllQuestions();
    } catch (error: any) {
      console.error('Failed to approve question:', error);
      alert(error.response?.data?.error || error.message || 'Failed to approve question');
    } finally {
      setApprovingQuestionId(null);
    }
  };

  const handleRejectDraft = async (question: Question) => {
    if (!question.id) return;
    
    if (!confirm(`Are you sure you want to reject this Draft question? It will be marked as Rejected and hidden from the list.`)) {
      return;
    }
    
    setRejectingQuestionId(question.id);
    try {
      // Update status to Rejected - include all fields to preserve question data
      const updateData: any = {
        subjectId: question.subjectId,
        gradeId: question.gradeId,
        questionText: question.questionText,
        questionType: question.questionType,
        options: question.options,
        questionMetadata: question.questionMetadata,
        difficultyLevel: question.difficultyLevel,
        dokLevel: question.dokLevel,
        competencies: question.competencies?.map(c => ({ id: c.id })),
        status: 'Rejected' as const
      };
      if ((question as any).lexile != null) updateData.lexile = (question as any).lexile;
      
      // Handle correctOptionIndex and correctAnswer based on question type
      if (question.questionType === 'MultipleSelect') {
        // For MultipleSelect: correctAnswer should be JSON string, correctOptionIndex should be first index
        if (question.correctAnswer) {
          let correctIndices: number[];
          try {
            // Parse correctAnswer if it's a string
            if (typeof question.correctAnswer === 'string') {
              correctIndices = JSON.parse(question.correctAnswer);
            } else if (Array.isArray(question.correctAnswer)) {
              correctIndices = question.correctAnswer;
            } else {
              // Fallback: use correctOptionIndex if it's a valid number
              correctIndices = [typeof question.correctOptionIndex === 'number' ? question.correctOptionIndex : 0];
            }
            
            // Ensure it's an array
            if (!Array.isArray(correctIndices) || correctIndices.length === 0) {
              correctIndices = [0];
            }
            
            updateData.correctAnswer = JSON.stringify(correctIndices);
            updateData.correctOptionIndex = correctIndices[0] || 0;
          } catch (e) {
            // If parsing fails, use correctOptionIndex as fallback
            const fallbackIndex = typeof question.correctOptionIndex === 'number' && question.correctOptionIndex >= 0 
              ? question.correctOptionIndex 
              : 0;
            updateData.correctAnswer = JSON.stringify([fallbackIndex]);
            updateData.correctOptionIndex = fallbackIndex;
          }
        } else {
          // No correctAnswer, use correctOptionIndex as fallback
          const fallbackIndex = typeof question.correctOptionIndex === 'number' && question.correctOptionIndex >= 0 
            ? question.correctOptionIndex 
            : 0;
          updateData.correctAnswer = JSON.stringify([fallbackIndex]);
          updateData.correctOptionIndex = fallbackIndex;
        }
      } else {
        // For other question types, use correctOptionIndex and correctAnswer as-is
        updateData.correctOptionIndex = question.correctOptionIndex;
        if (question.correctAnswer !== undefined) {
          updateData.correctAnswer = question.correctAnswer;
        }
      }
      
      // Include optional fields if they exist
      if (question.standard !== undefined) updateData.standard = question.standard;
      if (question.standardFocus !== undefined) updateData.standardFocus = question.standardFocus;
      if (question.contentFocus !== undefined) updateData.contentFocus = question.contentFocus;
      if (question.feedbackCorrect !== undefined) updateData.feedbackCorrect = question.feedbackCorrect;
      if (question.feedbackIncorrect !== undefined) updateData.feedbackIncorrect = question.feedbackIncorrect;
      if (question.expectedTimeSec !== undefined) updateData.expectedTimeSec = question.expectedTimeSec;
      if (question.maxTimeSec !== undefined) updateData.maxTimeSec = question.maxTimeSec;
      if (question.timeSource !== undefined) updateData.timeSource = question.timeSource;
      
      await adminAPI.updateQuestion(question.id, updateData);
      
      // Refresh the list so the question disappears (Rejected) immediately
      onDelete();
      if (hasActiveFilters && subjectId) await fetchAllQuestions();
    } catch (error: any) {
      console.error('Failed to reject question:', error);
      alert(error.response?.data?.error || error.message || 'Failed to reject question');
    } finally {
      setRejectingQuestionId(null);
    }
  };

  // Updated difficulty color function to match CreateAssessmentPage.tsx ranges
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

  // Fetch all questions when filters are active
  const fetchAllQuestions = async () => {
    if (!subjectId) return;
    try {
      setLoadingAllQuestions(true);
      // Fetch all questions with a large limit, including status filter
      // When filterStatus is empty (""), pass undefined to get default (Operational only, excluding Draft and Rejected)
      // When filterStatus is "all", pass "all" to get all statuses
      // When filterStatus is "Draft", pass "Draft" to get only Draft questions
      const statusParam = filterStatus === '' ? undefined : filterStatus;
      const response = await adminAPI.getQuestions(subjectId, 1, 10000, selectedGrade, statusParam);
      console.log("Questions are:", response.questions);
      setAllQuestions(response.questions || []);
    } catch (error) {
      console.error('Failed to fetch all questions:', error);
      setAllQuestions([]);
    } finally {
      setLoadingAllQuestions(false);
    }
  };

  // Fetch grades
  useEffect(() => {
    const fetchGrades = async () => {
      try {
        const gradesData = await gradesAPI.getAll();
        setGrades(gradesData);
      } catch (err) {
        console.error('Failed to fetch grades:', err);
      }
    };
    fetchGrades();
  }, []);

  // Fetch all questions when filters are active - only when applied filters change
  // Also refetch when grade changes to ensure accurate filtering
  useEffect(() => {
    if (hasActiveFilters && subjectId) {
      // Clear allQuestions immediately when grade changes to prevent showing stale data
      setAllQuestions([]);
      setClientSidePage(1);
      
      // Use a timeout to debounce search term changes
      const timeoutId = setTimeout(() => {
        fetchAllQuestions();
      }, searchTerm ? 500 : 0); // 500ms delay for search, immediate for other filters
      
      return () => clearTimeout(timeoutId);
    } else {
      setAllQuestions([]);
      setClientSidePage(1);
    }
  }, [hasActiveFilters, subjectId, selectedGrade, searchTerm, filterQuestionType, filterDokLevel, filterDifficulty, filterStatus, filterCompetencies, filterStandardFocus, filterExpectedTimeMin, filterExpectedTimeMax, filterTimeSource, filterLexileMin, filterLexileMax]);

  // Filter questions based on selected filters
  // Use allQuestions when filters are active, otherwise use questions (current page)
  const questionsToFilter = hasActiveFilters ? allQuestions : questions;
  
  const filteredQuestions = questionsToFilter.filter((question) => {
    // Grade Filter - Apply FIRST to filter by grade immediately (works for both filtered and unfiltered scenarios)
    // This ensures accuracy even if parent component hasn't refetched questions yet
    if (selectedGrade !== null) {
      if (question.gradeId !== selectedGrade) {
        return false;
      }
    }

    // Search Filter - Comprehensive search across all question properties and tags
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase().trim();
      const searchTrimmed = searchTerm.trim();
      const searchNumber = parseInt(searchTrimmed, 10);
      const isValidNumber = !isNaN(searchNumber) && isFinite(searchNumber);
      // Only treat as numeric search when the term is purely digits (e.g. "1", "220") so "1+1=?" doesn't match grade/difficulty/dok 1
      const isPureNumber = /^\d+$/.test(searchTrimmed);
      
      // Basic text fields
      const questionTextMatch = question.questionText?.toLowerCase().includes(searchLower) || false;
      const standardMatch = question.standard?.toLowerCase().includes(searchLower) || false;
      // Handle null/undefined standardFocus properly
      const standardFocusMatch = question.standardFocus ? question.standardFocus.toLowerCase().includes(searchLower) : false;
      const contentFocusMatch = question.contentFocus?.toLowerCase().includes(searchLower) || false;
      const optionsMatch = question.options?.some(opt => opt.toLowerCase().includes(searchLower)) || false;
      
      // Difficulty level - search by number only when search term is a pure number (e.g. "220")
      const difficultyMatch = 
        (isPureNumber && question.difficultyLevel?.toString().includes(searchTrimmed)) || 
        (isPureNumber && isValidNumber && question.difficultyLevel === searchNumber) ||
        false;
      
      // Grade name - text match or pure number match (e.g. "1" for Grade 1)
      const gradeNameMatch = question.gradeName?.toLowerCase().includes(searchLower) || false;
      const gradeNumberMatch = question.gradeName && 
        question.gradeName.toLowerCase().replace('grade', '').trim().includes(searchLower.replace(/grade/g, '').trim()) || false;
      const gradeOnlyNumberMatch = question.gradeName && isPureNumber && isValidNumber && 
        question.gradeName.toLowerCase().includes(searchNumber.toString()) || false;
      
      // Question type - search by display name (e.g., "Short Answer") or code (e.g., "ShortAnswer")
      const questionTypeDisplayName = getQuestionTypeName(question.questionType);
      const questionTypeMatch = 
        questionTypeDisplayName.toLowerCase().includes(searchLower) ||
        question.questionType?.toLowerCase().includes(searchLower) ||
        false;
      
      // DOK level - only when search term is a pure number (e.g. "2" for DOK 2)
      const dokLevelMatch = 
        (question.dokLevel && `dok ${question.dokLevel}`.includes(searchLower)) ||
        (isPureNumber && question.dokLevel && question.dokLevel.toString().includes(searchTrimmed)) ||
        (isPureNumber && isValidNumber && question.dokLevel === searchNumber) ||
        false;
      
      // Competencies/tags - search through competency names and codes
      const competenciesMatch = question.competencies?.some(comp => 
        comp.name?.toLowerCase().includes(searchLower) ||
        comp.code?.toLowerCase().includes(searchLower)
      ) || false;
      
      // Check if any field matches
      // Note: standardFocusMatch can be false if standardFocus is null, but we still want to search other fields
      if (!questionTextMatch && !standardMatch && !standardFocusMatch && !contentFocusMatch && !optionsMatch && 
          !difficultyMatch && !gradeNameMatch && !gradeNumberMatch && !gradeOnlyNumberMatch && 
          !questionTypeMatch && !dokLevelMatch && !competenciesMatch) {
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

    // Status Filter
    if (filterStatus === 'all') {
      // Show all statuses (no filtering)
      // But still exclude Rejected by default
      const questionStatus = question.status || 'Operational';
      if (questionStatus === 'Rejected') {
        return false;
      }
    } else if (filterStatus === '') {
      // Empty string means "Operational Only" - exclude Draft and Rejected
      const questionStatus = question.status || 'Operational';
      if (questionStatus !== 'Operational') {
        return false;
      }
    } else {
      // Specific status filter (e.g., 'Draft')
      const questionStatus = question.status || 'Operational';
      if (questionStatus !== filterStatus) {
        return false;
      }
    }

    // Competency Filter - Filter by selected competencies
    // Questions are tagged with competencies, so we check if the question has at least one of the selected competencies
    if (filterCompetencies.length > 0) {
      // Get competency IDs from the question's competencies array
      const questionCompetencyIds = question.competencies?.map(c => c.id).filter(id => id != null && id > 0) || [];
      const filterCompetencyIds = filterCompetencies.map(c => c.id).filter(id => id != null && id > 0);
      
      // If question has no competencies, exclude it when competency filter is active
      if (questionCompetencyIds.length === 0) {
        return false;
      }
      
      // Check if question has at least one of the selected competencies
      const hasMatchingCompetency = filterCompetencyIds.some(filterId => questionCompetencyIds.includes(filterId));
      if (!hasMatchingCompetency) {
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
      // Case-insensitive comparison for timeSource
      if (filterTimeSource !== 'none' && questionTimeSource?.toLowerCase() !== filterTimeSource.toLowerCase()) {
        return false;
      }
    }

    // Lexile range filter (for English)
    if (filterLexileMin !== '' || filterLexileMax !== '') {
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

  // Client-side pagination for filtered questions
  const filteredTotalPages = hasActiveFilters ? Math.ceil(filteredQuestions.length / questionsPerPage) : totalPages;
  const currentPageToUse = hasActiveFilters ? clientSidePage : currentPage;
  
  const paginatedFilteredQuestions = useMemo(() => {
    if (hasActiveFilters) {
      const startIndex = (currentPageToUse - 1) * questionsPerPage;
      const endIndex = startIndex + questionsPerPage;
      return filteredQuestions.slice(startIndex, endIndex);
    }
    return filteredQuestions;
  }, [filteredQuestions, currentPageToUse, hasActiveFilters, questionsPerPage]);

  const handleClientPageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= filteredTotalPages) {
      setClientSidePage(newPage);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Show loading state when fetching all questions (but don't replace the entire component)
  // We'll show a loading indicator in the questions area instead

  if (questions.length === 0 && !hasActiveFilters) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 text-center">
        <div className="text-gray-400 text-6xl mb-4">📝</div>
        <h3 className="text-lg font-medium text-gray-900 mb-2">No Questions Yet</h3>
        <p className="text-gray-600">Add your first question to get started with assessments.</p>
      </div>
    );
  }

  // Deduplicate questions by ID to prevent duplicate key warnings
  const getUniqueQuestions = (questionsList: Question[]) => {
    const seen = new Set<number>();
    return questionsList.filter((q) => {
      if (q.id && !seen.has(q.id)) {
        seen.add(q.id);
        return true;
      }
      return false;
    });
  };

  const displayQuestionsRaw = hasActiveFilters ? paginatedFilteredQuestions : (filteredQuestions.length > 0 ? filteredQuestions : questions);
  const displayQuestions = getUniqueQuestions(displayQuestionsRaw);
  const displayTotal = hasActiveFilters ? filteredQuestions.length : totalQuestions;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100">
      <div className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900">
            Questions ({displayQuestions.length} of {displayTotal})
            {hasActiveFilters && (
              <span className="text-sm font-normal text-gray-500 ml-2">
                (Filtered from {totalQuestions} total)
              </span>
            )}
          </h3>
          <div className="flex items-center space-x-3 flex-wrap gap-2">
            {!isDeleteSelectionMode ? (
              <>
                <div className="flex items-center space-x-2">
                  <Filter className="h-4 w-4 text-gray-500" />
                  <span className="text-sm text-gray-600">Filter by Grade:</span>
                </div>
                <select
                  value={selectedGrade || ''}
                  onChange={(e) => onGradeChange(e.target.value ? Number(e.target.value) : null)}
                  className={`px-3 py-1 border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    selectedGrade ? 'border-blue-300 bg-blue-50' : 'border-gray-300'
                  }`}
                >
                  <option value="">All Grades</option>
                  {grades.map((grade) => (
                    <option key={grade.id} value={grade.id}>
                      {grade.display_name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={toggleDeleteSelectionMode}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-red-600 text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 transition-colors shadow-sm"
                  title="Select questions to delete. Questions that have been used in assessments cannot be deleted."
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </button>
                <span className="text-xs text-gray-500 hidden sm:inline" title="Questions used in assessments cannot be deleted">
                  (Unused only)
                </span>
              </>
            ) : (
              <>
                <div className="flex items-center gap-4 px-4 py-2 bg-red-50 border border-red-200 rounded-lg">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={displayQuestions.length > 0 && selectedForDelete.size === displayQuestions.length}
                      onChange={handleSelectAllForDelete}
                      className="h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500"
                    />
                    <span className="text-sm font-medium text-gray-700">Select all</span>
                  </label>
                  <span className="text-sm text-gray-600">
                    {selectedForDelete.size} selected
                  </span>
                  <button
                    type="button"
                    onClick={handleBulkDeleteQuestions}
                    disabled={selectedForDelete.size === 0 || bulkDeleting}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 transition-colors"
                  >
                    {bulkDeleting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Deleting...</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-4 w-4" />
                        <span>Delete Selected ({selectedForDelete.size})</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={toggleDeleteSelectionMode}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-gray-200 text-gray-700 hover:bg-gray-300 focus:outline-none focus:ring-2 focus:ring-gray-400 transition-colors"
                  >
                    <X className="h-4 w-4" />
                    <span>Cancel</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Search Bar */}
        <div className="mb-4">
          <div className="flex items-center space-x-2 mb-2">
            <Search className="h-4 w-4 text-gray-500" />
            <span className="text-sm text-gray-600">Search Questions</span>
          </div>
          <div className="relative">
            <input
              ref={searchInputRef}
              type="text"
              value={tempSearchTerm}
              onChange={(e) => setTempSearchTerm(e.target.value)}
              onBlur={(e) => {
                // Maintain focus if user is still typing
                if (e.relatedTarget !== null) {
                  // Only blur if clicking outside, not if it's a programmatic blur
                  return;
                }
              }}
              placeholder="Search by question text, standard, standard focus, content focus, difficulty, grade, type, DOK, or tags..."
              className="w-full pl-10 pr-10 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              autoFocus={false}
            />
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
            {tempSearchTerm && (
              <button
                onClick={() => setTempSearchTerm('')}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Filters Section (Collapsible) */}
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 mb-6 space-y-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center space-x-2">
              <Filter className="h-4 w-4 text-gray-600" />
              <h3 className="text-sm font-semibold text-gray-700">Additional Filters</h3>
            </div>
            <button
              type="button"
              onClick={() => setFiltersExpanded(!filtersExpanded)}
              className="flex items-center space-x-1 text-xs text-gray-600 hover:text-gray-800 transition-colors"
              aria-expanded={filtersExpanded}
              aria-controls="question-additional-filters"
            >
              <span>{filtersExpanded ? 'Show Less' : 'Show More'}</span>
              {filtersExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </div>
          
          <div id="question-additional-filters" className={filtersExpanded ? 'space-y-4' : 'hidden'}>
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
                  const isSelected = tempFilterQuestionType.includes(type.value);
                  return (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          setTempFilterQuestionType(tempFilterQuestionType.filter(t => t !== type.value));
                        } else {
                          setTempFilterQuestionType([...tempFilterQuestionType, type.value]);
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

            {/* DOK Level, Difficulty Level, and Status Filters - Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* DOK Level Filter */}
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-2">
                  DOK Level
                </label>
                <select
                  value={tempFilterDokLevel}
                  onChange={(e) => setTempFilterDokLevel(e.target.value === 'all' ? 'all' : Number(e.target.value))}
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
                  value={tempFilterDifficulty}
                  onChange={(e) => setTempFilterDifficulty(e.target.value === 'all' ? 'all' : e.target.value)}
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

              {/* Status Filter */}
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-2">
                  Status
                </label>
                <select
                  value={tempFilterStatus}
                  onChange={(e) => setTempFilterStatus(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="all">All Statuses</option>
                  <option value="">Operational Only</option>
                  <option value="Draft">Draft</option>
                </select>
              </div>
            </div>

            {/* Advanced Filters - Standard, Standard Focus, Time, Competencies */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-gray-200">
              {/* Competency Filter */}
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-2">
                  <div className="flex items-center space-x-1">
                    <Target className="h-3 w-3" />
                    <span>Competencies</span>
                  </div>
                </label>
                <button
                  type="button"
                  onClick={() => setShowCompetencySelector(true)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-left flex items-center justify-between hover:bg-gray-50"
                >
                  <span className={tempFilterCompetencies.length > 0 ? 'text-gray-900' : 'text-gray-500'}>
                    {tempFilterCompetencies.length > 0 
                      ? `${tempFilterCompetencies.length} competenc${tempFilterCompetencies.length === 1 ? 'y' : 'ies'} selected`
                      : 'Select competencies'
                    }
                  </span>
                  <Target className="h-4 w-4 text-gray-400" />
                </button>
                {tempFilterCompetencies.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {tempFilterCompetencies.map((comp) => (
                      <span
                        key={comp.id}
                        className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-blue-100 text-blue-800"
                      >
                        {comp.code}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTempFilterCompetencies(tempFilterCompetencies.filter(c => c.id !== comp.id));
                          }}
                          className="ml-1 hover:text-blue-900"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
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
                <input
                  type="text"
                  value={tempFilterStandardFocus}
                  onChange={(e) => setTempFilterStandardFocus(e.target.value)}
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
                    value={tempFilterExpectedTimeMin}
                    onChange={(e) => setTempFilterExpectedTimeMin(e.target.value)}
                    placeholder="Min"
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                  <span className="text-gray-500">-</span>
                  <input
                    type="number"
                    min="1"
                    value={tempFilterExpectedTimeMax}
                    onChange={(e) => setTempFilterExpectedTimeMax(e.target.value)}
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
                  value={tempFilterTimeSource}
                  onChange={(e) => setTempFilterTimeSource(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="all">All Sources</option>
                  <option value="author">Author - Set by creator</option>
                  <option value="AI">AI - Estimated by AI</option>
                  <option value="empirical">Empirical - Based on data</option>
                  <option value="none">Not Set</option>
                </select>
              </div>

              {/* Lexile range (English only) */}
              {isEnglishSubject && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-2">
                      Lexile Min
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={2000}
                      value={tempFilterLexileMin}
                      onChange={(e) => setTempFilterLexileMin(e.target.value)}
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
                      value={tempFilterLexileMax}
                      onChange={(e) => setTempFilterLexileMax(e.target.value)}
                      placeholder="Max"
                      className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </>
              )}

            </div>
          </div>

          {/* Clear Filters Button and Apply Filters Button */}
          <div className="pt-2 border-t border-gray-200 flex items-center justify-between">
            <div>
              {(searchTerm || filterQuestionType.length > 0 || filterDokLevel !== 'all' || filterDifficulty !== 'all' || filterStatus !== 'all' || filterLexileMin !== '' || filterLexileMax !== '' || filterCompetencies.length > 0 || filterStandardFocus !== '' || filterExpectedTimeMin !== '' || filterExpectedTimeMax !== '' || filterTimeSource !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setFilterQuestionType([]);
                    setFilterDokLevel('all');
                    setFilterDifficulty('all');
                    setFilterStatus('all');
                    setFilterCompetencies([]);
                    setFilterStandardFocus('');
                    setFilterExpectedTimeMin('');
                    setFilterExpectedTimeMax('');
                    setFilterTimeSource('all');
                    setFilterLexileMin('');
                    setFilterLexileMax('');
                    // Also clear temporary filters
                    setTempSearchTerm('');
                    setTempFilterQuestionType([]);
                    setTempFilterDokLevel('all');
                    setTempFilterDifficulty('all');
                    setTempFilterStatus('all');
                    setTempFilterCompetencies([]);
                    setTempFilterStandardFocus('');
                    setTempFilterExpectedTimeMin('');
                    setTempFilterExpectedTimeMax('');
                    setTempFilterTimeSource('all');
                    setTempFilterLexileMin('');
                    setTempFilterLexileMax('');
                  }}
                  className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                >
                  Clear All Filters
                </button>
              )}
            </div>
            {hasFilterChanges && (
              <button
                type="button"
                onClick={handleApplyFilters}
                className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors shadow-sm"
              >
                <span>Apply Filters</span>
              </button>
            )}
          </div>
        </div>
        <div className="space-y-4">
          {/* Show loading indicator when fetching all questions */}
          {hasActiveFilters && loadingAllQuestions && allQuestions.length === 0 ? (
            <div className="text-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
              <h4 className="text-lg font-medium text-gray-900 mb-2">Loading Questions...</h4>
              <p className="text-gray-600">Searching through all questions...</p>
            </div>
          ) : displayQuestions.length === 0 ? (
            <div className="text-center py-12">
              <div className="flex justify-center mb-4">
                <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center">
                  <Search className="h-8 w-8 text-blue-600" />
                </div>
              </div>
              <h4 className="text-lg font-semibold text-gray-900 mb-2">No Questions Found</h4>
              <p className="text-gray-600 mb-6">
                {filteredQuestions.length === 0 && questions.length > 0
                  ? 'No questions match your search criteria. Try adjusting your filters or search term.'
                  : selectedGrade 
                    ? `No questions found for the selected grade. Try selecting a different grade or "All Grades".`
                    : 'No questions available for the current filter.'
                }
              </p>
              {(hasActiveFilters || selectedGrade) && (
                <button
                  onClick={() => {
                    setSearchTerm('');
                    setFilterQuestionType([]);
                    setFilterDokLevel('all');
                    setFilterDifficulty('all');
                    setFilterStatus('all');
                    setFilterCompetencies([]);
                    setFilterStandardFocus('');
                    setFilterExpectedTimeMin('');
                    setFilterExpectedTimeMax('');
                    setFilterTimeSource('all');
                    setFilterLexileMin('');
                    setFilterLexileMax('');
                    // Also clear temporary filters
                    setTempSearchTerm('');
                    setTempFilterQuestionType([]);
                    setTempFilterDokLevel('all');
                    setTempFilterDifficulty('all');
                    setTempFilterStatus('all');
                    setTempFilterCompetencies([]);
                    setTempFilterStandardFocus('');
                    setTempFilterExpectedTimeMin('');
                    setTempFilterExpectedTimeMax('');
                    setTempFilterTimeSource('all');
                    setTempFilterLexileMin('');
                    setTempFilterLexileMax('');
                    if (selectedGrade) {
                      onGradeChange(null);
                    }
                  }}
                  className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
                >
                  Clear All Filters
                </button>
              )}
            </div>
          ) : (
            <>
              {displayQuestions.some((q: Question) => q.status === 'Draft') && (
                <div className="mb-4 flex flex-wrap items-center gap-3 p-3 bg-gray-50 border border-gray-200 rounded-lg">
                  {selectedForAlignment.size > 0 ? (
                    <>
                      <span className="text-sm text-gray-700">
                        {selectedForAlignment.size} selected (max {ALIGNMENT_BATCH_MAX})
                      </span>
                      <button
                        type="button"
                        onClick={handleCheckAlignmentForSelected}
                        disabled={alignmentChecking}
                        className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                      >
                        {alignmentChecking ? (
                          <>
                            <RefreshCw className="h-4 w-4 animate-spin" />
                            Checking...
                          </>
                        ) : (
                          'Check alignment for selected'
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedForAlignment(new Set())}
                        className="px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200 rounded-lg"
                      >
                        Clear selection
                      </button>
                    </>
                  ) : (
                    <span className="text-sm text-gray-600">Select Draft questions above, then run alignment check (max 50).</span>
                  )}
                </div>
              )}
            {displayQuestions.map((question: Question, index: number) => {
              const isDraft = question.status === 'Draft';
              // Use a combination of id and index to ensure unique keys even if there are duplicate IDs
              const uniqueKey = question.id ? `question-${question.id}-${index}` : `question-${index}`;
              return (
                <div
                  key={uniqueKey}
                  className="border border-gray-200 rounded-lg p-4 hover:shadow-sm transition-shadow"
                >
              <div className="flex items-start justify-between mb-3">
                {isDeleteSelectionMode ? (
                  <div className="flex items-center mr-3 mt-0.5">
                    <input
                      type="checkbox"
                      checked={selectedForDelete.has(question.id!)}
                      onChange={() => toggleSelectedForDelete(question.id!)}
                      className="h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500 focus:ring-offset-0"
                      title="Select to delete"
                    />
                  </div>
                ) : isDraft ? (
                  <div className="flex items-center mr-2">
                    <input
                      type="checkbox"
                      checked={selectedForAlignment.has(question.id!)}
                      onChange={() => toggleSelectedForAlignment(question.id!)}
                      disabled={selectedForAlignment.size >= ALIGNMENT_BATCH_MAX && !selectedForAlignment.has(question.id!)}
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      title={selectedForAlignment.size >= ALIGNMENT_BATCH_MAX && !selectedForAlignment.has(question.id!) ? 'Max 50 selected' : 'Select for alignment check'}
                    />
                  </div>
                ) : null}
                <div className="flex-1">
                  <div className="flex items-center space-x-3 mb-2 flex-wrap gap-2">
                    <span className={`px-3 py-1 rounded-full text-xs font-medium ${getDifficultyColor(question.difficultyLevel)}`}>
                      {question.difficultyLevel}
                    </span>
                    {question.gradeName && (
                      <span className="px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                        {question.gradeName}
                      </span>
                    )}
                    {question.questionType && (
                      <span className={`px-3 py-1 rounded-full text-xs font-medium ${getQuestionTypeColor(question.questionType)}`}>
                        {getQuestionTypeName(question.questionType)}
                      </span>
                    )}
                    {/* Show DOK Level for any question that has dokLevel */}
                    {question.dokLevel != null && (
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800">
                        DOK {question.dokLevel}
                      </span>
                    )}
                    {/* Show Expected Time */}
                    <span className="px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700" title="Expected time to answer">
                      {question.expectedTimeSec ?? 30}s
                    </span>
                    {/* Show Time Source Badge */}
                    {question.timeSource === 'AI' && (
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-800 border border-purple-300" title="Time estimated by AI">
                        AI
                      </span>
                    )}
                    {question.timeSource === 'author' && (
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800 border border-blue-300" title="Time set by author">
                        Author
                      </span>
                    )}
                    {question.timeSource === 'empirical' && (
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 border border-green-300" title="Time based on empirical data">
                        Empirical
                      </span>
                    )}
                    {/* Show Lexile for English subject */}
                    {isEnglishSubject && (question as any).lexile != null && (
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-800" title="K12 Lexile reading level">
                        {(question as any).lexile}L
                      </span>
                    )}
                    {/* Show Status Badge for Draft questions */}
                    {question.status === 'Draft' && (
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800" title="Draft question - pending approval">
                        Draft
                      </span>
                    )}
                    {question.status === 'Draft' && question.alignmentStatus === 'misaligned' && (
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800" title="Alignment check: content does not match grade/difficulty/DOK">
                        Misaligned
                      </span>
                    )}
                    {question.status === 'Operational' && (
                      <span className="px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800" title="Operational question">
                        Operational
                      </span>
                    )}
                    {question.comp_code && (
                      <span className="px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                        {question.comp_code}
                      </span>
                    )}
                  </div>
                  <div 
                    className="text-gray-900 font-medium mb-3 max-w-none prose prose-sm question-rich-text"
                    dangerouslySetInnerHTML={{ __html: question.questionText }}
                  />
                  
                  {/* For ShortAnswer and Essay, show description if available */}
                  {(question.questionType === 'ShortAnswer' || question.questionType === 'Essay') && question.questionMetadata?.description && (
                    <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                      <p className="text-sm text-blue-900 font-medium mb-1">Instructions:</p>
                      <p className="text-sm text-blue-800">{question.questionMetadata.description}</p>
                      {question.questionType === 'ShortAnswer' && (
                        <p className="text-xs text-blue-700 mt-2">
                          <span className="font-medium">Word Limit:</span> Maximum 100 words (Automatic grading)
                        </p>
                      )}
                      {question.questionType === 'Essay' && (
                        <p className="text-xs text-blue-700 mt-2">
                          <span className="font-medium">Grading:</span> Automatic grading (No word limit)
                        </p>
                      )}
                    </div>
                  )}
                  
                  {/* For Matching, show matching pairs */}
                  {question.questionType === 'Matching' && question.questionMetadata && question.questionMetadata.leftItems && question.questionMetadata.rightItems ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Column A */}
                        <div>
                          <h4 className="text-sm font-semibold text-gray-900 mb-2">Column A</h4>
                          <div className="space-y-2">
                            {question.questionMetadata.leftItems.map((leftItem: string, leftIdx: number) => {
                              // Find correct match
                              const correctPair = question.questionMetadata.correctPairs?.find((p: any) => p.left === leftIdx);
                              const correctRightIdx = correctPair ? correctPair.right : -1;
                              const correctRightItem = correctRightIdx >= 0 ? question.questionMetadata.rightItems[correctRightIdx] : '';
                              
                              return (
                                <div key={leftIdx} className="p-2 border border-gray-200 rounded bg-gray-50">
                                  <div className="text-sm text-gray-900">
                                    <span className="font-medium">{leftIdx + 1}.</span> {leftItem}
                                  </div>
                                  {correctRightItem && (
                                    <div className="text-xs text-green-700 mt-1 font-medium">
                                      → Matches: {String.fromCharCode(65 + correctRightIdx)}. {correctRightItem}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                        
                        {/* Column B */}
                        <div>
                          <h4 className="text-sm font-semibold text-gray-900 mb-2">Column B</h4>
                          <div className="space-y-2">
                            {question.questionMetadata.rightItems.map((rightItem: string, rightIdx: number) => (
                              <div key={rightIdx} className="p-2 border border-gray-200 rounded bg-gray-50">
                                <div className="text-sm text-gray-900">
                                  <span className="font-medium">{String.fromCharCode(65 + rightIdx)}.</span> {rightItem}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : question.questionType === 'FillInBlank' && question.questionMetadata && question.questionMetadata.blanks ? (
                    <div className="space-y-3">
                      {question.questionMetadata.blanks.map((blank: any, blankIdx: number) => (
                        <div key={blankIdx} className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-sm font-semibold text-gray-900">Blank #{blankIdx + 1}</span>
                          </div>
                          <div className="space-y-2">
                            {blank.options.map((option: string, optIdx: number) => {
                              const isCorrect = optIdx === blank.correctIndex;
                              return (
                                <div
                                  key={optIdx}
                                  className={`flex items-center space-x-2 p-2 rounded ${
                                    isCorrect
                                      ? 'bg-green-50 border border-green-200'
                                      : 'bg-white border border-gray-200'
                                  }`}
                                >
                                  <span className="text-sm font-medium text-gray-600">
                                    {String.fromCharCode(65 + optIdx)}.
                                  </span>
                                  <span className={`text-sm ${
                                    isCorrect
                                      ? 'text-green-800 font-medium'
                                      : 'text-gray-700'
                                  }`}>
                                    {option}
                                  </span>
                                  {isCorrect && (
                                    <span className="text-xs text-green-600 font-medium">(Correct)</span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (question.questionType === 'ShortAnswer' || question.questionType === 'Essay') ? (
                    /* For ShortAnswer and Essay, show note about automatic grading */
                    <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                      <p className="text-sm text-yellow-900">
                        <span className="font-medium">Note:</span> Answers will be automatically graded by AI based on Question and Description provided.
                      </p>
                    </div>
                  ) : (
                    /* For other question types, show options */
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {question.options.map((option: string, optionIndex: number) => {
                        // Determine if this option is correct based on question type
                        let isCorrect = false;
                        
                        if (question.questionType === 'MultipleSelect') {
                          // For MultipleSelect, parse correctAnswer JSON array
                          if (question.correctAnswer) {
                            try {
                              // Handle both string and already-parsed array
                              let correctIndices;
                              if (typeof question.correctAnswer === 'string') {
                                correctIndices = JSON.parse(question.correctAnswer);
                              } else if (Array.isArray(question.correctAnswer)) {
                                correctIndices = question.correctAnswer;
                              } else {
                                correctIndices = [question.correctOptionIndex];
                              }
                              
                              if (Array.isArray(correctIndices)) {
                                // Check if this option index is in the array of correct indices
                                isCorrect = correctIndices.includes(optionIndex);
                              } else {
                                // Fallback to single correctOptionIndex if not an array
                                isCorrect = optionIndex === question.correctOptionIndex;
                              }
                            } catch (e) {
                              console.error('Error parsing correctAnswer for MultipleSelect:', e, question.correctAnswer);
                              // Fallback to single correctOptionIndex if parsing fails
                              isCorrect = optionIndex === question.correctOptionIndex;
                            }
                          } else {
                            // Fallback to single correctOptionIndex if no correctAnswer
                            isCorrect = optionIndex === question.correctOptionIndex;
                          }
                        } else {
                          // For MCQ and TrueFalse, use correctOptionIndex
                          isCorrect = optionIndex === question.correctOptionIndex;
                        }
                        
                        return (
                          <div
                            key={optionIndex}
                            className={`flex items-center space-x-2 p-2 rounded ${
                              isCorrect
                                ? 'bg-green-50 border border-green-200'
                                : 'bg-gray-50'
                            }`}
                          >
                            <span className="text-sm font-medium text-gray-600">
                              {String.fromCharCode(65 + optionIndex)}.
                            </span>
                            <span className={`text-sm ${
                              isCorrect
                                ? 'text-green-800 font-medium'
                                : 'text-gray-700'
                            }`}>
                              {option}
                            </span>
                            {isCorrect && (
                              <span className="text-xs text-green-600 font-medium">(Correct)</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="flex space-x-2 ml-4">
                  {/* For Draft questions: Show Edit, Approve, and Deny buttons */}
                  {question.status === 'Draft' ? (
                    <>
                      <button
                        onClick={async () => await onEdit(question)}
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Edit question"
                      >
                        <Edit className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleApproveDraft(question)}
                        disabled={approvingQuestionId === question.id}
                        className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors disabled:opacity-50"
                        title="Approve question (change to Operational)"
                      >
                        {approvingQuestionId === question.id ? (
                          <div className="animate-spin rounded-full h-4 w-4 border-2 border-green-600 border-t-transparent"></div>
                        ) : (
                          <CheckCircle className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        onClick={() => handleRejectDraft(question)}
                        disabled={rejectingQuestionId === question.id}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                        title="Reject question (mark as Rejected)"
                      >
                        {rejectingQuestionId === question.id ? (
                          <div className="animate-spin rounded-full h-4 w-4 border-2 border-red-600 border-t-transparent"></div>
                        ) : (
                          <XCircle className="h-4 w-4" />
                        )}
                      </button>
                    </>
                  ) : (
                    /* For Operational questions: Show Edit and Delete buttons */
                    <>
                      <button
                        onClick={async () => await onEdit(question)}
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Edit question"
                      >
                        <Edit className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setDeleteConfirm(question.id)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Delete question"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              </div>
              );
            })}
            </>
          )}
        </div>

        {/* Pagination */}
        {(hasActiveFilters ? filteredTotalPages > 1 : totalPages > 1) && (
          <div className="mt-6 flex items-center justify-between">
            <div className="text-sm text-gray-700">
              Showing {((currentPageToUse - 1) * questionsPerPage) + 1} to {Math.min(currentPageToUse * questionsPerPage, displayTotal)} of {displayTotal} questions
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={() => hasActiveFilters ? handleClientPageChange(currentPageToUse - 1) : onPageChange(currentPageToUse - 1)}
                disabled={currentPageToUse === 1}
                className="p-2 text-gray-500 hover:text-gray-700 disabled:text-gray-300 disabled:cursor-not-allowed rounded-lg hover:bg-gray-100"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              
              {/* Page numbers */}
              <div className="flex items-center space-x-1">
                {Array.from({ length: Math.min(5, filteredTotalPages) }, (_, i) => {
                  let pageNum;
                  if (filteredTotalPages <= 5) {
                    pageNum = i + 1;
                  } else if (currentPageToUse <= 3) {
                    pageNum = i + 1;
                  } else if (currentPageToUse >= filteredTotalPages - 2) {
                    pageNum = filteredTotalPages - 4 + i;
                  } else {
                    pageNum = currentPageToUse - 2 + i;
                  }
                  
                  return (
                    <button
                      key={pageNum}
                      onClick={() => hasActiveFilters ? handleClientPageChange(pageNum) : onPageChange(pageNum)}
                      className={`px-3 py-1 text-sm rounded-lg transition-colors ${
                        pageNum === currentPageToUse
                          ? 'bg-blue-600 text-white'
                          : 'text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
              </div>
              
              <button
                onClick={() => hasActiveFilters ? handleClientPageChange(currentPageToUse + 1) : onPageChange(currentPageToUse + 1)}
                disabled={currentPageToUse === filteredTotalPages}
                className="p-2 text-gray-500 hover:text-gray-700 disabled:text-gray-300 disabled:cursor-not-allowed rounded-lg hover:bg-gray-100"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Alignment batch results modal */}
      {alignmentBatchResults && alignmentBatchResults.length > 0 && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[85vh] overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50">
              <h2 className="text-lg font-semibold text-gray-900">Alignment check results</h2>
              <button
                type="button"
                onClick={closeAlignmentResultsModal}
                className="p-1 text-gray-500 hover:text-gray-700 rounded"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              {alignmentBatchResults.map((r) => {
                const questionText = (() => {
                  const q = questionsForAlignmentLookup.get(r.questionId);
                  const raw = (q?.questionText || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
                  return raw.length > 200 ? raw.slice(0, 200) + '…' : raw;
                })();
                const sel = alignmentApplySelections[r.questionId] ?? {
                  grade: !!r.suggestedGradeId,
                  difficulty: r.suggestedDifficulty != null,
                  dok: r.suggestedDok != null,
                  lexile: r.suggestedLexile != null
                };
                const hasSuggestions = r.suggestedGradeId != null || r.suggestedDifficulty != null || r.suggestedDok != null || r.suggestedLexile != null;
                const hasAnyChecked = sel.grade || sel.difficulty || sel.dok || sel.lexile;
                const applied = alignmentAppliedIds.has(r.questionId);
                const applying = alignmentApplyingId === r.questionId;
                return (
                  <div key={r.questionId} className="border border-gray-200 rounded-lg p-4 bg-gray-50/50">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-sm font-medium text-gray-700">Question ID: {r.questionId}</span>
                      <span className={`text-xs font-medium px-2 py-1 rounded ${
                        r.alignmentStatus === 'aligned' ? 'bg-green-100 text-green-800' :
                        r.alignmentStatus === 'warning' ? 'bg-amber-100 text-amber-800' :
                        r.alignmentStatus === 'misaligned' ? 'bg-red-100 text-red-800' :
                        'bg-gray-100 text-gray-800'
                      }`}>
                        {r.alignmentStatus}
                      </span>
                    </div>
                    {questionText && (
                      <p className="text-sm text-gray-700 mb-2">
                        <b>Question: </b>
                        <b>{questionText}</b>
                      </p>
                    )}
                    {r.alignmentReason && (
                      <p className="text-sm text-gray-600 mb-2">{r.alignmentReason}</p>
                    )}
                    {hasSuggestions && (
                      <div className="space-y-2 mb-3">
                        <p className="text-xs font-medium text-gray-700">Apply suggestions:</p>
                        <div className="flex flex-wrap gap-3">
                          {r.suggestedGrade != null && r.suggestedGradeId != null && (
                            <label className="flex items-center gap-1.5 cursor-pointer text-sm text-gray-600">
                              <input
                                type="checkbox"
                                checked={sel.grade}
                                onChange={(e) => setAlignmentApplySelections(prev => ({
                                  ...prev,
                                  [r.questionId]: { ...(prev[r.questionId] || sel), grade: e.target.checked }
                                }))}
                                className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600"
                              />
                              Grade: <strong>{r.suggestedGrade}</strong>
                            </label>
                          )}
                          {r.suggestedDifficulty != null && (
                            <label className="flex items-center gap-1.5 cursor-pointer text-sm text-gray-600">
                              <input
                                type="checkbox"
                                checked={sel.difficulty}
                                onChange={(e) => setAlignmentApplySelections(prev => ({
                                  ...prev,
                                  [r.questionId]: { ...(prev[r.questionId] || sel), difficulty: e.target.checked }
                                }))}
                                className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600"
                              />
                              Difficulty: <strong>{r.suggestedDifficulty}</strong>
                            </label>
                          )}
                          {r.suggestedDok != null && (
                            <label className="flex items-center gap-1.5 cursor-pointer text-sm text-gray-600">
                              <input
                                type="checkbox"
                                checked={sel.dok}
                                onChange={(e) => setAlignmentApplySelections(prev => ({
                                  ...prev,
                                  [r.questionId]: { ...(prev[r.questionId] || sel), dok: e.target.checked }
                                }))}
                                className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600"
                              />
                              DOK: <strong>{r.suggestedDok}</strong>
                            </label>
                          )}
                          {r.suggestedLexile != null && (
                            <label className="flex items-center gap-1.5 cursor-pointer text-sm text-gray-600">
                              <input
                                type="checkbox"
                                checked={sel.lexile}
                                onChange={(e) => setAlignmentApplySelections(prev => ({
                                  ...prev,
                                  [r.questionId]: { ...(prev[r.questionId] || sel), lexile: e.target.checked }
                                }))}
                                className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600"
                              />
                              Lexile: <strong>{r.suggestedLexile}L</strong>
                            </label>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            type="button"
                            disabled={applying || applied || !hasAnyChecked}
                            onClick={() => handleApplyAlignmentForQuestion(r)}
                            className="px-3 py-1.5 text-sm font-medium rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                          >
                            {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                            {applied ? 'Applied' : applying ? 'Applying…' : 'Apply'}
                          </button>
                          {applied && <span className="text-xs text-green-600 font-medium">Saved as Operational</span>}
                        </div>
                      </div>
                    )}
                    {(r.alignmentStatus === 'misaligned' || r.alignmentStatus === 'warning') && (
                      <div className="pt-3 border-t border-gray-200 mt-3">
                        <p className="text-xs font-medium text-gray-700 mb-2">Refactor question to align with intended grade/DOK:</p>
                        {!remediationByQuestionId[r.questionId] ? (
                          <button
                            type="button"
                            disabled={remediationLoadingQuestionId != null}
                            onClick={() => handleGetRemediationForQuestion(r.questionId)}
                            className="px-3 py-1.5 text-sm font-medium rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 disabled:opacity-50 flex items-center gap-1.5"
                          >
                            {remediationLoadingQuestionId === r.questionId ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Generating…</span>
                              </>
                            ) : (
                              <>
                                <RefreshCw className="h-3.5 w-3.5" />
                                <span>Refactor question (AI remediation)</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <div className="space-y-2">
                            <p className="text-xs font-medium text-gray-600">Refactored question:</p>
                            <div className="p-2 bg-white rounded border border-gray-200 prose prose-sm max-w-none text-gray-800 text-sm" dangerouslySetInnerHTML={{ __html: remediationByQuestionId[r.questionId].remediatedQuestionText }} />
                            <button
                              type="button"
                              disabled={applyingRemediationQuestionId != null}
                              onClick={() => handleApplyRemediationForQuestion(r)}
                              className="px-3 py-1.5 text-sm font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 flex items-center gap-1.5"
                            >
                              {applyingRemediationQuestionId === r.questionId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                              {applyingRemediationQuestionId === r.questionId ? 'Applying…' : 'Apply remediation'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex justify-end">
              <button
                type="button"
                onClick={closeAlignmentResultsModal}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 max-w-md w-full">
            <div className="flex items-center space-x-3 mb-4">
              <div className="p-2 bg-red-100 rounded-full">
                <AlertTriangle className="h-6 w-6 text-red-600" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Delete Question</h3>
                <p className="text-gray-600">This action cannot be undone.</p>
              </div>
            </div>
            <div className="flex justify-end space-x-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                disabled={deleting}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 flex items-center space-x-2"
              >
                {deleting && (
                  <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></div>
                )}
                <span>Delete</span>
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
          setTempFilterCompetencies(competencies);
          setShowCompetencySelector(false);
        }}
        selectedCompetencies={tempFilterCompetencies}
      />
    </div>
  );
};

export default QuestionList;