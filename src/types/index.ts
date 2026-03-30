export interface User {
  id: number;
  username: string;
  role: 'admin' | 'student' | 'reviewer' | 'school' | 'teacher' | 'regional' | 'superintendent';
  firstName?: string;
  lastName?: string;
  profilePicture?: string;
  school?: {
    id: number;
    name: string;
  };
  grade?: {
    id: number;
    name: string;
    display_name: string;
    level: number;
  };
}

export interface Teacher {
  id: number;
  username: string;
  firstName?: string;
  lastName?: string;
  role: 'teacher';
  school: {
    id: number;
    name: string;
  };
  grades: Array<{
    id: number;
    name: string;
  }>;
  createdAt?: string;
}

export interface AssessmentSubmission {
  id: number;
  student_id: number;
  subject_name: string;
  first_name: string;
  last_name: string;
  username: string;
  rit_score: number;
  correct_answers: number;
  total_questions: number;
  date_taken: string;
  duration_minutes: number;
  assessment_mode: string;
  year: number;
  assessment_period: string;
}

export interface Subject {
  id: number;
  name: string;
  description?: string;
}

export interface Region {
  id: number;
  name: string;
  code?: string;
  description?: string;
  created_at?: string;
}

export interface SchoolType {
  id: number;
  name: string;
  created_at?: string;
}

export interface School {
  id: number;
  name: string;
  address?: string;
  country?: string;
  state?: string;
  city?: string;
  lat?: number;
  lng?: number;
  contact_email?: string;
  contact_phone?: string;
  school_type_id?: number | null;
  school_type?: string;
  created_at?: string;
  regions?: Region[];
}

export interface Grade {
  id: number;
  name: string;
  display_name: string;
  grade_level?: number | null;
  description?: string;
  is_active: boolean;
  created_at?: string;
}

export interface PaginationInfo {
  currentPage: number;
  totalPages: number;
  total?: number; // For competencies
  totalQuestions?: number; // For questions (backward compatibility)
  limit?: number; // For competencies
  questionsPerPage?: number; // For questions (backward compatibility)
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export type QuestionType = 'MCQ' | 'TrueFalse' | 'Matching' | 'FillInBlank' | 'ShortAnswer' | 'Essay' | 'MultipleSelect';

/** Source of the per-question time estimate (future use) */
export type TimeSource = 'author' | 'AI' | 'empirical';

/** Blueprint requirement - specifies how many questions needed from a standard */
export interface BlueprintRequirement {
  id: string; // Unique ID for this requirement
  standard?: string; // Standard code (e.g., "RL.4.1", "CCSS.ELA-LITERACY.RL.4.1") - optional for requirements based on other criteria
  count: number; // Number of questions needed
  dokLevel?: number | number[]; // Optional: specific DOK level(s)
  questionType?: QuestionType | QuestionType[]; // Optional: specific question type(s)
  difficultyRange?: { min: number; max: number }; // Optional: difficulty range
  standardFocus?: string; // Optional: specific standard focus
}

/** Blueprint - template for assessment question selection */
export interface Blueprint {
  id: string;
  name: string;
  requirements: BlueprintRequirement[];
  totalQuestions: number; // Sum of all requirement counts
}

export interface Question {
  id: number;
  subjectId: number;
  gradeId: number;
  questionText: string;
  options: string[];
  correctOptionIndex: number;
  difficultyLevel: number;
  dokLevel?: number; // Depth of Knowledge level (1-4)
  standard?: string; // Standard identifier (e.g., NGSS, CGSA)
  /** Sub-parameter/focus area within the standard (e.g., "evidence", "inference", "modeling") - suggested by AI or set by author */
  standardFocus?: string;
  contentFocus?: string; // Content Focus description - parameters for DOK level used in AI grading
  /** Feedback message shown when student answers correctly */
  feedbackCorrect?: string;
  /** Feedback message shown when student answers incorrectly (or common misconceptions) */
  feedbackIncorrect?: string;
  questionType?: QuestionType;
  correctAnswer?: string; // For non-MCQ types
  questionMetadata?: any; // For complex question types (e.g., FillInBlank blanks structure)
  /** Expected time in seconds to answer (mandatory for duration intelligence) */
  expectedTimeSec: number;
  /** Optional cap for section-timed modes (future) */
  maxTimeSec?: number;
  /** Optional: author | AI | empirical (future) */
  timeSource?: TimeSource;
  /** Question lifecycle status: Draft, Operational, Rejected, Retired */
  status?: 'Draft' | 'Operational' | 'Rejected' | 'Retired';
  /** Lexile measure (K12: ~0–1700L). Single value per question; used for English/Reading. */
  lexile?: number | null;
  /** AI alignment check: when last run */
  alignmentCheckedAt?: string | null;
  /** aligned | warning | misaligned | error */
  alignmentStatus?: string | null;
  /** AI explanation: what is wrong / why (not) appropriate */
  alignmentReason?: string | null;
  /** AI-recommended difficulty (100–350) */
  alignmentSuggestedDifficulty?: number | null;
  /** AI-recommended DOK (1–4) */
  alignmentSuggestedDok?: number | null;
  /** AI-suggested Lexile (English only) */
  alignmentSuggestedLexile?: number | null;
  /** AI-suggested grade (content-appropriate grade level) */
  alignmentSuggestedGradeId?: number | null;
  alignmentSuggestedGradeName?: string | null;
  createdBy?: number;
  createdAt?: string;
  createdByUsername?: string;
  gradeName?: string;
  subjectName?: string;
  comp_code?: string; // Competency code from primary competency
  competencies?: Array<{
    id: number;
    code: string;
    name: string;
  }>;
}

export interface FillInBlankData {
  blanks: Array<{
    options: string[];
    correctIndex: number;
  }>;
}

export interface Assessment {
  id: number;
  studentId: number;
  subjectId: number;
  assessmentPeriod: 'BOY' | 'EOY';
  ritScore?: number;
  correctAnswers?: number;
  totalQuestions: number;
  dateTaken: string;
  durationMinutes?: number;
  year: number;
  subjectName?: string;
  assignmentName?: string;
  // Support snake_case from backend
  rit_score?: number;
  correct_answers?: number;
  total_questions?: number;
  date_taken?: string;
  duration_minutes?: number;
  assessment_period?: 'BOY' | 'EOY';
  assignment_name?: string;
  assignment_id?: number;
  /** IRT-estimated Lexile (English only). */
  estimatedLexile?: number;
  estimated_lexile?: number;
  estimated_lexile_low?: number;
  estimated_lexile_high?: number;
}

export interface AssessmentQuestion {
  id: number;
  text: string;
  options: string[];
  questionNumber: number;
  totalQuestions: number;
  questionType?: 'MCQ' | 'TrueFalse' | 'MultipleSelect' | 'Matching' | 'FillInBlank' | 'ShortAnswer' | 'Essay';
  questionMetadata?: any; // For FillInBlank and other complex types
}

export interface AssessmentResponse {
  completed: boolean;
  isCorrect?: boolean;
  ritScore?: number;
  correctAnswers?: number;
  totalQuestions?: number;
  duration?: number;
  assessmentId?: number;
  question?: AssessmentQuestion;
}

export interface StartAssessmentResponse {
  assessmentId: number;
  timeLimitMinutes: number;
  question: AssessmentQuestion;
}

export interface AssessmentResult {
  questionNumber: number;
  isCorrect: boolean;
  difficulty: number;
  questionText: string;
  questionType?: string;
  options: string[];
  questionMetadata?: any; // For FillInBlank, Matching, etc.
  selectedAnswer: number | string | number[]; // Can be number for MCQ, string for Short Answer/Essay, or array for MultipleSelect/FillInBlank/Matching
  formattedSelectedAnswer?: string; // Formatted display string for the selected answer
  correctAnswer: number | string | number[];
  formattedCorrectAnswer?: string; // Formatted display string for the correct answer
  aiGradingResult?: {
    correct: number; // 1 or 0
    reason: string; // Explanation
  };
  feedbackCorrect?: string; // Feedback shown when answer is correct
  feedbackIncorrect?: string; // Feedback shown when answer is incorrect
  /** DOK level (1-4) from question, for DOK breakdown report */
  dokLevel?: number;
  /** Standard code (e.g. CCSS.RL.5.2) from question, for standards-level report */
  standard?: string;
  /** Competency name from linked competency (for standards table display) */
  competencyName?: string;
  /** Competency code from linked competency */
  competencyCode?: string;
}

export interface DifficultyProgression {
  questionNumber: number;
  difficulty: number;
  isCorrect: boolean;
}

export interface GrowthDataPoint {
  period: string;
  year: number;
  assessmentPeriod: string;
  ritScore: number;
  dateTaken: string;
  studentId?: number; // Optional: for grouping multiple students
  student_id?: number; // Optional: alternative property name from backend
  schoolId?: number; // Optional: for grouping multiple schools
  school_id?: number; // Optional: alternative property name from backend
}

export interface ClassAverageDataPoint {
  period: string;
  year: number;
  assessmentPeriod: string;
  averageRITScore: number;
  studentCount: number;
}

export interface PeriodDistribution {
  period: string;
  year: number;
  assessmentPeriod: string;
  totalStudents: number;
  distributions: {
    red: number;
    orange: number;
    yellow: number;
    green: number;
    blue: number;
  };
}

export interface GrowthOverTimeData {
  subjectName: string;
  schoolName?: string;
  gradeName?: string;
  studentScores: GrowthDataPoint[];
  classAverages: ClassAverageDataPoint[];
  schoolAverages?: ClassAverageDataPoint[];
  districtAverages?: ClassAverageDataPoint[];
  periodDistributions: PeriodDistribution[];
  comparisons?: {
    latestYear: number | null;
    districtGrowth: number | null;
    yoyGrowthBySchool: Array<{
      schoolId: number;
      schoolName: string;
      boyAvg: number | null;
      eoyAvg: number | null;
      growth: number | null;
    }>;
    bandShiftBySchool: Array<{
      schoolId: number;
      schoolName: string;
      boy?: { red: number; orange: number; yellow: number; green: number; blue: number };
      eoy?: { red: number; orange: number; yellow: number; green: number; blue: number };
    }>;
    gradeComparisons: Array<{
      gradeId: number;
      gradeName: string;
      gradeLevel: number | null;
      bySchool: Array<{
        schoolId: number;
        schoolName: string;
        boyAvg: number | null;
        eoyAvg: number | null;
        growth: number | null;
        studentCount: number;
      }>;
    }>;
  };
  totalAssessments: number;
}

export interface DetailedAssessmentResults {
  assessment: {
    id: number;
    subjectId: number;
    subjectName: string;
    period: string;
    year: number;
    dateTaken: string;
    duration: number;
    mode?: 'Standard' | 'Adaptive';
    archetype?: string;
    archetypeDescription?: string;
  };
  statistics: {
    totalQuestions: number;
    correctAnswers: number;
    incorrectAnswers: number;
    previousRIT: number | null;
    currentRIT: number;
    accuracy: number;
    /** IRT-estimated Lexile (English only). */
    estimatedLexile?: number;
    estimatedLexileLow?: number;
    estimatedLexileHigh?: number;
  };
  responses: AssessmentResult[];
  difficultyProgression: DifficultyProgression[];
  /** Standards-level performance from questions_competencies (all competencies per question, with parent roll-up). */
  standardsLevelPerformance?: StandardsLevelRow[];
  previousAssessment: {
    ritScore: number;
    dateTaken: string;
    period: string;
    year: number;
  } | null;
  competencyScores?: CompetencyScore[];
}

export interface StandardsLevelRow {
  competencyId: number;
  parentId: number | null;
  code: string;
  name: string;
  attempted: number;
  correct: number;
  pct: number;
  band: string;
  suggestedAction: string;
  isParentRow: boolean;
}

export interface DashboardData {
  subjectId: number;
  subjectName: string;
  assessments: Assessment[];
}

export interface GradeSection {
  id: number;
  grade_id: number;
  name: string;
  display_name: string;
  description?: string;
  is_active: boolean;
  created_at?: string;
}

export interface AssessmentConfiguration {
  id: number;
  gradeId: number;
  subjectId: number;
  timeLimitMinutes: number;
  questionCount: number;
  isActive: boolean;
  defaultMode?: 'Standard' | 'Adaptive';
  createdAt?: string;
  updatedAt?: string;
  gradeName?: string;
  subjectName?: string;
}

/** Assignment/assessment-level duration fields (from per-question times) */
export interface AssignmentDurationInfo {
  computedDurationSec?: number | null;
  targetDurationSec?: number | null;
  bufferPercent?: number | null;
}

export interface CompetencyScore {
  id: number;
  competencyId: number;
  parentId?: number | null;
  competencyCode: string;
  competencyName: string;
  questionsAttempted: number;
  questionsCorrect: number;
  rawScore: number;
  weightedScore: number;
  finalScore: number;
  feedbackType: 'strong' | 'neutral' | 'growth';
  feedbackText: string;
  dateCalculated: string;
}

export interface CompetencyGrowthData {
  competencyId: number;
  competencyCode: string;
  competencyName: string;
  scores: Array<{
    assessmentId: number;
    assessmentPeriod: string;
    year: number;
    dateTaken: string;
    finalScore: number;
    feedbackType: 'strong' | 'neutral' | 'growth';
  }>;
  averageScore: number;
  growthTrend: 'improving' | 'declining' | 'stable';
  overallFeedback: string;
}

export interface AdminStats {
  totalQuestions: number;
  totalStudents: number;
  totalAssessments: number;
  totalSchools?: number;
  difficultyDistribution: Array<{
    difficulty_range: string;
    count: number;
  }>;
  subjectDistribution: Array<{
    name: string;
    question_count: number;
  }>;
  subjectAssessmentCounts?: Array<{
    name: string;
    assessment_count: number;
  }>;
  dokDistribution?: Array<{
    dok_level: number;
    label: string;
    count: number;
  }>;
  competencyDistribution?: Array<{
    id: number;
    code: string;
    name: string;
    subjectId?: number | null;
    subjectName?: string | null;
    question_count: number;
  }>;
  lexileDistribution?: Array<{
    lexile_range: string;
    count: number;
  }>;
  gradePerformance?: Array<{
    id: number;
    display_name: string;
    grade_level: number | null;
    average_rit_score: number;
    performance_percentage: number;
    assessment_count: number;
    student_count: number;
  }>;
  trends?: {
    questions: {
      percentage: number;
      direction: 'up' | 'down';
    };
    students: {
      percentage: number;
      direction: 'up' | 'down';
    };
    assessments: {
      percentage: number;
      direction: 'up' | 'down';
    };
    schools: {
      percentage: number;
      direction: 'up' | 'down';
    };
  };
}

export interface Competency {
  id: number;
  parent_id?: number | null;
  code: string;
  name: string;
  description?: string;
  strong_description?: string | null;
  neutral_description?: string | null;
  growth_description?: string | null;
  strong_threshold?: number | null;
  neutral_threshold?: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CompetencyStats {
  id: number;
  code: string;
  name: string;
  questions_linked: number;
  students_assessed: number;
  average_score: number;
  strong_count: number;
  neutral_count: number;
  growth_count: number;
}