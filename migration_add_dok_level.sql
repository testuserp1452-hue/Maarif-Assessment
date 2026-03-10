-- Migration: Add DOK (Depth of Knowledge) Level Column to Questions Table
-- Date: 2026-01-22
-- Description: Adds dok_level column to store Depth of Knowledge level (1-4) for questions
--              This will be used for analysis and reporting purposes

-- Step 1: Add dok_level column to questions table
ALTER TABLE `questions` 
ADD COLUMN `dok_level` TINYINT DEFAULT NULL 
COMMENT 'Depth of Knowledge level (1-4): 1=Recall, 2=Skill/Concept, 3=Strategic Thinking, 4=Extended Thinking'
AFTER `difficulty_level`;

-- Step 2: Add check constraint to ensure dok_level is between 1 and 4 (if supported)
-- Note: MySQL doesn't support CHECK constraints in older versions, so validation will be handled in application layer
-- For MySQL 8.0.16+, you can add:
-- ALTER TABLE `questions` ADD CONSTRAINT `chk_dok_level` CHECK (`dok_level` IS NULL OR (`dok_level` >= 1 AND `dok_level` <= 4));

-- Step 3: Add index for dok_level to support filtering and analysis queries
ALTER TABLE `questions` 
ADD INDEX `idx_questions_dok_level` (`dok_level`);

-- Step 4: Add composite index for subject, grade, and dok_level for efficient filtering
ALTER TABLE `questions` 
ADD INDEX `idx_questions_subject_grade_dok` (`subject_id`, `grade_id`, `dok_level`);

-- Note: Existing questions will have NULL dok_level values
--       These can be updated later through the admin interface when editing questions
