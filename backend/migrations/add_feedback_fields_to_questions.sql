-- Part B: Add feedback fields to questions table
-- These fields store feedback for correct and incorrect answers (especially useful for MCQ/MRQ)

ALTER TABLE questions
  ADD COLUMN feedback_correct TEXT NULL COMMENT 'Feedback message shown when student answers correctly',
  ADD COLUMN feedback_incorrect TEXT NULL COMMENT 'Feedback message shown when student answers incorrectly (or common misconceptions)';
