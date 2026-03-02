import api from './api';

export const reviewsAPI = {
  // Get review statistics
  getStats: async () => {
    const response = await api.get('/reviews/stats');
    return response.data;
  },

  // Get all draft questions pending review
  getDraftQuestions: async (params: { subjectId?: number; gradeId?: number; page?: number; limit?: number } = {}) => {
    const { subjectId, gradeId, page = 1, limit = 20 } = params;
    const queryParams = new URLSearchParams();
    
    if (subjectId) queryParams.append('subjectId', String(subjectId));
    if (gradeId) queryParams.append('gradeId', String(gradeId));
    queryParams.append('page', String(page));
    queryParams.append('limit', String(limit));
    
    const response = await api.get(`/reviews/draft-questions?${queryParams.toString()}`);
    return response.data;
  },

  // Get single question for review
  getQuestionForReview: async (id: number) => {
    const response = await api.get(`/reviews/questions/${id}`);
    return response.data;
  },

  // Update question during review
  updateQuestionDuringReview: async (id: number, updates: any) => {
    const response = await api.put(`/reviews/questions/${id}`, updates);
    return response.data;
  },

  // Approve question
  approveQuestion: async (id: number, reviewNotes?: string) => {
    const response = await api.post(`/reviews/questions/${id}/approve`, { reviewNotes });
    return response.data;
  },

  // Reject question
  rejectQuestion: async (id: number, rejectionReason?: string) => {
    const response = await api.post(`/reviews/questions/${id}/reject`, { rejectionReason });
    return response.data;
  },

  // Bulk approve questions
  bulkApproveQuestions: async (questionIds: number[]) => {
    const response = await api.post('/reviews/questions/bulk-approve', { questionIds });
    return response.data;
  },

  // Batch check question alignment (grade/difficulty/DOK; Lexile for English). Max 50 per request.
  checkQuestionAlignmentBatch: async (questionIds: number[]) => {
    const response = await api.post('/reviews/questions/check-alignment-batch', { questionIds });
    return response.data;
  },

  // Get AI-refactored question aligned to the question's intended grade/DOK/difficulty/Lexile.
  remediateQuestion: async (id: number) => {
    const response = await api.post(`/reviews/questions/${id}/remediate`);
    return response.data;
  }
};
