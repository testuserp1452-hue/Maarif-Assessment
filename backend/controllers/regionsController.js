import { executeQuery } from '../config/database.js';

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
