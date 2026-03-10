-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1:3306
-- Generation Time: Feb 24, 2026 at 07:21 AM
-- Server version: 9.1.0
-- PHP Version: 8.1.31

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `map_assessment`
--

-- --------------------------------------------------------

--
-- Table structure for table `admin_grade_overrides`
--

DROP TABLE IF EXISTS `admin_grade_overrides`;
CREATE TABLE IF NOT EXISTS `admin_grade_overrides` (
  `id` int NOT NULL AUTO_INCREMENT,
  `assessment_id` int NOT NULL,
  `question_id` int NOT NULL,
  `student_id` int NOT NULL,
  `admin_id` int NOT NULL,
  `original_is_correct` tinyint(1) NOT NULL,
  `new_is_correct` tinyint(1) NOT NULL,
  `override_reason` text COLLATE utf8mb4_general_ci NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `question_id` (`question_id`),
  KEY `student_id` (`student_id`),
  KEY `idx_assessment_question_student` (`assessment_id`,`question_id`,`student_id`),
  KEY `idx_admin_date` (`admin_id`,`created_at`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `assessments`
--

DROP TABLE IF EXISTS `assessments`;
CREATE TABLE IF NOT EXISTS `assessments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `student_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `grade_id` int DEFAULT NULL,
  `assessment_mode` enum('Standard','Adaptive') COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'Adaptive',
  `assignment_id` int DEFAULT NULL COMMENT 'Reference to assignment template for Standard mode assessments',
  `assessment_period` enum('BOY','EOY','Other') CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL,
  `total_questions` int DEFAULT '10',
  `correct_answers` int DEFAULT '0',
  `date_taken` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `duration_minutes` int DEFAULT NULL,
  `time_limit_minutes` int DEFAULT NULL,
  `rit_score` int DEFAULT NULL,
  `year` int NOT NULL DEFAULT '2025',
  `competency_summary` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin COMMENT 'JSON summary of competency scores for this assessment',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `archetype` varchar(100) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `archetype_description` text COLLATE utf8mb4_general_ci,
  PRIMARY KEY (`id`),
  KEY `subject_id` (`subject_id`),
  KEY `idx_student_subject` (`student_id`,`subject_id`),
  KEY `idx_assessments_rit_score` (`rit_score`),
  KEY `idx_assessments_year` (`year`),
  KEY `idx_assessments_student_subject_year` (`student_id`,`subject_id`,`year`),
  KEY `idx_assessments_grade` (`grade_id`),
  KEY `idx_assessments_student_subject_grade` (`student_id`,`subject_id`,`grade_id`),
  KEY `idx_assessments_grade_year` (`grade_id`,`year`),
  KEY `idx_assessments_comprehensive` (`student_id`,`subject_id`,`grade_id`,`year`,`assessment_period`),
  KEY `idx_assessments_mode` (`assessment_mode`),
  KEY `idx_assessments_assignment` (`assignment_id`),
  KEY `idx_assessments_student_mode` (`student_id`,`assessment_mode`),
  KEY `idx_assessments_student_subject_mode` (`student_id`,`subject_id`,`assessment_mode`),
  KEY `idx_assessments_archetype` (`archetype`)
) ;

--
-- Triggers `assessments`
--
DROP TRIGGER IF EXISTS `after_assessment_completion`;
DELIMITER $$
CREATE TRIGGER `after_assessment_completion` AFTER UPDATE ON `assessments` FOR EACH ROW BEGIN
  -- Only trigger when rit_score is updated from NULL to NOT NULL (assessment completed)
  IF OLD.rit_score IS NULL AND NEW.rit_score IS NOT NULL THEN
    CALL CalculateCompetencyScores(NEW.id);
  END IF;
END
$$
DELIMITER ;

-- --------------------------------------------------------

--
-- Table structure for table `assessment_competency_breakdown`
--

DROP TABLE IF EXISTS `assessment_competency_breakdown`;
CREATE TABLE IF NOT EXISTS `assessment_competency_breakdown` (
  `id` int NOT NULL AUTO_INCREMENT,
  `assessment_id` int NOT NULL,
  `competency_id` int NOT NULL,
  `questions_attempted` int NOT NULL DEFAULT '0',
  `questions_correct` int NOT NULL DEFAULT '0',
  `total_weight` decimal(5,2) NOT NULL DEFAULT '0.00' COMMENT 'Sum of weights for attempted questions',
  `weighted_correct` decimal(5,2) NOT NULL DEFAULT '0.00' COMMENT 'Sum of weights for correct answers',
  `competency_score` decimal(5,2) NOT NULL DEFAULT '0.00' COMMENT 'Competency score for this assessment',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `assessment_competency_unique` (`assessment_id`,`competency_id`),
  KEY `idx_assessment_competency_breakdown_assessment` (`assessment_id`),
  KEY `idx_assessment_competency_breakdown_competency` (`competency_id`),
  KEY `idx_assessment_competency_breakdown_score` (`competency_score`),
  KEY `idx_assessment_competency_performance` (`assessment_id`,`competency_score`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Stand-in structure for view `assessment_competency_details`
-- (See below for the actual view)
--
DROP VIEW IF EXISTS `assessment_competency_details`;
CREATE TABLE IF NOT EXISTS `assessment_competency_details` (
`assessment_id` int
,`student_id` int
,`first_name` varchar(100)
,`last_name` varchar(100)
,`username` varchar(50)
,`subject_name` varchar(100)
,`assessment_period` enum('BOY','EOY','Other')
,`year` int
,`date_taken` timestamp
,`competency_code` varchar(20)
,`competency_name` varchar(100)
,`questions_attempted` int
,`questions_correct` int
,`competency_score` decimal(5,2)
,`total_weight` decimal(5,2)
,`weighted_correct` decimal(5,2)
,`performance_level` varchar(7)
);

-- --------------------------------------------------------

--
-- Table structure for table `assessment_configurations`
--

DROP TABLE IF EXISTS `assessment_configurations`;
CREATE TABLE IF NOT EXISTS `assessment_configurations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `grade_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `time_limit_minutes` int NOT NULL DEFAULT '30',
  `question_count` int NOT NULL DEFAULT '10',
  `default_mode` enum('Standard','Adaptive') COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'Adaptive',
  `is_active` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `grade_subject_unique` (`grade_id`,`subject_id`),
  KEY `idx_config_grade` (`grade_id`),
  KEY `idx_config_subject` (`subject_id`),
  KEY `idx_config_active` (`is_active`),
  KEY `idx_config_mode` (`default_mode`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `assessment_responses`
--

DROP TABLE IF EXISTS `assessment_responses`;
CREATE TABLE IF NOT EXISTS `assessment_responses` (
  `id` int NOT NULL AUTO_INCREMENT,
  `assessment_id` int NOT NULL,
  `question_id` int NOT NULL,
  `question_order` int NOT NULL,
  `selected_option_index` text COLLATE utf8mb4_general_ci COMMENT 'Stores answer: integer index for MCQ/TrueFalse, JSON array for MultipleSelect/FillInBlank/Matching, or text for ShortAnswer/Essay',
  `is_correct` tinyint(1) DEFAULT NULL,
  `ai_grading_result` text COLLATE utf8mb4_general_ci COMMENT 'JSON string containing AI grading result: {"correct": 1 or 0, "reason": "explanation"}',
  `response_time_seconds` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `question_difficulty` int DEFAULT NULL,
  `admin_override` tinyint(1) DEFAULT '0',
  `admin_override_id` int DEFAULT NULL,
  `admin_override_reason` text COLLATE utf8mb4_general_ci,
  `admin_override_timestamp` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `assessment_id` (`assessment_id`),
  KEY `question_id` (`question_id`),
  KEY `idx_responses_question_difficulty` (`question_difficulty`),
  KEY `idx_ai_grading_result` (`ai_grading_result`(100)),
  KEY `fk_admin_override_id` (`admin_override_id`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Stand-in structure for view `assessment_results`
-- (See below for the actual view)
--
DROP VIEW IF EXISTS `assessment_results`;
CREATE TABLE IF NOT EXISTS `assessment_results` (
`id` int
,`student_id` int
,`first_name` varchar(100)
,`last_name` varchar(100)
,`username` varchar(50)
,`school_name` varchar(100)
,`grade_name` varchar(100)
,`subject_id` int
,`subject_name` varchar(100)
,`assessment_period` enum('BOY','EOY','Other')
,`rit_score` int
,`correct_answers` int
,`total_questions` int
,`date_taken` timestamp
,`duration_minutes` int
,`year` int
);

-- --------------------------------------------------------

--
-- Table structure for table `assignments`
--

DROP TABLE IF EXISTS `assignments`;
CREATE TABLE IF NOT EXISTS `assignments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(255) COLLATE utf8mb4_general_ci NOT NULL COMMENT 'Assignment name/title',
  `description` text COLLATE utf8mb4_general_ci COMMENT 'Assignment description',
  `assignment_mode` enum('Standard','Adaptive') COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'Standard',
  `subject_id` int NOT NULL,
  `grade_id` int DEFAULT NULL COMMENT 'Target grade level (NULL = all grades)',
  `created_by` int NOT NULL COMMENT 'Admin user who created this assignment',
  `time_limit_minutes` int DEFAULT NULL COMMENT 'Time limit for this assignment (NULL = no limit)',
  `total_questions` int NOT NULL DEFAULT '0' COMMENT 'Total number of questions in this assignment',
  `is_active` tinyint(1) DEFAULT '1' COMMENT 'Whether this assignment is active and available',
  `is_published` tinyint(1) DEFAULT '0' COMMENT 'Whether this assignment is published and visible to students',
  `question_sequence` enum('fixed','random') COLLATE utf8mb4_general_ci DEFAULT 'fixed' COMMENT 'Question sequence: fixed or random',
  `option_sequence` enum('fixed','random') COLLATE utf8mb4_general_ci DEFAULT 'fixed' COMMENT 'Option sequence: fixed or random',
  `difficulty_level` int DEFAULT '225' COMMENT 'Difficulty level (RIT score)',
  `start_date` datetime DEFAULT NULL COMMENT 'Start date and time when assignment becomes available',
  `end_date` datetime DEFAULT NULL COMMENT 'End date and time when assignment becomes unavailable',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `computed_duration_sec` int DEFAULT NULL COMMENT 'Sum of question expected_time_sec for this assignment',
  `target_duration_sec` int DEFAULT NULL COMMENT 'Target duration in seconds (e.g. from time limit)',
  `buffer_percent` decimal(5,2) DEFAULT '0.00' COMMENT 'Optional grade-based buffer 0-20%',
  `assessment_period` enum('BOY','EOY','Other') CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL,
  `year` int DEFAULT NULL COMMENT 'Academic year for Standard mode assignments',
  PRIMARY KEY (`id`),
  KEY `idx_assignments_subject` (`subject_id`),
  KEY `idx_assignments_grade` (`grade_id`),
  KEY `idx_assignments_created_by` (`created_by`),
  KEY `idx_assignments_active` (`is_active`),
  KEY `idx_assignments_published` (`is_published`),
  KEY `idx_assignments_subject_grade` (`subject_id`,`grade_id`),
  KEY `idx_assignments_comprehensive` (`subject_id`,`grade_id`,`is_active`,`is_published`),
  KEY `idx_assignments_available` (`is_active`,`is_published`,`subject_id`,`grade_id`),
  KEY `idx_assignments_difficulty` (`difficulty_level`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `assignment_questions`
--

DROP TABLE IF EXISTS `assignment_questions`;
CREATE TABLE IF NOT EXISTS `assignment_questions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `assignment_id` int NOT NULL,
  `question_id` int NOT NULL,
  `question_order` int NOT NULL COMMENT 'Order of question in the assignment (1, 2, 3, ...)',
  `points` decimal(5,2) DEFAULT '1.00' COMMENT 'Points awarded for correct answer',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_assignment_question_order` (`assignment_id`,`question_order`),
  KEY `idx_assignment_questions_assignment` (`assignment_id`),
  KEY `idx_assignment_questions_question` (`question_id`),
  KEY `idx_assignment_questions_order` (`assignment_id`,`question_order`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `assignment_students`
--

DROP TABLE IF EXISTS `assignment_students`;
CREATE TABLE IF NOT EXISTS `assignment_students` (
  `id` int NOT NULL AUTO_INCREMENT,
  `assignment_id` int NOT NULL,
  `student_id` int NOT NULL,
  `assigned_by` int NOT NULL COMMENT 'Admin who assigned this to the student',
  `assigned_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `due_date` timestamp NULL DEFAULT NULL COMMENT 'Optional due date for the assignment',
  `is_completed` tinyint(1) DEFAULT '0' COMMENT 'Whether student has completed this assignment',
  `completed_at` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_assignment_student` (`assignment_id`,`student_id`),
  KEY `idx_assignment_students_assignment` (`assignment_id`),
  KEY `idx_assignment_students_student` (`student_id`),
  KEY `idx_assignment_students_completed` (`is_completed`),
  KEY `idx_assignment_students_due_date` (`due_date`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `competencies`
--

DROP TABLE IF EXISTS `competencies`;
CREATE TABLE IF NOT EXISTS `competencies` (
  `id` int NOT NULL AUTO_INCREMENT,
  `parent_id` int DEFAULT '0' COMMENT 'Parent competency ID (0 or NULL for top-level)',
  `code` varchar(20) COLLATE utf8mb4_general_ci NOT NULL COMMENT 'Unique competency code (e.g., ENG001, LOG002)',
  `name` varchar(100) COLLATE utf8mb4_general_ci NOT NULL COMMENT 'Competency name (e.g., Engagement in Class, Logical Reasoning)',
  `description` text COLLATE utf8mb4_general_ci COMMENT 'General description of the competency',
  `strong_description` text COLLATE utf8mb4_general_ci COMMENT 'Feedback for students performing well (70+ score)',
  `neutral_description` text COLLATE utf8mb4_general_ci COMMENT 'Feedback for students performing average (50-70 score)',
  `growth_description` text COLLATE utf8mb4_general_ci COMMENT 'Feedback for students needing improvement (<50 score)',
  `strong_threshold` int DEFAULT NULL COMMENT 'Minimum score for strong performance',
  `neutral_threshold` int DEFAULT NULL COMMENT 'Minimum score for neutral performance',
  `is_active` tinyint(1) DEFAULT '1' COMMENT 'Whether this competency is active',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `competency_code_unique` (`code`),
  UNIQUE KEY `competency_name_unique` (`name`),
  KEY `idx_competencies_active` (`is_active`),
  KEY `idx_competencies_code` (`code`),
  KEY `idx_competencies_search` (`is_active`,`code`,`name`),
  KEY `idx_competencies_parent` (`parent_id`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Stand-in structure for view `competency_performance_overview`
-- (See below for the actual view)
--
DROP VIEW IF EXISTS `competency_performance_overview`;
CREATE TABLE IF NOT EXISTS `competency_performance_overview` (
`student_id` int
,`first_name` varchar(100)
,`last_name` varchar(100)
,`username` varchar(50)
,`competency_id` int
,`competency_code` varchar(20)
,`competency_name` varchar(100)
,`final_score` decimal(5,2)
,`feedback_type` enum('strong','neutral','growth')
,`feedback_text` text
,`questions_attempted` int
,`questions_correct` int
,`raw_score` decimal(5,2)
,`date_calculated` timestamp
,`subject_name` varchar(100)
,`subject_id` int
);

-- --------------------------------------------------------

--
-- Table structure for table `grades`
--

DROP TABLE IF EXISTS `grades`;
CREATE TABLE IF NOT EXISTS `grades` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(50) COLLATE utf8mb4_general_ci NOT NULL,
  `display_name` varchar(100) COLLATE utf8mb4_general_ci NOT NULL,
  `grade_level` int DEFAULT NULL COMMENT 'Grade level (1-12) or NULL for non-numeric grades like Pre-K, College, etc.',
  `description` text COLLATE utf8mb4_general_ci,
  `is_active` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `grade_name_unique` (`name`),
  UNIQUE KEY `grade_level_unique` (`grade_level`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `grade_subjects`
--

DROP TABLE IF EXISTS `grade_subjects`;
CREATE TABLE IF NOT EXISTS `grade_subjects` (
  `id` int NOT NULL AUTO_INCREMENT,
  `grade_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `is_required` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `grade_subject_unique` (`grade_id`,`subject_id`),
  KEY `idx_grade_subjects_grade` (`grade_id`),
  KEY `idx_grade_subjects_subject` (`subject_id`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `questions`
--

DROP TABLE IF EXISTS `questions`;
CREATE TABLE IF NOT EXISTS `questions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `subject_id` int NOT NULL,
  `grade_id` int DEFAULT NULL,
  `question_text` text COLLATE utf8mb4_general_ci NOT NULL,
  `question_type` enum('MCQ','TrueFalse','Matching','FillInBlank','ShortAnswer','Essay','MultipleSelect') COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'MCQ',
  `options` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `correct_option_index` int NOT NULL,
  `difficulty_level` int NOT NULL,
  `dok_level` tinyint DEFAULT NULL COMMENT 'Depth of Knowledge level (1-4): 1=Recall, 2=Skill/Concept, 3=Strategic Thinking, 4=Extended Thinking',
  `created_by` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `primary_competency_id` int DEFAULT NULL COMMENT 'Primary competency for this question (for backward compatibility)',
  `correct_answer` text COLLATE utf8mb4_general_ci COMMENT 'For non-MCQ types: stores correct answer(s) as JSON',
  `question_metadata` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin COMMENT 'Additional metadata for question types (e.g., matching pairs, fill-in options)',
  `standard` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT 'Standard identifier (e.g., NGSS, CGSA)',
  `content_focus` text COLLATE utf8mb4_general_ci COMMENT 'Content Focus description - parameters for DOK level used in AI grading',
  `expected_time_sec` int NOT NULL DEFAULT '30' COMMENT 'Expected time in seconds to answer (mandatory)',
  `max_time_sec` int DEFAULT NULL COMMENT 'Optional cap for section-timed modes (future)',
  `time_source` varchar(20) COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT 'Optional: author | AI | empirical (future)',
  `standard_focus` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT 'Sub-parameter/focus area within the standard (e.g., "evidence", "inference", "modeling") - suggested by AI or set by author',
  `feedback_correct` text COLLATE utf8mb4_general_ci COMMENT 'Feedback message shown when student answers correctly',
  `feedback_incorrect` text COLLATE utf8mb4_general_ci COMMENT 'Feedback message shown when student answers incorrectly (or common misconceptions)',
  `status` enum('Draft','Operational','Rejected','Retired') COLLATE utf8mb4_general_ci DEFAULT 'Operational' COMMENT 'Question lifecycle status',
  `lexile` smallint DEFAULT NULL COMMENT 'Lexile measure (K12: ~0-1700L). One value per question. Used for English/Reading; NULL for other subjects.',
  `alignment_checked_at` timestamp NULL DEFAULT NULL COMMENT 'When the last alignment check was run',
  `alignment_status` varchar(20) COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT 'aligned, warning, misaligned, or error',
  `alignment_reason` text COLLATE utf8mb4_general_ci COMMENT 'AI explanation: what is wrong / why (not) appropriate',
  `alignment_suggested_difficulty` smallint DEFAULT NULL COMMENT 'AI-recommended difficulty (100-350)',
  `alignment_suggested_dok` tinyint DEFAULT NULL COMMENT 'AI-recommended DOK (1-4)',
  `alignment_suggested_lexile` smallint DEFAULT NULL COMMENT 'AI-suggested Lexile (K12); English only',
  `alignment_suggested_grade_id` int DEFAULT NULL COMMENT 'AI-suggested grade (FK grades.id); content-appropriate grade level',
  PRIMARY KEY (`id`),
  KEY `created_by` (`created_by`),
  KEY `idx_subject_difficulty` (`subject_id`,`difficulty_level`),
  KEY `idx_questions_grade` (`grade_id`),
  KEY `idx_questions_subject_grade` (`subject_id`,`grade_id`),
  KEY `idx_questions_grade_difficulty` (`grade_id`,`difficulty_level`),
  KEY `idx_questions_comprehensive` (`subject_id`,`grade_id`,`difficulty_level`),
  KEY `idx_questions_primary_competency` (`primary_competency_id`),
  KEY `idx_questions_type` (`question_type`),
  KEY `idx_questions_type_subject` (`question_type`,`subject_id`),
  KEY `idx_questions_type_grade` (`question_type`,`grade_id`),
  KEY `idx_questions_dok_level` (`dok_level`),
  KEY `idx_questions_subject_grade_dok` (`subject_id`,`grade_id`,`dok_level`),
  KEY `idx_questions_standard` (`standard`(250)),
  KEY `idx_questions_content_focus` (`content_focus`(250)),
  KEY `idx_questions_lexile` (`lexile`),
  KEY `idx_questions_subject_lexile` (`subject_id`,`lexile`),
  KEY `idx_questions_alignment_status` (`alignment_status`)
) ;

-- --------------------------------------------------------

--
-- Table structure for table `questions_competencies`
--

DROP TABLE IF EXISTS `questions_competencies`;
CREATE TABLE IF NOT EXISTS `questions_competencies` (
  `id` int NOT NULL AUTO_INCREMENT,
  `question_id` int NOT NULL,
  `competency_id` int NOT NULL,
  `weight` decimal(3,2) DEFAULT '1.00' COMMENT 'Weight of this competency for this question (default 1.0)',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `question_competency_unique` (`question_id`,`competency_id`),
  KEY `idx_questions_competencies_question` (`question_id`),
  KEY `idx_questions_competencies_competency` (`competency_id`),
  KEY `idx_questions_competencies_weight` (`weight`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Stand-in structure for view `question_info`
-- (See below for the actual view)
--
DROP VIEW IF EXISTS `question_info`;
CREATE TABLE IF NOT EXISTS `question_info` (
`id` int
,`question_text` text
,`options` longtext
,`correct_option_index` int
,`difficulty_level` int
,`subject_id` int
,`subject_name` varchar(100)
,`grade_id` int
,`grade_name` varchar(50)
,`grade_display_name` varchar(100)
,`grade_level` int
,`created_by` int
,`created_at` timestamp
);

-- --------------------------------------------------------

--
-- Table structure for table `schools`
--

DROP TABLE IF EXISTS `schools`;
CREATE TABLE IF NOT EXISTS `schools` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_general_ci NOT NULL,
  `address` text COLLATE utf8mb4_general_ci,
  `contact_email` varchar(100) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `contact_phone` varchar(50) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `school_type` enum('National & International','National','International') COLLATE utf8mb4_general_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `school_name_unique` (`name`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `school_administrators`
--

DROP TABLE IF EXISTS `school_administrators`;
CREATE TABLE IF NOT EXISTS `school_administrators` (
  `id` int NOT NULL AUTO_INCREMENT,
  `school_id` int NOT NULL,
  `user_id` int NOT NULL,
  `role` enum('principal','vice_principal','coordinator','teacher') COLLATE utf8mb4_general_ci NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `school_user_unique` (`school_id`,`user_id`),
  KEY `idx_school_admin_school` (`school_id`),
  KEY `idx_school_admin_user` (`user_id`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `settings`
--

DROP TABLE IF EXISTS `settings`;
CREATE TABLE IF NOT EXISTS `settings` (
  `id` int NOT NULL DEFAULT '1',
  `sso_enabled` tinyint(1) DEFAULT '0',
  `sso_secret_key` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `moodle_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `power_school_enabled` tinyint(1) DEFAULT '0',
  `power_school_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `power_school_client_id` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `power_school_client_secret` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `student_competency_scores`
--

DROP TABLE IF EXISTS `student_competency_scores`;
CREATE TABLE IF NOT EXISTS `student_competency_scores` (
  `id` int NOT NULL AUTO_INCREMENT,
  `student_id` int NOT NULL,
  `competency_id` int NOT NULL,
  `subject_id` int NOT NULL,
  `assessment_id` int DEFAULT NULL COMMENT 'Specific assessment that contributed to this score',
  `questions_attempted` int NOT NULL DEFAULT '0' COMMENT 'Number of questions attempted for this competency',
  `questions_correct` int NOT NULL DEFAULT '0' COMMENT 'Number of questions answered correctly for this competency',
  `raw_score` decimal(5,2) NOT NULL DEFAULT '0.00' COMMENT 'Raw score (correct/attempted)',
  `weighted_score` decimal(5,2) NOT NULL DEFAULT '0.00' COMMENT 'Weighted score considering question weights',
  `final_score` decimal(5,2) NOT NULL DEFAULT '0.00' COMMENT 'Final competency score (0-100)',
  `feedback_type` enum('strong','neutral','growth') COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT 'Type of feedback based on score',
  `feedback_text` text COLLATE utf8mb4_general_ci COMMENT 'Generated feedback text based on performance',
  `date_calculated` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `student_competency_subject_unique` (`student_id`,`competency_id`,`subject_id`),
  KEY `idx_student_competency_scores_student` (`student_id`),
  KEY `idx_student_competency_scores_competency` (`competency_id`),
  KEY `idx_student_competency_scores_subject` (`subject_id`),
  KEY `idx_student_competency_scores_assessment` (`assessment_id`),
  KEY `idx_student_competency_scores_final_score` (`final_score`),
  KEY `idx_student_competency_scores_feedback_type` (`feedback_type`),
  KEY `idx_student_competency_performance` (`student_id`,`subject_id`,`final_score`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Stand-in structure for view `student_info`
-- (See below for the actual view)
--
DROP VIEW IF EXISTS `student_info`;
CREATE TABLE IF NOT EXISTS `student_info` (
`id` int
,`username` varchar(50)
,`first_name` varchar(100)
,`last_name` varchar(100)
,`role` enum('admin','student','reviewer')
,`school_name` varchar(100)
,`school_id` int
,`grade_name` varchar(50)
,`grade_display_name` varchar(100)
,`grade_level` int
,`created_at` timestamp
);

-- --------------------------------------------------------

--
-- Table structure for table `subjects`
--

DROP TABLE IF EXISTS `subjects`;
CREATE TABLE IF NOT EXISTS `subjects` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_general_ci NOT NULL,
  `description` text COLLATE utf8mb4_general_ci,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
CREATE TABLE IF NOT EXISTS `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `username` varchar(50) COLLATE utf8mb4_general_ci NOT NULL,
  `password` varchar(255) COLLATE utf8mb4_general_ci NOT NULL,
  `role` enum('admin','student','reviewer') COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'student',
  `first_name` varchar(100) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `last_name` varchar(100) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `school_id` int DEFAULT NULL,
  `grade_id` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  KEY `idx_users_school` (`school_id`),
  KEY `idx_users_grade` (`grade_id`),
  KEY `idx_users_school_grade` (`school_id`,`grade_id`),
  KEY `idx_users_comprehensive` (`role`,`school_id`,`grade_id`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Structure for view `assessment_competency_details`
--
DROP TABLE IF EXISTS `assessment_competency_details`;

DROP VIEW IF EXISTS `assessment_competency_details`;
CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `assessment_competency_details`  AS SELECT `a`.`id` AS `assessment_id`, `a`.`student_id` AS `student_id`, `u`.`first_name` AS `first_name`, `u`.`last_name` AS `last_name`, `u`.`username` AS `username`, `s`.`name` AS `subject_name`, `a`.`assessment_period` AS `assessment_period`, `a`.`year` AS `year`, `a`.`date_taken` AS `date_taken`, `c`.`code` AS `competency_code`, `c`.`name` AS `competency_name`, `acb`.`questions_attempted` AS `questions_attempted`, `acb`.`questions_correct` AS `questions_correct`, `acb`.`competency_score` AS `competency_score`, `acb`.`total_weight` AS `total_weight`, `acb`.`weighted_correct` AS `weighted_correct`, (case when (`acb`.`competency_score` >= `c`.`strong_threshold`) then 'strong' when (`acb`.`competency_score` >= `c`.`neutral_threshold`) then 'neutral' else 'growth' end) AS `performance_level` FROM ((((`assessment_competency_breakdown` `acb` join `assessments` `a` on((`acb`.`assessment_id` = `a`.`id`))) join `users` `u` on((`a`.`student_id` = `u`.`id`))) join `subjects` `s` on((`a`.`subject_id` = `s`.`id`))) join `competencies` `c` on((`acb`.`competency_id` = `c`.`id`))) ORDER BY `a`.`date_taken` DESC, `c`.`name` ASC ;

-- --------------------------------------------------------

--
-- Structure for view `assessment_results`
--
DROP TABLE IF EXISTS `assessment_results`;

DROP VIEW IF EXISTS `assessment_results`;
CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `assessment_results`  AS SELECT `a`.`id` AS `id`, `a`.`student_id` AS `student_id`, `u`.`first_name` AS `first_name`, `u`.`last_name` AS `last_name`, `u`.`username` AS `username`, `s`.`name` AS `school_name`, `g`.`display_name` AS `grade_name`, `a`.`subject_id` AS `subject_id`, `sub`.`name` AS `subject_name`, `a`.`assessment_period` AS `assessment_period`, `a`.`rit_score` AS `rit_score`, `a`.`correct_answers` AS `correct_answers`, `a`.`total_questions` AS `total_questions`, `a`.`date_taken` AS `date_taken`, `a`.`duration_minutes` AS `duration_minutes`, `a`.`year` AS `year` FROM ((((`assessments` `a` left join `users` `u` on((`a`.`student_id` = `u`.`id`))) left join `schools` `s` on((`u`.`school_id` = `s`.`id`))) left join `grades` `g` on((`a`.`grade_id` = `g`.`id`))) left join `subjects` `sub` on((`a`.`subject_id` = `sub`.`id`))) WHERE (`a`.`rit_score` is not null) ;

-- --------------------------------------------------------

--
-- Structure for view `competency_performance_overview`
--
DROP TABLE IF EXISTS `competency_performance_overview`;

DROP VIEW IF EXISTS `competency_performance_overview`;
CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `competency_performance_overview`  AS SELECT `u`.`id` AS `student_id`, `u`.`first_name` AS `first_name`, `u`.`last_name` AS `last_name`, `u`.`username` AS `username`, `c`.`id` AS `competency_id`, `c`.`code` AS `competency_code`, `c`.`name` AS `competency_name`, `scs`.`final_score` AS `final_score`, `scs`.`feedback_type` AS `feedback_type`, `scs`.`feedback_text` AS `feedback_text`, `scs`.`questions_attempted` AS `questions_attempted`, `scs`.`questions_correct` AS `questions_correct`, `scs`.`raw_score` AS `raw_score`, `scs`.`date_calculated` AS `date_calculated`, `sub`.`name` AS `subject_name`, `sub`.`id` AS `subject_id` FROM (((`student_competency_scores` `scs` join `users` `u` on((`scs`.`student_id` = `u`.`id`))) join `competencies` `c` on((`scs`.`competency_id` = `c`.`id`))) join `subjects` `sub` on((`scs`.`subject_id` = `sub`.`id`))) WHERE (`u`.`role` = 'student') ORDER BY `u`.`first_name` ASC, `c`.`name` ASC, `scs`.`final_score` DESC ;

-- --------------------------------------------------------

--
-- Structure for view `question_info`
--
DROP TABLE IF EXISTS `question_info`;

DROP VIEW IF EXISTS `question_info`;
CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `question_info`  AS SELECT `q`.`id` AS `id`, `q`.`question_text` AS `question_text`, `q`.`options` AS `options`, `q`.`correct_option_index` AS `correct_option_index`, `q`.`difficulty_level` AS `difficulty_level`, `q`.`subject_id` AS `subject_id`, `sub`.`name` AS `subject_name`, `q`.`grade_id` AS `grade_id`, `g`.`name` AS `grade_name`, `g`.`display_name` AS `grade_display_name`, `g`.`grade_level` AS `grade_level`, `q`.`created_by` AS `created_by`, `q`.`created_at` AS `created_at` FROM ((`questions` `q` left join `subjects` `sub` on((`q`.`subject_id` = `sub`.`id`))) left join `grades` `g` on((`q`.`grade_id` = `g`.`id`))) ;

-- --------------------------------------------------------

--
-- Structure for view `student_info`
--
DROP TABLE IF EXISTS `student_info`;

DROP VIEW IF EXISTS `student_info`;
CREATE ALGORITHM=UNDEFINED DEFINER=`root`@`localhost` SQL SECURITY DEFINER VIEW `student_info`  AS SELECT `u`.`id` AS `id`, `u`.`username` AS `username`, `u`.`first_name` AS `first_name`, `u`.`last_name` AS `last_name`, `u`.`role` AS `role`, `s`.`name` AS `school_name`, `s`.`id` AS `school_id`, `g`.`name` AS `grade_name`, `g`.`display_name` AS `grade_display_name`, `g`.`grade_level` AS `grade_level`, `u`.`created_at` AS `created_at` FROM ((`users` `u` left join `schools` `s` on((`u`.`school_id` = `s`.`id`))) left join `grades` `g` on((`u`.`grade_id` = `g`.`id`))) WHERE (`u`.`role` = 'student') ;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
