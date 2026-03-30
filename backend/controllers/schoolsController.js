import { executeQuery } from '../config/database.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Country, State, City } from 'country-state-city';

const isMissingSchoolGeoColumnsError = (error) => {
  const msg = error?.message?.toLowerCase?.() || '';
  return (
    msg.includes('unknown column') &&
    (msg.includes('s.country') || msg.includes('country') || msg.includes('s.state') || msg.includes('state') || msg.includes('s.city') || msg.includes('city'))
  );
};

// Stored format requested by UI:
// `Actual Address, city, state, country`
// This helper parses the stored `address` back into its parts so the edit form
// can show:
// - dropdowns: country/state/city
// - textarea: actual address only
const parseAddressGeoTail = (address) => {
  if (address === undefined || address === null) return null;
  const addr = String(address).trim();
  if (!addr) return null;

  const parts = addr
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length < 4) return null;

  // Tail is always the last 3 segments
  const country = parts[parts.length - 1];
  const state = parts[parts.length - 2];
  const city = parts[parts.length - 3];
  const actualAddress = parts.slice(0, parts.length - 3).join(', ');

  return { actualAddress, city, state, country };
};

const normalizeSchoolGeoForEdit = (school) => {
  if (!school) return school;

  const parsed = parseAddressGeoTail(school.address);
  if (!parsed) return school;

  const cityFromRow = (school.city ?? '').toString().trim();
  const stateFromRow = (school.state ?? '').toString().trim();
  const countryFromRow = (school.country ?? '').toString().trim();

  const equalIgnoreCase = (a, b) =>
    String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

  // If columns exist, only apply parsing when it matches the tail.
  // If columns are missing/empty, always apply parsing (backwards compatibility).
  const cityOk = !cityFromRow ? true : equalIgnoreCase(cityFromRow, parsed.city);
  const stateOk = !stateFromRow ? true : equalIgnoreCase(stateFromRow, parsed.state);
  const countryOk = !countryFromRow ? true : equalIgnoreCase(countryFromRow, parsed.country);

  if (!cityOk || !stateOk || !countryOk) return school;

  school.address = parsed.actualAddress;
  if (!cityFromRow) school.city = parsed.city;
  if (!stateFromRow) school.state = parsed.state;
  if (!countryFromRow) school.country = parsed.country;

  return school;
};

const buildFormattedAddress = ({ address, country, state, city }) => {
  const rawAddress = address === undefined || address === null ? '' : String(address).trim();
  const cityStr = city === undefined || city === null ? '' : String(city).trim();
  const stateStr = state === undefined || state === null ? '' : String(state).trim();
  const countryStr = country === undefined || country === null ? '' : String(country).trim();

  // If the frontend accidentally sends `address` that already includes
  // `, city, state, country` at the end, remove the tail to prevent duplication.
  const parsed = parseAddressGeoTail(rawAddress);
  const equalsIgnoreCase = (a, b) =>
    String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

  const tailMatches =
    parsed &&
    (!cityStr || equalsIgnoreCase(parsed.city, cityStr)) &&
    (!stateStr || equalsIgnoreCase(parsed.state, stateStr)) &&
    (!countryStr || equalsIgnoreCase(parsed.country, countryStr));

  const actualAddress = tailMatches ? parsed.actualAddress : rawAddress;

  return [actualAddress, cityStr, stateStr, countryStr]
    .map((v) => (v ? String(v).trim() : ''))
    .filter(Boolean)
    .join(', ');
};

const equalsIgnoreCase = (a, b) =>
  String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

const resolveCityCoordinates = ({ country, state, city }) => {
  const cityName = String(city || '').trim();
  const stateName = String(state || '').trim();
  const countryName = String(country || '').trim();

  if (!cityName || !countryName) return null;

  try {
    const countries = Country.getAllCountries();
    const matchedCountry = countries.find((c) => equalsIgnoreCase(c.name, countryName));
    if (!matchedCountry?.isoCode) return null;

    let matchedState = null;
    if (stateName) {
      const states = State.getStatesOfCountry(matchedCountry.isoCode);
      matchedState = states.find((s) => equalsIgnoreCase(s.name, stateName)) || null;
    }

    let candidates = [];
    if (matchedState?.isoCode) {
      candidates = City.getCitiesOfState(matchedCountry.isoCode, matchedState.isoCode);
    } else {
      candidates = City.getCitiesOfCountry(matchedCountry.isoCode);
    }

    if (!Array.isArray(candidates) || candidates.length === 0) return null;

    const matchedCity =
      candidates.find((c) => equalsIgnoreCase(c.name, cityName)) ||
      candidates.find((c) => String(c.name || '').trim().toLowerCase().includes(cityName.toLowerCase())) ||
      null;

    if (!matchedCity) return null;

    const lat = Number(matchedCity.latitude);
    const lng = Number(matchedCity.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    return { lat, lng };
  } catch (error) {
    console.error('resolveCityCoordinates error:', error);
    return null;
  }
};

const attachSchoolCoordinates = (school) => {
  if (!school) return school;
  const resolved = resolveCityCoordinates({
    country: school.country,
    state: school.state,
    city: school.city,
  });
  if (resolved) {
    school.lat = resolved.lat;
    school.lng = resolved.lng;
  }
  return school;
};

// Get all schools
export const getAllSchools = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    // Get total count
    const countResult = await executeQuery(
      'SELECT COUNT(*) as total FROM schools'
    );
    const total = countResult[0]?.total || 0;

    // Get paginated schools
    // Embed limit and offset directly to avoid parameter binding issues
    const validatedLimit = Math.max(1, Math.min(1000, limit)); // Ensure limit is between 1 and 1000
    const validatedOffset = Math.max(0, offset); // Ensure offset is non-negative
    let schools;
    try {
      schools = await executeQuery(
        `SELECT s.id, s.name, s.address, s.country, s.state, s.city, s.contact_email, s.contact_phone, s.school_type_id, st.name AS school_type, s.created_at
         FROM schools s
         LEFT JOIN school_types st ON s.school_type_id = st.id
         ORDER BY s.name LIMIT ${validatedLimit} OFFSET ${validatedOffset}`
      );
    } catch (error) {
      // Backwards compatibility: handle deployments where the geo columns
      // (`country`, `state`, `city`) haven't been added to the DB yet.
      if (!isMissingSchoolGeoColumnsError(error)) throw error;

      schools = await executeQuery(
        `SELECT s.id, s.name, s.address,
                NULL as country, NULL as state, NULL as city,
                s.contact_email, s.contact_phone, s.school_type_id, st.name AS school_type, s.created_at
         FROM schools s
         LEFT JOIN school_types st ON s.school_type_id = st.id
         ORDER BY s.name LIMIT ${validatedLimit} OFFSET ${validatedOffset}`
      );
    }

    // Ensure edit form can populate country/state/city from stored address (if geo columns are missing)
    schools.forEach((school) => {
      normalizeSchoolGeoForEdit(school);
      attachSchoolCoordinates(school);
    });

    // Get regions for each school
    const schoolsWithRegions = await Promise.all(
      schools.map(async (school) => {
        const regions = await executeQuery(
          `SELECT r.id, r.name, r.code, r.description
           FROM regions r
           INNER JOIN school_regions sr ON r.id = sr.region_id
           WHERE sr.school_id = ?
           ORDER BY r.name`,
          [school.id]
        );
        return {
          ...school,
          regions: regions.map(r => ({
            id: r.id,
            name: r.name,
            code: r.code,
            description: r.description
          }))
        };
      })
    );

    res.json({
      schools: schoolsWithRegions,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalSchools: total,
        limit
      }
    });
  } catch (error) {
    console.error('Error fetching schools:', error);
    res.status(500).json({
      error: 'Failed to fetch schools',
      code: 'FETCH_SCHOOLS_ERROR'
    });
  }
};

// Get school by ID (includes school login username when present, for edit form)
export const getSchoolById = async (req, res) => {
  try {
    const { id } = req.params;

    let schools;
    try {
      schools = await executeQuery(
        `SELECT s.id, s.name, s.address, s.country, s.state, s.city, s.contact_email, s.contact_phone, s.school_type_id, st.name AS school_type, s.created_at
         FROM schools s
         LEFT JOIN school_types st ON s.school_type_id = st.id
         WHERE s.id = ?`,
        [id]
      );
    } catch (error) {
      if (!isMissingSchoolGeoColumnsError(error)) throw error;

      schools = await executeQuery(
        `SELECT s.id, s.name, s.address,
                NULL as country, NULL as state, NULL as city,
                s.contact_email, s.contact_phone, s.school_type_id, st.name AS school_type, s.created_at
         FROM schools s
         LEFT JOIN school_types st ON s.school_type_id = st.id
         WHERE s.id = ?`,
        [id]
      );
    }

    if (schools.length === 0) {
      return res.status(404).json({
        error: 'School not found',
        code: 'SCHOOL_NOT_FOUND'
      });
    }

    const school = attachSchoolCoordinates(normalizeSchoolGeoForEdit(schools[0]));
    const regions = await executeQuery(
      `
      SELECT r.id, r.name, r.code, r.description
      FROM regions r
      INNER JOIN school_regions sr ON r.id = sr.region_id
      WHERE sr.school_id = ?
      ORDER BY r.name
      `,
      [id]
    );
    const schoolUser = await executeQuery(
      "SELECT username FROM users WHERE school_id = ? AND role = 'school' LIMIT 1",
      [id]
    );
    if (schoolUser.length > 0) {
      school.username = schoolUser[0].username;
    }
    school.regions = regions.map((r) => ({
      id: r.id,
      name: r.name,
      code: r.code,
      description: r.description
    }));
    res.json(school);
  } catch (error) {
    console.error('Error fetching school:', error);
    res.status(500).json({
      error: 'Failed to fetch school',
      code: 'FETCH_SCHOOL_ERROR'
    });
  }
};

// Create new school (admin only)
export const createSchool = async (req, res) => {
  try {
    const { name, address, country, state, city, contact_email, contact_phone, school_type_id, username, password, regionIds } = req.body;
    
    // Store geo info inside the address field as requested:
    // `Actual Address, city, state, country`
    const formattedAddress = buildFormattedAddress({ address, country, state, city });

    // Check if school already exists
    const existingSchools = await executeQuery(
      'SELECT id FROM schools WHERE name = ?',
      [name]
    );

    if (existingSchools.length > 0) {
      return res.status(409).json({
        error: 'School already exists',
        code: 'SCHOOL_EXISTS'
      });
    }

    // Insert new school
    let result;
    try {
      result = await executeQuery(
        'INSERT INTO schools (name, address, country, state, city, contact_email, contact_phone, school_type_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [name, formattedAddress, country || null, state || null, city || null, contact_email, contact_phone, school_type_id || null]
      );
    } catch (error) {
      // Backwards compatibility: handle deployments where the geo columns
      // (`country`, `state`, `city`) haven't been added to the DB yet.
      if (!isMissingSchoolGeoColumnsError(error)) throw error;

      result = await executeQuery(
        'INSERT INTO schools (name, address, contact_email, contact_phone, school_type_id) VALUES (?, ?, ?, ?, ?)',
        [name, formattedAddress, contact_email, contact_phone, school_type_id || null]
      );
    }

    const schoolId = result.insertId;

    // Use provided username/password or generate them
    let schoolUsername = username;
    let tempPassword = password;
    
    if (!schoolUsername) {
      // Generate school username from name
      const namePart = name.toLowerCase().replace(/[^a-z0-9]/g, '_').substring(0, 20);
      schoolUsername = `school_${schoolId}_${namePart}`;
    }
    
    if (!tempPassword) {
      // Generate random password
      tempPassword = crypto.randomBytes(8).toString('hex');
    }

    // Check if username already exists
    const existingUsers = await executeQuery(
      'SELECT id FROM users WHERE username = ?',
      [schoolUsername]
    );

    if (existingUsers.length > 0) {
      // If username exists, append school ID to make it unique
      schoolUsername = `${schoolUsername}_${schoolId}`;
    }
    
    // Hash password
    const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    const hashedPassword = await bcrypt.hash(tempPassword, saltRounds);

    // Create school user account
    try {
      await executeQuery(
        'INSERT INTO users (username, password, role, first_name, last_name, school_id) VALUES (?, ?, ?, ?, ?, ?)',
        [schoolUsername, hashedPassword, 'school', name, 'Administrator', schoolId]
      );
    } catch (userError) {
      // If user creation fails, log but don't fail the school creation
      console.error('Error creating school user account:', userError);
      // Continue without failing
    }

    // Assign regions to school if provided
    if (regionIds && Array.isArray(regionIds) && regionIds.length > 0) {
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
              console.error('Error assigning region to school:', err);
            }
          }
        }
      }
    }

    // Get the created school
    let newSchools;
    try {
      newSchools = await executeQuery(
        `SELECT s.id, s.name, s.address, s.country, s.state, s.city, s.contact_email, s.contact_phone, s.school_type_id, st.name AS school_type, s.created_at
         FROM schools s LEFT JOIN school_types st ON s.school_type_id = st.id WHERE s.id = ?`,
        [schoolId]
      );
    } catch (error) {
      if (!isMissingSchoolGeoColumnsError(error)) throw error;

      newSchools = await executeQuery(
        `SELECT s.id, s.name, s.address,
                NULL as country, NULL as state, NULL as city,
                s.contact_email, s.contact_phone, s.school_type_id, st.name AS school_type, s.created_at
         FROM schools s LEFT JOIN school_types st ON s.school_type_id = st.id WHERE s.id = ?`,
        [schoolId]
      );
    }

    res.status(201).json({
      message: 'School created successfully',
      school: newSchools[0],
      credentials: {
        username: schoolUsername,
        password: tempPassword // Return plain password only on creation
      }
    });

  } catch (error) {
    console.error('Error creating school:', error);
    res.status(500).json({
      error: 'Failed to create school',
      code: 'CREATE_SCHOOL_ERROR'
    });
  }
};

// Update school (admin only). Optional username/password create or update the school login.
export const updateSchool = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, address, country, state, city, contact_email, contact_phone, school_type_id, username, password, regionIds } = req.body;
    
    // Store geo info inside the address field as requested:
    // `Actual Address, city, state, country`
    const formattedAddress = buildFormattedAddress({ address, country, state, city });

    // Check if school exists
    const existingSchools = await executeQuery(
      'SELECT id, school_type_id FROM schools WHERE id = ?',
      [id]
    );

    if (existingSchools.length === 0) {
      return res.status(404).json({
        error: 'School not found',
        code: 'SCHOOL_NOT_FOUND'
      });
    }

    // Check if name is already taken by another school
    const nameCheck = await executeQuery(
      'SELECT id FROM schools WHERE name = ? AND id != ?',
      [name, id]
    );

    if (nameCheck.length > 0) {
      return res.status(409).json({
        error: 'School name already exists',
        code: 'SCHOOL_NAME_EXISTS'
      });
    }

    const resolvedTypeId = school_type_id !== undefined ? school_type_id : existingSchools[0].school_type_id;

    // Update school
    try {
      await executeQuery(
        'UPDATE schools SET name = ?, address = ?, country = ?, state = ?, city = ?, contact_email = ?, contact_phone = ?, school_type_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [name, formattedAddress, country || null, state || null, city || null, contact_email, contact_phone, resolvedTypeId, id]
      );
    } catch (error) {
      if (!isMissingSchoolGeoColumnsError(error)) throw error;

      await executeQuery(
        'UPDATE schools SET name = ?, address = ?, contact_email = ?, contact_phone = ?, school_type_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [name, formattedAddress, contact_email, contact_phone, resolvedTypeId, id]
      );
    }

    let credentials = null;
    const updateCredentials = username !== undefined && username !== '' || password !== undefined && password !== '';
    if (updateCredentials) {
      const schoolUser = await executeQuery(
        "SELECT id, username FROM users WHERE school_id = ? AND role = 'school' LIMIT 1",
        [id]
      );
      const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
      const newUsername = username && String(username).trim() ? String(username).trim() : (schoolUser[0]?.username || `school_${id}_${String(name).toLowerCase().replace(/[^a-z0-9]/g, '_').substring(0, 20)}`);
      const newPassword = password && String(password).trim() ? String(password).trim() : null;

      if (schoolUser.length > 0) {
        const userId = schoolUser[0].id;
        if (newPassword) {
          const hashedPassword = await bcrypt.hash(newPassword, saltRounds);
          await executeQuery('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, userId]);
        }
        if (newUsername && newUsername !== schoolUser[0].username) {
          const existingByUsername = await executeQuery('SELECT id FROM users WHERE username = ? AND id != ?', [newUsername, userId]);
          if (existingByUsername.length === 0) {
            await executeQuery('UPDATE users SET username = ?, first_name = ? WHERE id = ?', [newUsername, name || schoolUser[0].username, userId]);
          }
        }
        if (newPassword) credentials = { username: newUsername || schoolUser[0].username, password: newPassword };
      } else {
        const tempPassword = newPassword || crypto.randomBytes(8).toString('hex');
        const hashedPassword = await bcrypt.hash(tempPassword, saltRounds);
        let finalUsername = newUsername;
        const existingUsers = await executeQuery('SELECT id FROM users WHERE username = ?', [finalUsername]);
        if (existingUsers.length > 0) finalUsername = `${finalUsername}_${id}`;
        await executeQuery(
          'INSERT INTO users (username, password, role, first_name, last_name, school_id) VALUES (?, ?, ?, ?, ?, ?)',
          [finalUsername, hashedPassword, 'school', name || finalUsername, 'Administrator', id]
        );
        credentials = { username: finalUsername, password: tempPassword };
      }
    }

    // Update region assignment(s) if provided
    if (Array.isArray(regionIds)) {
      // Remove existing links, then insert selected region(s)
      await executeQuery('DELETE FROM school_regions WHERE school_id = ?', [id]);
      for (const regionId of regionIds) {
        const validRegion = await executeQuery('SELECT id FROM regions WHERE id = ?', [regionId]);
        if (validRegion.length > 0) {
          try {
            await executeQuery('INSERT INTO school_regions (school_id, region_id) VALUES (?, ?)', [id, regionId]);
          } catch (err) {
            if (err.code !== 'ER_DUP_ENTRY') {
              throw err;
            }
          }
        }
      }
    }

    // Get updated school
    let updatedSchools;
    try {
      updatedSchools = await executeQuery(
        `SELECT s.id, s.name, s.address, s.country, s.state, s.city, s.contact_email, s.contact_phone, s.school_type_id, st.name AS school_type, s.created_at
         FROM schools s LEFT JOIN school_types st ON s.school_type_id = st.id WHERE s.id = ?`,
        [id]
      );
    } catch (error) {
      if (!isMissingSchoolGeoColumnsError(error)) throw error;

      updatedSchools = await executeQuery(
        `SELECT s.id, s.name, s.address,
                NULL as country, NULL as state, NULL as city,
                s.contact_email, s.contact_phone, s.school_type_id, st.name AS school_type, s.created_at
         FROM schools s LEFT JOIN school_types st ON s.school_type_id = st.id WHERE s.id = ?`,
        [id]
      );
    }

    const updatedRegions = await executeQuery(
      `
      SELECT r.id, r.name, r.code, r.description
      FROM regions r
      INNER JOIN school_regions sr ON r.id = sr.region_id
      WHERE sr.school_id = ?
      ORDER BY r.name
      `,
      [id]
    );

    const payload = {
      message: 'School updated successfully',
      school: {
        ...updatedSchools[0],
        regions: updatedRegions.map((r) => ({
          id: r.id,
          name: r.name,
          code: r.code,
          description: r.description
        }))
      }
    };
    if (credentials) payload.credentials = credentials;
    res.json(payload);

  } catch (error) {
    console.error('Error updating school:', error);
    res.status(500).json({
      error: 'Failed to update school',
      code: 'UPDATE_SCHOOL_ERROR'
    });
  }
};

// Delete school (admin only)
export const deleteSchool = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if school exists
    const existingSchools = await executeQuery(
      'SELECT id FROM schools WHERE id = ?',
      [id]
    );

    if (existingSchools.length === 0) {
      return res.status(404).json({
        error: 'School not found',
        code: 'SCHOOL_NOT_FOUND'
      });
    }

    // Check if school has students
    const students = await executeQuery(
      'SELECT id FROM users WHERE school_id = ? AND role = "student" LIMIT 1',
      [id]
    );

    if (students.length > 0) {
      return res.status(400).json({
        error: 'Cannot delete school with existing students',
        code: 'SCHOOL_HAS_STUDENTS'
      });
    }

    // Delete school
    await executeQuery('DELETE FROM schools WHERE id = ?', [id]);

    res.json({
      message: 'School deleted successfully'
    });

  } catch (error) {
    console.error('Error deleting school:', error);
    res.status(500).json({
      error: 'Failed to delete school',
      code: 'DELETE_SCHOOL_ERROR'
    });
  }
};

// Get school statistics
export const getSchoolStats = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if school exists
    const schoolExists = await executeQuery(
      'SELECT id FROM schools WHERE id = ?',
      [id]
    );

    if (schoolExists.length === 0) {
      return res.status(404).json({
        error: 'School not found',
        code: 'SCHOOL_NOT_FOUND'
      });
    }

    // Get school statistics
    const stats = await executeQuery(`
      SELECT 
        COUNT(DISTINCT u.id) as total_students,
        COUNT(DISTINCT a.id) as total_assessments,
        COUNT(DISTINCT CASE WHEN a.rit_score IS NOT NULL THEN a.id END) as completed_assessments,
        AVG(a.rit_score) as average_rit_score,
        COUNT(DISTINCT g.id) as total_grades
      FROM schools s
      LEFT JOIN users u ON s.id = u.school_id AND u.role = 'student'
      LEFT JOIN assessments a ON u.id = a.student_id
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE s.id = ?
    `, [id]);

    // Get grade distribution
    const gradeDistribution = await executeQuery(`
      SELECT 
        g.display_name as grade_name,
        COUNT(u.id) as student_count
      FROM schools s
      LEFT JOIN users u ON s.id = u.school_id AND u.role = 'student'
      LEFT JOIN grades g ON u.grade_id = g.id
      WHERE s.id = ?
      GROUP BY g.id, g.display_name
      ORDER BY COALESCE(g.grade_level, 999), g.display_name
    `, [id]);

    // Get recent assessments
    const recentAssessments = await executeQuery(`
      SELECT 
        a.id,
        u.first_name,
        u.last_name,
        sub.name as subject_name,
        g.display_name as grade_name,
        a.rit_score,
        a.assessment_period,
        a.date_taken
      FROM schools s
      JOIN users u ON s.id = u.school_id AND u.role = 'student'
      JOIN assessments a ON u.id = a.student_id
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN grades g ON a.grade_id = g.id
      WHERE s.id = ? AND a.rit_score IS NOT NULL
      ORDER BY a.date_taken DESC
      LIMIT 10
    `, [id]);

    res.json({
      school_id: parseInt(id),
      statistics: stats[0],
      grade_distribution: gradeDistribution,
      recent_assessments: recentAssessments
    });

  } catch (error) {
    console.error('Error fetching school stats:', error);
    res.status(500).json({
      error: 'Failed to fetch school statistics',
      code: 'FETCH_SCHOOL_STATS_ERROR'
    });
  }
};

// Get all school admins for a school
export const getSchoolAdmins = async (req, res) => {
  try {
    const { id } = req.params;

    // Check if school exists
    const schoolExists = await executeQuery(
      'SELECT id, name FROM schools WHERE id = ?',
      [id]
    );

    if (schoolExists.length === 0) {
      return res.status(404).json({
        error: 'School not found',
        code: 'SCHOOL_NOT_FOUND'
      });
    }

    // Get all school admins (users with role 'school' for this school)
    const admins = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        u.school_id,
        s.name as school_name
      FROM users u
      JOIN schools s ON u.school_id = s.id
      WHERE u.role = 'school' AND u.school_id = ?
      ORDER BY u.created_at DESC
    `, [id]);

    const formattedAdmins = admins.map(admin => ({
      id: admin.id,
      username: admin.username,
      firstName: admin.first_name,
      lastName: admin.last_name,
      schoolId: admin.school_id,
      schoolName: admin.school_name
    }));

    res.json({
      admins: formattedAdmins
    });
  } catch (error) {
    console.error('Error fetching school admins:', error);
    res.status(500).json({
      error: 'Failed to fetch school admins',
      code: 'FETCH_SCHOOL_ADMINS_ERROR'
    });
  }
};

// Create a new school admin
export const createSchoolAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { firstName, lastName, username, password } = req.body;

    // Validate required fields
    if (!username || !password) {
      return res.status(400).json({
        error: 'Username and password are required',
        code: 'MISSING_REQUIRED_FIELDS'
      });
    }

    // Check if school exists
    const schoolExists = await executeQuery(
      'SELECT id, name FROM schools WHERE id = ?',
      [id]
    );

    if (schoolExists.length === 0) {
      return res.status(404).json({
        error: 'School not found',
        code: 'SCHOOL_NOT_FOUND'
      });
    }

    // Check if username already exists
    const existingUser = await executeQuery(
      'SELECT id FROM users WHERE username = ?',
      [username]
    );

    if (existingUser.length > 0) {
      return res.status(409).json({
        error: 'Username already exists',
        code: 'USERNAME_EXISTS'
      });
    }

    // Hash password
    const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Create school admin user
    const result = await executeQuery(
      'INSERT INTO users (username, password, role, first_name, last_name, school_id) VALUES (?, ?, ?, ?, ?, ?)',
      [username, hashedPassword, 'school', firstName || null, lastName || null, id]
    );

    // Get the created admin
    const newAdmin = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        u.school_id,
        s.name as school_name
      FROM users u
      JOIN schools s ON u.school_id = s.id
      WHERE u.id = ?
    `, [result.insertId]);

    const admin = newAdmin[0];
    const formattedAdmin = {
      id: admin.id,
      username: admin.username,
      firstName: admin.first_name,
      lastName: admin.last_name,
      schoolId: admin.school_id,
      schoolName: admin.school_name
    };

    res.status(201).json({
      message: 'School admin created successfully',
      admin: formattedAdmin
    });
  } catch (error) {
    console.error('Error creating school admin:', error);
    res.status(500).json({
      error: 'Failed to create school admin',
      code: 'CREATE_SCHOOL_ADMIN_ERROR'
    });
  }
};

// Update a school admin
export const updateSchoolAdmin = async (req, res) => {
  try {
    const { adminId } = req.params;
    const { firstName, lastName, username, password } = req.body;

    // Check if admin exists
    const existingAdmin = await executeQuery(
      'SELECT id, school_id FROM users WHERE id = ? AND role = "school"',
      [adminId]
    );

    if (existingAdmin.length === 0) {
      return res.status(404).json({
        error: 'School admin not found',
        code: 'SCHOOL_ADMIN_NOT_FOUND'
      });
    }

    // Check if username is being changed and if it's already taken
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

    // Build update query dynamically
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

    // Get updated admin
    const updatedAdmin = await executeQuery(`
      SELECT 
        u.id,
        u.username,
        u.first_name,
        u.last_name,
        u.school_id,
        s.name as school_name
      FROM users u
      JOIN schools s ON u.school_id = s.id
      WHERE u.id = ?
    `, [adminId]);

    const admin = updatedAdmin[0];
    const formattedAdmin = {
      id: admin.id,
      username: admin.username,
      firstName: admin.first_name,
      lastName: admin.last_name,
      schoolId: admin.school_id,
      schoolName: admin.school_name
    };

    res.json({
      message: 'School admin updated successfully',
      admin: formattedAdmin
    });
  } catch (error) {
    console.error('Error updating school admin:', error);
    res.status(500).json({
      error: 'Failed to update school admin',
      code: 'UPDATE_SCHOOL_ADMIN_ERROR'
    });
  }
};

// Delete a school admin
export const deleteSchoolAdmin = async (req, res) => {
  try {
    const { adminId } = req.params;

    // Check if admin exists
    const existingAdmin = await executeQuery(
      'SELECT id, school_id FROM users WHERE id = ? AND role = "school"',
      [adminId]
    );

    if (existingAdmin.length === 0) {
      return res.status(404).json({
        error: 'School admin not found',
        code: 'SCHOOL_ADMIN_NOT_FOUND'
      });
    }

    // Delete the admin
    await executeQuery(
      'DELETE FROM users WHERE id = ? AND role = "school"',
      [adminId]
    );

    res.json({
      message: 'School admin deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting school admin:', error);
    res.status(500).json({
      error: 'Failed to delete school admin',
      code: 'DELETE_SCHOOL_ADMIN_ERROR'
    });
  }
};

// Reset a school admin password (returns plaintext once)
export const resetSchoolAdminPassword = async (req, res) => {
  try {
    const { adminId } = req.params;

    // Check if admin exists
    const existingAdmin = await executeQuery(
      'SELECT id FROM users WHERE id = ? AND role = "school"',
      [adminId]
    );

    if (existingAdmin.length === 0) {
      return res.status(404).json({
        error: 'School admin not found',
        code: 'SCHOOL_ADMIN_NOT_FOUND'
      });
    }

    // Generate new password
    const newPassword = crypto.randomBytes(8).toString('hex');
    const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

    await executeQuery(
      'UPDATE users SET password = ? WHERE id = ? AND role = "school"',
      [hashedPassword, adminId]
    );

    return res.json({
      message: 'Password reset successfully',
      adminId: Number(adminId),
      password: newPassword
    });
  } catch (error) {
    console.error('Error resetting school admin password:', error);
    res.status(500).json({
      error: 'Failed to reset school admin password',
      code: 'RESET_SCHOOL_ADMIN_PASSWORD_ERROR'
    });
  }
};

// Import schools from CSV
export const importSchoolsFromCSV = async (req, res) => {
  try {
    const { schools } = req.body;

    if (!Array.isArray(schools) || schools.length === 0) {
      return res.status(400).json({
        error: 'Invalid schools data. Expected an array of schools.',
        code: 'INVALID_SCHOOLS_DATA'
      });
    }

    const results = {
      success: 0,
      failed: 0,
      errors: [],
      credentials: [] // Store credentials for successful imports
    };

    // Get all school types and regions for lookup
    const schoolTypes = await executeQuery('SELECT id, name FROM school_types');
    const regions = await executeQuery('SELECT id, name FROM regions');
    
    const schoolTypeMap = {};
    schoolTypes.forEach(st => {
      schoolTypeMap[st.name.toLowerCase()] = st.id;
    });
    
    const regionMap = {};
    regions.forEach(r => {
      regionMap[r.name.toLowerCase()] = r.id;
    });

    for (let i = 0; i < schools.length; i++) {
      const schoolData = schools[i];
      const rowNumber = i + 2; // +2 because row 1 is header, and arrays are 0-indexed

      try {
        // Validate required fields
        if (!schoolData.name || !schoolData.name.trim()) {
          results.failed++;
          results.errors.push({
            row: rowNumber,
            error: 'School name is required'
          });
          continue;
        }

        const name = schoolData.name.trim();
        const address = schoolData.address?.trim() || null;
        const contactEmail = schoolData.contactEmail?.trim() || null;
        const contactPhone = schoolData.contactPhone?.trim() || null;
        
        // Find school type ID
        let schoolTypeId = null;
        if (schoolData.schoolType) {
          const schoolTypeName = schoolData.schoolType.trim().toLowerCase();
          schoolTypeId = schoolTypeMap[schoolTypeName] || null;

          // If school type doesn't exist, create it (so CSV can introduce new types)
          if (!schoolTypeId && schoolTypeName) {
            try {
              const insertTypeResult = await executeQuery(
                'INSERT INTO school_types (name) VALUES (?)',
                [schoolData.schoolType.trim()]
              );
              schoolTypeId = insertTypeResult.insertId;
              schoolTypeMap[schoolTypeName] = schoolTypeId;
            } catch (typeErr) {
              // If duplicate due to race, re-fetch and continue
              if (typeErr?.code === 'ER_DUP_ENTRY') {
                const existingType = await executeQuery(
                  'SELECT id FROM school_types WHERE LOWER(name) = LOWER(?) LIMIT 1',
                  [schoolData.schoolType.trim()]
                );
                if (existingType.length > 0) {
                  schoolTypeId = existingType[0].id;
                  schoolTypeMap[schoolTypeName] = schoolTypeId;
                }
              } else {
                console.error(`Error creating school type "${schoolData.schoolType}" during import:`, typeErr);
              }
            }
          }
        }

        // Find region ID
        let regionId = null;
        if (schoolData.region) {
          const regionName = schoolData.region.trim().toLowerCase();
          regionId = regionMap[regionName] || null;
        }

        // Generate username if not provided
        let schoolUsername = schoolData.username?.trim();
        if (!schoolUsername) {
          const namePart = name.toLowerCase().replace(/[^a-z0-9]/g, '_').substring(0, 20);
          schoolUsername = `school_${namePart}`;
        }

        // Generate password if not provided
        let tempPassword = schoolData.password?.trim();
        if (!tempPassword) {
          tempPassword = crypto.randomBytes(8).toString('hex');
        }

        // Check if username already exists
        const existingUsers = await executeQuery(
          'SELECT id FROM users WHERE username = ?',
          [schoolUsername]
        );

        if (existingUsers.length > 0) {
          // Append timestamp to make it unique
          schoolUsername = `${schoolUsername}_${Date.now()}`;
        }

        // Insert school
        const result = await executeQuery(
          'INSERT INTO schools (name, address, country, state, city, contact_email, contact_phone, school_type_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [
            name,
            address,
            schoolData.country || null,
            schoolData.state || null,
            schoolData.city || null,
            contactEmail,
            contactPhone,
            schoolTypeId,
          ]
        );

        const schoolId = result.insertId;

        // Hash password
        const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
        const hashedPassword = await bcrypt.hash(tempPassword, saltRounds);

        // Create school user account
        let adminUserId = null;
        try {
          const userResult = await executeQuery(
            'INSERT INTO users (username, password, role, first_name, last_name, school_id) VALUES (?, ?, ?, ?, ?, ?)',
            [schoolUsername, hashedPassword, 'school', name, 'Administrator', schoolId]
          );
          adminUserId = userResult.insertId;
        } catch (userError) {
          console.error(`Error creating school user account for ${name}:`, userError);
          // Continue without failing
        }

        // Assign region to school if provided
        if (regionId) {
          try {
            await executeQuery(
              'INSERT INTO school_regions (school_id, region_id) VALUES (?, ?)',
              [schoolId, regionId]
            );
          } catch (err) {
            // Ignore duplicate key errors
            if (err.code !== 'ER_DUP_ENTRY') {
              console.error(`Error assigning region to school ${name}:`, err);
            }
          }
        }

        // Store password and admin ID for response
        if (adminUserId) {
          if (!results.credentials) {
            results.credentials = [];
          }
          results.credentials.push({
            adminId: adminUserId,
            schoolId: schoolId,
            username: schoolUsername,
            password: tempPassword
          });
        }

        results.success++;
      } catch (error) {
        results.failed++;
        results.errors.push({
          row: rowNumber,
          error: error.message || 'Failed to import school'
        });
        console.error(`Error importing school at row ${rowNumber}:`, error);
      }
    }

    res.json({
      success: results.success,
      failed: results.failed,
      errors: results.errors,
      // return credentials so frontend can store passwords for visibility in School Admin list
      credentials: results.credentials || []
    });
  } catch (error) {
    console.error('Error importing schools from CSV:', error);
    res.status(500).json({
      error: 'Failed to import schools from CSV',
      code: 'IMPORT_SCHOOLS_ERROR'
    });
  }
};