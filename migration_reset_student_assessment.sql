-- Migration: Reset Student Assessment Attempt
-- This script allows you to delete a student's assessment attempt for a specific assignment
-- so they can retake the assessment without recreating the assignment
--
-- USAGE:
-- Replace @student_id and @assignment_id with the actual IDs before running
-- Example: SET @student_id = 10; SET @assignment_id = 8;

-- Set the student ID and assignment ID you want to reset
SET @student_id = 10;  -- Replace with actual student ID
SET @assignment_id = 8;  -- Replace with actual assignment ID

-- Step 1: Get all assessment IDs for this student and assignment (for reference)
-- You can run this query first to see what will be deleted:
-- SELECT id, date_taken, rit_score, correct_answers, total_questions 
-- FROM assessments 
-- WHERE student_id = @student_id AND assignment_id = @assignment_id;

-- Step 2: Delete assessment_competency_breakdown records
-- (Must be deleted before assessments due to foreign key constraints)
DELETE acb FROM assessment_competency_breakdown acb
INNER JOIN assessments a ON acb.assessment_id = a.id
WHERE a.student_id = @student_id 
AND a.assignment_id = @assignment_id;

-- Step 3: Delete student_competency_scores linked to these assessments
-- (Only delete records where assessment_id is set to these assessments)
DELETE scs FROM student_competency_scores scs
INNER JOIN assessments a ON scs.assessment_id = a.id
WHERE a.student_id = @student_id 
AND a.assignment_id = @assignment_id
AND scs.assessment_id IS NOT NULL;

-- Step 4: Delete assessment_responses (all question responses)
-- (Must be deleted before assessments due to foreign key constraints)
DELETE ar FROM assessment_responses ar
INNER JOIN assessments a ON ar.assessment_id = a.id
WHERE a.student_id = @student_id 
AND a.assignment_id = @assignment_id;

-- Step 5: Delete the assessments themselves
DELETE FROM assessments
WHERE student_id = @student_id 
AND assignment_id = @assignment_id;

-- Step 6: Reset assignment_students completion status
-- This allows the student to retake the assignment
UPDATE assignment_students
SET is_completed = 0,
    completed_at = NULL
WHERE assignment_id = @assignment_id
AND student_id = @student_id;

-- Verification query (run this to check what was deleted)
-- SELECT 
--     'Assessments deleted' as table_name,
--     COUNT(*) as records_deleted
-- FROM assessments 
-- WHERE student_id = @student_id AND assignment_id = @assignment_id
-- UNION ALL
-- SELECT 
--     'Assignment completion reset' as table_name,
--     COUNT(*) as records_updated
-- FROM assignment_students
-- WHERE assignment_id = @assignment_id AND student_id = @student_id AND is_completed = 0;
