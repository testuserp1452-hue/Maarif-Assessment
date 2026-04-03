import axios from 'axios';
import { Subject, Question, Assessment, AssessmentResponse, DashboardData, AdminStats, School, Grade, AssessmentConfiguration, Competency, CompetencyStats, PaginationInfo, StartAssessmentResponse, AssessmentSubmission } from '../types';


const API_BASE_URL = 'http://localhost:5000/api';
// const API_BASE_URL = 'https://app.legato-metronome.com/api/';


const api = axios.create({
  baseURL: API_BASE_URL,
});

// Add auth token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});




// Handle auth errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // On 401 (unauthorized), clear auth and send back to login.
    // On 403 (forbidden), keep the user logged in so role-restricted pages
    // can show an appropriate error without forcing logout.
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  login: async (username: string, password: string) => {
    const response = await api.post('/auth/login', { username, password });
    return response.data;
  },

  register: async (userData: {
    username: string;
    password: string;
    role: 'admin' | 'student';
    firstName?: string;
    lastName?: string;
  }) => {
    const response = await api.post('/auth/register', userData);
    return response.data;
  },

  verifyToken: async () => {
    const response = await api.get('/auth/verify');
    return response.data;
  }
};

export const subjectsAPI = {
  getAll: async (): Promise<Subject[]> => {
    const response = await api.get('/subjects');
    return response.data;
  },

  getById: async (id: number): Promise<Subject> => {
    const response = await api.get(`/subjects/${id}`);
    return response.data;
  },

  create: async (subjectData: { name: string; description?: string }) => {
    const response = await api.post('/subjects', subjectData);
    return response.data;
  },

  update: async (id: number, subjectData: { name: string; description?: string }) => {
    const response = await api.put(`/subjects/${id}`, subjectData);
    return response.data;
  },

  delete: async (id: number) => {
    const response = await api.delete(`/subjects/${id}`);
    return response.data;
  }
};

export const adminAPI = {
  createQuestion: async (questionData: {
    subjectId: number;
    gradeId: number;
    questionText: string;
    questionType?: 'MCQ' | 'TrueFalse' | 'Matching' | 'FillInBlank' | 'ShortAnswer' | 'Essay' | 'MultipleSelect';
    options?: string[];
    correctOptionIndex?: number;
    correctAnswer?: string; // For True/False and other non-MCQ types
    questionMetadata?: any; // For FillInBlank and other complex types
    difficultyLevel: number;
    dokLevel?: number; // Depth of Knowledge level (1-4)
    competencies?: Array<{ id: number }>;
    lexile?: number | null; // K12 Lexile measure (0–1700L); used for English
  }) => {
    const response = await api.post('/admin/questions', questionData);
    return response.data;
  },

  getQuestions: async (subjectId: number, page: number = 1, limit: number = 20, gradeId?: number | null, status?: string): Promise<{ questions: Question[], pagination: PaginationInfo }> => {
    const params = new URLSearchParams();
    params.append('page', page.toString());
    params.append('limit', limit.toString());
    if (gradeId !== null && gradeId !== undefined) {
      params.append('gradeId', gradeId.toString());
    }
    if (status) {
      params.append('status', status);
    }
    const response = await api.get(`/admin/questions/${subjectId}?${params}`);
    return response.data;
  },

  getQuestion: async (questionId: number): Promise<Question> => {
    const response = await api.get(`/admin/question/${questionId}`);
    return response.data;
  },

  /** Batch check question alignment (grade/difficulty/DOK; Lexile for English). Max 50 per request. */
  checkQuestionAlignmentBatch: async (questionIds: number[]): Promise<{ results: Array<{ questionId: number; alignmentStatus: string; alignmentReason: string | null; suggestedDifficulty: number | null; suggestedDok: number | null; suggestedLexile: number | null; suggestedGrade: string | null; suggestedGradeId: number | null }>; updated: number }> => {
    const response = await api.post('/admin/questions/check-alignment-batch', { questionIds });
    return response.data;
  },

  /** Get AI-refactored question aligned to the question's intended grade/DOK/difficulty/Lexile. Returns canRefactor: false with reason if refactoring cannot meet target. */
  remediateQuestion: async (questionId: number): Promise<{
    canRefactor?: boolean;
    reason?: string;
    remediatedQuestionText?: string;
    remediatedOptions?: string[] | null;
    remediatedCorrectAnswer?: string | null;
    remediatedFeedbackCorrect?: string | null;
    remediatedFeedbackIncorrect?: string | null;
  }> => {
    const response = await api.post(`/admin/questions/${questionId}/remediate`);
    return response.data;
  },

  /** Refactor a duplicate question (not yet saved) so it becomes unique. Pass question payload; returns refactored text/options. */
  refactorDuplicateQuestion: async (payload: {
    questionText: string;
    questionType?: string;
    options?: string[];
    correctAnswer?: string | null;
    gradeId?: number;
    gradeName?: string;
    subjectId?: number;
    subjectName?: string;
  }): Promise<{
    remediatedQuestionText: string;
    remediatedOptions?: string[];
    remediatedCorrectAnswer?: string;
  }> => {
    const response = await api.post('/admin/questions/refactor-duplicate', payload);
    return response.data;
  },

  updateQuestion: async (questionId: number, questionData: {
    subjectId: number;
    gradeId: number;
    questionText: string;
    questionType?: 'MCQ' | 'TrueFalse' | 'Matching' | 'FillInBlank' | 'ShortAnswer' | 'Essay' | 'MultipleSelect';
    options?: string[];
    correctOptionIndex?: number;
    correctAnswer?: string; // For True/False and other non-MCQ types
    questionMetadata?: any; // For FillInBlank and other complex types
    difficultyLevel: number;
    dokLevel?: number; // Depth of Knowledge level (1-4)
    competencies?: Array<{ id: number }>;
    status?: 'Draft' | 'Operational' | 'Rejected' | 'Retired';
    standard?: string;
    standardFocus?: string;
    contentFocus?: string;
    feedbackCorrect?: string;
    feedbackIncorrect?: string;
    expectedTimeSec?: number;
    maxTimeSec?: number;
    timeSource?: 'author' | 'AI' | 'empirical';
    lexile?: number | null; // K12 Lexile measure (0–1700L); used for English
  }) => {
    const response = await api.put(`/admin/questions/${questionId}`, questionData);
    return response.data;
  },

  deleteQuestion: async (questionId: number) => {
    const response = await api.delete(`/admin/questions/${questionId}`);
    return response.data;
  },

  importQuestionsFromCSV: async (csvData: any[]) => {
    const response = await api.post('/admin/questions/import-csv', { csvData });
    return response.data;
  },

  generateQuestions: async (params: {
    subjectId: number;
    gradeId: number;
    questionTypes: Array<{ type: string; count: number }>;
    dokLevels: number[] | ['all'];
    standard?: string;
    contextTopic?: string;
    totalQuestions: number;
    difficultyRange?: string;
    imagesAllowed?: boolean;
    constraints?: string;
    /** K12 Lexile range for English: min and max (e.g. 400, 600). Required when subject is English. */
    lexileMin?: number;
    lexileMax?: number;
    /** If provided, only these competencies are used for generation; questions are aligned to their name/description and each question linked to max 1-3 of these. */
    competencyIds?: number[];
  }) => {
    const response = await api.post('/admin/questions/generate-ai', params);
    return response.data;
  },

  getStats: async (): Promise<AdminStats> => {
    const response = await api.get('/admin/stats');
    return response.data;
  },

  getTopPerformingSchools: async (limit: number = 10) => {
    const response = await api.get(`/admin/top-performing-schools?limit=${limit}`);
    return response.data;
  },

  getSchoolComparison: async () => {
    const response = await api.get('/admin/school-comparison');
    return response.data;
  },

  getStudentDistributionByGrade: async (schoolId?: number) => {
    const params = schoolId ? { schoolId } : {};
    const response = await api.get('/admin/student-distribution-by-grade', { params });
    return response.data;
  },

  getTeacherDistributionByGrade: async (schoolId?: number) => {
    const params = schoolId ? { schoolId } : {};
    const response = await api.get('/admin/teacher-distribution-by-grade', { params });
    return response.data;
  },

  getDistributionData: async () => {
    const response = await api.get('/admin/distribution-data');
    return response.data;
  },

  getGradeWisePerformance: async (schoolId?: number) => {
    const url = schoolId 
      ? `/admin/grade-wise-performance?schoolId=${schoolId}`
      : '/admin/grade-wise-performance';
    const response = await api.get(url);
    return response.data;
  },

  getAssessmentCompletionByGrade: async (schoolId?: number) => {
    const url = schoolId 
      ? `/admin/assessment-completion-by-grade?schoolId=${schoolId}`
      : '/admin/assessment-completion-by-grade';
    const response = await api.get(url);
    return response.data;
  },

  getCompletionRateBySchoolType: async () => {
    const response = await api.get('/admin/completion-rate-by-school-type');
    return response.data;
  },

  getMonthlyTrends: async (months: number = 6, schoolId?: number) => {
    const params = new URLSearchParams({ months: months.toString() });
    if (schoolId) params.append('schoolId', schoolId.toString());
    const response = await api.get(`/admin/monthly-trends?${params}`);
    return response.data;
  },

  getSubmissions: async (params?: {
    page?: number;
    limit?: number;
    subject?: string;
    student?: string;
    search?: string;
  }): Promise<{ submissions: AssessmentSubmission[], pagination: PaginationInfo }> => {
    const searchParams = new URLSearchParams();
    if (params?.page) searchParams.append('page', params.page.toString());
    if (params?.limit) searchParams.append('limit', params.limit.toString());
    if (params?.subject && params.subject !== 'all') searchParams.append('subject', params.subject);
    if (params?.student && params.student !== 'all') searchParams.append('student', params.student);
    if (params?.search) searchParams.append('search', params.search);
    
    const response = await api.get(`/admin/submissions?${searchParams}`);
    return response.data;
  },

  getAssessmentResponses: async (assessmentId: number): Promise<any> => {
    const response = await api.get(`/admin/assessments/${assessmentId}/responses`);
    return response.data;
  },

  overrideGrade: async (assessmentId: number, questionId: number, data: {
    isCorrect: boolean;
    overrideReason: string;
  }): Promise<any> => {
    const response = await api.put(`/admin/assessments/${assessmentId}/questions/${questionId}/override-grade`, data);
    return response.data;
  },

  getLexileProgression: async (assessmentId: number): Promise<{
    progression: Array<{ questionOrder: number; lexileAfter: number; thetaAfter: number; questionLexile: number; isCorrect: number }>;
    questionCount?: number;
    estimatedLexile: number | null;
    estimatedLexileLow: number | null;
    estimatedLexileHigh: number | null;
    midpoint: number;
    scale: number;
  } | null> => {
    const response = await api.get(`/admin/assessments/${assessmentId}/lexile-progression`);
    return response.data;
  },

  getStudentLatestLexileAssessment: async (studentId: number): Promise<{
    id: number;
    estimatedLexile: number;
    estimatedLexileLow: number | null;
    estimatedLexileHigh: number | null;
    subjectId: number;
    subjectName: string;
    assessmentPeriod: string;
    year: number;
  } | null> => {
    try {
      const response = await api.get(`/admin/students/${studentId}/latest-lexile-assessment`);
      return response.data;
    } catch {
      return null;
    }
  },

  getStudents: async (): Promise<Array<{id: number, username: string, firstName?: string, lastName?: string}>> => {
    const response = await api.get('/admin/students');
    return response.data;
  },

  getStudentGrowth: async (studentId: number, subjectId: number) => {
    const response = await api.get(`/admin/students/${studentId}/growth/${subjectId}`);
    return response.data;
  },
  
  // Analytics APIs
  getSubjectPerformance: async (filters?: { schoolId?: number; schoolIds?: number[]; gradeId?: number; gradeIds?: number[]; year?: number }) => {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    if (filters?.schoolIds) {
      filters.schoolIds.forEach(id => params.append('schoolIds', id.toString()));
    }
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.gradeIds?.length) {
      filters.gradeIds.forEach(id => params.append('gradeIds', id.toString()));
    }
    if (filters?.year) params.append('year', filters.year.toString());
    params.append('_t', Date.now().toString());
    const response = await api.get(`/admin/analytics/subject-performance?${params}`, {
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' }
    });
    return response.data;
  },
  
  getAchievementGaps: async (filters?: { schoolId?: number; gradeId?: number; year?: number }) => {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.year) params.append('year', filters.year.toString());
    const response = await api.get(`/admin/analytics/achievement-gaps?${params}`);
    return response.data;
  },
  
  getCompetencyMastery: async (filters?: { schoolId?: number; schoolIds?: number[]; gradeId?: number; subjectId?: number; year?: number; parentId?: number | null }) => {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    if (filters?.schoolIds?.length) filters.schoolIds.forEach(id => params.append('schoolIds', id.toString()));
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.year) params.append('year', filters.year.toString());
    if (filters?.parentId !== undefined) {
      // Handle null case for first-level competencies
      if (filters.parentId === null) {
        params.append('parentId', 'null');
      } else {
        params.append('parentId', filters.parentId.toString());
      }
    }
    // Add timestamp to prevent caching for analytics data
    params.append('_t', Date.now().toString());
    const response = await api.get(`/admin/analytics/competency-mastery?${params}`, {
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
      }
    });
    return response.data;
  },

  postCompetencyChartSummary: async (payload: { mode?: 'schools' | 'grades' | 'single'; entityAName: string; entityBName?: string; competencies: Array<{ code: string; name?: string; pctA: number; pctB?: number }> }) => {
    const response = await api.post<{ summary: string }>('/admin/analytics/competency-summary', payload);
    return response.data;
  },

  postCompetencyOverviewInterpretations: async (payload: {
    items: Array<{ competencyId: number; competencyCode: string; competencyName: string; scorePct: number }>;
    context?: { schoolNames?: string[]; gradeName?: string; subjectName?: string };
  }) => {
    const response = await api.post<{ interpretations: Record<number, string> }>('/admin/analytics/competency-overview-interpretations', payload);
    return response.data;
  },

  postCompetencyActionables: async (payload: {
    context?: { schoolNames?: string[]; gradeName?: string; subjectName?: string };
    frameworkName?: string;
    frameworkCode?: string;
    competencySummary?: string;
  }) => {
    const response = await api.post<{ actionables: string[] }>('/admin/analytics/competency-actionables', payload);
    return response.data;
  },

  getDokReport: async (filters?: { schoolId?: number; schoolIds?: number[]; gradeId?: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    if (filters?.schoolIds?.length) filters.schoolIds.forEach(id => params.append('schoolIds', id.toString()));
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    params.append('_t', Date.now().toString());
    const response = await api.get<{
      dokLevels: Array<{ dokLevel: number; total: number; correct: number; pct: number }>;
      dokBySchool?: Array<{ schoolId: number; schoolName: string; dokLevels: Array<{ dokLevel: number; total: number; correct: number; pct: number }> }>;
    }>(`/admin/analytics/dok-report?${params}`, {
      headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache', Expires: '0' }
    });
    return response.data;
  },

  postDokChartSummary: async (payload: { mode?: 'schools' | 'single'; entityAName: string; entityBName?: string; dokLevels: Array<{ level?: number; dokLevel?: number; name?: string; pctA: number; pctB?: number }> }) => {
    const response = await api.post<{ summary: string }>('/admin/analytics/dok-summary', payload);
    return response.data;
  },

  getDifficultyBandReport: async (filters?: { schoolId?: number; schoolIds?: number[]; gradeId?: number; gradeIds?: number[]; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    if (filters?.schoolIds?.length) filters.schoolIds.forEach(id => params.append('schoolIds', id.toString()));
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.gradeIds?.length) filters.gradeIds.forEach(id => params.append('gradeIds', id.toString()));
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    params.append('_t', Date.now().toString());
    const response = await api.get<{
      bands: Array<{ band: string; total: number; correct: number; pct: number }>;
      bandsBySchool?: Array<{ schoolId: number; schoolName: string; bands: Array<{ band: string; total: number; correct: number; pct: number }> }>;
      bandsByGrade?: Array<{ gradeId: number; gradeName: string; bands: Array<{ band: string; total: number; correct: number; pct: number }> }>;
    }>(`/admin/analytics/difficulty-band-report?${params}`, {
      headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache', Expires: '0' }
    });
    return response.data;
  },

  getLexileDistribution: async (filters?: { schoolId?: number; schoolIds?: number[]; gradeId?: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    if (filters?.schoolIds?.length) filters.schoolIds.forEach(id => params.append('schoolIds', id.toString()));
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    params.append('_t', Date.now().toString());
    const response = await api.get<{
      lexile: { n: number; median: number | null; p25: number | null; p75: number | null; atBenchmarkPct: number | null; benchmarkMin?: number; benchmarkMax?: number; gradeLevel?: number } | null;
      lexileBySchool?: Array<{ schoolId: number; schoolName: string; n: number; median: number | null; p25: number | null; p75: number | null; atBenchmarkPct: number | null }>;
      lexileBandDistribution?: Array<{ band: string; bandOrder?: number; district: number; [schoolName: string]: string | number | undefined }>;
      gradeLevel?: number | null;
      benchmarkMin?: number | null;
      benchmarkMax?: number | null;
      message?: string;
    }>(`/admin/analytics/lexile-distribution?${params}`, {
      headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache', Expires: '0' }
    });
    return response.data;
  },

  /** Lexile aggregate by grade and school (no grade filter). For "Median vs Benchmark Floor" and "Benchmark Gap" when no grade selected. */
  getLexileAggregate: async (filters?: { schoolId?: number; schoolIds?: number[]; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    if (filters?.schoolIds?.length) filters.schoolIds.forEach(id => params.append('schoolIds', id.toString()));
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    params.append('_t', Date.now().toString());
    const response = await api.get<{
      grades: Array<{
        gradeId: number | null;
        gradeLevel: number;
        displayName: string;
        benchmarkMin: number;
        benchmarkMax: number;
        benchmarkFloor: number;
        benchmarkTarget: number;
        district: { n: number; median: number | null; atBenchmarkPct: number | null };
        bySchool: Array<{ schoolId: number; schoolName: string; n: number; median: number | null; atBenchmarkPct: number }>;
      }>;
      totalStudentsEla: number;
      message?: string;
    }>(`/admin/analytics/lexile-aggregate?${params}`, {
      headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache', Expires: '0' }
    });
    return response.data;
  },

  /** Lexile growth over time (median by assessment period) for a single grade. */
  getLexileGrowthOverTime: async (filters?: { schoolId?: number; schoolIds?: number[]; gradeId?: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    if (filters?.schoolIds?.length) filters.schoolIds.forEach(id => params.append('schoolIds', id.toString()));
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    params.append('_t', Date.now().toString());
    const response = await api.get<{
      gradeLevel: number | null;
      benchmarkFloor: number | null;
      benchmarkTarget: number | null;
      periods: Array<{
        year: number;
        assessmentPeriod: string;
        label: string;
        district: { n: number; median: number | null };
        bySchool?: Array<{ schoolId: number; schoolName: string; n: number; median: number | null }>;
      }>;
      message?: string;
    }>(`/admin/analytics/lexile-growth-over-time?${params}`, {
      headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache', Expires: '0' }
    });
    return response.data;
  },

  postLexileChartSummary: async (payload: {
    mode?: 'schools' | 'single';
    entityAName: string;
    entityBName?: string;
    single?: { median: number; p25: number; p75: number; atBenchmarkPct?: number | null };
    schools?: Array<{ schoolName: string; n: number; median: number | null; p25: number | null; p75: number | null; atBenchmarkPct: number | null }>;
    benchmarkMin?: number;
    benchmarkMax?: number;
  }) => {
    const response = await api.post<{ summary: string }>('/admin/analytics/lexile-summary', payload);
    return response.data;
  },

  getCompetencyGrowth: async (filters?: { schoolId?: number; gradeId?: number; subjectId?: number; competencyId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.competencyId) params.append('competencyId', filters.competencyId.toString());
    const response = await api.get(`/admin/analytics/competency-growth?${params}`);
    return response.data;
  },
  
  getGrowthData: async (filters?: { 
    schoolId?: number; 
    gradeId?: number; 
    studentId?: number; 
    subjectId?: number;
    schoolIds?: number[];
    gradeIds?: number[];
    studentIds?: number[];
    subjectIds?: number[];
  }) => {
    // Use POST to avoid huge querystrings (hosted proxies often cap URL size)
    const response = await api.post('/admin/analytics/growth-data', filters || {});
    return response.data;
  },

  uploadFile: async (formData: FormData) => {
    const response = await api.post('/uploads/file', formData, {
      headers: {
        'Content-Type': 'multipart/form-data'
      }
    });
    return response.data;
  },

  getSubjectWiseAssignmentReport: async (filters?: {
    subjectId?: number;
    gradeId?: number;
    schoolId?: number;
  }) => {
    const params = new URLSearchParams();
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    const response = await api.get(`/admin/subject-wise-assignment-report?${params}`);
    return response.data;
  },

  getSubjectWiseQuestionReport: async (filters?: {
    subjectId?: number | 'all';
    questionType?: string;
    dokLevel?: number | 'all';
  }) => {
    const params = new URLSearchParams();
    if (filters?.subjectId != null && filters.subjectId !== 'all') params.append('subjectId', String(filters.subjectId));
    if (filters?.questionType && filters.questionType !== 'all') params.append('questionType', String(filters.questionType));
    if (filters?.dokLevel != null && filters.dokLevel !== 'all') params.append('dokLevel', String(filters.dokLevel));
    const q = params.toString();
    const response = await api.get(`/admin/subject-wise-question-report${q ? `?${q}` : ''}`);
    return response.data;
  }
};

export const schoolsAPI = {
  getAll: async (page: number = 1, limit: number = 10) => {
    const response = await api.get(`/schools?page=${page}&limit=${limit}`);
    return response.data;
  },

  getById: async (id: number): Promise<School> => {
    const response = await api.get(`/schools/${id}`);
    return response.data;
  },

  getSchoolAdmins: async (schoolId: number) => {
    const response = await api.get(`/schools/${schoolId}/admins`);
    return response.data;
  },

  createSchoolAdmin: async (adminData: {
    schoolId: number;
    firstName?: string;
    lastName?: string;
    username: string;
    password: string;
  }) => {
    const response = await api.post(`/schools/${adminData.schoolId}/admins`, adminData);
    return response.data;
  },

  updateSchoolAdmin: async (adminId: number, adminData: {
    firstName?: string;
    lastName?: string;
    username?: string;
    password?: string;
  }) => {
    const response = await api.put(`/schools/admins/${adminId}`, adminData);
    return response.data;
  },

  deleteSchoolAdmin: async (adminId: number) => {
    const response = await api.delete(`/schools/admins/${adminId}`);
    return response.data;
  },

  resetSchoolAdminPassword: async (adminId: number) => {
    const response = await api.post(`/schools/admins/${adminId}/reset-password`);
    return response.data as { message: string; adminId: number; password: string };
  },

  create: async (schoolData: { name: string; address?: string; contact_email?: string; contact_phone?: string; school_type_id?: number | null; username?: string; password?: string; regionIds?: number[] }) => {
    const response = await api.post('/schools', schoolData);
    return response.data;
  },

  update: async (id: number, schoolData: { name: string; address?: string; contact_email?: string; contact_phone?: string; school_type_id?: number | null; username?: string; password?: string }) => {
    const response = await api.put(`/schools/${id}`, schoolData);
    return response.data;
  },

  delete: async (id: number) => {
    const response = await api.delete(`/schools/${id}`);
    return response.data;
  },

  getStats: async (id: number) => {
    const response = await api.get(`/schools/${id}/stats`);
    return response.data;
  },

  importFromCSV: async (schoolsData: Array<{
    name: string;
    schoolType?: string;
    address?: string;
    contactEmail?: string;
    contactPhone?: string;
    region?: string;
    username?: string;
    password?: string;
  }>) => {
    const response = await api.post('/schools/import', { schools: schoolsData });
    return response.data;
  },
};

export const schoolTypesAPI = {
  getAll: async () => {
    const response = await api.get('/school-types');
    return response.data;
  },

  create: async (data: { name: string }) => {
    const response = await api.post('/school-types', data);
    return response.data;
  }
};

export const regionsAPI = {
  getAll: async () => {
    const response = await api.get('/regions');
    return response.data;
  },

  getMyRegion: async () => {
    const response = await api.get('/regions/me');
    return response.data;
  },

  getMyRegionSchools: async () => {
    const response = await api.get('/regions/me/schools');
    return response.data;
  },

  getMyRegionSchoolTypeDistribution: async (filters?: { schoolIds?: number[] }) => {
    const params = new URLSearchParams();
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    const response = await api.get(`/regions/me/reports/school-type-distribution?${params}`);
    return response.data;
  },

  getMyRegionStudents: async (page: number = 1, limit: number = 1000, schoolId?: number) => {
    const params = new URLSearchParams();
    params.append('page', page.toString());
    params.append('limit', limit.toString());
    if (schoolId) {
      params.append('schoolId', schoolId.toString());
    }
    const response = await api.get(`/regions/me/students?${params}`);
    return response.data;
  },

  getMyRegionStudentsOverview: async (filters?: {
    regionIds?: number[];
    schoolIds?: number[];
    gradeIds?: number[];
    subjectId?: number;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
    sortKey?: string;
    sortDir?: string;
    search?: string;
  }) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectId) params.append('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.page) params.append('page', String(filters.page));
    if (filters?.limit) params.append('limit', String(filters.limit));
    if (filters?.sortKey) params.append('sortKey', filters.sortKey);
    if (filters?.sortDir) params.append('sortDir', filters.sortDir);
    if (filters?.search) params.append('search', filters.search);
    const response = await api.get(`/regions/me/reports/students-overview?${params}`);
    return response.data;
  },

  getMyRegionTeachersMetrics: async (filters?: {
    regionIds?: number[];
    schoolIds?: number[];
    gradeIds?: number[];
    subjectId?: number;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
    sortKey?: string;
    sortDir?: string;
    search?: string;
  }) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectId) params.append('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.page) params.append('page', String(filters.page));
    if (filters?.limit) params.append('limit', String(filters.limit));
    if (filters?.sortKey) params.append('sortKey', filters.sortKey);
    if (filters?.sortDir) params.append('sortDir', filters.sortDir);
    if (filters?.search) params.append('search', filters.search);
    const query = params.toString();
    const url = query
      ? `/regions/me/reports/teachers-metrics?${query}`
      : `/regions/me/reports/teachers-metrics`;
    const response = await api.get(url);
    return response.data as {
      totalTeachers: number;
      bySchool?: Array<{ schoolId: number; name: string; count: number }>;
      byRegion?: Array<{ regionId: number; name: string; count: number }>;
      byRegionByGrade?: Array<{
        regionId: number;
        regionName: string;
        gradeId: number;
        gradeName: string;
        count: number;
      }>;
      tableRows?: Array<{
        teacherId: number;
        schoolId: number;
        name: string;
        region: string;
        school: string;
        subject: string;
        grade: string;
        assigned: number;
        avgScorePct: number | null;
        completionPct: number;
        participationPct: number;
      }>;
      pagination?: { page: number; totalPages: number; total: number; limit: number };
    };
  },

  getMyRegionTeacherDetail: async (
    teacherId: number,
    filters?: {
      regionIds?: number[];
      schoolIds?: number[];
      gradeIds?: number[];
      subjectId?: number;
      startDate?: string;
      endDate?: string;
      historyPage?: number;
      historyLimit?: number;
    }
  ) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectId) params.append('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.historyPage) params.append('historyPage', String(filters.historyPage));
    if (filters?.historyLimit) params.append('historyLimit', String(filters.historyLimit));
    const q = params.toString();
    const url = q
      ? `/regions/me/teachers/${teacherId}?${q}`
      : `/regions/me/teachers/${teacherId}`;
    const response = await api.get(url);
    return response.data as {
      teacher: {
        teacherId: number;
        schoolId: number;
        name: string;
        username: string;
        region: string;
        school: string;
        subject: string;
        grade: string;
        assigned: number;
        avgScorePct: number | null;
        completionPct: number;
        participationPct: number;
      };
      students: Array<{ studentId: number; name: string; gradeName: string }>;
      performanceTrend: Array<{ label: string; scorePct: number }>;
      subjectPerformance: Array<{ subject: string; avgScore: number }>;
      assessmentHistory: {
        rows: Array<{
          period: string;
          subject: string;
          rit: number | null;
          scorePct: number | null;
          date: string | null;
          studentName: string;
        }>;
        total: number;
        page: number;
        limit: number;
        totalPages: number;
      };
    };
  },

  getMyRegionAssessmentsDashboard: async (filters?: {
    regionIds?: number[];
    schoolIds?: number[];
    gradeIds?: number[];
    subjectId?: number;
    assignmentId?: number;
    assignmentStatus?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
    sortKey?: string;
    sortDir?: string;
    search?: string;
  }) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectId) params.append('subjectId', String(filters.subjectId));
    if (filters?.assignmentId) params.append('assignmentId', String(filters.assignmentId));
    if (filters?.assignmentStatus) params.append('assignmentStatus', filters.assignmentStatus);
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.page) params.append('page', String(filters.page));
    if (filters?.limit) params.append('limit', String(filters.limit));
    if (filters?.sortKey) params.append('sortKey', filters.sortKey);
    if (filters?.sortDir) params.append('sortDir', filters.sortDir);
    if (filters?.search) params.append('search', filters.search);
    const response = await api.get(`/regions/me/reports/assessments-dashboard?${params}`);
    return response.data;
  },

  getRegionComparisonAnalytics: async (filters?: {
    regionIds?: number[];
    gradeIds?: number[];
    subjectIds?: number[];
    assignmentId?: number;
    startDate?: string;
    endDate?: string;
    focus?: 'subject' | 'grade' | 'assignment';
    focusId?: number;
  }) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectIds?.length) params.append('subjectIds', filters.subjectIds.join(','));
    if (filters?.assignmentId) params.append('assignmentId', String(filters.assignmentId));
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.focus) params.append('focus', filters.focus);
    if (filters?.focusId != null) params.append('focusId', String(filters.focusId));
    const response = await api.get(`/regions/me/reports/region-comparison-analytics?${params}`);
    return response.data;
  },

  getSchoolComparisonAnalytics: async (filters?: {
    regionIds?: number[];
    schoolIds?: number[];
    gradeIds?: number[];
    subjectIds?: number[];
    assignmentId?: number;
    startDate?: string;
    endDate?: string;
    focus?: 'subject' | 'grade' | 'assignment';
    focusId?: number;
  }) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectIds?.length) params.append('subjectIds', filters.subjectIds.join(','));
    if (filters?.assignmentId) params.append('assignmentId', String(filters.assignmentId));
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.focus) params.append('focus', filters.focus);
    if (filters?.focusId != null) params.append('focusId', String(filters.focusId));
    const response = await api.get(`/regions/me/reports/school-comparison-analytics?${params}`);
    return response.data;
  },

  getSubjectAnalysisAnalytics: async (filters?: {
    regionIds?: number[];
    schoolIds?: number[];
    gradeIds?: number[];
    subjectIds?: number[];
    assignmentId?: number;
    startDate?: string;
    endDate?: string;
    customDim?: 'region' | 'school' | 'grade';
    customSubjectIds?: number[];
  }) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectIds?.length) params.append('subjectIds', filters.subjectIds.join(','));
    if (filters?.assignmentId) params.append('assignmentId', String(filters.assignmentId));
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.customDim) params.append('customDim', filters.customDim);
    if (filters?.customSubjectIds?.length) params.append('customSubjectIds', filters.customSubjectIds.join(','));
    const response = await api.get(`/regions/me/reports/subject-analysis-analytics?${params}`);
    return response.data;
  },

  getCompetencyAnalysisAnalytics: async (filters?: {
    regionIds?: number[];
    schoolIds?: number[];
    gradeIds?: number[];
    subjectIds?: number[];
    competencyIds?: number[];
    assignmentId?: number;
    startDate?: string;
    endDate?: string;
    customDim?: 'region' | 'school' | 'grade' | 'subject';
    customCompetencyIds?: number[];
  }) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectIds?.length) params.append('subjectIds', filters.subjectIds.join(','));
    if (filters?.competencyIds?.length) params.append('competencyIds', filters.competencyIds.join(','));
    if (filters?.assignmentId) params.append('assignmentId', String(filters.assignmentId));
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.customDim) params.append('customDim', filters.customDim);
    if (filters?.customCompetencyIds?.length) {
      params.append('customCompetencyIds', filters.customCompetencyIds.join(','));
    }
    const response = await api.get(`/regions/me/reports/competency-analysis-analytics?${params}`);
    return response.data;
  },

  getDokAnalysisAnalytics: async (filters?: {
    regionIds?: number[];
    schoolIds?: number[];
    gradeIds?: number[];
    subjectIds?: number[];
    dokLevels?: number[];
    assignmentId?: number;
    startDate?: string;
    endDate?: string;
    customDim?: 'region' | 'school' | 'grade' | 'subject';
    customDokLevels?: number[];
  }) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectIds?.length) params.append('subjectIds', filters.subjectIds.join(','));
    if (filters?.dokLevels?.length) params.append('dokLevels', filters.dokLevels.join(','));
    if (filters?.assignmentId) params.append('assignmentId', String(filters.assignmentId));
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.customDim) params.append('customDim', filters.customDim);
    if (filters?.customDokLevels?.length) params.append('customDokLevels', filters.customDokLevels.join(','));
    const response = await api.get(`/regions/me/reports/dok-analysis-analytics?${params}`);
    return response.data;
  },

  getLexileAnalysisAnalytics: async (filters?: {
    regionIds?: number[];
    schoolIds?: number[];
    gradeIds?: number[];
    subjectIds?: number[];
    assignmentId?: number;
    startDate?: string;
    endDate?: string;
    customDim?: 'region' | 'school' | 'grade';
    customMetric?: 'avgLexile' | 'growth';
  }) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectIds?.length) params.append('subjectIds', filters.subjectIds.join(','));
    if (filters?.assignmentId) params.append('assignmentId', String(filters.assignmentId));
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.customDim) params.append('customDim', filters.customDim);
    if (filters?.customMetric) params.append('customMetric', filters.customMetric);
    const response = await api.get(`/regions/me/reports/lexile-analysis-analytics?${params}`);
    return response.data;
  },

  getStudentPerformanceAnalytics: async (filters?: {
    regionIds?: number[];
    schoolIds?: number[];
    gradeIds?: number[];
    subjectIds?: number[];
    assignmentId?: number;
    startDate?: string;
    endDate?: string;
    customDim1?: 'region' | 'school' | 'grade' | 'subject';
    customDim2?: 'region' | 'school' | 'grade' | 'subject' | '';
  }) => {
    const params = new URLSearchParams();
    if (filters?.regionIds?.length) params.append('regionIds', filters.regionIds.join(','));
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.append('gradeIds', filters.gradeIds.join(','));
    if (filters?.subjectIds?.length) params.append('subjectIds', filters.subjectIds.join(','));
    if (filters?.assignmentId) params.append('assignmentId', String(filters.assignmentId));
    if (filters?.startDate) params.append('startDate', filters.startDate);
    if (filters?.endDate) params.append('endDate', filters.endDate);
    if (filters?.customDim1) params.append('customDim1', filters.customDim1);
    if (filters?.customDim2) params.append('customDim2', filters.customDim2);
    const response = await api.get(`/regions/me/reports/student-performance-analytics?${params}`);
    return response.data;
  },

  getMyRegionAssignmentSuperintendentDetail: async (assignmentId: number) => {
    const response = await api.get(`/regions/me/assignments/${assignmentId}/superintendent-detail`);
    return response.data;
  },

  getMyRegionSchoolReports: async (schoolId: number, filters?: { gradeId?: number; subjectId?: number; period?: string; year?: number }) => {
    const params = new URLSearchParams();
    params.append('schoolId', schoolId.toString());
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.period) params.append('period', filters.period);
    if (filters?.year) params.append('year', filters.year.toString());
    const response = await api.get(`/regions/me/reports?${params}`);
    return response.data;
  },

  getMyRegionSchoolStudents: async (schoolId: number, gradeId?: number) => {
    const params = new URLSearchParams();
    if (gradeId) params.append('gradeId', gradeId.toString());
    const response = await api.get(`/regions/me/schools/${schoolId}/students?${params}`);
    return response.data;
  },

  getMyRegionSchoolTopPerformers: async (
    schoolId: number,
    options?: { gradeId?: number; limit?: number }
  ) => {
    const params = new URLSearchParams();
    if (options?.gradeId) params.append('gradeId', options.gradeId.toString());
    if (options?.limit) params.append('limit', options.limit.toString());
    const queryString = params.toString();
    const response = await api.get(
      `/regions/me/schools/${schoolId}/top-performers${queryString ? `?${queryString}` : ''}`
    );
    return response.data;
  },

  getMyRegionStudentAssessments: async (studentId: number) => {
    const response = await api.get(`/regions/me/students/${studentId}/assessments`);
    return response.data;
  },

  getMyRegionStudentAssessmentResult: async (studentId: number, assessmentId: number) => {
    const response = await api.get(
      `/regions/me/students/${studentId}/assessments/${assessmentId}/results`
    );
    return response.data;
  },

  // Comprehensive Reports
  getMyRegionDokReport: async (filters?: { schoolId?: number; gradeId?: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.schoolId) params.append('schoolId', filters.schoolId.toString());
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    const response = await api.get(`/regions/me/reports/dok?${params}`);
    return response.data;
  },

  getMyRegionLexileDistribution: async (filters?: { gradeId?: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    const response = await api.get(`/regions/me/reports/lexile/distribution?${params}`);
    return response.data;
  },

  getMyRegionLexileAggregate: async (filters?: { subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    const response = await api.get(`/regions/me/reports/lexile/aggregate?${params}`);
    return response.data;
  },

  getMyRegionLexileGrowth: async (filters?: { gradeId?: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    const response = await api.get(`/regions/me/reports/lexile/growth?${params}`);
    return response.data;
  },

  getMyRegionCompetencyMastery: async (filters?: { gradeId?: number; subjectId?: number; year?: number; parentId?: number | null }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.year) params.append('year', filters.year.toString());
    if (filters?.parentId !== undefined) params.append('parentId', filters.parentId?.toString() || '');
    const response = await api.get(`/regions/me/reports/competency/mastery?${params}`);
    return response.data;
  },

  getMyRegionCompetencyGrowth: async (filters?: { gradeId?: number; subjectId?: number; competencyId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.competencyId) params.append('competencyId', filters.competencyId.toString());
    const response = await api.get(`/regions/me/reports/competency/growth?${params}`);
    return response.data;
  },

  getMyRegionGrowthData: async (filters?: { gradeId?: number; subjectId?: number; schoolIds?: number[] }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.schoolIds?.length) params.append('schoolIds', filters.schoolIds.join(','));
    const response = await api.get(`/regions/me/reports/growth?${params}`);
    return response.data;
  },

  getMyRegionSubjectPerformance: async (filters?: { gradeId?: number; year?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.year) params.append('year', filters.year.toString());
    const response = await api.get(`/regions/me/reports/performance?${params}`);
    return response.data;
  },

  getMyRegionSubjectPerformanceByType: async (filters?: { gradeId?: number; year?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.year) params.append('year', filters.year.toString());
    const response = await api.get(`/regions/me/reports/performance-by-type?${params}`);
    return response.data;
  },

  getMyRegionAssignments: async () => {
    const response = await api.get('/regions/me/assignments');
    return response.data;
  },

  getMyRegionSchoolComparison: async (filters?: { schoolIds?: number[]; gradeId?: number; subjectId?: number; year?: number }) => {
    const params = new URLSearchParams();
    if (filters?.schoolIds && filters.schoolIds.length > 0) {
      params.append('schoolIds', filters.schoolIds.join(','));
    }
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.year) params.append('year', filters.year.toString());
    const response = await api.get(`/regions/me/reports/school-comparison?${params}`);
    return response.data;
  },

  getById: async (id: number) => {
    const response = await api.get(`/regions/${id}`);
    return response.data;
  },

  create: async (regionData: {
    name: string;
    code?: string;
    description?: string;
  }) => {
    const response = await api.post('/regions', regionData);
    return response.data;
  },

  update: async (id: number, regionData: {
    name?: string;
    code?: string;
    description?: string;
  }) => {
    const response = await api.put(`/regions/${id}`, regionData);
    return response.data;
  },

  delete: async (id: number) => {
    const response = await api.delete(`/regions/${id}`);
    return response.data;
  },

  getBySchool: async (schoolId: number) => {
    const response = await api.get(`/regions/school/${schoolId}`);
    return response.data;
  },

  assignToSchool: async (schoolId: number, regionIds: number[]) => {
    const response = await api.post(`/regions/school/${schoolId}/assign`, { regionIds });
    return response.data;
  },

  // Regional Admin management
  getRegionAdmins: async (regionId: number) => {
    const response = await api.get(`/regions/${regionId}/admins`);
    return response.data;
  },

  createRegionAdmin: async (adminData: {
    regionId: number;
    firstName?: string;
    lastName?: string;
    username: string;
    password: string;
  }) => {
    const response = await api.post(`/regions/${adminData.regionId}/admins`, adminData);
    return response.data;
  },

  updateRegionAdmin: async (adminId: number, adminData: {
    firstName?: string;
    lastName?: string;
    username?: string;
    password?: string;
  }) => {
    const response = await api.put(`/regions/admins/${adminId}`, adminData);
    return response.data;
  },

  deleteRegionAdmin: async (adminId: number) => {
    const response = await api.delete(`/regions/admins/${adminId}`);
    return response.data;
  },

  resetRegionAdminPassword: async (adminId: number) => {
    const response = await api.post(`/regions/admins/${adminId}/reset-password`);
    return response.data as { message: string; adminId: number; password: string };
  },

  getSuperintendentAdmins: async () => {
    const response = await api.get('/regions/superintendent-admins');
    return response.data;
  },

  createSuperintendentAdmin: async (adminData: {
    firstName?: string;
    lastName?: string;
    username: string;
    password: string;
    regionIds: number[];
    schoolIds: number[];
  }) => {
    const response = await api.post('/regions/superintendent-admins', adminData);
    return response.data;
  },

  updateSuperintendentAdmin: async (adminId: number, adminData: {
    firstName?: string;
    lastName?: string;
    username?: string;
    password?: string;
    regionIds?: number[];
    schoolIds?: number[];
  }) => {
    const response = await api.put(`/regions/superintendent-admins/${adminId}`, adminData);
    return response.data;
  },

  deleteSuperintendentAdmin: async (adminId: number) => {
    const response = await api.delete(`/regions/superintendent-admins/${adminId}`);
    return response.data;
  },

  resetSuperintendentAdminPassword: async (adminId: number) => {
    const response = await api.post(`/regions/superintendent-admins/${adminId}/reset-password`);
    return response.data as { message: string; adminId: number; password: string };
  },

  getSchoolsByRegions: async (regionIds: number[]) => {
    const params = new URLSearchParams();
    if (regionIds.length) params.append('regionIds', regionIds.join(','));
    const response = await api.get(`/regions/schools-by-regions?${params}`);
    return response.data;
  },

  getTotalTeachersCount: async () => {
    const response = await api.get('/regions/teachers/count');
    return response.data as { totalTeachers: number };
  },
};

export const geocodeAPI = {
  batch: async (items: Array<{ id: number; name?: string; address?: string; phone?: string; country?: string }>) => {
    const response = await api.post('/geocode/batch', { items });
    return response.data as { results: Array<{ id: number; address: string | null; lat: number | null; lng: number | null }> };
  }
};

export const locationAPI = {
  getCountries: async (): Promise<Array<{ code: string; name: string }>> => {
    const response = await api.get('/location/countries');
    return response.data.countries || [];
  },

  getStates: async (countryCode: string): Promise<Array<{ code: string; name: string }>> => {
    const response = await api.get(`/location/states/${encodeURIComponent(countryCode)}`);
    return response.data.states || [];
  },

  getCities: async (stateCode: string): Promise<Array<{ name: string; lat?: number; lng?: number }>> => {
    const response = await api.get(`/location/cities/${encodeURIComponent(stateCode)}`);
    return response.data.cities || [];
  },
};

export const teachersAPI = {
  getBySchool: async (schoolId: number) => {
    const response = await api.get(`/teachers/school/${schoolId}`);
    return response.data;
  },

  create: async (teacherData: {
    firstName?: string;
    lastName?: string;
    schoolId: number;
    gradeIds?: number[];
    username?: string;
    password?: string;
  }) => {
    const response = await api.post('/teachers', teacherData);
    return response.data;
  },

  update: async (teacherId: number, teacherData: {
    firstName?: string;
    lastName?: string;
    username?: string;
    password?: string;
    gradeIds?: number[];
  }) => {
    const response = await api.put(`/teachers/${teacherId}`, teacherData);
    return response.data;
  },

  updateGrades: async (teacherId: number, gradeIds: number[]) => {
    const response = await api.put(`/teachers/${teacherId}/grades`, { gradeIds });
    return response.data;
  },

  getGrades: async (teacherId: number) => {
    const response = await api.get(`/teachers/${teacherId}/grades`);
    return response.data;
  },

  delete: async (teacherId: number) => {
    const response = await api.delete(`/teachers/${teacherId}`);
    return response.data;
  },

  getDetails: async (teacherId: number) => {
    const response = await api.get(`/teachers/${teacherId}/details`);
    return response.data as {
      teacher: { id: number; username: string; firstName?: string; lastName?: string; schoolId: number; createdAt?: string };
      assignedGrades: Array<{ id: number; name: string; gradeLevel?: number | null }>;
      gradeStats: Array<{ gradeId: number; gradeName: string; studentCount: number; avgRit: number | null; completedAssessments: number }>;
      createdAssignments: Array<{
        id: number;
        name: string;
        subjectName?: string;
        gradeName?: string;
        mode?: string;
        isActive: boolean;
        startDate?: string | null;
        endDate?: string | null;
        createdAt?: string;
        assignedStudents: number;
        submittedStudents: number;
      }>;
    };
  }
};

export const schoolDashboardAPI = {
  getDashboard: async () => {
    const response = await api.get('/school/dashboard');
    return response.data;
  },

  /** Get all questions for a specific assignment that belongs to the current school. */
  getAssignmentQuestions: async (assignmentId: number) => {
    const response = await api.get(`/school/assignments/${assignmentId}/questions`);
    return response.data;
  },

  getReports: async (filters?: { gradeId?: number; subjectId?: number; period?: string; year?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.period) params.append('period', filters.period);
    if (filters?.year) params.append('year', filters.year.toString());
    const response = await api.get(`/school/reports?${params}`);
    return response.data;
  },

  getComparisons: async (filters?: { gradeId?: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    const response = await api.get(`/school/comparisons?${params}`);
    return response.data;
  },

  getGrowthSnapshot: async () => {
    const response = await api.get('/school/growth-snapshot');
    return response.data;
  },

  getStudents: async () => {
    const response = await api.get('/school/students');
    return response.data;
  },

  createStudent: async (studentData: {
    username: string;
    password: string;
    firstName: string;
    lastName: string;
    schoolId: number;
    gradeId: number;
    gradeSectionId?: number;
  }) => {
    const response = await api.post('/school/students', studentData);
    return response.data;
  },

  updateStudent: async (id: number, studentData: {
    firstName: string;
    lastName: string;
    schoolId: number;
    gradeId: number;
    gradeSectionId?: number;
    password?: string;
  }) => {
    const response = await api.put(`/school/students/${id}`, studentData);
    return response.data;
  },

  deleteStudent: async (id: number) => {
    const response = await api.delete(`/school/students/${id}`);
    return response.data;
  },

  importStudentsFromCSV: async (csvData: Array<{
    firstName: string;
    lastName: string;
    username: string;
    password: string;
    school?: string;
    grade?: string;
  }>) => {
    const response = await api.post('/school/students/import-csv', { csvData });
    return response.data;
  },

  getAssignments: async () => {
    const response = await api.get('/school/assignments');
    return response.data;
  },

  getAssignmentStudents: async (assignmentId: number) => {
    const response = await api.get(`/school/assignments/${assignmentId}/students`);
    return response.data;
  },

  getDetailedReport: async (assessmentId: number, studentId: number) => {
    const response = await api.get(`/school/detailed-report/${assessmentId}/${studentId}`);
    return response.data;
  },

  getStudentAssessments: async (studentId: number) => {
    const response = await api.get(`/school/students/${studentId}/assessments`);
    return response.data;
  },

  getStudentAssessmentResults: async (studentId: number, assessmentId: number) => {
    const response = await api.get(`/school/students/${studentId}/assessments/${assessmentId}/results`);
    return response.data;
  },

  getStudentAssessmentCompetencies: async (studentId: number, assessmentId: number) => {
    const response = await api.get(`/school/students/${studentId}/assessments/${assessmentId}/competencies`);
    return response.data;
  },

  getStudentAssessmentLexileProgression: async (studentId: number, assessmentId: number) => {
    const response = await api.get(`/school/students/${studentId}/assessments/${assessmentId}/lexile-progression`);
    return response.data;
  }
};

export const reportsAPI = {
  getFilterOptions: async () => {
    const response = await api.get(`/reports/filter-options`);
    return response.data;
  },
  getSchoolOverview: async (filters?: { academicYear?: string | number; term?: string; gradeId?: string | number; subjectId?: string | number; startDate?: string; endDate?: string; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.gradeId != null) params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/school-overview${q ? `?${q}` : ''}`);
    return response.data;
  },
  getPerformanceTrend: async (filters?: { academicYear?: string | number; term?: string; gradeId?: string | number; subjectId?: string | number; startDate?: string; endDate?: string; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.gradeId != null) params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/performance-trend${q ? `?${q}` : ''}`);
    return response.data;
  },
  getGrowthTrend: async (filters?: { academicYear?: string | number; gradeId?: string | number; subjectId?: string | number; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.gradeId != null) params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/growth-trend${q ? `?${q}` : ''}`);
    return response.data;
  },
  getParticipation: async (filters?: { academicYear?: string | number; term?: string; subjectId?: string | number; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/participation${q ? `?${q}` : ''}`);
    return response.data;
  },
  getScoreDistribution: async (filters?: { academicYear?: string | number; term?: string; gradeId?: string | number; subjectId?: string | number; startDate?: string; endDate?: string; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.gradeId != null) params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/score-distribution${q ? `?${q}` : ''}`);
    return response.data;
  },
  getCompetencyHeatmap: async (filters?: { subjectId?: string | number; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/competency-heatmap${q ? `?${q}` : ''}`);
    return response.data;
  },
  getPassCompletionTrend: async (filters?: { academicYear?: string | number; term?: string; gradeId?: string | number; subjectId?: string | number; startDate?: string; endDate?: string; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.gradeId != null) params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/pass-completion-trend${q ? `?${q}` : ''}`);
    return response.data;
  },
  getGradeWiseSummary: async (filters?: { academicYear?: string | number; term?: string; subjectId?: string | number; startDate?: string; endDate?: string; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/grade-wise/summary${q ? `?${q}` : ''}`);
    return response.data;
  },
  getGradeWiseGrowthTrend: async (filters?: { academicYear?: string | number; term?: string; subjectId?: string | number; startDate?: string; endDate?: string; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/grade-wise/growth-trend${q ? `?${q}` : ''}`);
    return response.data;
  },
  getGradeWiseScoreTrend: async (filters?: { academicYear?: string | number; term?: string; subjectId?: string | number; startDate?: string; endDate?: string; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/grade-wise/score-trend${q ? `?${q}` : ''}`);
    return response.data;
  },
  getGradeWiseParticipationTrend: async (filters?: { academicYear?: string | number; term?: string; subjectId?: string | number; startDate?: string; endDate?: string; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/grade-wise/participation-trend${q ? `?${q}` : ''}`);
    return response.data;
  },
  getGradeWiseSlope: async (filters?: { academicYear?: string | number; subjectId?: string | number; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/grade-wise/slope${q ? `?${q}` : ''}`);
    return response.data;
  },
  getGradeWiseAssignedBySubject: async (filters?: { academicYear?: string | number; term?: string; subjectId?: string | number; startDate?: string; endDate?: string; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/grade-wise/assigned-by-subject${q ? `?${q}` : ''}`);
    return response.data;
  },
  getAssignedCompletedTrend: async (filters?: { academicYear?: string | number; term?: string; gradeId?: string | number; subjectId?: string | number; startDate?: string; endDate?: string; schoolId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.gradeId != null) params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/assigned-completed-trend${q ? `?${q}` : ''}`);
    return response.data;
  },
  getStudentPerformanceReport: async (filters?: {
    academicYear?: string | number;
    term?: string;
    gradeId?: string | number;
    subjectId?: string | number;
    teacherId?: string | number;
    startDate?: string;
    endDate?: string;
    studentId?: string | number;
    schoolId?: number;
  }) => {
    const params = new URLSearchParams();
    if (filters?.academicYear != null) params.set('academicYear', String(filters.academicYear));
    if (filters?.term) params.set('term', filters.term);
    if (filters?.gradeId != null) params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null) params.set('subjectId', String(filters.subjectId));
    if (filters?.teacherId != null) params.set('teacherId', String(filters.teacherId));
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.studentId != null) params.set('studentId', String(filters.studentId));
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/student-performance${q ? `?${q}` : ''}`);
    return response.data;
  },
  getDokReport: async (filters?: { gradeId?: string | number; subjectId?: string | number; schoolId?: number; term?: string }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId != null && filters.gradeId !== 'all') params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null && filters.subjectId !== 'all') params.set('subjectId', String(filters.subjectId));
    if (filters?.term && filters.term !== 'all') params.set('term', String(filters.term));
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/dok-report${q ? `?${q}` : ''}`);
    return response.data;
  },
  getDifficultyBandReport: async (filters?: { gradeId?: string | number; subjectId?: string | number; schoolId?: number; term?: string }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId != null && filters.gradeId !== 'all') params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null && filters.subjectId !== 'all') params.set('subjectId', String(filters.subjectId));
    if (filters?.term && filters.term !== 'all') params.set('term', String(filters.term));
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/difficulty-band-report${q ? `?${q}` : ''}`);
    return response.data;
  },
  getLexileDistribution: async (filters?: { gradeId?: string | number; subjectId?: string | number; schoolId?: number; term?: string }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId != null && filters.gradeId !== 'all') params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null && filters.subjectId !== 'all') params.set('subjectId', String(filters.subjectId));
    if (filters?.term && filters.term !== 'all') params.set('term', String(filters.term));
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    const q = params.toString();
    const response = await api.get(`/reports/lexile-distribution${q ? `?${q}` : ''}`);
    return response.data;
  },
  getCompetencyMastery: async (filters?: { gradeId?: string | number; subjectId?: string | number; schoolId?: number; year?: string | number; term?: string }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId != null && filters.gradeId !== 'all') params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null && filters.subjectId !== 'all') params.set('subjectId', String(filters.subjectId));
    if (filters?.term && filters.term !== 'all') params.set('term', String(filters.term));
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    if (filters?.year != null && filters.year !== 'all') params.set('year', String(filters.year));
    const q = params.toString();
    const response = await api.get(`/reports/competency-mastery${q ? `?${q}` : ''}`);
    return response.data;
  },
  getCompetencyGrowth: async (filters?: { gradeId?: string | number; subjectId?: string | number; schoolId?: number; competencyId?: number; term?: string }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId != null && filters.gradeId !== 'all') params.set('gradeId', String(filters.gradeId));
    if (filters?.subjectId != null && filters.subjectId !== 'all') params.set('subjectId', String(filters.subjectId));
    if (filters?.term && filters.term !== 'all') params.set('term', String(filters.term));
    if (filters?.schoolId != null) params.set('schoolId', String(filters.schoolId));
    if (filters?.competencyId != null) params.set('competencyId', String(filters.competencyId));
    const q = params.toString();
    const response = await api.get(`/reports/competency-growth${q ? `?${q}` : ''}`);
    return response.data;
  }
};

export const teacherDashboardAPI = {
  getDashboard: async () => {
    const response = await api.get('/teacher/dashboard');
    return response.data;
  },

  getReports: async (filters?: { gradeId?: number; subjectId?: number; period?: string; year?: number; sectionId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.period) params.append('period', filters.period);
    if (filters?.year) params.append('year', filters.year.toString());
    if (filters?.sectionId) params.append('sectionId', filters.sectionId.toString());
    const response = await api.get(`/teacher/reports?${params}`);
    return response.data;
  },

  getComparisons: async (filters?: { gradeId?: number; subjectId?: number; sectionId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.sectionId) params.append('sectionId', filters.sectionId.toString());
    const response = await api.get(`/teacher/comparisons?${params}`);
    return response.data;
  },

  getStudents: async (gradeId?: number | null, sectionId?: number | null, subjectId?: number | null) => {
    const params = new URLSearchParams();
    if (gradeId != null) params.append('gradeId', gradeId.toString());
    if (sectionId != null) params.append('sectionId', sectionId.toString());
    if (subjectId != null) params.append('subjectId', subjectId.toString());
    const q = params.toString();
    const response = await api.get(q ? `/teacher/students?${q}` : '/teacher/students');
    return response.data;
  },

  getUpcomingAssignments: async (gradeId?: number | null) => {
    const params = new URLSearchParams();
    if (gradeId != null) params.append('gradeId', gradeId.toString());
    const q = params.toString();
    const response = await api.get(q ? `/teacher/upcoming-assignments?${q}` : '/teacher/upcoming-assignments');
    return response.data;
  },

  getBandDistributionBySection: async (gradeId?: number | null, subjectId?: number | null) => {
    const params = new URLSearchParams();
    if (gradeId != null) params.append('gradeId', gradeId.toString());
    if (subjectId != null) params.append('subjectId', subjectId.toString());
    const q = params.toString();
    const response = await api.get(q ? `/teacher/band-distribution-by-section?${q}` : '/teacher/band-distribution-by-section');
    return response.data;
  },

  getCompetencyHeatmap: async (filters?: { gradeId?: number; sectionId?: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.sectionId) params.append('sectionId', filters.sectionId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    const q = params.toString();
    const response = await api.get(q ? `/teacher/competency-heatmap?${q}` : '/teacher/competency-heatmap');
    return response.data;
  },

  getDetailedReport: async (assessmentId: number, studentId: number) => {
    const response = await api.get(`/teacher/detailed-report/${assessmentId}/${studentId}`);
    return response.data;
  },

  getDokOverview: async (filters?: { gradeId?: number; subjectId?: number; sectionId?: number; sectionIds?: number[] }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.sectionIds?.length) filters.sectionIds.forEach((id) => params.append('sectionIds', String(id)));
    else if (filters?.sectionId) params.append('sectionId', filters.sectionId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    params.append('_t', Date.now().toString());
    const q = params.toString();
    const response = await api.get(q ? `/teacher/dok-report?${q}` : '/teacher/dok-report', {
      headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache', Expires: '0' }
    });
    return response.data as {
      dokLevels: Array<{ dokLevel: number; total: number; correct: number; pct: number }>;
      dokBySchool?: Array<{ schoolId: number; schoolName: string; dokLevels: Array<{ dokLevel: number; total: number; correct: number; pct: number }> }>;
    };
  },

  getLexileDistribution: async (filters?: { gradeId?: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    const q = params.toString();
    const response = await api.get(q ? `/teacher/lexile-distribution?${q}` : '/teacher/lexile-distribution');
    return response.data as {
      lexile: { n: number; median: number | null; p25: number | null; p75: number | null; atBenchmarkPct: number | null; benchmarkMin?: number; benchmarkMax?: number; gradeLevel?: number } | null;
      lexileBySchool?: Array<{ schoolId: number; schoolName: string; n: number; median: number | null; p25: number | null; p75: number | null; atBenchmarkPct: number | null }>;
      lexileBandDistribution?: Array<{ band: string; bandOrder?: number; district: number; [schoolName: string]: string | number | undefined }>;
      gradeLevel?: number | null;
      benchmarkMin?: number | null;
      benchmarkMax?: number | null;
      message?: string;
    };
  },

  getLexileAggregate: async (filters?: { subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    const q = params.toString();
    const response = await api.get(q ? `/teacher/lexile-aggregate?${q}` : '/teacher/lexile-aggregate');
    return response.data as {
      grades: Array<{
        gradeId: number | null;
        gradeLevel: number;
        displayName: string;
        benchmarkMin: number;
        benchmarkMax: number;
        benchmarkFloor: number;
        benchmarkTarget: number;
        district: { n: number; median: number | null; atBenchmarkPct: number | null };
        bySchool: Array<{ schoolId: number; schoolName: string; n: number; median: number | null; atBenchmarkPct: number }>;
      }>;
      totalStudentsEla: number;
      message?: string;
    };
  },

  getLexileGrowthOverTime: async (filters: { gradeId: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    params.append('gradeId', filters.gradeId.toString());
    if (filters.subjectId) params.append('subjectId', filters.subjectId.toString());
    const q = params.toString();
    const response = await api.get(`/teacher/lexile-growth?${q}`);
    return response.data as {
      gradeLevel: number | null;
      benchmarkFloor: number | null;
      benchmarkTarget: number | null;
      periods: Array<{
        year: number;
        assessmentPeriod: string;
        label: string;
        district: { n: number; median: number | null };
      }>;
      message?: string;
    };
  },

  getDifficultyBandReport: async (filters?: { gradeId?: number; subjectId?: number }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    const q = params.toString();
    const response = await api.get(q ? `/teacher/difficulty-band-report?${q}` : '/teacher/difficulty-band-report');
    return response.data as {
      bands: Array<{ band: string; total: number; correct: number; pct: number }>;
      bandsBySchool?: Array<{ schoolId: number; schoolName: string; bands: Array<{ band: string; total: number; correct: number; pct: number }> }>;
      bandsByGrade?: Array<{ gradeId: number; gradeName: string; bands: Array<{ band: string; total: number; correct: number; pct: number }> }>;
    };
  },

  getCompetencyMastery: async (filters?: { gradeId?: number; subjectId?: number; year?: number; parentId?: number | null }) => {
    const params = new URLSearchParams();
    if (filters?.gradeId) params.append('gradeId', filters.gradeId.toString());
    if (filters?.subjectId) params.append('subjectId', filters.subjectId.toString());
    if (filters?.year) params.append('year', filters.year.toString());
    if (filters?.parentId !== undefined) {
      if (filters.parentId === null) params.append('parentId', 'null');
      else params.append('parentId', filters.parentId.toString());
    }
    const q = params.toString();
    const response = await api.get(q ? `/teacher/competency-mastery?${q}` : '/teacher/competency-mastery');
    return response.data as {
      competencyMastery: any[];
      schoolCompetencyMastery: any[];
      gradeCompetencyMastery: any[];
      competencyMasteryBySchool?: Array<{ schoolId: number; schoolName: string; competencyMastery: any[] }>;
    };
  },

  getCompetencyFrameworks: async () => {
    const response = await api.get('/teacher/competency-frameworks');
    return response.data as { competencies: any[] };
  },

  getGrowthData: async (filters?: { gradeId?: number; subjectId?: number }) => {
    const response = await api.post('/teacher/growth-data', filters || {});
    return response.data;
  },

  getAssignments: async () => {
    const response = await api.get('/teacher/assignments');
    return response.data;
  },

  createAssignment: async (assignmentData: any) => {
    const response = await api.post('/teacher/assignments', assignmentData);
    return response.data;
  },

  getAssignmentById: async (id: number) => {
    const response = await api.get(`/teacher/assignments/${id}`);
    return response.data;
  },

  updateAssignment: async (id: number, assignmentData: any) => {
    const response = await api.put(`/teacher/assignments/${id}`, assignmentData);
    return response.data;
  },

  deleteAssignment: async (id: number) => {
    const response = await api.delete(`/teacher/assignments/${id}`);
    return response.data;
  },
  
  getQuestions: async (subjectId: number, page: number = 1, limit: number = 20, gradeId?: number | null, status?: string) => {
    const params = new URLSearchParams();
    params.append('page', page.toString());
    params.append('limit', limit.toString());
    if (gradeId !== null && gradeId !== undefined) {
      params.append('gradeId', gradeId.toString());
    }
    if (status) {
      params.append('status', status);
    }
    const response = await api.get(`/teacher/questions/${subjectId}?${params}`);
    return response.data;
  },

  parseOfflineAssessmentPdf: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post('/teacher/offline-assessments/parse', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
    return response.data;
  },
};

export const gradesAPI = {
  getAll: async (): Promise<Grade[]> => {
    const response = await api.get('/grades');
    return response.data;
  },

  getActive: async (): Promise<Grade[]> => {
    const response = await api.get('/grades/active');
    return response.data;
  },

  getSections: async (gradeId: number) => {
    const response = await api.get(`/grades/${gradeId}/sections`);
    return response.data;
  },

  updateSection: async (gradeId: number, sectionId: number, data: { name: string }) => {
    const response = await api.patch(`/grades/${gradeId}/sections/${sectionId}`, data);
    return response.data;
  },

  getById: async (id: number): Promise<Grade> => {
    const response = await api.get(`/grades/${id}`);
    return response.data;
  },

  create: async (gradeData: { name: string; display_name: string; grade_level?: number | null; description?: string; is_active?: boolean; section?: string }) => {
    const response = await api.post('/grades', gradeData);
    return response.data;
  },

  update: async (id: number, gradeData: { name: string; display_name: string; grade_level?: number | null; description?: string; is_active?: boolean; section?: string }) => {
    const response = await api.put(`/grades/${id}`, gradeData);
    return response.data;
  },

  delete: async (id: number) => {
    const response = await api.delete(`/grades/${id}`);
    return response.data;
  },

  getStats: async (id: number) => {
    const response = await api.get(`/grades/${id}/stats`);
    return response.data;
  }
};

export const assessmentConfigAPI = {
  getAll: async (): Promise<AssessmentConfiguration[]> => {
    const response = await api.get('/admin/assessment-configs');
    return response.data;
  },

  getById: async (id: number): Promise<AssessmentConfiguration> => {
    const response = await api.get(`/admin/assessment-configs/${id}`);
    return response.data;
  },

  getByGradeSubject: async (gradeId: number, subjectId: number): Promise<AssessmentConfiguration> => {
    const response = await api.get(`/admin/assessment-configs/grade/${gradeId}/subject/${subjectId}`);
    return response.data;
  },

  create: async (configData: { gradeId: number; subjectId: number; timeLimitMinutes: number; questionCount: number; isActive?: boolean; defaultMode?: 'Standard' | 'Adaptive' }) => {
    const response = await api.post('/admin/assessment-configs', configData);
    return response.data;
  },

  update: async (id: number, configData: { gradeId: number; subjectId: number; timeLimitMinutes: number; questionCount: number; isActive?: boolean; defaultMode?: 'Standard' | 'Adaptive' }) => {
    const response = await api.put(`/admin/assessment-configs/${id}`, configData);
    return response.data;
  },

  delete: async (id: number) => {
    const response = await api.delete(`/admin/assessment-configs/${id}`);
    return response.data;
  }
};

export const assignmentsAPI = {
  create: async (assignmentData: any) => {
    const response = await api.post('/admin/assignments', assignmentData);
    return response.data;
  },

  getAll: async () => {
    const response = await api.get('/admin/assignments');
    return response.data;
  },

  getAssignmentDetails: async (assignmentId: number) => {
    const response = await api.get(`/admin/assignments/${assignmentId}/details`);
    return response.data;
  },

  reassign: async (assignmentId: number, reassignData: {
    selectedSchools?: number[];
    selectedGrades?: number[];
    selectedStudents?: number[];
    startDate?: string;
    endDate?: string;
    startTime?: string;
    endTime?: string;
  }) => {
    const response = await api.post(`/admin/assignments/${assignmentId}/reassign`, reassignData);
    return response.data;
  },

  getById: async (id: number) => {
    const response = await api.get(`/admin/assignments/${id}`);
    return response.data;
  },

  getStudents: async (id: number) => {
    const response = await api.get(`/admin/assignments/${id}/students`);
    return response.data;
  },

  update: async (id: number, assignmentData: any) => {
    const response = await api.put(`/admin/assignments/${id}`, assignmentData);
    return response.data;
  },

  delete: async (id: number) => {
    const response = await api.delete(`/admin/assignments/${id}`);
    return response.data;
  },

  toggleActive: async (id: number) => {
    const response = await api.patch(`/admin/assignments/${id}/toggle-active`);
    return response.data;
  },

  getStudentResponses: async (assessmentId: number) => {
    const response = await api.get(`/admin/assessments/${assessmentId}/responses`);
    return response.data;
  }
};

export const studentAPI = {
  startAssessment: async (subjectId: number, period: string): Promise<StartAssessmentResponse> => {
    const response = await api.post('/student/assessments/start', { subjectId, period });
    return response.data;
  },

  submitAnswer: async (questionId: number, answerIndex: number | number[] | string, assessmentId: number): Promise<AssessmentResponse> => {
    const response = await api.post('/student/assessments/answer', {
      questionId,
      answerIndex,
      assessmentId
    });
    return response.data;
  },

  getResults: async (subjectId: number): Promise<Assessment[]> => {
    const response = await api.get(`/student/assessments/results/${subjectId}`);
    return response.data;
  },

  getDashboardData: async (term?: string, purpose?: 'EXAM' | 'PRACTICE' | 'ALL'): Promise<DashboardData[]> => {
    const params = new URLSearchParams();
    if (term) params.append('term', term);
    if (purpose) params.append('purpose', purpose);
    const qs = params.toString();
    const url = qs ? `/student/assessments/dashboard?${qs}` : '/student/assessments/dashboard';
    const response = await api.get(url);
    return response.data;
  },

  getAvailableSubjects: async (): Promise<Subject[]> => {
    const response = await api.get('/student/subjects/available');
    return response.data;
  },

  getDetailedResults: async (assessmentId: number) => {
    const response = await api.get(`/student/assessments/results/detailed/${assessmentId}?_t=${Date.now()}`);
    return response.data;
  },

  getLatestAssessmentDetails: async (subjectId: number) => {
    const response = await api.get(`/student/assessments/latest/${subjectId}`);
    return response.data;
  },

  getGrowthOverTime: async (subjectId: number) => {
    const response = await api.get(`/student/assessments/growth/${subjectId}`);
    return response.data;
  },

  getCompetencyScores: async (assessmentId: number) => {
    const response = await api.get(`/student/assessments/${assessmentId}/competencies`);
    return response.data;
  },

  getLexileProgression: async (assessmentId: number): Promise<{
    progression: Array<{ questionOrder: number; lexileAfter: number; thetaAfter: number; questionLexile: number; isCorrect: number }>;
    questionCount?: number;
    estimatedLexile: number | null;
    estimatedLexileLow: number | null;
    estimatedLexileHigh: number | null;
    midpoint: number;
    scale: number;
  } | null> => {
    const response = await api.get(`/student/assessments/${assessmentId}/lexile-progression`);
    return response.data;
  },

  getLexileHistory: async (subjectId: number): Promise<{
    assessments: Array<{
      id: number;
      assessment_period: string;
      year: number;
      date_taken: string;
      estimated_lexile: number;
      estimated_lexile_low: number | null;
      estimated_lexile_high: number | null;
      rit_score: number;
    }>;
    benchmarkLexile: number;
    gradeLevel: number;
  }> => {
    const response = await api.get(`/student/assessments/lexile-history/${subjectId}`);
    return response.data;
  },

  getCompetencyGrowth: async (subjectId: number) => {
    const response = await api.get(`/student/assessments/competency-growth/${subjectId}`);
    return response.data;
  },

  getAssessmentConfiguration: async (gradeId: number, subjectId: number): Promise<AssessmentConfiguration> => {
    const response = await api.get(`/student/assessment-config/${gradeId}/${subjectId}`);
    return response.data;
  },

  getAssignments: async () => {
    const response = await api.get('/student/assignments');
    return response.data;
  },

  getCompletedAssignments: async () => {
    const response = await api.get('/student/assignments/completed');
    return response.data;
  },

  startStandardAssignment: async (assignmentId: number) => {
    const response = await api.post('/student/assignments/start-standard', { assignmentId });
    return response.data;
  },

  startAdaptiveAssignment: async (assignmentId: number) => {
    const response = await api.post('/student/assignments/start-adaptive', { assignmentId });
    return response.data;
  },

  getQuestionDescription: async (questionId: number) => {
    const response = await api.get(`/student/questions/${questionId}/description`);
    return response.data;
  },

  getPerformanceAnalysis: async (assessmentId: number) => {
    const response = await api.get(`/student/assessments/${assessmentId}/performance-analysis`);
    return response.data;
  },

  getCompetencyRecommendations: async (assessmentId: number) => {
    const response = await api.get(`/student/assessments/${assessmentId}/competency-recommendations`);
    return response.data;
  },

  getCompetencyFeedback: async (assessmentId: number, competencyId: number) => {
    const response = await api.get(`/student/assessments/${assessmentId}/competencies/${competencyId}/feedback`);
    return response.data;
  },

  getAvailableTerms: async () => {
    const response = await api.get('/student/assessments/terms');
    return response.data;
  },

  getComparisonData: async () => {
    const response = await api.get('/student/reports/comparison-data');
    return response.data;
  },

  getSubjectComparisonData: async (subjectId: number) => {
    const response = await api.get(`/student/reports/comparison-data/${subjectId}`);
    return response.data;
  },

  getCompetencyFocusRecommendations: async () => {
    const response = await api.get('/student/reports/competency-focus-recommendations');
    return response.data;
  }
};

// Students API (Admin)
export const studentsAPI = {
  getAll: async (page: number = 1, limit: number = 10) => {
    const response = await api.get(`/admin/students?page=${page}&limit=${limit}`);
    return response.data;
  },

  create: async (studentData: { 
    username: string; 
    password: string; 
    firstName: string; 
    lastName: string; 
    schoolId: number; 
    gradeId: number;
    gradeSectionId?: number;
  }) => {
    const response = await api.post('/admin/students', studentData);
    return response.data;
  },

  update: async (id: number, studentData: { 
    firstName: string; 
    lastName: string; 
    schoolId: number; 
    gradeId: number;
    gradeSectionId?: number;
    password?: string; 
  }) => {
    const response = await api.put(`/admin/students/${id}`, studentData);
    return response.data;
  },

  delete: async (id: number) => {
    const response = await api.delete(`/admin/students/${id}`);
    return response.data;
  },

  getGrowth: async (studentId: number, subjectId: number) => {
    const response = await api.get(`/admin/students/${studentId}/growth/${subjectId}`);
    return response.data;
  },

  getBySchoolAndGrade: async (schoolId: number, gradeId: number) => {
    const response = await api.get(`/admin/students/school/${schoolId}/grade/${gradeId}`);
    return response.data;
  },

  /** Single request for student roster; optional schoolIds/gradeIds arrays (empty = all). */
  getRoster: async (filters?: { schoolIds?: number[]; gradeIds?: number[]; q?: string }) => {
    const params = new URLSearchParams();
    if (filters?.schoolIds?.length) params.set('schoolIds', filters.schoolIds.join(','));
    if (filters?.gradeIds?.length) params.set('gradeIds', filters.gradeIds.join(','));
    if (filters?.q?.trim()) params.set('q', filters.q.trim());
    const q = params.toString();
    const response = await api.get(`/admin/students/roster${q ? `?${q}` : ''}`);
    return response.data;
  },

  importFromCSV: async (csvData: any[]) => {
    const response = await api.post('/admin/students/import-csv', { csvData });
    return response.data;
  }
};

// Competencies API
export const competenciesAPI = {
  getAll: (page?: number, limit?: number, search?: string) => {
    const params = new URLSearchParams();
    if (page) params.append('page', page.toString());
    if (limit) params.append('limit', limit.toString());
    if (search) params.append('search', search);
    const queryString = params.toString();
    return api.get<{ competencies: Competency[]; pagination: PaginationInfo }>(
      `/admin/competencies${queryString ? `?${queryString}` : ''}`
    ).then(res => res.data);
  },
  getActive: () => api.get<Competency[]>('/admin/competencies/active').then(res => res.data),
  getById: (id: number) => api.get<Competency>(`/admin/competencies/${id}`).then(res => res.data),
  create: (data: Omit<Competency, 'id' | 'created_at' | 'updated_at'>) => 
    api.post<{message: string, competency: Competency}>('/admin/competencies', data).then(res => res.data),
  update: (id: number, data: Partial<Competency>) => 
    api.put<{message: string, competency: Competency}>(`/admin/competencies/${id}`, data).then(res => res.data),
  delete: (id: number) => api.delete<{message: string}>(`/admin/competencies/${id}`).then(res => res.data),
  getStats: () => api.get<CompetencyStats[]>('/admin/competencies/stats').then(res => res.data),
  getQuestions: (id: number) => api.get(`/admin/competencies/${id}/questions`).then(res => res.data),
  getStudentCompetencyScores: (studentId?: number, assessmentId?: number) => 
    api.get('/admin/student-competency-scores', { 
      params: { studentId, assessmentId } 
    }).then(res => res.data),
  getStudentCompetencyGrowth: (studentId: number, subjectId: number) => 
    api.get('/admin/student-competency-growth', { 
      params: { studentId, subjectId } 
    }).then(res => res.data),
  importFromCSV: async (csvData: any[]) => {
    const response = await api.post('/admin/competencies/import-csv', { csvData });
    return response.data;
  }
};

// SSO API
export const ssoAPI = {
  validateToken: async (token: string) => {
    const response = await api.post('/sso/validate', { token });
    return response.data;
  },
  getSettings: async () => {
    const response = await api.get('/sso/settings');
    return response.data;
  },
  updateSettings: async (settings: { sso_enabled: boolean; sso_secret_key: string; moodle_url: string }) => {
    const response = await api.put('/sso/settings', settings);
    return response.data;
  },
  getPowerSchoolSettings: async () => {
    const response = await api.get('/sso/powerschool-settings');
    return response.data;
  },
  updatePowerSchoolSettings: async (settings: { 
    power_school_enabled: boolean; 
    power_school_url: string; 
    power_school_client_id: string; 
    power_school_client_secret: string 
  }) => {
    const response = await api.put('/sso/powerschool-settings', settings);
    return response.data;
  }
};

export default api;