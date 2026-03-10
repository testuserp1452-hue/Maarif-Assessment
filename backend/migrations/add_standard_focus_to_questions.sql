-- Part B: Add standardFocus (sub-parameter of standard) to questions table
-- This field stores the suggested focus area within a standard (e.g., "evidence", "inference", "modeling")

ALTER TABLE questions
  ADD COLUMN standard_focus VARCHAR(255) NULL COMMENT 'Sub-parameter/focus area within the standard (e.g., "evidence", "inference", "modeling") - suggested by AI or set by author';
