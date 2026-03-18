-- =============================================================================
-- Add "purpose" to separate EXAM vs PRACTICE attempts
--
-- Goal:
-- - Keep all existing analytics/reports based on real EXAM assessments only
-- - Allow PRACTICE attempts to be stored without mixing into EXAM reporting
--
-- This migration is idempotent (safe to run multiple times).
-- =============================================================================

-- Ensure helper procedure exists (copied from add_advanced_growth_metric.sql)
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

-- 1) Assessments: tag each attempt as EXAM or PRACTICE
CALL AddColumnIfNotExists(
  'assessments',
  'purpose',
  "ENUM('EXAM','PRACTICE') NOT NULL DEFAULT 'EXAM' COMMENT 'Assessment purpose: EXAM counts towards official analytics; PRACTICE is excluded' AFTER `assessment_mode`"
);

-- 2) Assignments: tag templates as EXAM or PRACTICE (copied into assessments on start)
CALL AddColumnIfNotExists(
  'assignments',
  'purpose',
  "ENUM('EXAM','PRACTICE') NOT NULL DEFAULT 'EXAM' COMMENT 'Assignment purpose: EXAM (official) vs PRACTICE (sandbox)' AFTER `assignment_mode`"
);

-- Indexes (best-effort; ignore if already exist)
-- MySQL doesn't support CREATE INDEX IF NOT EXISTS in all versions, so do INFORMATION_SCHEMA checks.
DELIMITER $$

DROP PROCEDURE IF EXISTS `CreateIndexIfNotExists`$$

CREATE PROCEDURE `CreateIndexIfNotExists`(
    IN tableName VARCHAR(128),
    IN indexName VARCHAR(128),
    IN indexColumns TEXT
)
BEGIN
    DECLARE indexExists INT DEFAULT 0;
    
    SELECT COUNT(*) INTO indexExists
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = tableName
      AND INDEX_NAME = indexName;
    
    IF indexExists = 0 THEN
        SET @sql = CONCAT('CREATE INDEX `', indexName, '` ON `', tableName, '` (', indexColumns, ')');
        PREPARE stmt FROM @sql;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END$$

DELIMITER ;

CALL CreateIndexIfNotExists('assessments', 'idx_assessments_purpose', '`purpose`');
CALL CreateIndexIfNotExists('assessments', 'idx_assessments_student_purpose', '`student_id`, `purpose`');
CALL CreateIndexIfNotExists('assessments', 'idx_assessments_assignment_purpose', '`assignment_id`, `purpose`');
CALL CreateIndexIfNotExists('assignments', 'idx_assignments_purpose', '`purpose`');

