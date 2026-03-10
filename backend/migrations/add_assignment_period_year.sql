-- Migration: Add assessment_period and year columns to assignments table
-- This allows Standard mode assignments to track which BOY/EOY period they belong to

-- Add assessment_period column
ALTER TABLE `assignments` 
ADD COLUMN `assessment_period` enum('BOY','EOY') CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NULL DEFAULT NULL 
COMMENT 'Assessment period for Standard mode assignments (BOY=Beginning of Year, EOY=End of Year)' 
AFTER `buffer_percent`;

-- Add year column  
ALTER TABLE `assignments`
ADD COLUMN `year` int NULL DEFAULT NULL 
COMMENT 'Academic year for Standard mode assignments'
AFTER `assessment_period`;

-- Create index for efficient filtering
CREATE INDEX `idx_assignments_period_year` ON `assignments` (`assessment_period`, `year`);


ALTER TABLE users 
MODIFY COLUMN role ENUM('admin', 'student', 'reviewer') NOT NULL DEFAULT 'student';

-- Create admin_grade_overrides table for tracking AI grade overrides
CREATE TABLE IF NOT EXISTS admin_grade_overrides (
  id INT AUTO_INCREMENT PRIMARY KEY,
  assessment_id INT NOT NULL,
  question_id INT NOT NULL,
  student_id INT NOT NULL,
  admin_id INT NOT NULL,
  original_is_correct BOOLEAN NOT NULL,
  new_is_correct BOOLEAN NOT NULL,
  override_reason TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE,
  FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_assessment_question_student (assessment_id, question_id, student_id),
  INDEX idx_admin_date (admin_id, created_at)
);

-- Add admin_override columns to assessment_responses table
ALTER TABLE assessment_responses 
ADD COLUMN admin_override BOOLEAN DEFAULT FALSE,
ADD COLUMN admin_override_id INT NULL,
ADD COLUMN admin_override_reason TEXT NULL,
ADD COLUMN admin_override_timestamp TIMESTAMP NULL;

-- Add foreign key for admin_override_id
ALTER TABLE assessment_responses 
ADD CONSTRAINT fk_admin_override_id 
FOREIGN KEY (admin_override_id) REFERENCES users(id) ON DELETE SET NULL;

 ALTER TABLE assignments
MODIFY COLUMN assessment_period ENUM('BOY', 'EOY', 'Other') CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL;

 ALTER TABLE assessments
MODIFY COLUMN assessment_period ENUM('BOY', 'EOY', 'Other') CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL;
