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
