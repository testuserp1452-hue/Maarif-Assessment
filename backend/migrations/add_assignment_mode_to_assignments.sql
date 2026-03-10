-- Add assignment_mode column to assignments table
-- This stores whether the assignment is Standard or Adaptive mode

ALTER TABLE assignments 
ADD COLUMN assignment_mode ENUM('Standard', 'Adaptive') NOT NULL DEFAULT 'Standard' 
AFTER description;