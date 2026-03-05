/**
 * Score interpretation for Growth Metric (100-350).
 * Bands are per 50 points; labels and messages align with Planned_Reports_For_Approval.
 */

export const BANDS = [
  { id: 'beginning', min: 100, max: 150, label: 'Beginning', color: '#f06292' },
  { id: 'developing', min: 151, max: 200, label: 'Developing', color: '#ffb74d' },
  { id: 'approaching', min: 201, max: 250, label: 'Approaching', color: '#4fc3f7' },
  { id: 'proficient', min: 251, max: 300, label: 'Proficient', color: '#81c784' },
  { id: 'advanced', min: 301, max: 350, label: 'Advanced', color: '#ab47bc' },
] as const;

const BAND_DESCRIPTIONS: Record<string, string> = {
  beginning: 'Working below grade-level expectations. Focus on foundational skills; you have room to grow and your next assessment can show progress.',
  developing: 'Building toward grade-level expectations. Key areas to strengthen; small steps lead to big gains.',
  approaching: 'Approaching grade-level expectations. Keep reinforcing skills and you\'ll get there.',
  proficient: 'Meets grade-level expectations. Well done; keep up the good work.',
  advanced: 'Exceeds grade-level expectations. Outstanding performance; we appreciate your effort and mastery.',
};

const BAND_MESSAGES: Record<string, string> = {
  beginning: 'You have room to grow. Your next assessment can show progress.',
  developing: 'Small steps lead to big gains. Focus on one or two areas at a time.',
  approaching: 'Keep reinforcing skills and you\'ll get there.',
  proficient: 'Well done; we appreciate your effort and mastery.',
  advanced: 'Outstanding performance; we appreciate your effort and mastery.',
};

export interface ScoreInterpretation {
  bandId: string;
  label: string;
  description: string;
  message: string;
  color: string;
  isLowerBand: boolean;
  isProficientOrAbove: boolean;
}

/**
 * Get band and interpretation for a Growth Metric score (100-350).
 */
export function getScoreInterpretation(score: number): ScoreInterpretation {
  const clamped = Math.max(100, Math.min(350, Math.round(score)));
  const band = BANDS.find(b => clamped >= b.min && clamped <= b.max) || BANDS[0];
  const isLowerBand = ['beginning', 'developing', 'approaching'].includes(band.id);
  const isProficientOrAbove = ['proficient', 'advanced'].includes(band.id);
  return {
    bandId: band.id,
    label: band.label,
    description: BAND_DESCRIPTIONS[band.id] ?? band.label,
    message: BAND_MESSAGES[band.id] ?? '',
    color: band.color,
    isLowerBand,
    isProficientOrAbove,
  };
}

/**
 * Position of score on 100-350 scale as percentage (0-100) for scale bar.
 */
export function getScalePosition(score: number): number {
  const clamped = Math.max(100, Math.min(350, score));
  return ((clamped - 100) / 250) * 100;
}

/**
 * Framework line text by subject name (e.g. for report headers).
 */
export function getFrameworkLine(subjectName: string): string {
  const name = (subjectName || '').toLowerCase();
  if (name.includes('english') || name.includes('reading') || name.includes('language')) {
    return 'Aligned with CCSS ELA and Lexile reading measures';
  }
  if (name.includes('math')) {
    return 'Aligned with CCSS Math and depth of knowledge (DOK)';
  }
  if (name.includes('science')) {
    return 'Aligned with NGSS and depth of knowledge (DOK)';
  }
  return 'Aligned with curriculum standards and depth of knowledge (DOK)';
}

/** Calculation explanation shown under the score. */
export const SCORE_CALCULATION_LINE =
  'The Growth Metric Score reflects the difficulty of questions you answered correctly (Standard mode) or attempted (Adaptive mode), on a 100–350 scale.';
