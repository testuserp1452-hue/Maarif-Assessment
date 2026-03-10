-- =============================================================================
-- Advanced Growth Metric Calculation System
-- Adds comprehensive scoring fields to support:
-- - Legacy RIT score (preserved)
-- - Rasch-style ability estimation
-- - DOK mastery scoring
-- - Competency mastery scoring
-- - Lexile alignment (English only)
-- - Composite growth metric
-- - Growth over time tracking
-- =============================================================================
-- This migration is idempotent - it can be run multiple times safely
-- =============================================================================

-- Create a stored procedure to safely add columns if they don't exist
DELIMITER $$

DROP PROCEDURE IF EXISTS `AddColumnIfNotExists`$$

CREATE PROCEDURE `AddColumnIfNotExists`(
    IN tableName VARCHAR(128),
    IN columnName VARCHAR(128),
    IN columnDefinition TEXT
)
BEGIN
    DECLARE columnExists INT DEFAULT 0;
    
    SELECT COUNT(*) INTO columnExists
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = tableName
      AND COLUMN_NAME = columnName;
    
    IF columnExists = 0 THEN
        SET @sql = CONCAT('ALTER TABLE `', tableName, '` ADD COLUMN `', columnName, '` ', columnDefinition);
        PREPARE stmt FROM @sql;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END$$

DELIMITER ;

-- Add new scoring fields to assessments table (safely)
CALL AddColumnIfNotExists('assessments', 'legacy_rit_score', 'DECIMAL(6,2) NULL COMMENT ''Original RIT score calculation (preserved for backward compatibility)'' AFTER `rit_score`');
CALL AddColumnIfNotExists('assessments', 'rasch_theta', 'DECIMAL(8,4) NULL COMMENT ''Rasch ability estimate (theta) from IRT model'' AFTER `legacy_rit_score`');
CALL AddColumnIfNotExists('assessments', 'rasch_scaled_score', 'DECIMAL(6,2) NULL COMMENT ''Rasch theta converted to user-friendly scale (100-350 range)'' AFTER `rasch_theta`');
CALL AddColumnIfNotExists('assessments', 'dok_index', 'DECIMAL(5,2) NULL COMMENT ''Weighted DOK mastery index (0-100)'' AFTER `rasch_scaled_score`');
CALL AddColumnIfNotExists('assessments', 'dok1_accuracy', 'DECIMAL(5,2) NULL COMMENT ''DOK Level 1 accuracy percentage'' AFTER `dok_index`');
CALL AddColumnIfNotExists('assessments', 'dok2_accuracy', 'DECIMAL(5,2) NULL COMMENT ''DOK Level 2 accuracy percentage'' AFTER `dok1_accuracy`');
CALL AddColumnIfNotExists('assessments', 'dok3_accuracy', 'DECIMAL(5,2) NULL COMMENT ''DOK Level 3 accuracy percentage'' AFTER `dok2_accuracy`');
CALL AddColumnIfNotExists('assessments', 'dok4_accuracy', 'DECIMAL(5,2) NULL COMMENT ''DOK Level 4 accuracy percentage'' AFTER `dok3_accuracy`');
CALL AddColumnIfNotExists('assessments', 'competency_index', 'DECIMAL(5,2) NULL COMMENT ''Average competency mastery index (0-100)'' AFTER `dok4_accuracy`');
CALL AddColumnIfNotExists('assessments', 'competency_breakdown_json', 'JSON NULL COMMENT ''JSON object with per-competency mastery details'' AFTER `competency_index`');
CALL AddColumnIfNotExists('assessments', 'lexile_alignment_score', 'DECIMAL(5,2) NULL COMMENT ''Lexile alignment score (0-100, English only)'' AFTER `competency_breakdown_json`');
CALL AddColumnIfNotExists('assessments', 'growth_metric_raw', 'DECIMAL(8,4) NULL COMMENT ''Raw composite growth metric before normalization'' AFTER `lexile_alignment_score`');
CALL AddColumnIfNotExists('assessments', 'growth_metric_scaled', 'DECIMAL(6,2) NULL COMMENT ''Final composite growth metric (normalized 0-100 or 100-350 scale)'' AFTER `growth_metric_raw`');
CALL AddColumnIfNotExists('assessments', 'growth_metric_band', 'VARCHAR(20) NULL COMMENT ''Performance band: Below Basic, Basic, Proficient, Advanced'' AFTER `growth_metric_scaled`');
CALL AddColumnIfNotExists('assessments', 'previous_growth_metric', 'DECIMAL(6,2) NULL COMMENT ''Previous assessment growth metric for comparison'' AFTER `growth_metric_band`');
CALL AddColumnIfNotExists('assessments', 'growth_change', 'DECIMAL(6,2) NULL COMMENT ''Absolute change in growth metric from previous assessment'' AFTER `previous_growth_metric`');
CALL AddColumnIfNotExists('assessments', 'growth_percent', 'DECIMAL(5,2) NULL COMMENT ''Percentage change in growth metric from previous assessment'' AFTER `growth_change`');
CALL AddColumnIfNotExists('assessments', 'growth_trend', 'VARCHAR(20) NULL COMMENT ''Trend indicator: Improved, Stable, Declined'' AFTER `growth_percent`');
CALL AddColumnIfNotExists('assessments', 'scoring_version', 'VARCHAR(20) DEFAULT ''v2.0'' COMMENT ''Scoring algorithm version'' AFTER `growth_trend`');
CALL AddColumnIfNotExists('assessments', 'scoring_breakdown_json', 'JSON NULL COMMENT ''Complete scoring breakdown for debugging and reporting'' AFTER `scoring_version`');
CALL AddColumnIfNotExists('assessments', 'scoring_calculated_at', 'TIMESTAMP NULL COMMENT ''When the advanced scoring was last calculated'' AFTER `scoring_breakdown_json`');

-- Create indexes (safely - ignore if they already exist)
-- Note: MySQL doesn't support IF NOT EXISTS for CREATE INDEX, so we'll use a procedure
DELIMITER $$

DROP PROCEDURE IF EXISTS `CreateIndexIfNotExists`$$

CREATE PROCEDURE `CreateIndexIfNotExists`(
    IN tableName VARCHAR(128),
    IN indexName VARCHAR(128),
    IN indexDefinition TEXT
)
BEGIN
    DECLARE indexExists INT DEFAULT 0;
    
    SELECT COUNT(*) INTO indexExists
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = tableName
      AND INDEX_NAME = indexName;
    
    IF indexExists = 0 THEN
        SET @sql = CONCAT('CREATE INDEX `', indexName, '` ON `', tableName, '` (', indexDefinition, ')');
        PREPARE stmt FROM @sql;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END$$

DELIMITER ;

-- Create indexes for efficient querying
CALL CreateIndexIfNotExists('assessments', 'idx_assessments_growth_metric', '`growth_metric_scaled`');
CALL CreateIndexIfNotExists('assessments', 'idx_assessments_growth_trend', '`growth_trend`');
CALL CreateIndexIfNotExists('assessments', 'idx_assessments_scoring_version', '`scoring_version`');
CALL CreateIndexIfNotExists('assessments', 'idx_assessments_student_subject_growth', '`student_id`, `subject_id`, `growth_metric_scaled`');

-- Create student_subject_growth_history table (safely, without foreign keys first)
CREATE TABLE IF NOT EXISTS `student_subject_growth_history` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `student_id` INT NOT NULL,
  `subject_id` INT NOT NULL,
  `assessment_id` INT NOT NULL,
  `growth_metric_scaled` DECIMAL(6,2) NOT NULL,
  `growth_trend` VARCHAR(20) NULL,
  `growth_change` DECIMAL(6,2) NULL,
  `date_taken` DATE NOT NULL,
  `year` INT NOT NULL,
  `assessment_period` VARCHAR(50) NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `unique_student_subject_assessment` (`student_id`, `subject_id`, `assessment_id`),
  INDEX `idx_student_subject_date` (`student_id`, `subject_id`, `date_taken`),
  INDEX `idx_subject_growth` (`subject_id`, `growth_metric_scaled`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add foreign keys only if referenced tables exist
DELIMITER $$

DROP PROCEDURE IF EXISTS `AddForeignKeyIfTablesExist`$$

CREATE PROCEDURE `AddForeignKeyIfTablesExist`(
    IN tableName VARCHAR(128),
    IN constraintName VARCHAR(128),
    IN columnName VARCHAR(128),
    IN referencedTable VARCHAR(128),
    IN referencedColumn VARCHAR(128)
)
BEGIN
    DECLARE tableExists INT DEFAULT 0;
    DECLARE refTableExists INT DEFAULT 0;
    DECLARE refTableIsInnoDB INT DEFAULT 0;
    DECLARE constraintExists INT DEFAULT 0;
    
    -- Check if the table exists
    SELECT COUNT(*) INTO tableExists
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = tableName;
    
    -- Check if the referenced table exists and is InnoDB (foreign keys only work with InnoDB)
    SELECT COUNT(*) INTO refTableExists
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = referencedTable;
    
    -- Check if referenced table is InnoDB
    SELECT COUNT(*) INTO refTableIsInnoDB
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = referencedTable
      AND ENGINE = 'InnoDB';
    
    -- Check if the constraint already exists
    SELECT COUNT(*) INTO constraintExists
    FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = tableName
      AND CONSTRAINT_NAME = constraintName;
    
    -- Only add foreign key if:
    -- 1. Both tables exist
    -- 2. Referenced table is InnoDB (required for foreign keys)
    -- 3. Constraint doesn't already exist
    IF tableExists > 0 AND refTableExists > 0 AND refTableIsInnoDB > 0 AND constraintExists = 0 THEN
        SET @sql = CONCAT(
            'ALTER TABLE `', tableName, '` ',
            'ADD CONSTRAINT `', constraintName, '` ',
            'FOREIGN KEY (`', columnName, '`) ',
            'REFERENCES `', referencedTable, '`(`', referencedColumn, '`) ',
            'ON DELETE CASCADE'
        );
        PREPARE stmt FROM @sql;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END$$

DELIMITER ;

-- Add foreign keys to student_subject_growth_history (only if referenced tables exist AND are InnoDB)
-- Note: Foreign keys in MySQL only work with InnoDB engine. If your users, subjects, or assessments
-- tables are MyISAM, the foreign keys will be skipped (this is safe - the table will still work).
CALL AddForeignKeyIfTablesExist('student_subject_growth_history', 'fk_growth_history_student', 'student_id', 'users', 'id');
CALL AddForeignKeyIfTablesExist('student_subject_growth_history', 'fk_growth_history_subject', 'subject_id', 'subjects', 'id');
CALL AddForeignKeyIfTablesExist('student_subject_growth_history', 'fk_growth_history_assessment', 'assessment_id', 'assessments', 'id');

-- Clean up temporary procedures
DROP PROCEDURE IF EXISTS `AddColumnIfNotExists`;
DROP PROCEDURE IF EXISTS `CreateIndexIfNotExists`;
DROP PROCEDURE IF EXISTS `AddForeignKeyIfTablesExist`;

-- Migration complete!
-- All columns and indexes have been added safely without duplicates.
