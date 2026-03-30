export type DashboardRow = {
  assignmentId: number;
  name: string;
  region: string;
  school: string;
  subject: string;
  grade: string;
  assigned: number;
  completed: number;
  avgScorePct: number | null;
  completionPct: number;
  participationPct: number;
  status: string;
};

export type DashboardData = {
  kpis: {
    totalAssessments: number;
    activeAssessments: number;
    completedAssignmentsCount: number;
    averageScorePct: number;
    averageCompletionRatePct: number;
    averageParticipationRatePct: number;
  };
  statusDistribution: Array<{ key: string; name: string; value: number; pct: number }>;
  performanceComparison: Array<{ assignmentId: number; name: string; avgScorePct: number }>;
  completionTrend: Array<{ label: string; completionRatePct: number }>;
  participationByAssessment: Array<{ assignmentId: number; name: string; participationPct: number }>;
  topAssessments: Array<{ assignmentId: number; name: string; avgScorePct: number }>;
  lowAssessments: Array<{ assignmentId: number; name: string; avgScorePct: number }>;
  tableRows: DashboardRow[];
  pagination: { page: number; totalPages: number; total: number; limit: number };
};
