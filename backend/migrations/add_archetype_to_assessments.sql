-- Migration: Add archetype fields to assessments table
-- This adds AI-generated archetype and description columns for personalized student profiles

ALTER TABLE assessments 
ADD COLUMN archetype VARCHAR(100) NULL,
ADD COLUMN archetype_description TEXT NULL;

-- Add indexes for potential filtering/sorting by archetype
CREATE INDEX idx_assessments_archetype ON assessments(archetype);
