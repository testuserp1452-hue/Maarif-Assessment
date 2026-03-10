-- =============================================================================
-- Lexile estimation (IRT/Rasch) for English assessments only
-- Adds columns to store estimated Lexile and confidence range per assessment.
-- Run this migration after assessments are completed; backend will populate
-- these only when subject is English and questions have lexile values.
-- =============================================================================

-- Add Lexile estimate columns to assessments (English only; NULL for other subjects)
ALTER TABLE `assessments`
  ADD COLUMN `estimated_lexile` smallint DEFAULT NULL COMMENT 'IRT-estimated Lexile (K12). Filled only for English assessments with Lexile-tagged questions.' AFTER `rit_score`,
  ADD COLUMN `estimated_lexile_low` smallint DEFAULT NULL COMMENT 'Lower bound of Lexile confidence range (θ - 0.2).' AFTER `estimated_lexile`,
  ADD COLUMN `estimated_lexile_high` smallint DEFAULT NULL COMMENT 'Upper bound of Lexile confidence range (θ + 0.2).' AFTER `estimated_lexile_low`,
  ADD COLUMN `theta_ability` decimal(6,4) DEFAULT NULL COMMENT 'Rasch ability (θ) from IRT; for debugging/reporting.' AFTER `estimated_lexile_high`;

-- Index for filtering/reporting by estimated Lexile (e.g. English dashboards)
CREATE INDEX `idx_assessments_estimated_lexile` ON `assessments` (`estimated_lexile`);

-- Optional: index for “has Lexile estimate” (subject_id + estimated_lexile IS NOT NULL)
CREATE INDEX `idx_assessments_subject_estimated_lexile` ON `assessments` (`subject_id`, `estimated_lexile`);

-- Recreate assessment_results view so it exposes Lexile fields for APIs/reports
DROP VIEW IF EXISTS `assessment_results`;

CREATE VIEW `assessment_results` AS
SELECT
  `a`.`id` AS `id`,
  `a`.`student_id` AS `student_id`,
  `u`.`first_name` AS `first_name`,
  `u`.`last_name` AS `last_name`,
  `u`.`username` AS `username`,
  `s`.`name` AS `school_name`,
  `g`.`display_name` AS `grade_name`,
  `a`.`subject_id` AS `subject_id`,
  `sub`.`name` AS `subject_name`,
  `a`.`assessment_period` AS `assessment_period`,
  `a`.`rit_score` AS `rit_score`,
  `a`.`estimated_lexile` AS `estimated_lexile`,
  `a`.`estimated_lexile_low` AS `estimated_lexile_low`,
  `a`.`estimated_lexile_high` AS `estimated_lexile_high`,
  `a`.`theta_ability` AS `theta_ability`,
  `a`.`correct_answers` AS `correct_answers`,
  `a`.`total_questions` AS `total_questions`,
  `a`.`date_taken` AS `date_taken`,
  `a`.`duration_minutes` AS `duration_minutes`,
  `a`.`year` AS `year`
FROM ((((`assessments` `a`
  LEFT JOIN `users` `u` ON ((`a`.`student_id` = `u`.`id`)))
  LEFT JOIN `schools` `s` ON ((`u`.`school_id` = `s`.`id`)))
  LEFT JOIN `grades` `g` ON ((`a`.`grade_id` = `g`.`id`)))
  LEFT JOIN `subjects` `sub` ON ((`a`.`subject_id` = `sub`.`id`)))
WHERE (`a`.`rit_score` IS NOT NULL);
