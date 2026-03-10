-- Add Lexile measure to questions (single value per question, used for English/Reading).
-- K12 Lexile scale: typically 0L–1700L (and BR for beginning readers, often stored as low values).
-- Range (min/max) is used only for filtering when creating/selecting questions; each question stores one lexile value.

ALTER TABLE questions
  ADD COLUMN lexile SMALLINT NULL COMMENT 'Lexile measure (K12: ~0-1700L). One value per question. Used for English/Reading; NULL for other subjects.';

-- Index for filtering questions by Lexile range (e.g. English item selection)
CREATE INDEX idx_questions_lexile ON questions (lexile);
CREATE INDEX idx_questions_subject_lexile ON questions (subject_id, lexile);

-- AI alignment check: grade/difficulty/DOK consistency (batch check result stored per question)
ALTER TABLE questions
  ADD COLUMN alignment_checked_at TIMESTAMP NULL COMMENT 'When the last alignment check was run',
  ADD COLUMN alignment_status VARCHAR(20) NULL COMMENT 'aligned, warning, misaligned, or error',
  ADD COLUMN alignment_reason TEXT NULL COMMENT 'AI explanation: what is wrong / why (not) appropriate',
  ADD COLUMN alignment_suggested_difficulty SMALLINT NULL COMMENT 'AI-recommended difficulty (100-350)',
  ADD COLUMN alignment_suggested_dok TINYINT NULL COMMENT 'AI-recommended DOK (1-4)',
  ADD COLUMN alignment_suggested_lexile SMALLINT NULL COMMENT 'AI-suggested Lexile (K12); English only';
  ADD COLUMN alignment_suggested_grade_id INT NULL COMMENT 'AI-suggested grade (FK grades.id); content-appropriate grade level';

CREATE INDEX idx_questions_alignment_status ON questions (alignment_status);
