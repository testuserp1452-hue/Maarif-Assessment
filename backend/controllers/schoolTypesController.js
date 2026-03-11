import { executeQuery } from '../config/database.js';

// Get all school types
export const getAllSchoolTypes = async (req, res) => {
  try {
    const types = await executeQuery(
      'SELECT id, name, created_at FROM school_types ORDER BY name'
    );
    res.json({ schoolTypes: types });
  } catch (error) {
    console.error('Error fetching school types:', error);
    res.status(500).json({
      error: 'Failed to fetch school types',
      code: 'FETCH_SCHOOL_TYPES_ERROR'
    });
  }
};

// Create new school type (admin only)
export const createSchoolType = async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || String(name).trim() === '') {
      return res.status(400).json({
        error: 'School type name is required',
        code: 'NAME_REQUIRED'
      });
    }
    const trimmed = String(name).trim();

    const existing = await executeQuery(
      'SELECT id FROM school_types WHERE name = ?',
      [trimmed]
    );
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'School type already exists',
        code: 'SCHOOL_TYPE_EXISTS'
      });
    }

    const result = await executeQuery(
      'INSERT INTO school_types (name) VALUES (?)',
      [trimmed]
    );
    const newRows = await executeQuery(
      'SELECT id, name, created_at FROM school_types WHERE id = ?',
      [result.insertId]
    );

    res.status(201).json({
      message: 'School type created successfully',
      schoolType: newRows[0]
    });
  } catch (error) {
    console.error('Error creating school type:', error);
    res.status(500).json({
      error: 'Failed to create school type',
      code: 'CREATE_SCHOOL_TYPE_ERROR'
    });
  }
};
