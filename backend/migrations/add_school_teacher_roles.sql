-- Migration: Add school and teacher roles, and teacher grade assignments
-- This migration adds support for school logins and teacher management

-- Step 1: Modify users table to add 'school' and 'teacher' roles
ALTER TABLE `users` 
MODIFY COLUMN `role` enum('admin','student','reviewer','school','teacher') COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'student';

-- Step 2: Create teacher_grade_assignments table to link teachers to grades
CREATE TABLE IF NOT EXISTS `teacher_grade_assignments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `teacher_id` int NOT NULL COMMENT 'User ID of the teacher',
  `grade_id` int NOT NULL COMMENT 'Grade ID assigned to the teacher',
  `school_id` int NOT NULL COMMENT 'School ID (for filtering)',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `teacher_grade_unique` (`teacher_id`,`grade_id`),
  KEY `idx_teacher_grade_assignments_teacher` (`teacher_id`),
  KEY `idx_teacher_grade_assignments_grade` (`grade_id`),
  KEY `idx_teacher_grade_assignments_school` (`school_id`),
  KEY `idx_teacher_grade_assignments_comprehensive` (`teacher_id`,`school_id`,`grade_id`),
  CONSTRAINT `fk_teacher_grade_teacher` FOREIGN KEY (`teacher_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_teacher_grade_grade` FOREIGN KEY (`grade_id`) REFERENCES `grades` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_teacher_grade_school` FOREIGN KEY (`school_id`) REFERENCES `schools` (`id`) ON DELETE CASCADE
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
