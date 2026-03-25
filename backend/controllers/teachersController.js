import { executeQuery } from '../config/database.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

// Get all teachers for a school (admin or school can access)
export const getTeachersBySchool = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const user = req.user;

    // If user is school role, they can only see their own school's teachers
    const effectiveSchoolId = user.role === 'school' ? user.school_id : schoolId;

    if (!effectiveSchoolId) {
      return res.status(400).json({
        error: 'School ID is required',
        code: 'SCHOOL_ID_REQUIRED'
      });
    }

    const teachers = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        u.role,
        u.created_at,
        s.name as school_name,
        s.id as school_id,
        GROUP_CONCAT(DISTINCT g.id ORDER BY g.id) as grade_ids,
        GROUP_CONCAT(DISTINCT g.display_name ORDER BY g.id SEPARATOR ', ') as grade_names
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN teacher_grade_assignments tga ON u.id = tga.teacher_id
      LEFT JOIN grades g ON tga.grade_id = g.id
      WHERE u.role = 'teacher' AND u.school_id = ?
      GROUP BY u.id, u.username, u.first_name, u.last_name, u.role, u.created_at, s.name, s.id
      ORDER BY u.first_name, u.last_name
    `, [effectiveSchoolId]);

    // Format response
    const formattedTeachers = teachers.map(teacher => ({
      id: teacher.id,
      username: teacher.username,
      firstName: teacher.first_name,
      lastName: teacher.last_name,
      role: teacher.role,
      school: {
        id: teacher.school_id,
        name: teacher.school_name
      },
      grades: teacher.grade_ids ? teacher.grade_ids.split(',').map((id, idx) => ({
        id: parseInt(id),
        name: teacher.grade_names.split(', ')[idx]
      })) : [],
      createdAt: teacher.created_at
    }));

    res.json({
      teachers: formattedTeachers
    });

  } catch (error) {
    console.error('Error fetching teachers:', error);
    res.status(500).json({
      error: 'Failed to fetch teachers',
      code: 'FETCH_TEACHERS_ERROR'
    });
  }
};

// Create new teacher (admin or school can create)
export const createTeacher = async (req, res) => {
  try {
    const { firstName, lastName, schoolId, gradeIds, username, password } = req.body;
    const user = req.user;

    // Determine effective school ID
    let effectiveSchoolId = schoolId;
    if (user.role === 'school') {
      effectiveSchoolId = user.school_id;
    }

    if (!effectiveSchoolId) {
      return res.status(400).json({
        error: 'School ID is required',
        code: 'SCHOOL_ID_REQUIRED'
      });
    }

    // Verify school exists
    const schools = await executeQuery(
      'SELECT id FROM schools WHERE id = ?',
      [effectiveSchoolId]
    );

    if (schools.length === 0) {
      return res.status(404).json({
        error: 'School not found',
        code: 'SCHOOL_NOT_FOUND'
      });
    }

    // Generate username if not provided
    const teacherUsername = username || `teacher_${effectiveSchoolId}_${Date.now()}`;
    
    // Check if username already exists
    const existingUsers = await executeQuery(
      'SELECT id FROM users WHERE username = ?',
      [teacherUsername]
    );

    if (existingUsers.length > 0) {
      return res.status(409).json({
        error: 'Username already exists',
        code: 'USERNAME_EXISTS'
      });
    }

    // Generate password if not provided
    const tempPassword = password || crypto.randomBytes(8).toString('hex');
    
    // Hash password
    const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    const hashedPassword = await bcrypt.hash(tempPassword, saltRounds);

    // Create teacher user
    const userResult = await executeQuery(
      'INSERT INTO users (username, password, role, first_name, last_name, school_id) VALUES (?, ?, ?, ?, ?, ?)',
      [teacherUsername, hashedPassword, 'teacher', firstName || null, lastName || null, effectiveSchoolId]
    );

    const teacherId = userResult.insertId;

    // Assign grades to teacher
    if (gradeIds && Array.isArray(gradeIds) && gradeIds.length > 0) {
      for (const gradeId of gradeIds) {
        // Verify grade exists
        const grades = await executeQuery(
          'SELECT id FROM grades WHERE id = ?',
          [gradeId]
        );

        if (grades.length > 0) {
          try {
            await executeQuery(
              'INSERT INTO teacher_grade_assignments (teacher_id, grade_id, school_id) VALUES (?, ?, ?)',
              [teacherId, gradeId, effectiveSchoolId]
            );
          } catch (err) {
            // Ignore duplicate key errors
            if (err.code !== 'ER_DUP_ENTRY') {
              throw err;
            }
          }
        }
      }
    }

    // Get created teacher with grades
    const teachers = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        u.role,
        u.created_at,
        s.name as school_name,
        s.id as school_id,
        GROUP_CONCAT(DISTINCT g.id ORDER BY g.id) as grade_ids,
        GROUP_CONCAT(DISTINCT g.display_name ORDER BY g.id SEPARATOR ', ') as grade_names
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN teacher_grade_assignments tga ON u.id = tga.teacher_id
      LEFT JOIN grades g ON tga.grade_id = g.id
      WHERE u.id = ?
      GROUP BY u.id, u.username, u.first_name, u.last_name, u.role, u.created_at, s.name, s.id
    `, [teacherId]);

    const teacher = teachers[0];
    const formattedTeacher = {
      id: teacher.id,
      username: teacher.username,
      firstName: teacher.first_name,
      lastName: teacher.last_name,
      role: teacher.role,
      school: {
        id: teacher.school_id,
        name: teacher.school_name
      },
      grades: teacher.grade_ids ? teacher.grade_ids.split(',').map((id, idx) => ({
        id: parseInt(id),
        name: teacher.grade_names.split(', ')[idx]
      })) : [],
      createdAt: teacher.created_at
    };

    res.status(201).json({
      message: 'Teacher created successfully',
      teacher: formattedTeacher,
      credentials: {
        username: teacherUsername,
        password: tempPassword // Return plain password only on creation
      }
    });

  } catch (error) {
    console.error('Error creating teacher:', error);
    res.status(500).json({
      error: 'Failed to create teacher',
      code: 'CREATE_TEACHER_ERROR'
    });
  }
};

// Update teacher information (firstName, lastName, username, password, grades)
export const updateTeacher = async (req, res) => {
  try {
    const { teacherId } = req.params;
    const { firstName, lastName, username, password, gradeIds } = req.body;
    const user = req.user;

    // Verify teacher exists
    const teachers = await executeQuery(
      'SELECT id, school_id, username FROM users WHERE id = ? AND role = "teacher"',
      [teacherId]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        error: 'Teacher not found',
        code: 'TEACHER_NOT_FOUND'
      });
    }

    const teacher = teachers[0];

    // If user is school role, verify they can manage this teacher
    if (user.role === 'school' && user.school_id !== teacher.school_id) {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Build update query dynamically based on provided fields
    const updates = [];
    const values = [];

    if (firstName !== undefined) {
      updates.push('first_name = ?');
      values.push(firstName || null);
    }

    if (lastName !== undefined) {
      updates.push('last_name = ?');
      values.push(lastName || null);
    }

    if (username !== undefined && username !== teacher.username) {
      // Check if new username already exists
      const existingUsers = await executeQuery(
        'SELECT id FROM users WHERE username = ? AND id != ?',
        [username, teacherId]
      );

      if (existingUsers.length > 0) {
        return res.status(409).json({
          error: 'Username already exists',
          code: 'USERNAME_EXISTS'
        });
      }

      updates.push('username = ?');
      values.push(username);
    }

    if (password !== undefined && password.trim() !== '') {
      // Hash new password
      const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
      const hashedPassword = await bcrypt.hash(password, saltRounds);
      updates.push('password = ?');
      values.push(hashedPassword);
    }

    // Update user record if there are any changes
    if (updates.length > 0) {
      updates.push('updated_at = CURRENT_TIMESTAMP');
      values.push(teacherId);

      await executeQuery(
        `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
        values
      );
    }

    // Update grade assignments if provided
    if (gradeIds !== undefined) {
      // Remove all existing grade assignments
      await executeQuery(
        'DELETE FROM teacher_grade_assignments WHERE teacher_id = ?',
        [teacherId]
      );

      // Add new grade assignments
      if (Array.isArray(gradeIds) && gradeIds.length > 0) {
        for (const gradeId of gradeIds) {
          // Verify grade exists
          const grades = await executeQuery(
            'SELECT id FROM grades WHERE id = ?',
            [gradeId]
          );

          if (grades.length > 0) {
            await executeQuery(
              'INSERT INTO teacher_grade_assignments (teacher_id, grade_id, school_id) VALUES (?, ?, ?)',
              [teacherId, gradeId, teacher.school_id]
            );
          }
        }
      }
    }

    // Get updated teacher with grades
    const updatedTeachers = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        u.role,
        u.created_at,
        s.name as school_name,
        s.id as school_id,
        GROUP_CONCAT(DISTINCT g.id ORDER BY g.id) as grade_ids,
        GROUP_CONCAT(DISTINCT g.display_name ORDER BY g.id SEPARATOR ', ') as grade_names
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN teacher_grade_assignments tga ON u.id = tga.teacher_id
      LEFT JOIN grades g ON tga.grade_id = g.id
      WHERE u.id = ?
      GROUP BY u.id, u.username, u.first_name, u.last_name, u.role, u.created_at, s.name, s.id
    `, [teacherId]);

    const updatedTeacher = updatedTeachers[0];
    const formattedTeacher = {
      id: updatedTeacher.id,
      username: updatedTeacher.username,
      firstName: updatedTeacher.first_name,
      lastName: updatedTeacher.last_name,
      role: updatedTeacher.role,
      school: {
        id: updatedTeacher.school_id,
        name: updatedTeacher.school_name
      },
      grades: updatedTeacher.grade_ids ? updatedTeacher.grade_ids.split(',').map((id, idx) => ({
        id: parseInt(id),
        name: updatedTeacher.grade_names.split(', ')[idx]
      })) : [],
      createdAt: updatedTeacher.created_at
    };

    res.json({
      message: 'Teacher updated successfully',
      teacher: formattedTeacher
    });

  } catch (error) {
    console.error('Error updating teacher:', error);
    res.status(500).json({
      error: 'Failed to update teacher',
      code: 'UPDATE_TEACHER_ERROR'
    });
  }
};

// Get one teacher full detail for a school (admin or school can access)
export const getTeacherDetails = async (req, res) => {
  try {
    const { teacherId } = req.params;
    const user = req.user;

    const teacherRows = await executeQuery(
      `
      SELECT id, username, first_name, last_name, role, school_id, created_at
      FROM users
      WHERE id = ? AND role = 'teacher'
      LIMIT 1
      `,
      [teacherId]
    );

    if (!teacherRows.length) {
      return res.status(404).json({ error: 'Teacher not found', code: 'TEACHER_NOT_FOUND' });
    }

    const teacher = teacherRows[0];

    // School users can only view teachers from their own school
    if (user.role === 'school' && Number(user.school_id) !== Number(teacher.school_id)) {
      return res.status(403).json({ error: 'Access denied', code: 'ACCESS_DENIED' });
    }

    const grades = await executeQuery(
      `
      SELECT g.id, g.display_name as name, g.grade_level
      FROM teacher_grade_assignments tga
      JOIN grades g ON tga.grade_id = g.id
      WHERE tga.teacher_id = ?
      ORDER BY COALESCE(g.grade_level, 999), g.display_name
      `,
      [teacherId]
    );

    const gradeIds = grades.map((g) => Number(g.id));

    // Grade-wise summary for this teacher's school/assigned grades
    let gradeStats = [];
    if (gradeIds.length) {
      const placeholders = gradeIds.map(() => '?').join(',');
      gradeStats = await executeQuery(
        `
        SELECT
          g.id as gradeId,
          g.display_name as gradeName,
          COUNT(DISTINCT u.id) as studentCount,
          AVG(CASE WHEN a.rit_score IS NOT NULL THEN a.rit_score END) as avgRit,
          COUNT(DISTINCT CASE WHEN a.rit_score IS NOT NULL THEN a.id END) as completedAssessments
        FROM grades g
        LEFT JOIN users u
          ON u.grade_id = g.id
         AND u.role = 'student'
         AND u.school_id = ?
        LEFT JOIN assessments a
          ON a.student_id = u.id
         AND a.rit_score IS NOT NULL
        WHERE g.id IN (${placeholders})
        GROUP BY g.id, g.display_name
        ORDER BY COALESCE(g.grade_level, 999), g.display_name
        `,
        [teacher.school_id, ...gradeIds]
      );
    }

    // Assessments created by this teacher (scoped to teacher's school via assignment_students → users.school_id)
    const createdAssignments = await executeQuery(
      `
      SELECT
        a.id,
        a.name,
        a.description,
        a.assignment_mode as mode,
        a.is_active as isActive,
        a.start_date as startDate,
        a.end_date as endDate,
        a.created_at as createdAt,
        s.name as subjectName,
        g.display_name as gradeName,
        COUNT(DISTINCT ast.student_id) AS assignedStudents,
        COUNT(DISTINCT CASE WHEN ass.rit_score IS NOT NULL THEN ass.student_id END) AS submittedStudents
      FROM assignments a
      LEFT JOIN assignment_students ast ON ast.assignment_id = a.id
      LEFT JOIN users u ON ast.student_id = u.id AND u.school_id = ?
      LEFT JOIN subjects s ON a.subject_id = s.id
      LEFT JOIN grades g ON a.grade_id = g.id
      LEFT JOIN assessments ass ON ass.assignment_id = a.id AND ass.student_id = u.id
      WHERE a.created_by = ?
      GROUP BY
        a.id, a.name, a.description, a.assignment_mode, a.is_active, a.start_date, a.end_date, a.created_at,
        s.name, g.display_name
      ORDER BY a.created_at DESC
      `,
      [teacher.school_id, teacherId]
    );

    return res.json({
      teacher: {
        id: teacher.id,
        username: teacher.username,
        firstName: teacher.first_name,
        lastName: teacher.last_name,
        schoolId: teacher.school_id,
        createdAt: teacher.created_at
      },
      assignedGrades: grades.map((g) => ({ id: g.id, name: g.name, gradeLevel: g.grade_level })),
      gradeStats: gradeStats.map((r) => ({
        gradeId: r.gradeId,
        gradeName: r.gradeName,
        studentCount: Number(r.studentCount) || 0,
        avgRit: r.avgRit != null ? Number(r.avgRit) : null,
        completedAssessments: Number(r.completedAssessments) || 0
      })),
      createdAssignments: createdAssignments.map((a) => ({
        id: a.id,
        name: a.name,
        subjectName: a.subjectName,
        gradeName: a.gradeName,
        mode: a.mode,
        isActive: !!a.isActive,
        startDate: a.startDate,
        endDate: a.endDate,
        createdAt: a.createdAt,
        assignedStudents: Number(a.assignedStudents) || 0,
        submittedStudents: Number(a.submittedStudents) || 0
      }))
    });
  } catch (error) {
    console.error('Error fetching teacher details:', error);
    return res.status(500).json({ error: 'Failed to fetch teacher details', code: 'FETCH_TEACHER_DETAILS_ERROR' });
  }
};

// Update teacher grade assignments
export const updateTeacherGrades = async (req, res) => {
  try {
    const { teacherId } = req.params;
    const { gradeIds } = req.body;
    const user = req.user;

    // Verify teacher exists and belongs to same school (if school user)
    const teachers = await executeQuery(
      'SELECT id, school_id FROM users WHERE id = ? AND role = "teacher"',
      [teacherId]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        error: 'Teacher not found',
        code: 'TEACHER_NOT_FOUND'
      });
    }

    const teacher = teachers[0];

    // If user is school role, verify they can manage this teacher
    if (user.role === 'school' && user.school_id !== teacher.school_id) {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Remove all existing grade assignments
    await executeQuery(
      'DELETE FROM teacher_grade_assignments WHERE teacher_id = ?',
      [teacherId]
    );

    // Add new grade assignments
    if (gradeIds && Array.isArray(gradeIds) && gradeIds.length > 0) {
      for (const gradeId of gradeIds) {
        // Verify grade exists
        const grades = await executeQuery(
          'SELECT id FROM grades WHERE id = ?',
          [gradeId]
        );

        if (grades.length > 0) {
          await executeQuery(
            'INSERT INTO teacher_grade_assignments (teacher_id, grade_id, school_id) VALUES (?, ?, ?)',
            [teacherId, gradeId, teacher.school_id]
          );
        }
      }
    }

    res.json({
      message: 'Teacher grade assignments updated successfully'
    });

  } catch (error) {
    console.error('Error updating teacher grades:', error);
    res.status(500).json({
      error: 'Failed to update teacher grades',
      code: 'UPDATE_TEACHER_GRADES_ERROR'
    });
  }
};

// Delete teacher
export const deleteTeacher = async (req, res) => {
  try {
    const { teacherId } = req.params;
    const user = req.user;

    // Verify teacher exists
    const teachers = await executeQuery(
      'SELECT id, school_id FROM users WHERE id = ? AND role = "teacher"',
      [teacherId]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        error: 'Teacher not found',
        code: 'TEACHER_NOT_FOUND'
      });
    }

    const teacher = teachers[0];

    // If user is school role, verify they can manage this teacher
    if (user.role === 'school' && user.school_id !== teacher.school_id) {
      return res.status(403).json({
        error: 'Access denied',
        code: 'ACCESS_DENIED'
      });
    }

    // Explicitly remove grade assignments for this teacher to ensure
    // teacher distribution counts are updated correctly even if there
    // is no ON DELETE CASCADE on the foreign key.
    await executeQuery(
      'DELETE FROM teacher_grade_assignments WHERE teacher_id = ?',
      [teacherId]
    );

    // Delete teacher user record
    await executeQuery(
      'DELETE FROM users WHERE id = ?',
      [teacherId]
    );

    res.json({
      message: 'Teacher deleted successfully'
    });

  } catch (error) {
    console.error('Error deleting teacher:', error);
    res.status(500).json({
      error: 'Failed to delete teacher',
      code: 'DELETE_TEACHER_ERROR'
    });
  }
};

// Get teacher's assigned grades
export const getTeacherGrades = async (req, res) => {
  try {
    const { teacherId } = req.params;

    const grades = await executeQuery(`
      SELECT 
        g.id,
        g.name,
        g.display_name,
        g.grade_level
      FROM teacher_grade_assignments tga
      JOIN grades g ON tga.grade_id = g.id
      WHERE tga.teacher_id = ?
      ORDER BY g.grade_level, g.display_name
    `, [teacherId]);

    res.json({
      grades: grades.map(g => ({
        id: g.id,
        name: g.name,
        displayName: g.display_name,
        gradeLevel: g.grade_level
      }))
    });

  } catch (error) {
    console.error('Error fetching teacher grades:', error);
    res.status(500).json({
      error: 'Failed to fetch teacher grades',
      code: 'FETCH_TEACHER_GRADES_ERROR'
    });
  }
};
