-- Migration: Add standard and content_focus columns to questions table
-- These fields are used for AI grading parameters along with DOK level
-- NGSS (Next Generation Science Standards) for Science
-- CGSA (Common Core State Standards) for English and Maths

ALTER TABLE `questions` 
ADD COLUMN `standard` VARCHAR(255) DEFAULT NULL COMMENT 'Standard identifier (e.g., NGSS, CGSA)',
ADD COLUMN `content_focus` TEXT DEFAULT NULL COMMENT 'Content Focus description - parameters for DOK level used in AI grading';

-- Add indexes for better query performance
ALTER TABLE `questions`
ADD INDEX `idx_questions_standard` (`standard`),
ADD INDEX `idx_questions_content_focus` (`content_focus`(255));
