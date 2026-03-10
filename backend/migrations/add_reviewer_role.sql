-- Migration: Add 'reviewer' role to the users table role enum
-- Reviewers can review, edit, approve/reject draft questions

-- MySQL doesn't allow modifying ENUM directly, so we need to ALTER the column
ALTER TABLE users 
MODIFY COLUMN role ENUM('admin', 'student', 'reviewer') NOT NULL DEFAULT 'student';

-- Add reviewer-specific permissions/notes
-- Reviewers can:
-- - View all Draft questions
-- - Edit Draft questions
-- - Approve questions (move to Operational)
-- - Reject questions (move to Rejected)
-- - Cannot delete questions (only admin)
-- - Cannot create new questions via AI generation (only admin)
