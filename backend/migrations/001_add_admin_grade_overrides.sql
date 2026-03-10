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
  FOREIGN KEY (assessment_id) REFERENCES assignments(id) ON DELETE CASCADE,
  FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_assessment_question_student (assessment_id, question_id, student_id),
  INDEX idx_admin_date (admin_id, created_at)
);

-- Add admin_override columns to assessment_responses table if they don't exist
ALTER TABLE assessment_responses 
ADD COLUMN IF NOT EXISTS admin_override BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS admin_override_id INT NULL,
ADD COLUMN IF NOT EXISTS admin_override_reason TEXT NULL,
ADD COLUMN IF NOT EXISTS admin_override_timestamp TIMESTAMP NULL;

-- Add foreign key for admin_override_id
ALTER TABLE assessment_responses 
ADD CONSTRAINT fk_admin_override_id 
FOREIGN KEY (admin_override_id) REFERENCES users(id) ON DELETE SET NULL;
