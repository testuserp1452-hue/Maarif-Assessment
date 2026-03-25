import { executeQuery, getConnection } from '../config/database.js';

// Create a new assignment (Standard or Adaptive)
export const createAssignment = async (req, res) => {
  try {
    const { mode, general, questions, assign, is_active = 1 } = req.body;
    const createdBy = req.user.id; // Admin user creating the assignment

    // Validate required fields
    if (!mode || !general || !assign) {
      return res.status(400).json({
        error: 'Missing required fields',
        code: 'MISSING_FIELDS'
      });
    }

    if (mode === 'Standard' && (!questions || questions.length === 0)) {
      return res.status(400).json({
        error: 'Standard mode requires at least one question',
        code: 'NO_QUESTIONS'
      });
    }

    // Validate general data
    if (!general.title || !general.subjectId || !general.gradeId) {
      return res.status(400).json({
        error: 'Title, subject, and grade are required',
        code: 'MISSING_GENERAL_FIELDS'
      });
    }

    // Validate assign data - at least one selection method must be provided
    let hasSchools = assign.selectedSchools && assign.selectedSchools.length > 0;
    const hasGrades = assign.selectedGrades && assign.selectedGrades.length > 0;
    const hasStudents = assign.selectedStudents && assign.selectedStudents.length > 0;

    // If a school user is creating an assignment, force assignment scope to their own school.
    // This prevents schools from assigning students from other schools by manipulating request payloads.
    const isSchoolUser = req.user?.role === 'school';
    const schoolId = isSchoolUser && req.user?.school_id != null ? Number(req.user.school_id) : null;
    if (schoolId != null && (hasSchools || hasGrades || hasStudents)) {
      assign.selectedSchools = [schoolId];
      hasSchools = true;
    }

    // Automatically set times: start at 00:00, end at 23:59
    const startTime = assign.startTime || '00:00';
    const endTime = assign.endTime || '23:59';

    // Validate date logic (endDate is optional - if not provided, assessment is unlimited)
    if (assign.endDate) {
      const startDateTime = new Date(`${assign.startDate}T00:00:00`);
      const endDateTime = new Date(`${assign.endDate}T23:59:59`);
      if (endDateTime <= startDateTime) {
        return res.status(400).json({
          error: 'End date must be after start date',
          code: 'INVALID_DATE_RANGE'
        });
      }
    }

    // Get connection for transaction
    const connection = await getConnection();

    try {
      // Start transaction (must use query, not execute for transaction commands)
      await connection.query('START TRANSACTION');

      // Duration intelligence: compute from questions (Standard mode) and store target/buffer
      let computedDurationSec = null;
      if (mode === 'Standard' && questions && questions.length > 0) {
        const placeholders = questions.map(() => '?').join(',');
        const [sumRows] = await connection.execute(
          `SELECT COALESCE(SUM(expected_time_sec), 0) as total FROM questions WHERE id IN (${placeholders})`,
          questions
        );
        computedDurationSec = sumRows[0]?.total ?? 0;
      }
      const bufferPercent = general.bufferPercent != null && !isNaN(general.bufferPercent)
        ? Math.min(100, Math.max(0, Number(general.bufferPercent)))
        : 0;
      
      // Auto-compute timeLimitMinutes if not provided (from computed duration + buffer)
      let finalTimeLimitMinutes = general.timeLimitMinutes;
      if ((finalTimeLimitMinutes == null || finalTimeLimitMinutes === 0) && computedDurationSec != null && computedDurationSec > 0) {
        const bufferSec = Math.round(computedDurationSec * (bufferPercent / 100));
        const finalDurationSec = computedDurationSec + bufferSec;
        finalTimeLimitMinutes = Math.ceil(finalDurationSec / 60); // Round up to nearest minute
      } else if (finalTimeLimitMinutes == null || finalTimeLimitMinutes === 0) {
        // Fallback for Adaptive mode or when no questions yet
        finalTimeLimitMinutes = 30; // Default
      }
      
      const targetDurationSec = (finalTimeLimitMinutes != null && finalTimeLimitMinutes > 0)
        ? Math.round(Number(finalTimeLimitMinutes) * 60)
        : null;

      // Create assignment record
      // Start date: automatically set to 00:00:00
      const startDateTime = `${assign.startDate} ${startTime}:00`;
      // End date: if provided, set to 23:59:59; if not provided, set to NULL (unlimited)
      const endDateTime = assign.endDate ? `${assign.endDate} ${endTime}:00` : null;
      
      const insertWithPurposeSql = `
        INSERT INTO assignments 
        (name, description, subject_id, grade_id, created_by, time_limit_minutes, 
         total_questions, is_active, is_published, question_sequence, option_sequence, difficulty_level, start_date, end_date, computed_duration_sec, target_duration_sec, buffer_percent, assignment_mode, purpose, assessment_period, year)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const insertWithoutPurposeSql = `
        INSERT INTO assignments 
        (name, description, subject_id, grade_id, created_by, time_limit_minutes, 
         total_questions, is_active, is_published, question_sequence, option_sequence, difficulty_level, start_date, end_date, computed_duration_sec, target_duration_sec, buffer_percent, assignment_mode, assessment_period, year)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const insertBaseParams = [
        general.title,
        general.description || null,
        general.subjectId,
        general.gradeId,
        createdBy,
        finalTimeLimitMinutes,
        general.questionCount,
        is_active, // Use is_active from request
        1, // is_published (published by default)
        general.questionSequence || 'fixed',
        general.optionSequence || 'fixed',
        general.difficultyLevel || 225,
        startDateTime,
        endDateTime,
        computedDurationSec,
        targetDurationSec,
        bufferPercent,
        mode || 'Adaptive'
      ];

      const assessmentPeriod =
        (mode === 'Standard' && general?.purpose !== 'PRACTICE')
          ? (general.assessmentPeriod || 'Practice')
          : 'Practice';
      const year =
        (mode === 'Standard' && general?.purpose !== 'PRACTICE')
          ? (general.year || new Date().getFullYear())
          : new Date().getFullYear();

      let assignmentResult;
      try {
        const [res] = await connection.execute(insertWithPurposeSql, [
          ...insertBaseParams,
          (general?.purpose === 'PRACTICE' ? 'PRACTICE' : 'EXAM'),
          assessmentPeriod,
          year
        ]);
        assignmentResult = res;
      } catch (err) {
        // Backwards compatibility: some DBs don't have `assignments.purpose` yet.
        if (err?.code !== 'ER_BAD_FIELD_ERROR' || !String(err?.sqlMessage || '').includes('purpose')) {
          throw err;
        }
        const [res] = await connection.execute(insertWithoutPurposeSql, [
          ...insertBaseParams,
          assessmentPeriod,
          year
        ]);
        assignmentResult = res;
      }

      const assignmentId = assignmentResult.insertId;

      // For Standard mode, add questions to assignment_questions
      if (mode === 'Standard' && questions && questions.length > 0) {
        for (let i = 0; i < questions.length; i++) {
          await connection.execute(`
            INSERT INTO assignment_questions 
            (assignment_id, question_id, question_order, points)
            VALUES (?, ?, ?, ?)
          `, [assignmentId, questions[i], i + 1, 1.00]);
        }
      }

      // Create assignment_students records
      // Prepare due date
      const dueDate = assign.endDate ? `${assign.endDate} ${endTime}:00` : null;
      
      let studentsToAssign = [];

      // If specific students are selected, use them
      if (hasStudents) {
        const params = [...assign.selectedStudents];
        const schoolClause =
          schoolId != null
            ? ' AND school_id = ?'
            : '';
        if (schoolClause) params.push(schoolId);

        const [students] = await connection.execute(`
          SELECT id FROM users 
          WHERE id IN (${assign.selectedStudents.map(() => '?').join(',')})
          AND role = 'student'
          ${schoolClause}
        `, params);
        studentsToAssign = students;
      } 
      // Otherwise, get students from selected schools and grades
      else if (hasSchools || hasGrades) {
        let query = 'SELECT id FROM users WHERE role = \'student\'';
        const params = [];

        if (hasSchools) {
          query += ` AND school_id IN (${assign.selectedSchools.map(() => '?').join(',')})`;
          params.push(...assign.selectedSchools);
        }

        if (hasGrades) {
          query += ` AND grade_id IN (${assign.selectedGrades.map(() => '?').join(',')})`;
          params.push(...assign.selectedGrades);
        }

        const [students] = await connection.execute(query, params);
        studentsToAssign = students;
      }

      // Create assignment_students records
      for (const student of studentsToAssign) {
        await connection.execute(`
          INSERT INTO assignment_students 
          (assignment_id, student_id, assigned_by, due_date)
          VALUES (?, ?, ?, ?)
        `, [
          assignmentId,
          student.id,
          createdBy,
          dueDate
        ]);
      }

      // Commit transaction
      await connection.query('COMMIT');

      // Get created assignment with details
      const createdAssignment = await executeQuery(`
        SELECT 
          a.id,
          a.name,
          a.description,
          a.subject_id as subjectId,
          a.grade_id as gradeId,
          a.time_limit_minutes as timeLimitMinutes,
          a.total_questions as totalQuestions,
          a.is_active as isActive,
          a.is_published as isPublished,
          a.question_sequence as questionSequence,
          a.option_sequence as optionSequence,
          a.difficulty_level as difficultyLevel,
          a.assignment_mode as mode,
          a.created_at as createdAt,
          a.computed_duration_sec as computedDurationSec,
          a.target_duration_sec as targetDurationSec,
          a.buffer_percent as bufferPercent,
          s.name as subjectName,
          g.display_name as gradeName
        FROM assignments a
        JOIN subjects s ON a.subject_id = s.id
        JOIN grades g ON a.grade_id = g.id
        WHERE a.id = ?
      `, [assignmentId]);

      res.status(201).json({
        success: true,
        assignment: createdAssignment[0],
        message: 'Assignment created successfully'
      });
    } catch (error) {
      // Rollback on error
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      // Release connection
      connection.release();
    }
  } catch (error) {
    console.error('Error creating assignment:', error);
    res.status(500).json({
      error: 'Failed to create assignment',
      code: 'CREATE_ASSIGNMENT_ERROR',
      details: error.message
    });
  }
};

// Get all assignments
export const getAllAssignments = async (req, res) => {
  try {
    const assignments = await executeQuery(`
      SELECT 
        a.id,
        a.name,
        a.description,
        a.subject_id as subjectId,
        a.grade_id as gradeId,
        a.time_limit_minutes as timeLimitMinutes,
        a.total_questions as totalQuestions,
        a.is_active as isActive,
        a.is_published as isPublished,
        a.question_sequence as questionSequence,
        a.option_sequence as optionSequence,
        a.difficulty_level as difficultyLevel,
        a.assignment_mode as mode,
        a.created_at as createdAt,
        a.updated_at as updatedAt,
        a.computed_duration_sec as computedDurationSec,
        a.target_duration_sec as targetDurationSec,
        a.buffer_percent as bufferPercent,
        s.name as subjectName,
        g.display_name as gradeName,
        u.username as createdByName
      FROM assignments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN grades g ON a.grade_id = g.id
      LEFT JOIN users u ON a.created_by = u.id
      ORDER BY a.created_at DESC
    `);

    res.json(assignments);
  } catch (error) {
    console.error('Error fetching assignments:', error);
    res.status(500).json({
      error: 'Failed to fetch assignments',
      code: 'FETCH_ASSIGNMENTS_ERROR'
    });
  }
};

// Get assignment by ID
export const getAssignmentById = async (req, res) => {
  try {
    const { id } = req.params;

    const assignments = await executeQuery(`
      SELECT 
        a.id,
        a.name,
        a.description,
        a.subject_id as subjectId,
        a.grade_id as gradeId,
        a.time_limit_minutes as timeLimitMinutes,
        a.total_questions as totalQuestions,
        a.is_active as isActive,
        a.is_published as isPublished,
        a.question_sequence as questionSequence,
        a.option_sequence as optionSequence,
        a.difficulty_level as difficultyLevel,
        a.assignment_mode as mode,
        a.created_at as createdAt,
        a.updated_at as updatedAt,
        a.computed_duration_sec as computedDurationSec,
        a.target_duration_sec as targetDurationSec,
        a.buffer_percent as bufferPercent,
        a.assessment_period as assessmentPeriod,
        a.year,
        a.start_date as startDate,
        a.end_date as endDate,
        s.name as subjectName,
        g.display_name as gradeName
      FROM assignments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN grades g ON a.grade_id = g.id
      WHERE a.id = ?
    `, [id]);

    if (assignments.length === 0) {
      return res.status(404).json({
        error: 'Assignment not found',
        code: 'ASSIGNMENT_NOT_FOUND'
      });
    }

    // Get questions for this assignment
    const questions = await executeQuery(`
      SELECT 
        aq.id,
        aq.question_id as questionId,
        aq.question_order as questionOrder,
        aq.points,
        q.question_text as questionText,
        q.options,
        q.question_type as questionType,
        q.question_metadata as questionMetadata,
        q.correct_option_index as correctOptionIndex,
        q.correct_answer as correctAnswer,
        q.difficulty_level as difficultyLevel
      FROM assignment_questions aq
      JOIN questions q ON aq.question_id = q.id
      WHERE aq.assignment_id = ?
      ORDER BY aq.question_order ASC
    `, [id]);

    // Get assigned students with their school and grade info
    const assignedStudents = await executeQuery(`
      SELECT 
        u.id as studentId,
        u.school_id as schoolId,
        u.grade_id as studentGradeId
      FROM assignment_students ast
      JOIN users u ON ast.student_id = u.id
      WHERE ast.assignment_id = ?
    `, [id]);

    // Extract unique schools and grades from assigned students
    const selectedSchools = [...new Set(assignedStudents.map(s => s.schoolId).filter(Boolean))];
    const selectedGrades = [...new Set(assignedStudents.map(s => s.studentGradeId).filter(Boolean))];
    const selectedStudentIds = assignedStudents.map(s => s.studentId);

    res.json({
      ...assignments[0],
      questions,
      selectedSchools,
      selectedGrades,
      selectedStudents: selectedStudentIds
    });
  } catch (error) {
    console.error('Error fetching assignment:', error);
    res.status(500).json({
      error: 'Failed to fetch assignment',
      code: 'FETCH_ASSIGNMENT_ERROR'
    });
  }
};

// Update assignment (enhanced to handle general, questions, and student assignments)
export const updateAssignment = async (req, res) => {
  try {
    const { id } = req.params;
    const { mode, general, questions, assign, is_active } = req.body;

    // Check if assignment exists
    const existing = await executeQuery('SELECT id, assignment_mode FROM assignments WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({
        error: 'Assignment not found',
        code: 'ASSIGNMENT_NOT_FOUND'
      });
    }

    const assignmentMode = mode || existing[0].assignment_mode || 'Adaptive';

    // Validate general data if provided
    if (general) {
      if (!general.title || !general.subjectId || !general.gradeId) {
        return res.status(400).json({
          error: 'Title, subject, and grade are required',
          code: 'MISSING_GENERAL_FIELDS'
        });
      }
    }

    // Validate questions for Standard mode
    if (assignmentMode === 'Standard' && questions && questions.length === 0) {
      return res.status(400).json({
        error: 'Standard mode requires at least one question',
        code: 'NO_QUESTIONS'
      });
    }

    const connection = await getConnection();

    try {
      await connection.query('START TRANSACTION');

      // Update assignment general info
      if (general) {
        const bufferPercent = general.bufferPercent != null && !isNaN(general.bufferPercent)
          ? Math.min(100, Math.max(0, Number(general.bufferPercent)))
          : 0;
        
        // Get computed duration if questions exist (for auto-computation)
        let computedDurationSec = null;
        if (questions && Array.isArray(questions) && questions.length > 0) {
          const placeholders = questions.map(() => '?').join(',');
          const [sumRows] = await connection.execute(
            `SELECT COALESCE(SUM(expected_time_sec), 0) as total FROM questions WHERE id IN (${placeholders})`,
            questions
          );
          computedDurationSec = sumRows[0]?.total ?? 0;
        } else {
          // Get existing computed duration from assignment
          const [existing] = await connection.execute(
            'SELECT computed_duration_sec FROM assignments WHERE id = ?',
            [id]
          );
          computedDurationSec = existing[0]?.computed_duration_sec ?? null;
        }
        
        // Auto-compute timeLimitMinutes if not provided
        let finalTimeLimitMinutes = general.timeLimitMinutes;
        if ((finalTimeLimitMinutes == null || finalTimeLimitMinutes === 0) && computedDurationSec != null && computedDurationSec > 0) {
          const bufferSec = Math.round(computedDurationSec * (bufferPercent / 100));
          const finalDurationSec = computedDurationSec + bufferSec;
          finalTimeLimitMinutes = Math.ceil(finalDurationSec / 60);
        } else if (finalTimeLimitMinutes == null || finalTimeLimitMinutes === 0) {
          finalTimeLimitMinutes = 30; // Default fallback
        }
        
        const targetDurationSec = (finalTimeLimitMinutes != null && finalTimeLimitMinutes > 0)
          ? Math.round(Number(finalTimeLimitMinutes) * 60)
          : null;
        
        // Handle dates
        const startTime = assign?.startTime || general.startTime || '00:00';
        const endTime = assign?.endTime || general.endTime || '23:59';
        const startDate = assign?.startDate || general.startDate;
        const endDate = assign?.endDate || general.endDate;
        
        const startDateTime = startDate ? `${startDate} ${startTime}:00` : null;
        const endDateTime = endDate ? `${endDate} ${endTime}:00` : null;
        
        await connection.execute(`
          UPDATE assignments 
          SET name = ?, description = ?, subject_id = ?, grade_id = ?,
              time_limit_minutes = ?, total_questions = ?, is_active = ?,
              question_sequence = ?, option_sequence = ?, difficulty_level = ?,
              target_duration_sec = ?, buffer_percent = ?, 
              assessment_period = ?, year = ?,
              start_date = ?, end_date = ?, computed_duration_sec = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `, [
          general.title,
          general.description || null,
          general.subjectId,
          general.gradeId,
          finalTimeLimitMinutes,
          general.questionCount,
          is_active !== undefined ? is_active : 1, // Use is_active from request or default to 1
          general.questionSequence || 'fixed',
          general.optionSequence || 'fixed',
          general.difficultyLevel || 225,
          targetDurationSec,
          bufferPercent,
          (mode === 'Standard' && general?.purpose !== 'PRACTICE') ? (general.assessmentPeriod || 'Practice') : 'Practice',
          (mode === 'Standard' && general?.purpose !== 'PRACTICE') ? (general.year || new Date().getFullYear()) : new Date().getFullYear(),
          startDateTime,
          endDateTime,
          computedDurationSec,
          id
        ]);
      }

      // Update questions if provided (Standard mode)
      if (questions && Array.isArray(questions)) {
        // Delete existing questions
        await connection.execute('DELETE FROM assignment_questions WHERE assignment_id = ?', [id]);
        
        // Insert new questions
        for (let i = 0; i < questions.length; i++) {
          await connection.execute(`
            INSERT INTO assignment_questions 
            (assignment_id, question_id, question_order, points)
            VALUES (?, ?, ?, ?)
          `, [id, questions[i], i + 1, 1.00]);
        }
        
        // Recompute duration from questions
        const placeholders = questions.map(() => '?').join(',');
        const [sumRows] = await connection.execute(
          `SELECT COALESCE(SUM(expected_time_sec), 0) as total FROM questions WHERE id IN (${placeholders})`,
          questions
        );
        const computedDurationSec = sumRows[0]?.total ?? 0;
        await connection.execute(
          'UPDATE assignments SET computed_duration_sec = ? WHERE id = ?',
          [computedDurationSec, id]
        );
        
        // If timeLimitMinutes was null, recompute it now
        if (general && (!general.timeLimitMinutes || general.timeLimitMinutes === 0)) {
          const bufferPercent = general.bufferPercent != null && !isNaN(general.bufferPercent)
            ? Math.min(100, Math.max(0, Number(general.bufferPercent)))
            : 0;
          const bufferSec = Math.round(computedDurationSec * (bufferPercent / 100));
          const finalDurationSec = computedDurationSec + bufferSec;
          const autoTimeLimit = Math.ceil(finalDurationSec / 60);
          await connection.execute(
            'UPDATE assignments SET time_limit_minutes = ?, target_duration_sec = ? WHERE id = ?',
            [autoTimeLimit, Math.round(autoTimeLimit * 60), id]
          );
        }
      }

      // Update student assignments if assign data is provided
      if (assign) {
        // If a school user is updating/activating an assignment, force scope to their own school.
        const isSchoolUser = req.user?.role === 'school';
        const schoolId = isSchoolUser && req.user?.school_id != null ? Number(req.user.school_id) : null;
        const requestedHasSchools = assign.selectedSchools && assign.selectedSchools.length > 0;
        const requestedHasGrades = assign.selectedGrades && assign.selectedGrades.length > 0;
        const requestedHasStudents = assign.selectedStudents && assign.selectedStudents.length > 0;
        if (schoolId != null && (requestedHasSchools || requestedHasGrades || requestedHasStudents)) {
          assign.selectedSchools = [schoolId];
        }

        const hasSchools = assign.selectedSchools && assign.selectedSchools.length > 0;
        const hasGrades = assign.selectedGrades && assign.selectedGrades.length > 0;
        const hasStudents = assign.selectedStudents && assign.selectedStudents.length > 0;

        // Only process if at least one selection is provided
        if (hasSchools || hasGrades || hasStudents) {
          const assignedBy = req.user.id;
          
          // Prepare due date
          const endTimeValue = assign.endTime || '23:59';
          const dueDate = assign.endDate ? `${assign.endDate} ${endTimeValue}:00` : null;

          let studentsToAssign = [];

          // If specific students are selected, use them
          if (hasStudents) {
            const params = [...assign.selectedStudents];
            const schoolClause =
              schoolId != null
                ? ' AND school_id = ?'
                : '';
            if (schoolClause) params.push(schoolId);

            const [students] = await connection.execute(`
              SELECT id FROM users 
              WHERE id IN (${assign.selectedStudents.map(() => '?').join(',')})
              AND role = 'student'
              ${schoolClause}
            `, params);
            studentsToAssign = students;
          } 
          // Otherwise, get students from selected schools and grades
          else if (hasSchools || hasGrades) {
            let query = 'SELECT id FROM users WHERE role = \'student\'';
            const params = [];

            if (hasSchools) {
              query += ` AND school_id IN (${assign.selectedSchools.map(() => '?').join(',')})`;
              params.push(...assign.selectedSchools);
            }

            if (hasGrades) {
              query += ` AND grade_id IN (${assign.selectedGrades.map(() => '?').join(',')})`;
              params.push(...assign.selectedGrades);
            }

            const [students] = await connection.execute(query, params);
            studentsToAssign = students;
          }

          if (studentsToAssign.length > 0) {
            // Remove existing assignments for these students (if they haven't completed)
            const studentIds = studentsToAssign.map(s => s.id);
            await connection.execute(`
              DELETE FROM assignment_students 
              WHERE assignment_id = ? 
              AND student_id IN (${studentIds.map(() => '?').join(',')})
              AND is_completed = 0
            `, [id, ...studentIds]);

            // Create new assignment_students records
            for (const student of studentsToAssign) {
              // Check if student already has this assignment (completed)
              const [existing] = await connection.execute(`
                SELECT id FROM assignment_students 
                WHERE assignment_id = ? AND student_id = ?
              `, [id, student.id]);

              // Only add if not already assigned (completed ones stay)
              if (existing.length === 0) {
                await connection.execute(`
                  INSERT INTO assignment_students 
                  (assignment_id, student_id, assigned_by, due_date)
                  VALUES (?, ?, ?, ?)
                `, [id, student.id, assignedBy, dueDate]);
              } else if (dueDate) {
                // Update due date for existing assignment
                await connection.execute(`
                  UPDATE assignment_students 
                  SET due_date = ?, assigned_by = ?
                  WHERE assignment_id = ? AND student_id = ?
                `, [dueDate, assignedBy, id, student.id]);
              }
            }
          }
        }
      }

      await connection.query('COMMIT');

      // Return updated assignment with full details
      const updated = await executeQuery(`
        SELECT 
          a.id,
          a.name,
          a.description,
          a.subject_id as subjectId,
          a.grade_id as gradeId,
          a.time_limit_minutes as timeLimitMinutes,
          a.total_questions as totalQuestions,
          a.is_active as isActive,
          a.is_published as isPublished,
          a.question_sequence as questionSequence,
          a.option_sequence as optionSequence,
          a.difficulty_level as difficultyLevel,
          a.assignment_mode as mode,
          a.created_at as createdAt,
          a.updated_at as updatedAt,
          a.computed_duration_sec as computedDurationSec,
          a.target_duration_sec as targetDurationSec,
          a.buffer_percent as bufferPercent,
          a.assessment_period as assessmentPeriod,
          a.year,
          a.start_date as startDate,
          a.end_date as endDate,
          s.name as subjectName,
          g.display_name as gradeName
        FROM assignments a
        JOIN subjects s ON a.subject_id = s.id
        JOIN grades g ON a.grade_id = g.id
        WHERE a.id = ?
      `, [id]);

      // Get updated questions
      const updatedQuestions = await executeQuery(`
        SELECT 
          aq.question_id as questionId,
          aq.question_order as questionOrder,
          q.question_text as questionText
        FROM assignment_questions aq
        JOIN questions q ON aq.question_id = q.id
        WHERE aq.assignment_id = ?
        ORDER BY aq.question_order ASC
      `, [id]);

      // Get assigned students summary
      const assignedStudents = await executeQuery(`
        SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN is_completed = 1 THEN 1 ELSE 0 END) as completed
        FROM assignment_students
        WHERE assignment_id = ?
      `, [id]);

      res.json({
        success: true,
        assignment: updated[0],
        questions: updatedQuestions,
        studentsAssigned: assignedStudents[0]?.total || 0,
        studentsCompleted: assignedStudents[0]?.completed || 0,
        message: 'Assignment updated successfully'
      });
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  } catch (error) {
    console.error('Error updating assignment:', error);
    res.status(500).json({
      error: 'Failed to update assignment',
      code: 'UPDATE_ASSIGNMENT_ERROR',
      details: error.message
    });
  }
};

// Delete assignment
export const deleteAssignment = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if assignment exists
    const existing = await executeQuery('SELECT id FROM assignments WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({
        error: 'Assignment not found',
        code: 'ASSIGNMENT_NOT_FOUND'
      });
    }

    const connection = await getConnection();

    try {
      await connection.query('START TRANSACTION');

      // Delete related records
      await connection.execute('DELETE FROM assignment_students WHERE assignment_id = ?', [id]);
      await connection.execute('DELETE FROM assignment_questions WHERE assignment_id = ?', [id]);
      await connection.execute('DELETE FROM assignments WHERE id = ?', [id]);

      await connection.query('COMMIT');

      res.json({ success: true, message: 'Assignment deleted successfully' });
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  } catch (error) {
    console.error('Error deleting assignment:', error);
    res.status(500).json({
      error: 'Failed to delete assignment',
      code: 'DELETE_ASSIGNMENT_ERROR'
    });
  }
};

// Reassign assignment to schools, grades, or specific students
export const reassignAssignment = async (req, res) => {
  try {
    const { id } = req.params;
    const { selectedSchools, selectedGrades, selectedStudents, startDate, endDate, startTime, endTime } = req.body;
    const assignedBy = req.user.id;

    // Check if assignment exists
    const assignment = await executeQuery('SELECT id FROM assignments WHERE id = ?', [id]);
    if (assignment.length === 0) {
      return res.status(404).json({
        error: 'Assignment not found',
        code: 'ASSIGNMENT_NOT_FOUND'
      });
    }

    // Validate that at least one selection method is provided
    if ((!selectedSchools || selectedSchools.length === 0) && 
        (!selectedGrades || selectedGrades.length === 0) && 
        (!selectedStudents || selectedStudents.length === 0)) {
      return res.status(400).json({
        error: 'At least one school, grade, or student must be selected',
        code: 'NO_SELECTIONS'
      });
    }

    const connection = await getConnection();

    try {
      await connection.query('START TRANSACTION');

      // Prepare due date
      const endTimeValue = endTime || '23:59';
      const dueDate = endDate ? `${endDate} ${endTimeValue}:00` : null;

      let studentsToAssign = [];

      // If specific students are selected, use them
      if (selectedStudents && selectedStudents.length > 0) {
        const [students] = await connection.execute(`
          SELECT id FROM users 
          WHERE id IN (${selectedStudents.map(() => '?').join(',')})
          AND role = 'student'
        `, selectedStudents);
        studentsToAssign = students;
      } 
      // Otherwise, get students from selected schools and grades
      else if ((selectedSchools && selectedSchools.length > 0) || (selectedGrades && selectedGrades.length > 0)) {
        let query = 'SELECT id FROM users WHERE role = \'student\'';
        const params = [];

        if (selectedSchools && selectedSchools.length > 0) {
          query += ` AND school_id IN (${selectedSchools.map(() => '?').join(',')})`;
          params.push(...selectedSchools);
        }

        if (selectedGrades && selectedGrades.length > 0) {
          query += ` AND grade_id IN (${selectedGrades.map(() => '?').join(',')})`;
          params.push(...selectedGrades);
        }

        const [students] = await connection.execute(query, params);
        studentsToAssign = students;
      }

      // Remove existing assignments for these students (if they haven't completed)
      const studentIds = studentsToAssign.map(s => s.id);
      await connection.execute(`
        DELETE FROM assignment_students 
        WHERE assignment_id = ? 
        AND student_id IN (${studentIds.map(() => '?').join(',')})
        AND is_completed = 0
      `, [id, ...studentIds]);

      // Create new assignment_students records
      for (const student of studentsToAssign) {
        // Check if student already has this assignment (completed)
        const existing = await connection.execute(`
          SELECT id FROM assignment_students 
          WHERE assignment_id = ? AND student_id = ?
        `, [id, student.id]);

        // Only add if not already assigned (or if we want to update due date)
        if (existing.length === 0) {
          await connection.execute(`
            INSERT INTO assignment_students 
            (assignment_id, student_id, assigned_by, due_date)
            VALUES (?, ?, ?, ?)
          `, [id, student.id, assignedBy, dueDate]);
        } else if (dueDate) {
          // Update due date for existing assignment
          await connection.execute(`
            UPDATE assignment_students 
            SET due_date = ?, assigned_by = ?
            WHERE assignment_id = ? AND student_id = ?
          `, [dueDate, assignedBy, id, student.id]);
        }
      }

      await connection.query('COMMIT');

      res.json({
        success: true,
        message: `Assignment reassigned to ${studentsToAssign.length} student(s)`,
        studentsAssigned: studentsToAssign.length
      });
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
  } catch (error) {
    console.error('Error reassigning assignment:', error);
    res.status(500).json({
      error: 'Failed to reassign assignment',
      code: 'REASSIGN_ASSIGNMENT_ERROR',
      details: error.message
    });
  }
};

// Get assignment details with assigned students (for reassign modal)
export const getAssignmentDetails = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if assignment exists
    const assignment = await executeQuery(`
      SELECT 
        a.id,
        a.name,
        a.start_date as startDate,
        a.end_date as endDate
      FROM assignments a
      WHERE a.id = ?
    `, [id]);

    if (assignment.length === 0) {
      return res.status(404).json({
        error: 'Assignment not found',
        code: 'ASSIGNMENT_NOT_FOUND'
      });
    }

    // Get all students assigned to this assignment
    const assignedStudents = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        u.school_id,
        u.grade_id,
        s.name as school_name,
        g.display_name as grade_name
      FROM assignment_students ast
      JOIN users u ON ast.student_id = u.id
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE ast.assignment_id = ?
      ORDER BY u.first_name, u.last_name, u.username
    `, [id]);

    res.json({
      ...assignment[0],
      assignedStudents
    });
  } catch (error) {
    console.error('Error fetching assignment details:', error);
    res.status(500).json({
      error: 'Failed to fetch assignment details',
      code: 'FETCH_ASSIGNMENT_DETAILS_ERROR'
    });
  }
};

// Get students who took an assignment and their assessment results
export const getAssignmentStudents = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if assignment exists
    const assignment = await executeQuery(`
      SELECT 
        a.id,
        a.name,
        a.description,
        a.subject_id as subjectId,
        a.grade_id as gradeId,
        s.name as subjectName,
        g.display_name as gradeName
      FROM assignments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN grades g ON a.grade_id = g.id
      WHERE a.id = ?
    `, [id]);

    if (assignment.length === 0) {
      return res.status(404).json({
        error: 'Assignment not found',
        code: 'ASSIGNMENT_NOT_FOUND'
      });
    }

    // Get all students who took this assignment with their assessment results
    const students = await executeQuery(`
      SELECT 
        u.id as studentId,
        u.username,
        u.first_name as firstName,
        u.last_name as lastName,
        s.name as schoolName,
        g.display_name as gradeName,
        ast.assigned_at as assignedAt,
        ast.due_date as dueDate,
        ast.is_completed as isCompleted,
        ast.completed_at as completedAt,
        ass.id as assessmentId,
        ass.rit_score as ritScore,
        ass.correct_answers as correctAnswers,
        ass.total_questions as totalQuestions,
        ass.date_taken as dateTaken,
        ass.duration_minutes as durationMinutes
      FROM assignment_students ast
      JOIN users u ON ast.student_id = u.id
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      LEFT JOIN assessments ass ON ass.assignment_id = ast.assignment_id 
        AND ass.student_id = u.id 
        AND ass.rit_score IS NOT NULL
      WHERE ast.assignment_id = ?
      ORDER BY 
        CASE WHEN ass.date_taken IS NOT NULL THEN 0 ELSE 1 END,
        ass.date_taken DESC,
        u.first_name, u.last_name, u.username
    `, [id]);

    res.json({
      assignment: assignment[0],
      students: students
    });
  } catch (error) {
    console.error('Error fetching assignment students:', error);
    res.status(500).json({
      error: 'Failed to fetch assignment students',
      code: 'FETCH_ASSIGNMENT_STUDENTS_ERROR'
    });
  }
};


// Toggle assignment active status
export const toggleAssignmentActive = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if assignment exists and get current status
    const assignment = await executeQuery(`
      SELECT id, is_active, name
      FROM assignments
      WHERE id = ?
    `, [id]);

    if (assignment.length === 0) {
      return res.status(404).json({
        error: 'Assignment not found',
        code: 'ASSIGNMENT_NOT_FOUND'
      });
    }

    const currentStatus = assignment[0].is_active;
    const newStatus = currentStatus ? 0 : 1;

    // Update the status
    await executeQuery(`
      UPDATE assignments
      SET is_active = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [newStatus, id]);

    // Get updated assignment
    const updatedAssignment = await executeQuery(`
      SELECT 
        a.id,
        a.name,
        a.description,
        a.subject_id as subjectId,
        a.grade_id as gradeId,
        a.time_limit_minutes as timeLimitMinutes,
        a.total_questions as totalQuestions,
        a.is_active as isActive,
        a.is_published as isPublished,
        a.assignment_mode as mode,
        s.name as subjectName,
        g.display_name as gradeName
      FROM assignments a
      JOIN subjects s ON a.subject_id = s.id
      JOIN grades g ON a.grade_id = g.id
      WHERE a.id = ?
    `, [id]);

    res.json({
      message: `Assignment ${newStatus ? 'activated' : 'deactivated'} successfully`,
      assignment: updatedAssignment[0]
    });
  } catch (error) {
    console.error('Error toggling assignment status:', error);
    res.status(500).json({
      error: 'Failed to toggle assignment status',
      code: 'TOGGLE_ASSIGNMENT_ERROR'
    });
  }
};
