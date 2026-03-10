-- Migration: Make threshold and feedback description fields optional in competencies table
-- This allows competencies to be created without thresholds and feedback descriptions

-- Make feedback description fields nullable
ALTER TABLE competencies 
MODIFY COLUMN strong_description TEXT NULL COMMENT 'Feedback for students performing well (70+ score)';

ALTER TABLE competencies 
MODIFY COLUMN neutral_description TEXT NULL COMMENT 'Feedback for students performing average (50-70 score)';

ALTER TABLE competencies 
MODIFY COLUMN growth_description TEXT NULL COMMENT 'Feedback for students needing improvement (<50 score)';

-- Make threshold fields nullable (remove NOT NULL and DEFAULT)
ALTER TABLE competencies 
MODIFY COLUMN strong_threshold INT NULL COMMENT 'Minimum score for strong performance';

ALTER TABLE competencies 
MODIFY COLUMN neutral_threshold INT NULL COMMENT 'Minimum score for neutral performance';
