-- Part A: Per-Question Time & Duration Intelligence
-- Add per-question expected time (mandatory) and optional future-ready fields.

-- Questions: expected time and optional timing metadata
ALTER TABLE questions
  ADD COLUMN expected_time_sec INT NOT NULL DEFAULT 30 COMMENT 'Expected time in seconds to answer (mandatory)',
  ADD COLUMN max_time_sec INT NULL COMMENT 'Optional cap for section-timed modes (future)',
  ADD COLUMN time_source VARCHAR(20) NULL COMMENT 'Optional: author | AI | empirical (future)';
  ADD COLUMN standard_focus VARCHAR(255) NULL COMMENT 'Sub-parameter/focus area within the standard (e.g., "evidence", "inference", "modeling") - suggested by AI or set by author';
  ADD COLUMN feedback_correct TEXT NULL COMMENT 'Feedback message shown when student answers correctly',
  ADD COLUMN feedback_incorrect TEXT NULL COMMENT 'Feedback message shown when student answers incorrectly (or common misconceptions)';

-- Assignments: store computed duration, target duration, and buffer
ALTER TABLE assignments
  ADD COLUMN computed_duration_sec INT NULL COMMENT 'Sum of question expected_time_sec for this assignment',
  ADD COLUMN target_duration_sec INT NULL COMMENT 'Target duration in seconds (e.g. from time limit)',
  ADD COLUMN buffer_percent DECIMAL(5,2) NULL DEFAULT 0 COMMENT 'Optional grade-based buffer 0-20%';


ALTER TABLE questions
  ADD COLUMN status ENUM('Draft', 'Operational', 'Rejected', 'Retired') DEFAULT 'Operational' COMMENT 'Question lifecycle status';

-- Update existing questions to Operational (they were already approved/manually created)
UPDATE questions SET status = 'Operational' WHERE status IS NULL OR status = '';
