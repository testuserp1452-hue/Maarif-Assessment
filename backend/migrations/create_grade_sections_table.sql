-- Migration: Create grade_sections table to support grade sections/divisions

CREATE TABLE IF NOT EXISTS `grade_sections` (
  `id` int NOT NULL AUTO_INCREMENT,
  `grade_id` int NOT NULL,
  `name` varchar(50) COLLATE utf8mb4_general_ci NOT NULL,
  `display_name` varchar(100) COLLATE utf8mb4_general_ci NOT NULL,
  `description` text COLLATE utf8mb4_general_ci,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_grade_section` (`grade_id`,`name`),
  KEY `idx_grade_sections_grade` (`grade_id`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

ALTER TABLE `users`
ADD COLUMN `grade_section_id` INT NULL DEFAULT NULL COMMENT 'Grade Section ID (grade_sections.id, not enforced)' AFTER `id`,
ADD KEY `idx_users_grade_section` (`grade_section_id`);