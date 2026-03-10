-- Migration: Add AI grading result column to assessment_responses table
-- This column stores the AI grading result (correct/incorrect and reason) for Short Answer and Essay questions

ALTER TABLE `assessment_responses` 
ADD COLUMN `ai_grading_result` TEXT NULL DEFAULT NULL COMMENT 'JSON string containing AI grading result: {"correct": 1 or 0, "reason": "explanation"}' 
AFTER `is_correct`;

-- Add index for better query performance when filtering by AI graded responses
CREATE INDEX `idx_ai_grading_result` ON `assessment_responses` (`ai_grading_result`(100));
