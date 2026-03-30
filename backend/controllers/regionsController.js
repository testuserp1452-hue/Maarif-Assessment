import { executeQuery } from '../config/database.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

let superintendentInfraEnsured = false;
let superintendentRoleEnsured = false;

const ensureSuperintendentInfra = async () => {
  if (superintendentInfraEnsured) return;
  await executeQuery(`
    CREATE TABLE IF NOT EXISTS user_regions (
      id int NOT NULL AUTO_INCREMENT,
      user_id int NOT NULL,
      region_id int NOT NULL,
      created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY user_region_unique (user_id, region_id),
      KEY idx_user_regions_region (region_id)
    ) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  await executeQuery(`
    CREATE TABLE IF NOT EXISTS user_schools (
      id int NOT NULL AUTO_INCREMENT,
      user_id int NOT NULL,
      school_id int NOT NULL,
      created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY user_school_unique (user_id, school_id),
      KEY idx_user_schools_school (school_id)
    ) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
  `);
  superintendentInfraEnsured = true;
};

const ensureSuperintendentRoleEnum = async () => {
  if (superintendentRoleEnsured) return;
  const cols = await executeQuery(
    `
    SELECT COLUMN_TYPE
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'users'
      AND COLUMN_NAME = 'role'
    LIMIT 1
    `
  );
  const colType = cols?.[0]?.COLUMN_TYPE || cols?.[0]?.column_type || '';
  const normalized = String(colType).toLowerCase();
  if (!normalized.includes('superintendent')) {
    const matches = String(colType).match(/'([^']+)'/g) || [];
    const values = matches.map((m) => m.replace(/'/g, ''));
    if (!values.includes('superintendent')) values.push('superintendent');
    const enumSql = values.map((v) => `'${v}'`).join(',');
    await executeQuery(`ALTER TABLE users MODIFY role ENUM(${enumSql}) NOT NULL DEFAULT 'student'`);
  }
  superintendentRoleEnsured = true;
};

const normalizeSuperintendentUserRoles = async () => {
  await ensureSuperintendentInfra();
  await ensureSuperintendentRoleEnum();
  // Any user mapped in user_regions with blank/null role should be superintendent.
  await executeQuery(
    `
    UPDATE users u
    JOIN user_regions ur ON ur.user_id = u.id
    SET u.role = 'superintendent'
    WHERE u.role IS NULL OR u.role = ''
    `
  );
};

// Get all regions
export const getAllRegions = async (req, res) => {
  try {
    const regions = await executeQuery(
      'SELECT id, name, code, description, created_at FROM regions ORDER BY name'
    );

    res.json({
      regions
    });
  } catch (error) {
    console.error('Error fetching regions:', error);
    res.status(500).json({
      error: 'Failed to fetch regions',
      code: 'FETCH_REGIONS_ERROR'
    });
  }
};

// Get region by ID
export const getRegionById = async (req, res) => {
  try {
    const { id } = req.params;
    
    const regions = await executeQuery(
      'SELECT id, name, code, description, created_at FROM regions WHERE id = ?',
      [id]
    );

    if (regions.length === 0) {
      return res.status(404).json({
        error: 'Region not found',
        code: 'REGION_NOT_FOUND'
      });
    }

    res.json(regions[0]);
  } catch (error) {
    console.error('Error fetching region:', error);
    res.status(500).json({
      error: 'Failed to fetch region',
      code: 'FETCH_REGION_ERROR'
    });
  }
};

// Create new region (admin only)
export const createRegion = async (req, res) => {
  try {
    const { name, code, description } = req.body;

    if (!name || name.trim() === '') {
      return res.status(400).json({
        error: 'Region name is required',
        code: 'NAME_REQUIRED'
      });
    }

    // Check if region already exists
    const existingRegions = await executeQuery(
      'SELECT id FROM regions WHERE name = ?',
      [name.trim()]
    );

    if (existingRegions.length > 0) {
      return res.status(409).json({
        error: 'Region already exists',
        code: 'REGION_EXISTS'
      });
    }

    // Insert new region
    const result = await executeQuery(
      'INSERT INTO regions (name, code, description) VALUES (?, ?, ?)',
      [name.trim(), code?.trim() || null, description?.trim() || null]
    );

    // Get the created region
    const newRegions = await executeQuery(
      'SELECT id, name, code, description, created_at FROM regions WHERE id = ?',
      [result.insertId]
    );

    res.status(201).json({
      message: 'Region created successfully',
      region: newRegions[0]
    });

  } catch (error) {
    console.error('Error creating region:', error);
    res.status(500).json({
      error: 'Failed to create region',
      code: 'CREATE_REGION_ERROR'
    });
  }
};

// Update region (admin only)
export const updateRegion = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, code, description } = req.body;

    // Check if region exists
    const existingRegions = await executeQuery(
      'SELECT id FROM regions WHERE id = ?',
      [id]
    );

    if (existingRegions.length === 0) {
      return res.status(404).json({
        error: 'Region not found',
        code: 'REGION_NOT_FOUND'
      });
    }

    // Check if name is already taken by another region
    if (name) {
      const nameCheck = await executeQuery(
        'SELECT id FROM regions WHERE name = ? AND id != ?',
        [name.trim(), id]
      );

      if (nameCheck.length > 0) {
        return res.status(409).json({
          error: 'Region name already exists',
          code: 'REGION_NAME_EXISTS'
        });
      }
    }

    // Update region
    const updateFields = [];
    const updateValues = [];

    if (name) {
      updateFields.push('name = ?');
      updateValues.push(name.trim());
    }
    if (code !== undefined) {
      updateFields.push('code = ?');
      updateValues.push(code?.trim() || null);
    }
    if (description !== undefined) {
      updateFields.push('description = ?');
      updateValues.push(description?.trim() || null);
    }

    if (updateFields.length > 0) {
      updateFields.push('updated_at = CURRENT_TIMESTAMP');
      updateValues.push(id);

      await executeQuery(
        `UPDATE regions SET ${updateFields.join(', ')} WHERE id = ?`,
        updateValues
      );
    }

    // Get updated region
    const updatedRegions = await executeQuery(
      'SELECT id, name, code, description, created_at FROM regions WHERE id = ?',
      [id]
    );

    res.json({
      message: 'Region updated successfully',
      region: updatedRegions[0]
    });

  } catch (error) {
    console.error('Error updating region:', error);
    res.status(500).json({
      error: 'Failed to update region',
      code: 'UPDATE_REGION_ERROR'
    });
  }
};

// Delete region (admin only)
export const deleteRegion = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if region exists
    const existingRegions = await executeQuery(
      'SELECT id FROM regions WHERE id = ?',
      [id]
    );

    if (existingRegions.length === 0) {
      return res.status(404).json({
        error: 'Region not found',
        code: 'REGION_NOT_FOUND'
      });
    }

    // Check if region is assigned to any schools
    const schoolRegions = await executeQuery(
      'SELECT id FROM school_regions WHERE region_id = ? LIMIT 1',
      [id]
    );

    if (schoolRegions.length > 0) {
      return res.status(400).json({
        error: 'Cannot delete region that is assigned to schools',
        code: 'REGION_HAS_SCHOOLS'
      });
    }

    // Delete region
    await executeQuery('DELETE FROM regions WHERE id = ?', [id]);

    res.json({
      message: 'Region deleted successfully'
    });

  } catch (error) {
    console.error('Error deleting region:', error);
    res.status(500).json({
      error: 'Failed to delete region',
      code: 'DELETE_REGION_ERROR'
    });
  }
};

// Get regions for a school
export const getSchoolRegions = async (req, res) => {
  try {
    const { schoolId } = req.params;

    const regions = await executeQuery(`
      SELECT 
        r.id,
        r.name,
        r.code,
        r.description
      FROM regions r
      JOIN school_regions sr ON r.id = sr.region_id
      WHERE sr.school_id = ?
      ORDER BY r.name
    `, [schoolId]);

    res.json({
      regions
    });
  } catch (error) {
    console.error('Error fetching school regions:', error);
    res.status(500).json({
      error: 'Failed to fetch school regions',
      code: 'FETCH_SCHOOL_REGIONS_ERROR'
    });
  }
};

// Assign regions to a school
export const assignRegionsToSchool = async (req, res) => {
  try {
    const { schoolId } = req.params;
    const { regionIds } = req.body;

    if (!Array.isArray(regionIds)) {
      return res.status(400).json({
        error: 'regionIds must be an array',
        code: 'INVALID_REGION_IDS'
      });
    }

    // Verify school exists
    const schools = await executeQuery(
      'SELECT id FROM schools WHERE id = ?',
      [schoolId]
    );

    if (schools.length === 0) {
      return res.status(404).json({
        error: 'School not found',
        code: 'SCHOOL_NOT_FOUND'
      });
    }

    // Remove all existing region assignments
    await executeQuery(
      'DELETE FROM school_regions WHERE school_id = ?',
      [schoolId]
    );

    // Add new region assignments
    if (regionIds.length > 0) {
      for (const regionId of regionIds) {
        // Verify region exists
        const regions = await executeQuery(
          'SELECT id FROM regions WHERE id = ?',
          [regionId]
        );

        if (regions.length > 0) {
          try {
            await executeQuery(
              'INSERT INTO school_regions (school_id, region_id) VALUES (?, ?)',
              [schoolId, regionId]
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

    res.json({
      message: 'Regions assigned to school successfully'
    });

  } catch (error) {
    console.error('Error assigning regions to school:', error);
    res.status(500).json({
      error: 'Failed to assign regions to school',
      code: 'ASSIGN_REGIONS_ERROR'
    });
  }
};

// Get all regional admins for a region
export const getRegionAdmins = async (req, res) => {
  try {
    const { id } = req.params;

    // Verify region exists
    const regions = await executeQuery(
      'SELECT id, name FROM regions WHERE id = ?',
      [id]
    );

    if (regions.length === 0) {
      return res.status(404).json({
        error: 'Region not found',
        code: 'REGION_NOT_FOUND'
      });
    }

    const admins = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        ra.region_id,
        r.name as region_name
      FROM region_admins ra
      JOIN users u ON ra.user_id = u.id
      JOIN regions r ON ra.region_id = r.id
      WHERE ra.region_id = ?
      ORDER BY u.created_at DESC
    `, [id]);

    const formattedAdmins = admins.map(admin => ({
      id: admin.id,
      username: admin.username,
      firstName: admin.first_name,
      lastName: admin.last_name,
      regionId: admin.region_id,
      regionName: admin.region_name
    }));

    res.json({
      admins: formattedAdmins
    });
  } catch (error) {
    console.error('Error fetching region admins:', error);
    res.status(500).json({
      error: 'Failed to fetch region admins',
      code: 'FETCH_REGION_ADMINS_ERROR'
    });
  }
};

// Create new regional admin for a region
export const createRegionAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { firstName, lastName, username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        error: 'Username and password are required',
        code: 'MISSING_REQUIRED_FIELDS'
      });
    }

    // Verify region exists
    const regions = await executeQuery(
      'SELECT id, name FROM regions WHERE id = ?',
      [id]
    );

    if (regions.length === 0) {
      return res.status(404).json({
        error: 'Region not found',
        code: 'REGION_NOT_FOUND'
      });
    }

    // Check if username already exists
    const existingUser = await executeQuery(
      'SELECT id, role FROM users WHERE username = ?',
      [username]
    );

    if (existingUser.length > 0) {
      const user = existingUser[0];

      // If a regional user with this username already exists, just link to this region
      if (user.role === 'regional') {
        // Ensure mapping exists in region_admins
        await executeQuery(
          'INSERT IGNORE INTO region_admins (user_id, region_id) VALUES (?, ?)',
          [user.id, id]
        );

        const admins = await executeQuery(`
          SELECT 
            u.id,
            u.username,
            u.first_name,
            u.last_name,
            ra.region_id,
            r.name as region_name
          FROM region_admins ra
          JOIN users u ON ra.user_id = u.id
          JOIN regions r ON ra.region_id = r.id
          WHERE u.id = ? AND ra.region_id = ?
        `, [user.id, id]);

        const admin = admins[0];

        const formattedAdmin = {
          id: admin.id,
          username: admin.username,
          firstName: admin.first_name,
          lastName: admin.last_name,
          regionId: admin.region_id,
          regionName: admin.region_name
        };

        return res.status(201).json({
          message: 'Regional admin linked to region successfully',
          admin: formattedAdmin
        });
      }

      // If username exists with a different role, block creation
      return res.status(409).json({
        error: 'Username already exists',
        code: 'USERNAME_EXISTS'
      });
    }

    const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Create user with role 'regional'
    const userResult = await executeQuery(
      'INSERT INTO users (username, password, role, first_name, last_name) VALUES (?, ?, ?, ?, ?)',
      [username, hashedPassword, 'regional', firstName || null, lastName || null]
    );

    const userId = userResult.insertId;

    // Link user to region
    await executeQuery(
      'INSERT INTO region_admins (user_id, region_id) VALUES (?, ?)',
      [userId, id]
    );

    const admins = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        ra.region_id,
        r.name as region_name
      FROM region_admins ra
      JOIN users u ON ra.user_id = u.id
      JOIN regions r ON ra.region_id = r.id
      WHERE u.id = ?
    `, [userId]);

    const admin = admins[0];

    const formattedAdmin = {
      id: admin.id,
      username: admin.username,
      firstName: admin.first_name,
      lastName: admin.last_name,
      regionId: admin.region_id,
      regionName: admin.region_name
    };

    res.status(201).json({
      message: 'Regional admin created successfully',
      admin: formattedAdmin
    });
  } catch (error) {
    console.error('Error creating regional admin:', error);
    res.status(500).json({
      error: 'Failed to create regional admin',
      code: 'CREATE_REGION_ADMIN_ERROR'
    });
  }
};

// Update regional admin
export const updateRegionAdmin = async (req, res) => {
  try {
    const { adminId } = req.params;
    const { firstName, lastName, username, password } = req.body;

    const existingAdmin = await executeQuery(
      `SELECT u.id, u.username 
       FROM users u 
       WHERE u.id = ?`,
      [adminId]
    );

    if (existingAdmin.length === 0) {
      return res.status(404).json({
        error: 'Regional admin not found',
        code: 'REGIONAL_ADMIN_NOT_FOUND'
      });
    }

    if (username) {
      const usernameCheck = await executeQuery(
        'SELECT id FROM users WHERE username = ? AND id != ?',
        [username, adminId]
      );

      if (usernameCheck.length > 0) {
        return res.status(409).json({
          error: 'Username already exists',
          code: 'USERNAME_EXISTS'
        });
      }
    }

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
    if (username) {
      updates.push('username = ?');
      values.push(username);
    }
    if (password) {
      const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
      const hashedPassword = await bcrypt.hash(password, saltRounds);
      updates.push('password = ?');
      values.push(hashedPassword);
    }

    if (updates.length === 0) {
      return res.status(400).json({
        error: 'No fields to update',
        code: 'NO_UPDATE_FIELDS'
      });
    }

    values.push(adminId);
    await executeQuery(
      `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
      values
    );

    const admins = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        ra.region_id,
        r.name as region_name
      FROM region_admins ra
      JOIN users u ON ra.user_id = u.id
      JOIN regions r ON ra.region_id = r.id
      WHERE u.id = ?
    `, [adminId]);

    const admin = admins[0];

    const formattedAdmin = {
      id: admin.id,
      username: admin.username,
      firstName: admin.first_name,
      lastName: admin.last_name,
      regionId: admin.region_id,
      regionName: admin.region_name
    };

    res.json({
      message: 'Regional admin updated successfully',
      admin: formattedAdmin
    });
  } catch (error) {
    console.error('Error updating regional admin:', error);
    res.status(500).json({
      error: 'Failed to update regional admin',
      code: 'UPDATE_REGION_ADMIN_ERROR'
    });
  }
};

// Delete regional admin
export const deleteRegionAdmin = async (req, res) => {
  try {
    const { adminId } = req.params;

    const existingAdmin = await executeQuery(
      'SELECT id FROM users WHERE id = ?',
      [adminId]
    );

    if (existingAdmin.length === 0) {
      return res.status(404).json({
        error: 'Regional admin not found',
        code: 'REGIONAL_ADMIN_NOT_FOUND'
      });
    }

    // Deleting user will cascade to region_admins due to FK
    await executeQuery(
      'DELETE FROM users WHERE id = ?',
      [adminId]
    );

    res.json({
      message: 'Regional admin deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting regional admin:', error);
    res.status(500).json({
      error: 'Failed to delete regional admin',
      code: 'DELETE_REGION_ADMIN_ERROR'
    });
  }
};

// Get current user's region (for regional admins)
export const getMyRegion = async (req, res) => {
  try {
    const userId = req.user.id;
    const regions = await getAccessibleRegionsForUser(req.user);

    if (regions.length === 0) {
      return res.status(404).json({
        error: 'No region assigned to this user',
        code: 'NO_REGION_ASSIGNED'
      });
    }

    const regionIds = regions.map((r) => Number(r.id)).filter((n) => Number.isFinite(n));
    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    const safeSchoolIds = Array.isArray(schoolIds) ? schoolIds.map((n) => Number(n)).filter((n) => Number.isFinite(n)) : [];

    let regionMetricsMap = new Map();
    if (regionIds.length > 0) {
      const regionPlaceholders = regionIds.map(() => '?').join(',');
      const schoolScopedClause = safeSchoolIds.length > 0 ? ` AND s.id IN (${safeSchoolIds.map(() => '?').join(',')}) ` : '';
      const schoolScopedClauseUsers = safeSchoolIds.length > 0 ? ` AND u.school_id IN (${safeSchoolIds.map(() => '?').join(',')}) ` : '';
      const paramsForSchoolScoped = [...regionIds, ...safeSchoolIds];

      const schoolCounts = await executeQuery(
        `
        SELECT sr.region_id, COUNT(DISTINCT s.id) AS school_count
        FROM school_regions sr
        JOIN schools s ON s.id = sr.school_id
        WHERE sr.region_id IN (${regionPlaceholders})
        ${schoolScopedClause}
        GROUP BY sr.region_id
        `,
        paramsForSchoolScoped
      );

      const studentCounts = await executeQuery(
        `
        SELECT sr.region_id, COUNT(DISTINCT u.id) AS student_count
        FROM users u
        JOIN school_regions sr ON sr.school_id = u.school_id
        WHERE u.role = 'student'
          AND sr.region_id IN (${regionPlaceholders})
          ${schoolScopedClauseUsers}
        GROUP BY sr.region_id
        `,
        paramsForSchoolScoped
      );

      const avgScores = await executeQuery(
        `
        SELECT sr.region_id, AVG((a.rit_score / 300) * 100) AS avg_score
        FROM assessments a
        JOIN users u ON u.id = a.student_id
        JOIN school_regions sr ON sr.school_id = u.school_id
        WHERE a.rit_score IS NOT NULL
          AND sr.region_id IN (${regionPlaceholders})
          ${schoolScopedClauseUsers}
        GROUP BY sr.region_id
        `,
        paramsForSchoolScoped
      );

      const completionRows = await executeQuery(
        `
        SELECT
          sr.region_id,
          COUNT(ast.id) AS assigned_count,
          SUM(CASE WHEN ast.is_completed = 1 THEN 1 ELSE 0 END) AS completed_count
        FROM assignment_students ast
        JOIN users u ON u.id = ast.student_id
        JOIN school_regions sr ON sr.school_id = u.school_id
        WHERE sr.region_id IN (${regionPlaceholders})
          ${schoolScopedClauseUsers}
        GROUP BY sr.region_id
        `,
        paramsForSchoolScoped
      );

      // Growth = latest year EOY avg minus BOY avg (percentage change)
      const growthRows = await executeQuery(
        `
        SELECT t.region_id,
               MAX(CASE WHEN t.assessment_period = 'BOY' THEN t.avg_rit END) AS boy_avg,
               MAX(CASE WHEN t.assessment_period = 'EOY' THEN t.avg_rit END) AS eoy_avg
        FROM (
          SELECT
            sr.region_id,
            a.assessment_period,
            a.year,
            AVG(a.rit_score) AS avg_rit
          FROM assessments a
          JOIN users u ON u.id = a.student_id
          JOIN school_regions sr ON sr.school_id = u.school_id
          WHERE a.rit_score IS NOT NULL
            AND a.assessment_period IN ('BOY', 'EOY')
            AND sr.region_id IN (${regionPlaceholders})
            ${schoolScopedClauseUsers}
          GROUP BY sr.region_id, a.assessment_period, a.year
        ) t
        GROUP BY t.region_id
        `,
        paramsForSchoolScoped
      );

      const byRegion = new Map();
      regionIds.forEach((id) => byRegion.set(id, {
        school_count: 0,
        student_count: 0,
        avg_score: 0,
        completion_rate: 0,
        growth_pct: 0
      }));
      schoolCounts.forEach((r) => {
        const cur = byRegion.get(Number(r.region_id));
        if (cur) cur.school_count = Number(r.school_count) || 0;
      });
      studentCounts.forEach((r) => {
        const cur = byRegion.get(Number(r.region_id));
        if (cur) cur.student_count = Number(r.student_count) || 0;
      });
      avgScores.forEach((r) => {
        const cur = byRegion.get(Number(r.region_id));
        if (cur) cur.avg_score = Number(r.avg_score) || 0;
      });
      completionRows.forEach((r) => {
        const cur = byRegion.get(Number(r.region_id));
        if (!cur) return;
        const assigned = Number(r.assigned_count) || 0;
        const completed = Number(r.completed_count) || 0;
        cur.completion_rate = assigned > 0 ? (completed / assigned) * 100 : 0;
      });
      growthRows.forEach((r) => {
        const cur = byRegion.get(Number(r.region_id));
        if (!cur) return;
        const boy = Number(r.boy_avg) || 0;
        const eoy = Number(r.eoy_avg) || 0;
        cur.growth_pct = boy > 0 ? ((eoy - boy) / boy) * 100 : 0;
      });
      regionMetricsMap = byRegion;
    }

    const enrichedRegions = regions.map((r) => {
      const m = regionMetricsMap.get(Number(r.id)) || {};
      return {
        ...r,
        school_count: Number(m.school_count || 0),
        student_count: Number(m.student_count || 0),
        avg_score: Number(m.avg_score || 0),
        completion_rate: Number(m.completion_rate || 0),
        growth_pct: Number(m.growth_pct || 0)
      };
    });

    // Backward-compatible shape + extended multi-region payload.
    const primary = enrichedRegions[0];
    res.json({
      id: primary.id,
      name: primary.name,
      code: primary.code,
      description: primary.description,
      created_at: primary.created_at,
      regions: enrichedRegions,
      roleScope: req.user.role === 'superintendent' ? 'multi-region' : 'single-region'
    });
  } catch (error) {
    console.error('Error fetching user region:', error);
    res.status(500).json({
      error: 'Failed to fetch user region',
      code: 'FETCH_USER_REGION_ERROR'
    });
  }
};

// Get students from schools in the regional admin's region
export const getMyRegionStudents = async (req, res) => {
  try {
    const userId = req.user.id;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 1000;
    const offset = (page - 1) * limit;
    const schoolId = req.query.schoolId ? parseInt(req.query.schoolId) : null;

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.status(404).json({
        error: 'No region assigned to this user',
        code: 'NO_REGION_ASSIGNED'
      });
    }

    if (schoolIds.length === 0) {
      return res.json({
        students: [],
        pagination: {
          currentPage: page,
          totalPages: 0,
          totalStudents: 0,
          limit
        }
      });
    }

    // Build WHERE clause
    let whereClause = 'u.role = \'student\' AND u.school_id IN (' + schoolIds.map(() => '?').join(',') + ')';
    let queryParams = [...schoolIds];

    // Filter by specific school if provided
    if (schoolId && schoolIds.includes(schoolId)) {
      whereClause = 'u.role = \'student\' AND u.school_id = ?';
      queryParams = [schoolId];
    }

    // Get total count
    const countResult = await executeQuery(`
      SELECT COUNT(*) as total
      FROM users u
      WHERE ${whereClause}
    `, queryParams);
    const total = countResult[0]?.total || 0;

    // Get paginated students
    const validatedLimit = Math.max(1, Math.min(1000, limit));
    const validatedOffset = Math.max(0, offset);
    const students = await executeQuery(`
      SELECT 
        u.id, 
        u.username, 
        u.first_name, 
        u.last_name,
        u.school_id,
        u.grade_id,
        s.name as school_name,
        g.display_name as grade_name,
        MIN(r.id) as region_id,
        MIN(r.name) as region_name
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN school_regions sr ON sr.school_id = s.id
      LEFT JOIN regions r ON r.id = sr.region_id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE ${whereClause}
      GROUP BY u.id, u.username, u.first_name, u.last_name, u.school_id, u.grade_id, s.name, g.display_name
      ORDER BY u.first_name, u.last_name, u.username
      LIMIT ${validatedLimit} OFFSET ${validatedOffset}
    `, queryParams);
    
    res.json({
      students,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalStudents: total,
        limit
      }
    });
  } catch (error) {
    console.error('Error fetching regional students:', error);
    res.status(500).json({
      error: 'Failed to fetch students',
      code: 'FETCH_REGIONAL_STUDENTS_ERROR'
    });
  }
};

// Get reports for a specific school in the regional admin's region
export const getMyRegionSchoolReports = async (req, res) => {
  try {
    const userId = req.user.id;
    const { schoolId } = req.query;
    const { gradeId, subjectId, period, year } = req.query;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID is required',
        code: 'SCHOOL_ID_REQUIRED'
      });
    }

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.status(404).json({
        error: 'No region assigned to this user',
        code: 'NO_REGION_ASSIGNED'
      });
    }
    const requestedSchoolId = parseInt(schoolId);
    if (!schoolIds.includes(requestedSchoolId)) {
      return res.status(403).json({
        error: 'School does not belong to your assigned region scope',
        code: 'SCHOOL_NOT_IN_REGION'
      });
    }

    // Build query similar to getSchoolReportsByGrade
    let query = `
      SELECT 
        a.id,
        u.id as student_id,
        u.first_name,
        u.last_name,
        u.username,
        sub.id as subject_id,
        sub.name as subject_name,
        g.id as grade_id,
        g.display_name as grade_name,
        a.rit_score,
        a.correct_answers,
        a.total_questions,
        a.assessment_period,
        a.year,
        a.date_taken,
        a.assessment_mode
      FROM schools s
      JOIN users u ON s.id = u.school_id AND u.role = 'student'
      JOIN assessments a ON u.id = a.student_id
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      WHERE s.id = ? AND a.rit_score IS NOT NULL
    `;

    const params = [schoolId];

    if (gradeId) {
      query += ' AND g.id = ?';
      params.push(gradeId);
    }

    if (subjectId) {
      query += ' AND sub.id = ?';
      params.push(subjectId);
    }

    if (period) {
      query += ' AND a.assessment_period = ?';
      params.push(period);
    }

    if (year) {
      query += ' AND a.year = ?';
      params.push(year);
    }

    query += ' ORDER BY a.date_taken DESC, g.grade_level, u.last_name, u.first_name';

    const assessments = await executeQuery(query, params);

    res.json({
      assessments: assessments.map(a => ({
        id: a.id,
        student: {
          id: a.student_id,
          firstName: a.first_name,
          lastName: a.last_name,
          username: a.username
        },
        subject: {
          id: a.subject_id,
          name: a.subject_name
        },
        grade: {
          id: a.grade_id,
          name: a.grade_name
        },
        ritScore: a.rit_score,
        correctAnswers: a.correct_answers,
        totalQuestions: a.total_questions,
        assessmentPeriod: a.assessment_period,
        year: a.year,
        dateTaken: a.date_taken,
        assessmentMode: a.assessment_mode
      }))
    });

  } catch (error) {
    console.error('Error fetching regional school reports:', error);
    res.status(500).json({
      error: 'Failed to fetch school reports',
      code: 'FETCH_REGIONAL_SCHOOL_REPORTS_ERROR'
    });
  }
};

// Get students list for a school in the regional admin's region
export const getMyRegionSchoolStudents = async (req, res) => {
  try {
    const userId = req.user.id;
    const { schoolId } = req.params; // Get from route parameter, not query
    const { gradeId } = req.query;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID is required',
        code: 'SCHOOL_ID_REQUIRED'
      });
    }

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.status(404).json({
        error: 'No region assigned to this user',
        code: 'NO_REGION_ASSIGNED'
      });
    }

    // Parse schoolId to integer
    const schoolIdInt = parseInt(schoolId, 10);
    if (isNaN(schoolIdInt)) {
      return res.status(400).json({
        error: 'Invalid school ID',
        code: 'INVALID_SCHOOL_ID'
      });
    }

    if (!schoolIds.includes(schoolIdInt)) {
      return res.status(403).json({
        error: 'School does not belong to your assigned region scope',
        code: 'SCHOOL_NOT_IN_REGION'
      });
    }

    // Build query to get students
    let query = `
      SELECT 
        u.id, 
        u.username, 
        u.first_name, 
        u.last_name,
        u.school_id,
        u.grade_id,
        s.name as school_name,
        g.display_name as grade_name,
        g.grade_level
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE u.role = 'student' AND u.school_id = ?
    `;
    const params = [schoolIdInt];

    if (gradeId) {
      const gradeIdInt = parseInt(gradeId, 10);
      if (!isNaN(gradeIdInt)) {
        query += ' AND u.grade_id = ?';
        params.push(gradeIdInt);
      }
    }

    query += ' ORDER BY u.first_name, u.last_name, u.username';

    const students = await executeQuery(query, params);

    res.json({ students });
  } catch (error) {
    console.error('Error fetching regional school students:', error);
    res.status(500).json({
      error: 'Failed to fetch students',
      code: 'FETCH_REGIONAL_SCHOOL_STUDENTS_ERROR'
    });
  }
};

// Get top performing students for a school in the regional admin's region
export const getMyRegionSchoolTopPerformers = async (req, res) => {
  try {
    const userId = req.user.id;
    const { schoolId } = req.params;
    const { gradeId, limit } = req.query;

    if (!schoolId) {
      return res.status(400).json({
        error: 'School ID is required',
        code: 'SCHOOL_ID_REQUIRED'
      });
    }

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.status(404).json({
        error: 'No region assigned to this user',
        code: 'NO_REGION_ASSIGNED'
      });
    }

    // Parse schoolId to integer
    const schoolIdInt = parseInt(schoolId, 10);
    if (isNaN(schoolIdInt)) {
      return res.status(400).json({
        error: 'Invalid school ID',
        code: 'INVALID_SCHOOL_ID'
      });
    }

    if (!schoolIds.includes(schoolIdInt)) {
      return res.status(403).json({
        error: 'School does not belong to your assigned region scope',
        code: 'SCHOOL_NOT_IN_REGION'
      });
    }

    // Validate and parse limit
    let limitInt = 5;
    if (typeof limit !== 'undefined') {
      const parsedLimit = parseInt(limit, 10);
      if (isNaN(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
        return res.status(400).json({
          error: 'Invalid limit parameter',
          code: 'INVALID_LIMIT'
        });
      }
      limitInt = parsedLimit;
    }

    // Build query to get top performers
    let query = `
      SELECT 
        u.id as student_id,
        u.username,
        u.first_name,
        u.last_name,
        s.name as school_name,
        g.display_name as grade_name,
        MAX(a.rit_score) as highest_score
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE a.rit_score IS NOT NULL
        AND u.role = 'student'
        AND u.school_id = ?
    `;

    const params = [schoolIdInt];

    if (gradeId) {
      const gradeIdInt = parseInt(gradeId, 10);
      if (!isNaN(gradeIdInt)) {
        query += ' AND u.grade_id = ?';
        params.push(gradeIdInt);
      }
    }

    query += `
      GROUP BY 
        u.id, 
        u.username, 
        u.first_name, 
        u.last_name, 
        s.name, 
        g.display_name
      ORDER BY highest_score DESC
      LIMIT ?
    `;

    params.push(limitInt);

    const studentsWithMaxScores = await executeQuery(query, params);

    const formatted = studentsWithMaxScores.map((student) => ({
      studentId: student.student_id,
      studentName: `${student.first_name || ''} ${student.last_name || ''}`.trim() || student.username,
      schoolName: student.school_name || 'Unknown School',
      gradeName: student.grade_name || 'Unknown Grade',
      highestScore: student.highest_score
    }));

    res.json(formatted);
  } catch (error) {
    console.error('Error fetching regional school top performers:', error);
    res.status(500).json({
      error: 'Failed to fetch top performers',
      code: 'FETCH_REGIONAL_SCHOOL_TOP_PERFORMERS_ERROR'
    });
  }
};

// Get all assessments for a specific student in the regional admin's region
export const getMyRegionStudentAssessments = async (req, res) => {
  try {
    const userId = req.user.id;
    const { studentId } = req.params;

    if (!studentId) {
      return res.status(400).json({
        error: 'Student ID is required',
        code: 'STUDENT_ID_REQUIRED'
      });
    }

    // Parse studentId to integer
    const studentIdInt = parseInt(studentId, 10);
    if (isNaN(studentIdInt)) {
      return res.status(400).json({
        error: 'Invalid student ID',
        code: 'INVALID_STUDENT_ID'
      });
    }

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.status(404).json({
        error: 'No region assigned to this user',
        code: 'NO_REGION_ASSIGNED'
      });
    }

    // Verify that the student belongs to a school in this region
    const studentCheck = await executeQuery(`
      SELECT u.id, u.school_id, u.first_name, u.last_name, u.username, u.grade_id,
             s.name as school_name, g.display_name as grade_name
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE u.id = ? AND u.role = 'student'
    `, [studentIdInt]);

    if (studentCheck.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const student = studentCheck[0];

    if (!schoolIds.includes(Number(student.school_id))) {
      return res.status(403).json({
        error: 'Student does not belong to a school in your assigned region scope',
        code: 'STUDENT_NOT_IN_REGION'
      });
    }

    // Get all assessments for this student
    // NOTE: some deployments don't have a separate growth_metric_score column,
    // so we only reference the existing rit_score column here.
    const assessments = await executeQuery(`
      SELECT 
        a.id,
        a.student_id,
        a.subject_id,
        a.assessment_period,
        a.rit_score,
        a.estimated_lexile,
        a.estimated_lexile_low,
        a.estimated_lexile_high,
        a.correct_answers,
        a.total_questions,
        a.date_taken,
        a.year,
        a.assessment_mode,
        sub.id as subject_id,
        sub.name as subject_name,
        g.id as grade_id,
        g.display_name as grade_name
      FROM assessments a
      JOIN subjects sub ON a.subject_id = sub.id
      LEFT JOIN grades g ON a.grade_id = g.id
      WHERE a.student_id = ? AND a.rit_score IS NOT NULL
      ORDER BY a.date_taken DESC, a.year DESC, a.assessment_period DESC
    `, [studentIdInt]);

    // Get DOK breakdown for each assessment
    const assessmentIds = assessments.map(a => a.id);
    let dokBreakdowns = {};
    if (assessmentIds.length > 0) {
      const placeholders = assessmentIds.map(() => '?').join(',');
      const dokData = await executeQuery(`
        SELECT 
          assessment_id,
          dok_level,
          COUNT(*) as total,
          SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct
        FROM assessment_responses ar
        JOIN questions q ON ar.question_id = q.id
        WHERE ar.assessment_id IN (${placeholders})
        AND q.dok_level IS NOT NULL
        GROUP BY assessment_id, dok_level
      `, assessmentIds);

      dokBreakdowns = dokData.reduce((acc, row) => {
        if (!acc[row.assessment_id]) {
          acc[row.assessment_id] = {};
        }
        acc[row.assessment_id][row.dok_level] = {
          total: row.total,
          correct: row.correct,
          percentage: row.total > 0 ? (row.correct / row.total) * 100 : 0
        };
        return acc;
      }, {});
    }

    res.json({
      student: {
        id: student.id,
        firstName: student.first_name,
        lastName: student.last_name,
        username: student.username,
        schoolId: student.school_id,
        schoolName: student.school_name,
        gradeId: student.grade_id,
        gradeName: student.grade_name
      },
      assessments: assessments.map(a => ({
        id: a.id,
        student_id: a.student_id,
        subject_id: a.subject_id,
        subject: {
          id: a.subject_id,
          name: a.subject_name
        },
        grade: a.grade_id ? {
          id: a.grade_id,
          name: a.grade_name
        } : null,
        assessment_period: a.assessment_period,
        rit_score: a.rit_score,
        // growth_metric_score is not stored separately in this schema; mirror rit_score for now
        growth_metric_score: a.rit_score,
        estimated_lexile: a.estimated_lexile,
        estimated_lexile_low: a.estimated_lexile_low,
        estimated_lexile_high: a.estimated_lexile_high,
        correct_answers: a.correct_answers,
        total_questions: a.total_questions,
        date_taken: a.date_taken,
        year: a.year,
        assessment_mode: a.assessment_mode,
        dok_breakdown: dokBreakdowns[a.id] || {}
      }))
    });
  } catch (error) {
    console.error('Error fetching regional student assessments:', error);
    res.status(500).json({
      error: 'Failed to fetch student assessments',
      code: 'FETCH_REGIONAL_STUDENT_ASSESSMENTS_ERROR',
      message: error.message
    });
  }
};

// Get detailed assessment result (including question-level responses) for a specific student
// in the regional admin's region.
export const getMyRegionStudentAssessmentResult = async (req, res) => {
  try {
    const userId = req.user.id; // regional admin
    const { studentId, assessmentId } = req.params;

    if (!studentId || !assessmentId) {
      return res.status(400).json({
        error: 'Student ID and assessment ID are required',
        code: 'STUDENT_AND_ASSESSMENT_ID_REQUIRED'
      });
    }

    const studentIdInt = parseInt(studentId, 10);
    const assessmentIdInt = parseInt(assessmentId, 10);
    if (isNaN(studentIdInt) || isNaN(assessmentIdInt)) {
      return res.status(400).json({
        error: 'Invalid student or assessment ID',
        code: 'INVALID_STUDENT_OR_ASSESSMENT_ID'
      });
    }

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.status(404).json({
        error: 'No region assigned to this user',
        code: 'NO_REGION_ASSIGNED'
      });
    }

    // Verify that the student belongs to a school in this region
    const studentCheck = await executeQuery(`
      SELECT u.id, u.school_id, u.first_name, u.last_name, u.username, u.grade_id,
             s.name as school_name, g.display_name as grade_name
      FROM users u
      LEFT JOIN schools s ON u.school_id = s.id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE u.id = ? AND u.role = 'student'
    `, [studentIdInt]);

    if (studentCheck.length === 0) {
      return res.status(404).json({
        error: 'Student not found',
        code: 'STUDENT_NOT_FOUND'
      });
    }

    const student = studentCheck[0];

    if (!schoolIds.includes(Number(student.school_id))) {
      return res.status(403).json({
        error: 'Student does not belong to a school in your assigned region scope',
        code: 'STUDENT_NOT_IN_REGION'
      });
    }

    // Fetch assessment summary
    const currentAssessment = await executeQuery(`
      SELECT 
        a.id,
        a.student_id,
        a.subject_id,
        a.assessment_period,
        a.rit_score,
        a.estimated_lexile,
        a.estimated_lexile_low,
        a.estimated_lexile_high,
        a.correct_answers,
        a.total_questions,
        a.date_taken,
        a.duration_minutes,
        a.year,
        a.assessment_mode,
        s.name as subject_name
      FROM assessments a
      JOIN subjects s ON a.subject_id = s.id
      WHERE a.id = ? AND a.student_id = ? AND a.rit_score IS NOT NULL
    `, [assessmentIdInt, studentIdInt]);

    if (currentAssessment.length === 0) {
      return res.status(404).json({
        error: 'Assessment not found',
        code: 'ASSESSMENT_NOT_FOUND'
      });
    }

    const assessment = currentAssessment[0];

    // Question-level responses (include AI grading + feedback similar to studentController)
    const responses = await executeQuery(`
      SELECT 
        ar.question_order,
        ar.is_correct,
        q.question_text,
        q.options,
        ar.selected_option_index,
        q.correct_option_index,
        ar.ai_grading_result,
        q.question_type,
        q.question_metadata,
        q.feedback_correct,
        q.feedback_incorrect
      FROM assessment_responses ar
      JOIN questions q ON ar.question_id = q.id
      WHERE ar.assessment_id = ?
      ORDER BY ar.question_order
    `, [assessmentIdInt]);

    const formattedResponses = responses.map((r) => {
      let options = [];
      if (typeof r.options === 'string') {
        try {
          options = JSON.parse(r.options) || [];
        } catch {
          options = [];
        }
      } else {
        options = r.options || [];
      }

      // Parse AI grading result if available
      let aiGradingResult = null;
      if (r.ai_grading_result) {
        try {
          aiGradingResult =
            typeof r.ai_grading_result === 'string'
              ? JSON.parse(r.ai_grading_result)
              : r.ai_grading_result;
        } catch {
          aiGradingResult = null;
        }
      }

      const selectedIndex = Number(r.selected_option_index);
      const correctIndex = Number(r.correct_option_index);

      return {
        questionOrder: r.question_order,
        isCorrect: !!r.is_correct,
        questionText: r.question_text,
        questionType: r.question_type,
        options,
        selectedIndex: isNaN(selectedIndex) ? null : selectedIndex,
        correctIndex: isNaN(correctIndex) ? null : correctIndex,
        selectedLabel:
          !isNaN(selectedIndex) && options[selectedIndex] !== undefined
            ? options[selectedIndex]
            : null,
        correctLabel:
          !isNaN(correctIndex) && options[correctIndex] !== undefined
            ? options[correctIndex]
            : null,
        aiGradingResult,
        feedbackCorrect: r.feedback_correct,
        feedbackIncorrect: r.feedback_incorrect
      };
    });

    res.json({
      student: {
        id: student.id,
        firstName: student.first_name,
        lastName: student.last_name,
        username: student.username,
        schoolName: student.school_name,
        gradeName: student.grade_name
      },
      assessment: {
        id: assessment.id,
        subjectId: assessment.subject_id,
        subjectName: assessment.subject_name,
        assessmentPeriod: assessment.assessment_period,
        ritScore: assessment.rit_score,
        estimatedLexile: assessment.estimated_lexile,
        estimatedLexileLow: assessment.estimated_lexile_low,
        estimatedLexileHigh: assessment.estimated_lexile_high,
        correctAnswers: assessment.correct_answers,
        totalQuestions: assessment.total_questions,
        dateTaken: assessment.date_taken,
        durationMinutes: assessment.duration_minutes,
        year: assessment.year,
        assessmentMode: assessment.assessment_mode
      },
      responses: formattedResponses
    });
  } catch (error) {
    console.error('Error fetching regional student assessment result:', error);
    res.status(500).json({
      error: 'Failed to fetch student assessment result',
      code: 'FETCH_REGIONAL_STUDENT_ASSESSMENT_RESULT_ERROR',
      message: error.message
    });
  }
};

// Helper function to get regional admin's school IDs
async function getAccessibleRegionsForUser(user) {
  if (!user?.id) return [];
  if (user.role === 'superintendent') {
    return await executeQuery(
      `
      SELECT r.id, r.name, r.code, r.description, r.created_at
      FROM user_regions ur
      JOIN regions r ON r.id = ur.region_id
      WHERE ur.user_id = ?
      ORDER BY r.name
      `,
      [user.id]
    );
  }

  return await executeQuery(
    `
    SELECT r.id, r.name, r.code, r.description, r.created_at
    FROM region_admins ra
    JOIN regions r ON r.id = ra.region_id
    WHERE ra.user_id = ?
    ORDER BY r.name
    `,
    [user.id]
  );
}

export async function getRegionalAdminSchoolIds(userId, role = 'regional') {
  if (role === 'superintendent') {
    await ensureSuperintendentInfra();
  }
  let regionRows = [];
  try {
    regionRows =
      role === 'superintendent'
        ? await executeQuery('SELECT region_id FROM user_regions WHERE user_id = ?', [userId])
        : await executeQuery('SELECT region_id FROM region_admins WHERE user_id = ?', [userId]);
  } catch (err) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return null;
    throw err;
  }

  if (!regionRows.length) return null;
  const regionIds = regionRows.map((r) => Number(r.region_id)).filter(Boolean);
  const placeholders = regionIds.map(() => '?').join(',');
  const schoolRegions = await executeQuery(
    `
    SELECT DISTINCT school_id
    FROM school_regions
    WHERE region_id IN (${placeholders})
    `,
    regionIds
  );
  let scopedSchoolIds = schoolRegions.map((sr) => Number(sr.school_id));

  // Superintendent can optionally be further restricted to selected schools.
  if (role === 'superintendent') {
    try {
      const explicitSchools = await executeQuery('SELECT school_id FROM user_schools WHERE user_id = ?', [userId]);
      const explicitSchoolIds = explicitSchools.map((r) => Number(r.school_id)).filter(Boolean);
      if (explicitSchoolIds.length > 0) {
        scopedSchoolIds = scopedSchoolIds.filter((sid) => explicitSchoolIds.includes(sid));
      }
    } catch (err) {
      // Keep backward compatibility when table is not yet migrated.
      if (err?.code !== 'ER_NO_SUCH_TABLE') {
        throw err;
      }
    }
  }

  return scopedSchoolIds;
}

// Get DOK report for regional admin's region
export const getMyRegionDokReport = async (req, res) => {
  try {
    const userId = req.user.id;
    const { gradeId, subjectId, schoolId } = req.query;

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.json({
        dokLevels: [],
        dokBySchool: [],
        message: 'No schools found in your region'
      });
    }

    // If schoolId is provided, filter to that specific school (if it belongs to the region)
    let targetSchoolIds = schoolIds;
    if (schoolId) {
      const requestedSchoolId = parseInt(schoolId);
      if (schoolIds.includes(requestedSchoolId)) {
        targetSchoolIds = [requestedSchoolId];
      } else {
        return res.status(403).json({
          error: 'School does not belong to your assigned region',
          code: 'SCHOOL_NOT_IN_REGION'
        });
      }
    }

    let schoolFilterSql = '';
    let schoolFilterParams = [];
    if (targetSchoolIds.length === 1) {
      schoolFilterSql = 'AND (u.school_id = ? OR u.school_id IS NULL)';
      schoolFilterParams = [targetSchoolIds[0]];
    } else if (targetSchoolIds.length > 1) {
      const placeholders = targetSchoolIds.map(() => '?').join(',');
      schoolFilterSql = `AND u.school_id IN (${placeholders})`;
      schoolFilterParams = [...targetSchoolIds];
    }

    const params = [...schoolFilterParams];
    if (gradeId) params.push(parseInt(gradeId));
    if (subjectId) params.push(parseInt(subjectId));
    const filteredParams = params.filter(p => p !== undefined && p !== null);

    // Aggregate: % correct per DOK level (1–4) for selected schools/grades
    const dokLevels = await executeQuery(`
      SELECT
        COALESCE(q.dok_level, 0) AS dok_level,
        COUNT(*) AS total,
        SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) AS correct
      FROM assessment_responses ar
      JOIN assessments a ON ar.assessment_id = a.id
      JOIN users u ON a.student_id = u.id
      JOIN questions q ON ar.question_id = q.id
      WHERE q.dok_level IS NOT NULL AND q.dok_level BETWEEN 1 AND 4
        ${schoolFilterSql}
        ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
        ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
      GROUP BY q.dok_level
      ORDER BY q.dok_level
    `, filteredParams);

    const dokLevelsFormatted = [1, 2, 3, 4].map(level => {
      const row = dokLevels.find(r => Number(r.dok_level) === level);
      const total = row ? Number(row.total) : 0;
      const correct = row ? Number(row.correct) : 0;
      const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
      return { dokLevel: level, total, correct, pct };
    });

    // When 2+ schools, also return per-school DOK for comparison
    let dokBySchool = [];
    if (targetSchoolIds.length >= 2) {
      const schoolRows = await executeQuery(
        'SELECT id, name FROM schools WHERE id IN (' + targetSchoolIds.map(() => '?').join(',') + ')',
        targetSchoolIds
      );
      const schoolNameMap = Object.fromEntries(schoolRows.map(r => [r.id, r.name || `School ${r.id}`]));
      for (const sid of targetSchoolIds) {
        const schoolParams = [sid];
        if (gradeId) schoolParams.push(parseInt(gradeId));
        if (subjectId) schoolParams.push(parseInt(subjectId));
        const perSchoolParams = schoolParams.filter(p => p !== undefined && p !== null);
        const rows = await executeQuery(`
          SELECT
            COALESCE(q.dok_level, 0) AS dok_level,
            COUNT(*) AS total,
            SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) AS correct
          FROM assessment_responses ar
          JOIN assessments a ON ar.assessment_id = a.id
          JOIN users u ON a.student_id = u.id
          JOIN questions q ON ar.question_id = q.id
          WHERE q.dok_level IS NOT NULL AND q.dok_level BETWEEN 1 AND 4
            AND (u.school_id = ? OR u.school_id IS NULL)
            ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
            ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
          GROUP BY q.dok_level
          ORDER BY q.dok_level
        `, perSchoolParams);
        const levels = [1, 2, 3, 4].map(level => {
          const row = rows.find(r => Number(r.dok_level) === level);
          const total = row ? Number(row.total) : 0;
          const correct = row ? Number(row.correct) : 0;
          const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
          return { dokLevel: level, total, correct, pct };
        });
        dokBySchool.push({
          schoolId: sid,
          schoolName: schoolNameMap[sid] || `School ${sid}`,
          dokLevels: levels
        });
      }
    }

    // Generate AI analysis if schoolId is provided (single school analysis)
    let aiAnalysis = null;
    if (schoolId && targetSchoolIds.length === 1) {
      try {
        const { generateSingleSchoolDOKAnalysis } = await import('../utils/geminiService.js');
        const schoolName = await executeQuery(
          'SELECT name FROM schools WHERE id = ?',
          [parseInt(schoolId)]
        );
        const schoolNameStr = schoolName.length > 0 ? schoolName[0].name : `School ${schoolId}`;
        
        const totalQuestions = dokLevelsFormatted.reduce((sum, d) => sum + d.total, 0);
        const totalCorrect = dokLevelsFormatted.reduce((sum, d) => sum + d.correct, 0);
        const overallPercentage = totalQuestions > 0 ? ((totalCorrect / totalQuestions) * 100).toFixed(1) : 0;
        
        aiAnalysis = await generateSingleSchoolDOKAnalysis({
          schoolName: schoolNameStr,
          dokLevels: dokLevelsFormatted,
          totalQuestions,
          totalCorrect,
          overallPercentage: parseFloat(overallPercentage)
        });
      } catch (error) {
        console.error('Error generating AI analysis:', error);
        // Continue without AI analysis
      }
    }

    res.set({
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    });
    res.json({
      dokLevels: dokLevelsFormatted,
      dokBySchool: dokBySchool.length ? dokBySchool : undefined,
      aiAnalysis: aiAnalysis
    });
  } catch (error) {
    console.error('Error fetching regional DOK report:', error);
    res.status(500).json({
      error: 'Failed to fetch DOK report',
      code: 'FETCH_REGIONAL_DOK_REPORT_ERROR',
      message: error.message
    });
  }
};

// Helper function for percentile calculation
function percentile(sortedArr, p) {
  if (!sortedArr || sortedArr.length === 0) return null;
  const index = p * (sortedArr.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sortedArr[lower];
  const weight = index - lower;
  return sortedArr[lower] * (1 - weight) + sortedArr[upper] * weight;
}

// Get Lexile Distribution report for regional admin's region
export const getMyRegionLexileDistribution = async (req, res) => {
  try {
    const userId = req.user.id;
    const { gradeId, subjectId } = req.query;

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.json({
        lexile: null,
        lexileBySchool: [],
        message: 'No schools found in your region'
      });
    }

    // Import lexile utility
    const { getLexileBenchmarkForGrade } = await import('../utils/lexileEstimation.js');

    let englishSubjectId = subjectId ? parseInt(subjectId) : null;
    if (!englishSubjectId) {
      const subj = await executeQuery(
        "SELECT id FROM subjects WHERE LOWER(name) IN ('english', 'reading') LIMIT 1"
      );
      englishSubjectId = subj[0]?.id ? parseInt(subj[0].id) : null;
    }
    if (!englishSubjectId) {
      return res.json({
        lexile: null,
        lexileBySchool: undefined,
        message: 'No English/Reading subject found. Lexile is only available for English.'
      });
    }

    let schoolFilterSql = '';
    let schoolFilterParams = [];
    if (schoolIds.length === 1) {
      schoolFilterSql = 'AND (u.school_id = ? OR u.school_id IS NULL)';
      schoolFilterParams = [schoolIds[0]];
    } else if (schoolIds.length > 1) {
      const placeholders = schoolIds.map(() => '?').join(',');
      schoolFilterSql = `AND u.school_id IN (${placeholders})`;
      schoolFilterParams = [...schoolIds];
    }

    const params = [englishSubjectId, ...schoolFilterParams];
    if (gradeId) params.push(parseInt(gradeId));
    const filteredParams = params.filter(p => p !== undefined && p !== null);

    const rows = await executeQuery(`
      SELECT a.student_id, a.estimated_lexile AS lexile, a.date_taken, u.school_id
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.subject_id = ? AND a.estimated_lexile IS NOT NULL AND a.rit_score IS NOT NULL
        ${schoolFilterSql}
        ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
      ORDER BY a.student_id, a.date_taken DESC, a.id DESC
    `, filteredParams);

    const latestByStudent = new Map();
    for (const r of rows) {
      const sid = r.student_id;
      if (!latestByStudent.has(sid)) {
        latestByStudent.set(sid, { lexile: Number(r.lexile), school_id: r.school_id });
      }
    }
    const allLexiles = [...latestByStudent.values()].map(v => v.lexile).filter(l => !isNaN(l));

    let gradeLevel = null;
    if (gradeId) {
      const g = await executeQuery(
        'SELECT grade_level, display_name FROM grades WHERE id = ?',
        [gradeId]
      );
      if (g[0]) {
        if (g[0].grade_level != null && g[0].grade_level >= 1 && g[0].grade_level <= 12) {
          gradeLevel = g[0].grade_level;
        } else {
          const m = (g[0].display_name || '').match(/(\d+)/);
          if (m) {
            const num = parseInt(m[1], 10);
            if (num >= 1 && num <= 12) gradeLevel = num;
          }
        }
      }
    }

    const benchmark = gradeLevel ? getLexileBenchmarkForGrade(gradeLevel) : null;
    const sorted = [...allLexiles].sort((a, b) => a - b);
    const n = sorted.length;
    const median = percentile(sorted, 0.5);
    const p25 = percentile(sorted, 0.25);
    const p75 = percentile(sorted, 0.75);
    let atBenchmarkPct = null;
    if (benchmark && n > 0) {
      const inRange = allLexiles.filter(l => l >= benchmark.min && l <= benchmark.max).length;
      atBenchmarkPct = Math.round((inRange / n) * 100);
    }

    const lexile = n > 0 ? {
      n,
      median: median != null ? Math.round(median) : null,
      p25: p25 != null ? Math.round(p25) : null,
      p75: p75 != null ? Math.round(p75) : null,
      min: sorted.length > 0 ? Math.round(sorted[0]) : null,
      max: sorted.length > 0 ? Math.round(sorted[sorted.length - 1]) : null,
      atBenchmarkPct,
      benchmarkMin: benchmark?.min ?? null,
      benchmarkMax: benchmark?.max ?? null,
      gradeLevel
    } : null;

    let lexileBySchool = [];
    if (schoolIds.length >= 1) {
      const schoolRows = await executeQuery(
        'SELECT id, name FROM schools WHERE id IN (' + schoolIds.map(() => '?').join(',') + ')',
        schoolIds
      );
      const schoolNameMap = Object.fromEntries(schoolRows.map(r => [r.id, r.name || `School ${r.id}`]));
      for (const sid of schoolIds) {
        const bySchool = [...latestByStudent.values()].filter(v => v.school_id === sid);
        const arr = bySchool.map(v => v.lexile).filter(l => !isNaN(l));
        const sSorted = [...arr].sort((a, b) => a - b);
        const sn = sSorted.length;
        const sMedian = percentile(sSorted, 0.5);
        const sP25 = percentile(sSorted, 0.25);
        const sP75 = percentile(sSorted, 0.75);
        let sAtBenchmark = null;
        if (benchmark && sn > 0) {
          const inRange = arr.filter(l => l >= benchmark.min && l <= benchmark.max).length;
          sAtBenchmark = Math.round((inRange / sn) * 100);
        }
        lexileBySchool.push({
          schoolId: sid,
          schoolName: schoolNameMap[sid] || `School ${sid}`,
          n: sn,
          median: sMedian != null ? Math.round(sMedian) : null,
          p25: sP25 != null ? Math.round(sP25) : null,
          p75: sP75 != null ? Math.round(sP75) : null,
          min: sn > 0 && sSorted.length > 0 ? Math.round(sSorted[0]) : null,
          max: sn > 0 && sSorted.length > 0 ? Math.round(sSorted[sSorted.length - 1]) : null,
          atBenchmarkPct: sAtBenchmark
        });
      }
    }

    // Lexile band distribution
    function getLexileBandsForGrade(level, benchMin, benchMax) {
      if (level != null && benchMin != null && benchMax != null) {
        const range = benchMax - benchMin;
        const step = Math.max(50, Math.round(range / 4));
        const bands = [];
        const low = Math.max(0, benchMin - step);
        const high = Math.min(10000, benchMax + step);
        if (low < benchMin) bands.push({ key: 'below', label: low === 0 ? `<${benchMin}L` : `${low}-${benchMin}L`, min: low, max: benchMin });
        for (let a = benchMin; a < benchMax; a += step) {
          const b = Math.min(a + step, benchMax);
          const key = `b_${a}`;
          bands.push({ key, label: `${a}-${b}L`, min: a, max: b });
        }
        if (benchMax < high) bands.push({ key: 'above', label: `>${benchMax}L`, min: benchMax, max: 10000 });
        if (bands.length < 3) return getLexileBandsForGrade(null, null, null);
        return bands;
      }
      return [
        { key: 'under600', label: '<600L', min: 0, max: 600 },
        { key: 'band600_700', label: '600-700L', min: 600, max: 700 },
        { key: 'band700_800', label: '700-800L', min: 700, max: 800 },
        { key: 'band800_900', label: '800-900L', min: 800, max: 900 },
        { key: 'band900_1000', label: '900-1000L', min: 900, max: 1000 },
        { key: 'band1000_1100', label: '1000-1100L', min: 1000, max: 1100 },
        { key: 'over1100', label: '>1100L', min: 1100, max: 10000 }
      ];
    }
    const benchMin = benchmark?.min ?? null;
    const benchMax = benchmark?.max ?? null;
    const LEXILE_BANDS = getLexileBandsForGrade(gradeLevel, benchMin, benchMax);
    function bucketLexile(l) {
      for (let i = 0; i < LEXILE_BANDS.length; i++) {
        const b = LEXILE_BANDS[i];
        if (l >= b.min && l < b.max) return b.key;
        if (b.max >= 10000 && l >= b.min) return b.key;
      }
      return LEXILE_BANDS[0]?.key ?? 'under600';
    }
    const districtCounts = {};
    LEXILE_BANDS.forEach(b => { districtCounts[b.key] = 0; });
    for (const l of allLexiles) {
      const k = bucketLexile(l);
      if (districtCounts[k] !== undefined) districtCounts[k]++;
    }
    const districtTotal = allLexiles.length || 1;
    const districtPcts = LEXILE_BANDS.map((b, i) => ({
      band: b.label,
      bandOrder: i,
      district: districtTotal > 0 ? Math.round((districtCounts[b.key] / districtTotal) * 100) : 0
    }));
    if (lexileBySchool.length > 0) {
      for (const s of lexileBySchool) {
        const schoolArr = [...latestByStudent.values()].filter(v => v.school_id === s.schoolId).map(v => v.lexile).filter(l => !isNaN(l));
        const schoolCounts = {};
        LEXILE_BANDS.forEach(b => { schoolCounts[b.key] = 0; });
        for (const l of schoolArr) schoolCounts[bucketLexile(l)]++;
        const schoolTotal = schoolArr.length;
        for (let i = 0; i < LEXILE_BANDS.length; i++) {
          const b = LEXILE_BANDS[i];
          districtPcts[i][s.schoolName] = schoolTotal > 0 ? Math.round((schoolCounts[b.key] / schoolTotal) * 100) : 0;
        }
      }
    }
    const lexileBandDistribution = districtPcts;

    res.set({
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    });
    res.json({
      lexile,
      lexileBySchool: lexileBySchool.length ? lexileBySchool : undefined,
      lexileBandDistribution: lexileBandDistribution ?? undefined,
      gradeLevel,
      benchmarkMin: benchmark?.min ?? null,
      benchmarkMax: benchmark?.max ?? null
    });
  } catch (error) {
    console.error('Error fetching regional Lexile distribution:', error);
    res.status(500).json({
      error: 'Failed to fetch Lexile distribution',
      code: 'FETCH_REGIONAL_LEXILE_DISTRIBUTION_ERROR',
      message: error.message
    });
  }
};

// Get Lexile Aggregate report for regional admin's region
export const getMyRegionLexileAggregate = async (req, res) => {
  try {
    const userId = req.user.id;
    const { subjectId } = req.query;

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.json({
        aggregate: [],
        message: 'No schools found in your region'
      });
    }

    const { getLexileAggregateReport } = await import('../controllers/adminController.js');
    
    const mockReq = {
      query: {
        schoolIds: schoolIds,
        subjectId: subjectId
      }
    };
    const mockRes = {
      json: (data) => res.json(data),
      status: (code) => ({
        json: (data) => res.status(code).json(data)
      })
    };

    await getLexileAggregateReport(mockReq, mockRes);
  } catch (error) {
    console.error('Error fetching regional Lexile aggregate:', error);
    res.status(500).json({
      error: 'Failed to fetch Lexile aggregate',
      code: 'FETCH_REGIONAL_LEXILE_AGGREGATE_ERROR',
      message: error.message
    });
  }
};

// Get Lexile Growth Over Time report for regional admin's region
export const getMyRegionLexileGrowth = async (req, res) => {
  try {
    const userId = req.user.id;
    const { gradeId, subjectId } = req.query;

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.json({
        growth: [],
        message: 'No schools found in your region'
      });
    }

    const { getLexileGrowthOverTimeReport } = await import('../controllers/adminController.js');
    
    const mockReq = {
      query: {
        schoolIds: schoolIds,
        gradeId: gradeId,
        subjectId: subjectId
      }
    };
    const mockRes = {
      json: (data) => res.json(data),
      status: (code) => ({
        json: (data) => res.status(code).json(data)
      })
    };

    await getLexileGrowthOverTimeReport(mockReq, mockRes);
  } catch (error) {
    console.error('Error fetching regional Lexile growth:', error);
    res.status(500).json({
      error: 'Failed to fetch Lexile growth',
      code: 'FETCH_REGIONAL_LEXILE_GROWTH_ERROR',
      message: error.message
    });
  }
};

// Get Competency Mastery report for regional admin's region
export const getMyRegionCompetencyMastery = async (req, res) => {
  try {
    const userId = req.user.id;
    const { gradeId, subjectId, year, parentId } = req.query;

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.json({
        competencyMastery: [],
        message: 'No schools found in your region'
      });
    }

    // Build school filter
    let schoolFilterSql = '';
    let schoolFilterParams = [];
    if (schoolIds.length === 1) {
      schoolFilterSql = 'AND (u.school_id = ? OR u.school_id IS NULL)';
      schoolFilterParams = [schoolIds[0]];
    } else if (schoolIds.length > 1) {
      const placeholders = schoolIds.map(() => '?').join(',');
      schoolFilterSql = `AND u.school_id IN (${placeholders})`;
      schoolFilterParams = [...schoolIds];
    }

    let params = [...schoolFilterParams];
    if (gradeId) params.push(parseInt(gradeId));
    if (subjectId) params.push(parseInt(subjectId));
    if (year) { params.push(year); params.push(year); }

    const filteredParams = params.filter(p => p !== undefined && p !== null);

    // Get competency mastery data
    const competencyMastery = await executeQuery(`
      SELECT 
        c.id as competency_id,
        c.code as competency_code,
        c.name as competency_name,
        AVG(latest_scores.final_score) as average_score,
        COUNT(DISTINCT latest_scores.student_id) as student_count,
        SUM(CASE WHEN latest_scores.final_score >= 70 THEN 1 ELSE 0 END) as proficient_count,
        SUM(CASE WHEN latest_scores.final_score >= 50 AND latest_scores.final_score < 70 THEN 1 ELSE 0 END) as developing_count,
        SUM(CASE WHEN latest_scores.final_score < 50 THEN 1 ELSE 0 END) as struggling_count
      FROM (
        SELECT 
          scs1.competency_id,
          scs1.student_id,
          scs1.final_score
        FROM student_competency_scores scs1
        LEFT JOIN users u ON scs1.student_id = u.id
        LEFT JOIN assessments a ON scs1.assessment_id = a.id
        WHERE scs1.final_score IS NOT NULL
          ${schoolFilterSql}
          ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
          ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
          ${year ? 'AND (a.year = ? OR YEAR(a.created_at) = ?)' : ''}
          AND scs1.id = (
            SELECT scs2.id
            FROM student_competency_scores scs2
            WHERE scs2.competency_id = scs1.competency_id
              AND scs2.student_id = scs1.student_id
            ORDER BY scs2.created_at DESC
            LIMIT 1
          )
      ) latest_scores
      JOIN competencies c ON latest_scores.competency_id = c.id
      GROUP BY c.id, c.code, c.name
      ORDER BY AVG(latest_scores.final_score) DESC
    `, filteredParams);

    const formatted = competencyMastery.map((row) => {
      const total = Number(row.student_count) || 0;
      const avg = Number(row.average_score) || 0;
      const proficient = Number(row.proficient_count) || 0;
      const developing = Number(row.developing_count) || 0;
      const struggling = Number(row.struggling_count) || 0;
      
      return {
        competencyId: row.competency_id,
        competencyCode: row.competency_code,
        competencyName: row.competency_name,
        averageScore: Math.round(avg * 10) / 10,
        studentCount: total,
        masteryPct: total > 0 ? Math.round((proficient / total) * 100) : 0,
        developingPct: total > 0 ? Math.round((developing / total) * 100) : 0,
        beginningPct: total > 0 ? Math.round((struggling / total) * 100) : 0
      };
    });

    res.json({
      competencyMastery: formatted
    });
  } catch (error) {
    console.error('Error fetching regional Competency mastery:', error);
    res.status(500).json({
      error: 'Failed to fetch Competency mastery',
      code: 'FETCH_REGIONAL_COMPETENCY_MASTERY_ERROR',
      message: error.message
    });
  }
};

// Get Competency Growth Tracking report for regional admin's region
export const getMyRegionCompetencyGrowth = async (req, res) => {
  try {
    const userId = req.user.id;
    const { gradeId, subjectId, competencyId } = req.query;

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.json({
        growth: [],
        message: 'No schools found in your region'
      });
    }

    const { getCompetencyGrowthTracking } = await import('../controllers/adminController.js');
    
    const mockReq = {
      query: {
        schoolIds: schoolIds,
        gradeId: gradeId,
        subjectId: subjectId,
        competencyId: competencyId
      }
    };
    const mockRes = {
      json: (data) => res.json(data),
      status: (code) => ({
        json: (data) => res.status(code).json(data)
      })
    };

    await getCompetencyGrowthTracking(mockReq, mockRes);
  } catch (error) {
    console.error('Error fetching regional Competency growth:', error);
    res.status(500).json({
      error: 'Failed to fetch Competency growth',
      code: 'FETCH_REGIONAL_COMPETENCY_GROWTH_ERROR',
      message: error.message
    });
  }
};

// Get Growth Data report for regional admin's region
export const getMyRegionGrowthData = async (req, res) => {
  try {
    const userId = req.user.id;
    const { gradeId, subjectId } = req.query;

    const allowedSchoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!allowedSchoolIds || allowedSchoolIds.length === 0) {
      return res.json({
        series: [],
        yoyGrowthBySchool: [],
        perRegionSeries: [],
        message: 'No schools found in your region'
      });
    }

    let effectiveSchoolIds = allowedSchoolIds;
    const rawSchoolIds = req.query.schoolIds;
    if (rawSchoolIds != null && String(rawSchoolIds).trim() !== '') {
      const requested = String(rawSchoolIds)
        .split(',')
        .map((x) => parseInt(x.trim(), 10))
        .filter((n) => Number.isFinite(n));
      const allowedSet = new Set(allowedSchoolIds);
      effectiveSchoolIds = requested.filter((id) => allowedSet.has(id));
      if (requested.length > 0 && effectiveSchoolIds.length === 0) {
        return res.json({
          series: [],
          yoyGrowthBySchool: [],
          perRegionSeries: []
        });
      }
      if (requested.length === 0) {
        effectiveSchoolIds = allowedSchoolIds;
      }
    }

    // Build school filter from effectiveSchoolIds
    let schoolFilterSql = '';
    let schoolFilterParams = [];
    if (effectiveSchoolIds.length === 1) {
      schoolFilterSql = 'AND (u.school_id = ? OR u.school_id IS NULL)';
      schoolFilterParams = [effectiveSchoolIds[0]];
    } else if (effectiveSchoolIds.length > 1) {
      const placeholders = effectiveSchoolIds.map(() => '?').join(',');
      schoolFilterSql = `AND u.school_id IN (${placeholders})`;
      schoolFilterParams = [...effectiveSchoolIds];
    }

    let params = [...schoolFilterParams];
    if (gradeId) params.push(parseInt(gradeId));
    if (subjectId) params.push(parseInt(subjectId));
    const filteredParams = params.filter(p => p !== undefined && p !== null);

    // Get growth series data
    const seriesData = await executeQuery(`
      SELECT 
        a.assessment_period,
        a.year,
        AVG(a.rit_score) as averageRITScore,
        COUNT(DISTINCT a.student_id) as studentCount
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      WHERE a.rit_score IS NOT NULL
        ${schoolFilterSql}
        ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
        ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
      GROUP BY a.assessment_period, a.year
      ORDER BY a.year DESC, 
        CASE a.assessment_period 
          WHEN 'BOY' THEN 1 
          WHEN 'EOY' THEN 2 
          ELSE 3 
        END
    `, filteredParams);

    const series = seriesData.map((row) => ({
      assessmentPeriod: row.assessment_period,
      year: row.year,
      label: `${row.assessment_period} ${row.year}`,
      averageRITScore: Math.round(Number(row.averageRITScore) || 0),
      studentCount: Number(row.student_count) || 0
    }));

    // Real per-region trend series (for superintendent regional comparison charts)
    const perRegionSeriesRaw = await executeQuery(`
      SELECT
        sr.region_id,
        r.name AS region_name,
        a.assessment_period,
        a.year,
        AVG((a.rit_score / 300) * 100) AS averageScorePct
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      JOIN school_regions sr ON sr.school_id = u.school_id
      JOIN regions r ON r.id = sr.region_id
      WHERE a.rit_score IS NOT NULL
        ${schoolFilterSql}
        ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
        ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
      GROUP BY sr.region_id, r.name, a.assessment_period, a.year
      ORDER BY a.year DESC,
        CASE a.assessment_period
          WHEN 'BOY' THEN 1
          WHEN 'EOY' THEN 2
          ELSE 3
        END
    `, filteredParams);

    const perRegionSeries = perRegionSeriesRaw.map((row) => ({
      regionId: Number(row.region_id),
      regionName: row.region_name || `Region ${row.region_id}`,
      assessmentPeriod: row.assessment_period,
      year: Number(row.year),
      label: `${row.assessment_period} ${row.year}`,
      averageScorePct: Number(row.averageScorePct || 0)
    }));

    // Calculate year-over-year growth by school
    const yoyGrowthBySchool = [];
    if (effectiveSchoolIds.length > 0) {
      const schoolRows = await executeQuery(
        'SELECT id, name FROM schools WHERE id IN (' + effectiveSchoolIds.map(() => '?').join(',') + ')',
        effectiveSchoolIds
      );
      const schoolNameMap = Object.fromEntries(schoolRows.map(r => [r.id, r.name || `School ${r.id}`]));

      for (const sid of effectiveSchoolIds) {
        const schoolParams = [sid];
        if (gradeId) schoolParams.push(parseInt(gradeId));
        if (subjectId) schoolParams.push(parseInt(subjectId));
        const perSchoolParams = schoolParams.filter(p => p !== undefined && p !== null);

        const schoolAverages = await executeQuery(`
          SELECT 
            a.assessment_period,
            a.year,
            AVG(a.rit_score) as averageRITScore
          FROM assessments a
          JOIN users u ON a.student_id = u.id
          WHERE a.rit_score IS NOT NULL
            AND (u.school_id = ? OR u.school_id IS NULL)
            ${gradeId ? 'AND (u.grade_id = ? OR u.grade_id IS NULL)' : ''}
            ${subjectId ? 'AND (a.subject_id = ? OR a.subject_id IS NULL)' : ''}
          GROUP BY a.assessment_period, a.year
          ORDER BY a.year DESC
        `, perSchoolParams);

        // Find latest year
        const latestYear = schoolAverages.length > 0 ? Math.max(...schoolAverages.map((r) => Number(r.year))) : null;
        if (latestYear) {
          const boy = schoolAverages.find((r) => Number(r.year) === latestYear && r.assessment_period === 'BOY');
          const eoy = schoolAverages.find((r) => Number(r.year) === latestYear && r.assessment_period === 'EOY');
          
          if (boy && eoy) {
            const boyAvg = Math.round(Number(boy.averageRITScore));
            const eoyAvg = Math.round(Number(eoy.averageRITScore));
            yoyGrowthBySchool.push({
              schoolId: sid,
              schoolName: schoolNameMap[sid] || `School ${sid}`,
              boyAvg,
              eoyAvg,
              growth: eoyAvg - boyAvg
            });
          }
        }
      }
    }

    res.json({
      series,
      yoyGrowthBySchool,
      perRegionSeries
    });
  } catch (error) {
    console.error('Error fetching regional Growth data:', error);
    res.status(500).json({
      error: 'Failed to fetch Growth data',
      code: 'FETCH_REGIONAL_GROWTH_DATA_ERROR',
      message: error.message
    });
  }
};

// Get Subject Performance Dashboard for regional admin's region
export const getMyRegionSubjectPerformance = async (req, res) => {
  try {
    const userId = req.user.id;
    const { gradeId, year } = req.query;

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.json({
        subjectPerformance: [],
        districtPerformance: [],
        schoolBreakdown: [],
        message: 'No schools found in your region'
      });
    }

    const { getSubjectPerformanceDashboard } = await import('../controllers/adminController.js');
    
    const mockReq = {
      query: {
        schoolIds: schoolIds.join(','),
        gradeId: gradeId,
        year: year
      }
    };
    const mockRes = {
      json: (data) => res.json(data),
      status: (code) => ({
        json: (data) => res.status(code).json(data)
      })
    };

    await getSubjectPerformanceDashboard(mockReq, mockRes);
  } catch (error) {
    console.error('Error fetching regional Subject Performance:', error);
    res.status(500).json({
      error: 'Failed to fetch Subject Performance',
      code: 'FETCH_REGIONAL_SUBJECT_PERFORMANCE_ERROR',
      message: error.message
    });
  }
};

// Subject performance by school type for regional admin's region
export const getMyRegionSubjectPerformanceByType = async (req, res) => {
  try {
    const userId = req.user.id;
    const { gradeId, year } = req.query;

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.json({
        subjects: [],
        series: {},
        message: 'No schools found in your region',
      });
    }

    const placeholders = schoolIds.map(() => '?').join(',');
    const params = [...schoolIds];
    let where = `WHERE u.role = 'student' AND u.school_id IN (${placeholders}) AND a.rit_score IS NOT NULL`;
    if (gradeId) {
      where += ' AND (u.grade_id = ? OR u.grade_id IS NULL)';
      params.push(parseInt(gradeId));
    }
    if (year) {
      where += ' AND (a.year = ? OR YEAR(a.created_at) = ?)';
      params.push(year, year);
    }

    const rows = await executeQuery(
      `
      SELECT
        sub.name as subject_name,
        st.name as school_type,
        AVG(a.rit_score) as avg_rit_score
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      JOIN schools s ON u.school_id = s.id
      LEFT JOIN school_types st ON s.school_type_id = st.id
      JOIN subjects sub ON a.subject_id = sub.id
      ${where}
      GROUP BY sub.name, st.name
      ORDER BY sub.name ASC
      `,
      params
    );

    const subjectsSet = new Set();
    const typesSet = new Set();
    const perSubject = new Map(); // subject -> { [school_type]: pct }
    rows.forEach((r) => {
      const subject = r.subject_name || '—';
      subjectsSet.add(subject);
      const rawType = (r.school_type == null ? 'Unknown' : String(r.school_type)).trim() || 'Unknown';
      typesSet.add(rawType);
      let pct = null;
      const avgRit = r.avg_rit_score != null ? Number(r.avg_rit_score) : null;
      if (avgRit != null && Number.isFinite(avgRit) && avgRit > 0) pct = (avgRit / 300) * 100;
      if (!perSubject.has(subject)) perSubject.set(subject, {});
      perSubject.get(subject)[rawType] = pct;
    });

    // Use the application's configured subjects list (not only subjects present in assessments)
    // Only return the 3 subjects requested for the radar: English, Maths, Science.
    const subjectsFromDbRows = await executeQuery(`SELECT name FROM subjects ORDER BY name ASC`);
    const dbSubjects = Array.isArray(subjectsFromDbRows)
      ? subjectsFromDbRows
          .map((r) => (r?.name == null ? '' : String(r.name)).trim())
          .filter(Boolean)
      : [];
    const sourceSubjects = dbSubjects.length ? dbSubjects : Array.from(subjectsSet);

    const findSubject = (candidates) => {
      const lowered = sourceSubjects.map((s) => String(s));
      const byLower = new Map(lowered.map((s) => [s.toLowerCase(), s]));
      for (const c of candidates) {
        const hit = byLower.get(String(c).toLowerCase());
        if (hit) return hit;
      }
      return null;
    };

    const englishKey = findSubject(['English']);
    const scienceKey = findSubject(['Science']);
    const mathsKey = findSubject(['Maths', 'Mathematics']);

    // Display labels (what the frontend should show)
    const subjects = ['Maths', 'Science', 'English'];
    // Map display label -> key used inside perSubject (may be null if missing)
    const keyByDisplay = {
      Maths: mathsKey,
      Science: scienceKey,
      English: englishKey,
    };

    const types = Array.from(typesSet).sort((a, b) => a.localeCompare(b));
    const series = {};
    types.forEach((t) => {
      series[t] = subjects.map((display) => {
        const key = keyByDisplay[display];
        if (!key) return null;
        return perSubject.get(key)?.[t] ?? null;
      });
    });

    res.json({ subjects, series });
  } catch (error) {
    console.error('Error fetching subject performance by type:', error);
    res.status(500).json({
      error: 'Failed to fetch subject performance by type',
      code: 'FETCH_REGIONAL_SUBJECT_PERF_BY_TYPE_ERROR',
      message: error.message,
    });
  }
};

// Schools in the regional admin's region (fast list for UI tables)
export const getMyRegionSchools = async (req, res) => {
  try {
    const userId = req.user.id;
    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.json({ schools: [] });
    }
    const placeholders = schoolIds.map(() => '?').join(',');
    const rows = await executeQuery(
      `
      SELECT DISTINCT
        s.id,
        s.name,
        s.address,
        s.contact_email,
        s.contact_phone,
        st.name AS school_type,
        s.school_type_id,
        r.id AS region_id,
        r.name AS region_name
      FROM schools s
      LEFT JOIN school_types st ON st.id = s.school_type_id
      LEFT JOIN school_regions sr ON sr.school_id = s.id
      LEFT JOIN regions r ON r.id = sr.region_id
      WHERE s.id IN (${placeholders})
      ORDER BY s.name ASC
      `,
      schoolIds
    );

    res.json({ schools: rows || [] });
  } catch (error) {
    console.error('Error fetching regional schools:', error);
    res.status(500).json({
      error: 'Failed to fetch regional schools',
      code: 'FETCH_REGIONAL_SCHOOLS_ERROR',
      message: error.message,
    });
  }
};

// Region-wise school type distribution (real DB aggregation)
export const getMyRegionSchoolTypeDistribution = async (req, res) => {
  try {
    const userId = req.user.id;
    const { schoolIds: requestedSchoolIds } = req.query;
    const allowedSchoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!allowedSchoolIds || allowedSchoolIds.length === 0) {
      return res.json({ distribution: [] });
    }

    let selectedSchoolIds = allowedSchoolIds;
    if (requestedSchoolIds) {
      const requested = String(requestedSchoolIds)
        .split(',')
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n));
      selectedSchoolIds = requested.filter((id) => allowedSchoolIds.includes(id));
      if (!selectedSchoolIds.length) return res.json({ distribution: [] });
    }

    const placeholders = selectedSchoolIds.map(() => '?').join(',');
    const rows = await executeQuery(
      `
      SELECT
        r.id AS region_id,
        r.name AS region_name,
        COALESCE(st.name, 'Unknown') AS school_type,
        COUNT(DISTINCT s.id) AS school_count
      FROM schools s
      JOIN school_regions sr ON sr.school_id = s.id
      JOIN regions r ON r.id = sr.region_id
      LEFT JOIN school_types st ON st.id = s.school_type_id
      WHERE s.id IN (${placeholders})
      GROUP BY r.id, r.name, COALESCE(st.name, 'Unknown')
      ORDER BY r.name ASC, school_type ASC
      `,
      selectedSchoolIds
    );

    res.json({ distribution: rows || [] });
  } catch (error) {
    console.error('Error fetching regional school type distribution:', error);
    res.status(500).json({
      error: 'Failed to fetch school type distribution',
      code: 'FETCH_REGIONAL_SCHOOL_TYPE_DISTRIBUTION_ERROR',
      message: error.message
    });
  }
};

// Assignments visible to regional admin (filtered to schools in their region)
export const getMyRegionAssignments = async (req, res) => {
  try {
    const userId = req.user.id;

    const schoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!schoolIds || schoolIds.length === 0) {
      return res.json([]);
    }

    const placeholders = schoolIds.map(() => '?').join(',');
    const rows = await executeQuery(
      `
      SELECT
        a.id,
        a.name,
        a.description,
        a.subject_id as subjectId,
        sub.name as subjectName,
        a.assignment_mode as mode,
        a.is_active as isActive,
        a.is_published as isPublished,
        a.start_date as startDate,
        a.end_date as endDate,
        a.created_at as createdAt,
        a.updated_at as updatedAt,
        GROUP_CONCAT(DISTINCT u.school_id) as schoolIdsCsv,
        GROUP_CONCAT(DISTINCT sr.region_id) as regionIdsCsv,
        COUNT(DISTINCT ast.id) as assignedCount,
        SUM(CASE WHEN ast.is_completed = 1 THEN 1 ELSE 0 END) as completedCount
      FROM assignments a
      JOIN assignment_students ast ON ast.assignment_id = a.id
      JOIN users u ON ast.student_id = u.id
      LEFT JOIN subjects sub ON sub.id = a.subject_id
      LEFT JOIN school_regions sr ON sr.school_id = u.school_id
      WHERE u.school_id IN (${placeholders})
      GROUP BY a.id
      ORDER BY a.created_at DESC
      `,
      schoolIds
    );

    const mapped = (Array.isArray(rows) ? rows : []).map((r) => {
      const csv = r?.schoolIdsCsv == null ? '' : String(r.schoolIdsCsv);
      const schoolIdsArr = csv
        ? csv
            .split(',')
            .map((v) => Number(v))
            .filter((n) => Number.isFinite(n))
        : [];
      const regionCsv = r?.regionIdsCsv == null ? '' : String(r.regionIdsCsv);
      const regionIdsArr = regionCsv
        ? regionCsv
            .split(',')
            .map((v) => Number(v))
            .filter((n) => Number.isFinite(n))
        : [];
      const assignedCount = Number(r?.assignedCount || 0);
      const completedCount = Number(r?.completedCount || 0);
      const completionRate = assignedCount > 0 ? (completedCount / assignedCount) * 100 : 0;
      const status = assignedCount > 0 && completedCount >= assignedCount ? 'completed' : 'pending';
      return {
        ...r,
        schoolIds: schoolIdsArr,
        regionIds: regionIdsArr,
        assignedCount,
        completedCount,
        completionRate: Number(completionRate.toFixed(1)),
        status
      };
    });

    res.json(mapped);
  } catch (error) {
    console.error('Error fetching regional assignments:', error);
    res.status(500).json({
      error: 'Failed to fetch regional assignments',
      code: 'FETCH_REGIONAL_ASSIGNMENTS_ERROR',
      message: error.message,
    });
  }
};

// Get School Comparison data for regional admin's region
export const getMyRegionSchoolComparison = async (req, res) => {
  try {
    const userId = req.user.id;
    const { schoolIds: requestedSchoolIds, gradeId, subjectId, year } = req.query;

    // Get all schools in the region
    const allSchoolIds = await getRegionalAdminSchoolIds(userId, req.user.role);
    if (!allSchoolIds || allSchoolIds.length === 0) {
      return res.json({
        schools: [],
        message: 'No schools found in your region'
      });
    }

    // Filter to only requested schools that are in the region
    let selectedSchoolIds = allSchoolIds;
    if (requestedSchoolIds) {
      const requested = Array.isArray(requestedSchoolIds) 
        ? requestedSchoolIds.map(id => parseInt(id)).filter(id => !isNaN(id))
        : [parseInt(requestedSchoolIds)].filter(id => !isNaN(id));
      selectedSchoolIds = requested.filter(id => allSchoolIds.includes(id));
    }

    if (selectedSchoolIds.length === 0) {
      return res.json({
        schools: [],
        message: 'No valid schools selected for comparison'
      });
    }

    // Build filters
    let params = [];
    let whereClause = 'WHERE a.rit_score IS NOT NULL';
    
    if (selectedSchoolIds.length > 0) {
      const placeholders = selectedSchoolIds.map(() => '?').join(',');
      whereClause += ` AND u.school_id IN (${placeholders})`;
      params.push(...selectedSchoolIds);
    }
    
    if (gradeId) {
      whereClause += ' AND u.grade_id = ?';
      params.push(parseInt(gradeId));
    }
    
    if (subjectId) {
      whereClause += ' AND a.subject_id = ?';
      params.push(parseInt(subjectId));
    }
    
    if (year) {
      whereClause += ' AND (a.year = ? OR YEAR(a.created_at) = ?)';
      params.push(year, year);
    }

    // Get school names
    const schoolRows = await executeQuery(
      'SELECT id, name FROM schools WHERE id IN (' + selectedSchoolIds.map(() => '?').join(',') + ')',
      selectedSchoolIds
    );
    const schoolNameMap = Object.fromEntries(schoolRows.map(r => [r.id, r.name || `School ${r.id}`]));

    // Get overall scores by school (average RIT score)
    const overallScores = await executeQuery(`
      SELECT 
        u.school_id,
        AVG(a.rit_score) as average_rit_score,
        COUNT(DISTINCT a.student_id) as student_count,
        COUNT(DISTINCT a.id) as assessment_count,
        MIN(a.rit_score) as min_score,
        MAX(a.rit_score) as max_score
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      ${whereClause}
      GROUP BY u.school_id
    `, params);

    // Get enrolled student counts per school (true totals, not only assessed students)
    const enrolledRows = await executeQuery(
      `
      SELECT
        u.school_id,
        COUNT(*) as total_students
      FROM users u
      WHERE u.role = 'student'
        AND u.school_id IN (${selectedSchoolIds.map(() => '?').join(',')})
      GROUP BY u.school_id
      `,
      selectedSchoolIds
    );
    const enrolledMap = Object.fromEntries(enrolledRows.map((r) => [Number(r.school_id), Number(r.total_students) || 0]));

    // Get growth metrics by school (BOY to EOY)
    const growthMetrics = await executeQuery(`
      SELECT 
        u.school_id,
        a.assessment_period,
        a.year,
        AVG(a.rit_score) as average_rit_score,
        COUNT(DISTINCT a.student_id) as student_count
      FROM assessments a
      JOIN users u ON a.student_id = u.id
      ${whereClause}
        AND a.assessment_period IN ('BOY', 'EOY')
      GROUP BY u.school_id, a.assessment_period, a.year
      ORDER BY u.school_id, a.year, a.assessment_period
    `, params);

    // Get DOK levels by school
    const dokLevels = await executeQuery(`
      SELECT 
        u.school_id,
        COALESCE(q.dok_level, 0) AS dok_level,
        COUNT(*) AS total,
        SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END) AS correct
      FROM assessment_responses ar
      JOIN assessments a ON ar.assessment_id = a.id
      JOIN users u ON a.student_id = u.id
      JOIN questions q ON ar.question_id = q.id
      WHERE q.dok_level IS NOT NULL AND q.dok_level BETWEEN 1 AND 4
        ${selectedSchoolIds.length > 0 ? `AND u.school_id IN (${selectedSchoolIds.map(() => '?').join(',')})` : ''}
        ${gradeId ? 'AND u.grade_id = ?' : ''}
        ${subjectId ? 'AND a.subject_id = ?' : ''}
      GROUP BY u.school_id, q.dok_level
      ORDER BY u.school_id, q.dok_level
    `, params.filter(p => p !== undefined && p !== null));

    // Format overall scores
    const formattedOverallScores = overallScores.map((row) => ({
      schoolId: row.school_id,
      schoolName: schoolNameMap[row.school_id] || `School ${row.school_id}`,
      averageRITScore: Math.round(Number(row.average_rit_score) || 0),
      // `studentCount` = distinct assessed students (kept for analytics)
      studentCount: Number(row.student_count) || 0,
      // `totalStudents` = enrolled students in the school
      totalStudents: enrolledMap[Number(row.school_id)] ?? 0,
      assessmentCount: Number(row.assessment_count) || 0,
      minScore: Number(row.min_score) || 0,
      maxScore: Number(row.max_score) || 0
    }));

    // Format growth metrics
    const growthBySchool = new Map();
    growthMetrics.forEach((row) => {
      const sid = row.school_id;
      if (!growthBySchool.has(sid)) {
        growthBySchool.set(sid, {
          schoolId: sid,
          schoolName: schoolNameMap[sid] || `School ${sid}`,
          periods: []
        });
      }
      growthBySchool.get(sid).periods.push({
        period: row.assessment_period,
        year: row.year,
        averageRITScore: Math.round(Number(row.average_rit_score) || 0),
        studentCount: Number(row.student_count) || 0
      });
    });

    // Calculate growth (BOY to EOY)
    const formattedGrowth = Array.from(growthBySchool.values()).map((school) => {
      const boy = school.periods.find(p => p.period === 'BOY');
      const eoy = school.periods.find(p => p.period === 'EOY');
      return {
        ...school,
        boyAvg: boy ? boy.averageRITScore : null,
        eoyAvg: eoy ? eoy.averageRITScore : null,
        growth: (boy && eoy) ? eoy.averageRITScore - boy.averageRITScore : null
      };
    });

    // Format DOK levels by school
    const dokBySchool = new Map();
    dokLevels.forEach((row) => {
      const sid = row.school_id;
      if (!dokBySchool.has(sid)) {
        dokBySchool.set(sid, {
          schoolId: sid,
          schoolName: schoolNameMap[sid] || `School ${sid}`,
          dokLevels: []
        });
      }
      const total = Number(row.total) || 0;
      const correct = Number(row.correct) || 0;
      const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
      dokBySchool.get(sid).dokLevels.push({
        dokLevel: Number(row.dok_level),
        total,
        correct,
        pct
      });
    });

    // Ensure all DOK levels 1-4 are present for each school
    Array.from(dokBySchool.values()).forEach((school) => {
      for (let level = 1; level <= 4; level++) {
        if (!school.dokLevels.find(d => d.dokLevel === level)) {
          school.dokLevels.push({
            dokLevel: level,
            total: 0,
            correct: 0,
            pct: 0
          });
        }
      }
      school.dokLevels.sort((a, b) => a.dokLevel - b.dokLevel);
    });

    // Get Lexile data for English subject
    let lexileData = [];
    if (!subjectId || subjectId === '') {
      // Try to find English subject
      const englishSubject = await executeQuery(
        "SELECT id FROM subjects WHERE LOWER(name) IN ('english', 'reading') LIMIT 1"
      );
      if (englishSubject.length > 0) {
        const englishSubjectId = englishSubject[0].id;
        const lexileParams = [...selectedSchoolIds];
        if (gradeId) lexileParams.push(parseInt(gradeId));
        lexileParams.push(englishSubjectId);
        
        const lexileRows = await executeQuery(`
          SELECT 
            u.school_id,
            a.student_id,
            a.estimated_lexile AS lexile,
            a.date_taken
          FROM assessments a
          JOIN users u ON a.student_id = u.id
          WHERE a.subject_id = ? AND a.estimated_lexile IS NOT NULL AND a.rit_score IS NOT NULL
            AND u.school_id IN (${selectedSchoolIds.map(() => '?').join(',')})
            ${gradeId ? 'AND u.grade_id = ?' : ''}
          ORDER BY a.student_id, a.date_taken DESC, a.id DESC
        `, lexileParams);

        // Get latest lexile per student per school
        const latestByStudent = new Map();
        for (const r of lexileRows) {
          const key = `${r.school_id}_${r.student_id}`;
          if (!latestByStudent.has(key)) {
            latestByStudent.set(key, { 
              schoolId: r.school_id, 
              lexile: Number(r.lexile) 
            });
          }
        }

        // Aggregate by school
        const lexileBySchool = new Map();
        for (const [key, value] of latestByStudent) {
          const sid = value.schoolId;
          if (!lexileBySchool.has(sid)) {
            lexileBySchool.set(sid, []);
          }
          lexileBySchool.get(sid).push(value.lexile);
        }

        // Calculate statistics per school
        lexileData = Array.from(lexileBySchool.entries()).map(([schoolId, lexiles]) => {
          const sorted = [...lexiles].sort((a, b) => a - b);
          const n = sorted.length;
          const median = n > 0 ? sorted[Math.floor(n / 2)] : null;
          const p25 = n > 0 ? sorted[Math.floor(n * 0.25)] : null;
          const p75 = n > 0 ? sorted[Math.floor(n * 0.75)] : null;
          const min = n > 0 ? sorted[0] : null;
          const max = n > 0 ? sorted[n - 1] : null;
          
          return {
            schoolId: schoolId,
            schoolName: schoolNameMap[schoolId] || `School ${schoolId}`,
            median: median ? Math.round(median) : null,
            p25: p25 ? Math.round(p25) : null,
            p75: p75 ? Math.round(p75) : null,
            min: min ? Math.round(min) : null,
            max: max ? Math.round(max) : null,
            studentCount: n
          };
        });
      }
    }

    // Generate separate AI insights for each metric
    let overallAnalysis = null;
    let growthAnalysis = null;
    let dokAnalysis = null;
    let lexileAnalysis = null;
    
    try {
      const { 
        generateOverallPerformanceAnalysis,
        generateGrowthMetricsAnalysis,
        generateDOKAnalysis,
        generateLexileAnalysis
      } = await import('../utils/geminiService.js');
      
      // Generate analyses in parallel
      const [overall, growth, dok, lexile] = await Promise.allSettled([
        generateOverallPerformanceAnalysis({ schools: formattedOverallScores }),
        generateGrowthMetricsAnalysis({ growthMetrics: formattedGrowth }),
        generateDOKAnalysis({ dokLevels: Array.from(dokBySchool.values()) }),
        generateLexileAnalysis({ lexileData: lexileData })
      ]);
      
      overallAnalysis = overall.status === 'fulfilled' ? overall.value : null;
      growthAnalysis = growth.status === 'fulfilled' ? growth.value : null;
      dokAnalysis = dok.status === 'fulfilled' ? dok.value : null;
      lexileAnalysis = lexile.status === 'fulfilled' ? lexile.value : null;
    } catch (error) {
      console.error('Error generating AI analyses:', error);
      // Continue without analyses if AI fails
    }

    res.json({
      schools: formattedOverallScores,
      growthMetrics: formattedGrowth,
      dokLevels: Array.from(dokBySchool.values()),
      lexileData: lexileData,
      analyses: {
        overall: overallAnalysis,
        growth: growthAnalysis,
        dok: dokAnalysis,
        lexile: lexileAnalysis
      }
    });
  } catch (error) {
    console.error('Error fetching regional school comparison:', error);
    res.status(500).json({
      error: 'Failed to fetch school comparison data',
      code: 'FETCH_REGIONAL_SCHOOL_COMPARISON_ERROR',
      message: error.message
    });
  }
};

// Reset regional admin password
export const resetRegionAdminPassword = async (req, res) => {
  try {
    const { adminId } = req.params;

    const admins = await executeQuery(
      'SELECT id FROM users WHERE id = ?',
      [adminId]
    );

    if (admins.length === 0) {
      return res.status(404).json({
        error: 'Regional admin not found',
        code: 'REGIONAL_ADMIN_NOT_FOUND'
      });
    }

    const newPassword = crypto.randomBytes(8).toString('hex');
    const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

    await executeQuery(
      'UPDATE users SET password = ? WHERE id = ? AND role = "regional"',
      [hashedPassword, adminId]
    );

    res.json({
      message: 'Password reset successfully',
      adminId: Number(adminId),
      password: newPassword
    });
  } catch (error) {
    console.error('Error resetting regional admin password:', error);
    res.status(500).json({
      error: 'Failed to reset regional admin password',
      code: 'RESET_REGION_ADMIN_PASSWORD_ERROR'
    });
  }
};

// Superintendent Admin management (multi-region scope via user_regions)
export const getSuperintendentAdmins = async (req, res) => {
  try {
    await ensureSuperintendentInfra();
    await normalizeSuperintendentUserRoles();
    let rows = [];
    try {
      rows = await executeQuery(
        `
        SELECT
          u.id,
          u.username,
          u.first_name,
          u.last_name,
          GROUP_CONCAT(DISTINCT ur.region_id) AS region_ids,
          GROUP_CONCAT(DISTINCT r.name ORDER BY r.name SEPARATOR ', ') AS region_names,
          GROUP_CONCAT(DISTINCT us.school_id) AS school_ids,
          GROUP_CONCAT(DISTINCT s.name ORDER BY s.name SEPARATOR ', ') AS school_names
        FROM users u
        LEFT JOIN user_regions ur ON ur.user_id = u.id
        LEFT JOIN regions r ON r.id = ur.region_id
        LEFT JOIN user_schools us ON us.user_id = u.id
        LEFT JOIN schools s ON s.id = us.school_id
        WHERE u.role = 'superintendent'
        GROUP BY u.id, u.username, u.first_name, u.last_name
        ORDER BY u.created_at DESC
        `
      );
    } catch (err) {
      // Migration not yet applied (user_regions/user_schools missing) -> return empty-safe data.
      if (err?.code === 'ER_NO_SUCH_TABLE') {
        rows = await executeQuery(
          `
          SELECT
            u.id,
            u.username,
            u.first_name,
            u.last_name,
            NULL AS region_ids,
            NULL AS region_names,
            NULL AS school_ids,
            NULL AS school_names
          FROM users u
          WHERE u.role = 'superintendent'
          ORDER BY u.created_at DESC
          `
        );
      } else {
        throw err;
      }
    }

    const admins = rows.map((r) => ({
      id: r.id,
      username: r.username,
      firstName: r.first_name,
      lastName: r.last_name,
      regionIds: (r.region_ids ? String(r.region_ids).split(',') : []).map((v) => Number(v)).filter(Boolean),
      regionNames: r.region_names ? String(r.region_names).split(', ').filter(Boolean) : [],
      schoolIds: (r.school_ids ? String(r.school_ids).split(',') : []).map((v) => Number(v)).filter(Boolean),
      schoolNames: r.school_names ? String(r.school_names).split(', ').filter(Boolean) : []
    }));

    res.json({ admins });
  } catch (error) {
    console.error('Error fetching superintendent admins:', error);
    res.status(500).json({ error: 'Failed to fetch superintendent admins', code: 'FETCH_SUPERINTENDENT_ADMINS_ERROR' });
  }
};

export const createSuperintendentAdmin = async (req, res) => {
  try {
    await ensureSuperintendentInfra();
    await ensureSuperintendentRoleEnum();
    await normalizeSuperintendentUserRoles();
    const { firstName, lastName, username, password, regionIds = [], schoolIds = [] } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required', code: 'MISSING_REQUIRED_FIELDS' });
    }
    if (!Array.isArray(regionIds) || regionIds.length === 0) {
      return res.status(400).json({ error: 'At least one region is required', code: 'REGIONS_REQUIRED' });
    }
    if (!Array.isArray(schoolIds) || schoolIds.length === 0) {
      return res.status(400).json({ error: 'At least one school is required', code: 'SCHOOLS_REQUIRED' });
    }

    const existing = await executeQuery('SELECT id FROM users WHERE username = ?', [username]);
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Username already exists', code: 'USERNAME_EXISTS' });
    }

    const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    const hashedPassword = await bcrypt.hash(password, saltRounds);
    const userResult = await executeQuery(
      'INSERT INTO users (username, password, role, first_name, last_name) VALUES (?, ?, ?, ?, ?)',
      [username, hashedPassword, 'superintendent', firstName || null, lastName || null]
    );

    const userId = userResult.insertId;
    // Force role and verify (handles legacy enum/non-strict behavior).
    await executeQuery("UPDATE users SET role = 'superintendent' WHERE id = ?", [userId]);
    const roleCheck = await executeQuery('SELECT role FROM users WHERE id = ? LIMIT 1', [userId]);
    if (!roleCheck.length || roleCheck[0].role !== 'superintendent') {
      // Clean up inconsistent user row so we don't keep broken accounts.
      await executeQuery('DELETE FROM users WHERE id = ?', [userId]);
      return res.status(500).json({
        error: 'Unable to persist superintendent role in users table. Please verify users.role schema.',
        code: 'SUPERINTENDENT_ROLE_PERSIST_FAILED'
      });
    }

    try {
      for (const regionId of regionIds) {
        await executeQuery('INSERT IGNORE INTO user_regions (user_id, region_id) VALUES (?, ?)', [userId, Number(regionId)]);
      }
      for (const schoolId of schoolIds) {
        await executeQuery('INSERT IGNORE INTO user_schools (user_id, school_id) VALUES (?, ?)', [userId, Number(schoolId)]);
      }
    } catch (err) {
      if (err?.code === 'ER_NO_SUCH_TABLE') {
        return res.status(500).json({
          error: 'Required superintendent mapping tables are missing. Please run latest migration.',
          code: 'SUPERINTENDENT_MIGRATION_REQUIRED'
        });
      }
      throw err;
    }

    const [created] = await executeQuery('SELECT id, username, first_name, last_name FROM users WHERE id = ?', [userId]);
    const regions = await executeQuery('SELECT r.id, r.name FROM user_regions ur JOIN regions r ON r.id = ur.region_id WHERE ur.user_id = ?', [userId]);
    const schools = await executeQuery('SELECT s.id, s.name FROM user_schools us JOIN schools s ON s.id = us.school_id WHERE us.user_id = ?', [userId]);

    res.status(201).json({
      message: 'Superintendent admin created successfully',
      admin: {
        id: created.id,
        username: created.username,
        firstName: created.first_name,
        lastName: created.last_name,
        regionIds: regions.map((r) => Number(r.id)),
        regionNames: regions.map((r) => r.name),
        schoolIds: schools.map((s) => Number(s.id)),
        schoolNames: schools.map((s) => s.name)
      }
    });
  } catch (error) {
    console.error('Error creating superintendent admin:', error);
    res.status(500).json({ error: 'Failed to create superintendent admin', code: 'CREATE_SUPERINTENDENT_ADMIN_ERROR' });
  }
};

export const updateSuperintendentAdmin = async (req, res) => {
  try {
    await ensureSuperintendentInfra();
    await normalizeSuperintendentUserRoles();
    const { adminId } = req.params;
    const { firstName, lastName, username, password, regionIds, schoolIds } = req.body;

    const existing = await executeQuery(
      'SELECT id, role FROM users WHERE id = ? AND (role = "superintendent" OR role = "" OR role IS NULL)',
      [adminId]
    );
    if (!existing.length) return res.status(404).json({ error: 'Superintendent admin not found', code: 'SUPERINTENDENT_NOT_FOUND' });
    if (existing[0].role !== 'superintendent') {
      await executeQuery("UPDATE users SET role = 'superintendent' WHERE id = ?", [adminId]);
    }

    if (username) {
      const dupe = await executeQuery('SELECT id FROM users WHERE username = ? AND id != ?', [username, adminId]);
      if (dupe.length) return res.status(409).json({ error: 'Username already exists', code: 'USERNAME_EXISTS' });
    }

    const updates = [];
    const vals = [];
    if (firstName !== undefined) { updates.push('first_name = ?'); vals.push(firstName || null); }
    if (lastName !== undefined) { updates.push('last_name = ?'); vals.push(lastName || null); }
    if (username) { updates.push('username = ?'); vals.push(username); }
    if (password) {
      const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
      const hashed = await bcrypt.hash(password, saltRounds);
      updates.push('password = ?');
      vals.push(hashed);
    }
    if (updates.length) {
      vals.push(adminId);
      await executeQuery(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, vals);
    }

    try {
      if (Array.isArray(regionIds)) {
        await executeQuery('DELETE FROM user_regions WHERE user_id = ?', [adminId]);
        for (const regionId of regionIds) {
          await executeQuery('INSERT IGNORE INTO user_regions (user_id, region_id) VALUES (?, ?)', [adminId, Number(regionId)]);
        }
      }
      if (Array.isArray(schoolIds)) {
        await executeQuery('DELETE FROM user_schools WHERE user_id = ?', [adminId]);
        for (const schoolId of schoolIds) {
          await executeQuery('INSERT IGNORE INTO user_schools (user_id, school_id) VALUES (?, ?)', [adminId, Number(schoolId)]);
        }
      }
    } catch (err) {
      if (err?.code === 'ER_NO_SUCH_TABLE') {
        return res.status(500).json({
          error: 'Required superintendent mapping tables are missing. Please run latest migration.',
          code: 'SUPERINTENDENT_MIGRATION_REQUIRED'
        });
      }
      throw err;
    }

    const [updated] = await executeQuery('SELECT id, username, first_name, last_name FROM users WHERE id = ?', [adminId]);
    const regions = await executeQuery('SELECT r.id, r.name FROM user_regions ur JOIN regions r ON r.id = ur.region_id WHERE ur.user_id = ?', [adminId]);
    const schools = await executeQuery('SELECT s.id, s.name FROM user_schools us JOIN schools s ON s.id = us.school_id WHERE us.user_id = ?', [adminId]);
    res.json({
      message: 'Superintendent admin updated successfully',
      admin: {
        id: updated.id,
        username: updated.username,
        firstName: updated.first_name,
        lastName: updated.last_name,
        regionIds: regions.map((r) => Number(r.id)),
        regionNames: regions.map((r) => r.name),
        schoolIds: schools.map((s) => Number(s.id)),
        schoolNames: schools.map((s) => s.name)
      }
    });
  } catch (error) {
    console.error('Error updating superintendent admin:', error);
    res.status(500).json({ error: 'Failed to update superintendent admin', code: 'UPDATE_SUPERINTENDENT_ADMIN_ERROR' });
  }
};

export const deleteSuperintendentAdmin = async (req, res) => {
  try {
    await ensureSuperintendentInfra();
    await normalizeSuperintendentUserRoles();
    const { adminId } = req.params;
    await executeQuery('DELETE FROM users WHERE id = ? AND (role = "superintendent" OR role = "" OR role IS NULL)', [adminId]);
    res.json({ message: 'Superintendent admin deleted successfully' });
  } catch (error) {
    console.error('Error deleting superintendent admin:', error);
    res.status(500).json({ error: 'Failed to delete superintendent admin', code: 'DELETE_SUPERINTENDENT_ADMIN_ERROR' });
  }
};

export const resetSuperintendentAdminPassword = async (req, res) => {
  try {
    await ensureSuperintendentInfra();
    await normalizeSuperintendentUserRoles();
    const { adminId } = req.params;
    const newPassword = crypto.randomBytes(8).toString('hex');
    const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);
    await executeQuery('UPDATE users SET password = ?, role = "superintendent" WHERE id = ? AND (role = "superintendent" OR role = "" OR role IS NULL)', [hashedPassword, adminId]);
    res.json({ message: 'Password reset successfully', adminId: Number(adminId), password: newPassword });
  } catch (error) {
    console.error('Error resetting superintendent admin password:', error);
    res.status(500).json({ error: 'Failed to reset superintendent admin password', code: 'RESET_SUPERINTENDENT_PASSWORD_ERROR' });
  }
};

export const getSchoolsByRegions = async (req, res) => {
  try {
    await ensureSuperintendentInfra();
    const rawRegionIds = req.query.regionIds;
    const regionIds = (Array.isArray(rawRegionIds) ? rawRegionIds : String(rawRegionIds || '').split(','))
      .map((v) => Number(v))
      .filter((v) => Number.isFinite(v) && v > 0);

    if (!regionIds.length) return res.json({ schools: [] });

    const placeholders = regionIds.map(() => '?').join(',');
    const schools = await executeQuery(
      `
      SELECT DISTINCT s.id, s.name
      FROM schools s
      JOIN school_regions sr ON sr.school_id = s.id
      WHERE sr.region_id IN (${placeholders})
      ORDER BY s.name
      `,
      regionIds
    );
    res.json({ schools });
  } catch (error) {
    if (error?.code === 'ER_NO_SUCH_TABLE') {
      return res.json({ schools: [] });
    }
    console.error('Error fetching schools by regions:', error);
    res.status(500).json({ error: 'Failed to fetch schools by regions', code: 'FETCH_SCHOOLS_BY_REGIONS_ERROR' });
  }
};
