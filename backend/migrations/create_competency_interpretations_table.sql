-- Store AI-generated short interpretations (10-15 words) per assessment per competency.
-- Prevents re-fetching on refresh and saves tokens.
--
-- Note: No FOREIGN KEYs so this works when assessments uses MyISAM (which does not support FKs).
-- Referential integrity: assessment_id should exist in assessments(id), competency_id in competencies(id).
-- Application should delete or ignore rows when the referenced assessment/competency is deleted.
CREATE TABLE IF NOT EXISTS competency_interpretations (
  assessment_id INT NOT NULL,
  competency_id INT NOT NULL,
  interpretation VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (assessment_id, competency_id),
  KEY (assessment_id),
  KEY (competency_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
