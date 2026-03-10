-- Migration: Add parent_id column to competencies table for hierarchy support
-- This allows competencies to have unlimited levels of nesting (1, 1.1, 1.1.a, etc.)

-- Add parent_id column (NULL or 0 means top-level competency)
ALTER TABLE competencies 
ADD COLUMN parent_id INT DEFAULT 0 COMMENT 'Parent competency ID (0 or NULL for top-level)' AFTER id;

-- Add index for better query performance
ALTER TABLE competencies 
ADD INDEX idx_competencies_parent (parent_id);

-- Add foreign key constraint (optional, can be removed if you want more flexibility)
-- Note: Using 0 for top-level instead of NULL for easier querying
-- ALTER TABLE competencies 
-- ADD CONSTRAINT fk_competencies_parent 
-- FOREIGN KEY (parent_id) REFERENCES competencies(id) ON DELETE CASCADE;

-- Update existing competencies to have parent_id = 0 (top-level)
UPDATE competencies SET parent_id = 0 WHERE parent_id IS NULL;
