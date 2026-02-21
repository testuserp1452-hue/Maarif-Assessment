/**
 * K12 Lexile "At Benchmark" / "Proficient" ranges (recommended for question generation).
 * Source: LEXILE LEVEL chart / LEXILES & GRADE LEVEL EQUIVALENTS (Proficient column).
 * BR = Beginning Reader (treated as 0 for numeric range).
 */
export const K12_LEXILE_AT_BENCHMARK: Record<number, { min: number; max: number }> = {
  1: { min: 100, max: 400 },
  2: { min: 300, max: 600 },
  3: { min: 500, max: 800 },
  4: { min: 600, max: 900 },
  5: { min: 700, max: 1000 },
  6: { min: 800, max: 1050 },
  7: { min: 850, max: 1100 },
  8: { min: 900, max: 1150 },
  9: { min: 1000, max: 1200 },
  10: { min: 1025, max: 1250 },
  11: { min: 1050, max: 1300 },
  12: { min: 1050, max: 1300 },
};

/**
 * Get grade number (1–12) from a grade object (display_name e.g. "Grade 5", or grade_level).
 */
export function getGradeNumber(grade: { display_name?: string; name?: string; grade_level?: number | null } | undefined): number | null {
  if (!grade) return null;
  if (grade.grade_level != null && grade.grade_level >= 1 && grade.grade_level <= 12) {
    return grade.grade_level;
  }
  const name = (grade.display_name || grade.name || '').trim();
  const match = name.match(/(\d+)/);
  if (match) {
    const num = parseInt(match[1], 10);
    if (num >= 1 && num <= 12) return num;
  }
  return null;
}

/**
 * Get recommended Lexile min/max for a grade (At Benchmark). Returns null if grade not 1–12.
 */
export function getLexileRangeForGrade(gradeNumber: number | null): { min: number; max: number } | null {
  if (gradeNumber == null || gradeNumber < 1 || gradeNumber > 12) return null;
  return K12_LEXILE_AT_BENCHMARK[gradeNumber] ?? null;
}
