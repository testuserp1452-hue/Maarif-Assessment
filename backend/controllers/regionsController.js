import { executeQuery } from '../config/database.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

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
