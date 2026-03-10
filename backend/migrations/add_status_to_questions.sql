-- Part D: Add status field to questions table for lifecycle management
-- Status values: 'Draft', 'Operational', 'Rejected', 'Retired'
-- Draft: AI-generated questions awaiting review
-- Operational: Approved questions available for use
-- Rejected: Questions that were rejected during review (kept in DB for audit, hidden from frontend)
-- Retired: Questions that are no longer used (future enhancement)

ALTER TABLE questions
  ADD COLUMN status ENUM('Draft', 'Operational', 'Rejected', 'Retired') DEFAULT 'Operational' COMMENT 'Question lifecycle status';

-- Update existing questions to Operational (they were already approved/manually created)
UPDATE questions SET status = 'Operational' WHERE status IS NULL OR status = '';
