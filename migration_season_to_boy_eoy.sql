-- Migration: Replace Season-based Assessment Periods with BOY/EOY
-- Changes enum from 'Fall','Winter','Spring' to 'BOY','EOY'
-- Date: 2026-01-22

-- Step 1: Update the enum definition for assessment_period column
ALTER TABLE `assessments` 
MODIFY COLUMN `assessment_period` enum('BOY','EOY') CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL;

-- Step 2: Update existing data (mapping old seasons to new periods)
-- Fall -> BOY (Beginning of Year)
UPDATE `assessments` SET `assessment_period` = 'BOY' WHERE `assessment_period` = 'Fall';

-- Winter -> BOY (treating as beginning of calendar year)
UPDATE `assessments` SET `assessment_period` = 'BOY' WHERE `assessment_period` = 'Winter';

-- Spring -> EOY (End of Year)
UPDATE `assessments` SET `assessment_period` = 'EOY' WHERE `assessment_period` = 'Spring';

-- Note: The column name 'assessment_period' remains the same to avoid breaking existing queries
-- Only the enum values have changed from seasons to BOY/EOY
