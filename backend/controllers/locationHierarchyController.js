import { Country, State, City } from 'country-state-city';

// Simple in-memory caches (request lists can be large).
const countriesCache = null;
const statesCache = new Map(); // `${countryCode}` -> states[]
const citiesCache = new Map(); // `${countryCode}|${stateCode}` or `${stateCode}` -> cities[]

const normalizeCode = (v) => String(v || '').trim().toUpperCase();

export const getCountries = async (req, res) => {
  try {
    const countries = Country.getAllCountries().map((c) => ({
      code: c.isoCode,
      name: c.name,
    }));

    res.json({ countries });
  } catch (error) {
    console.error('getCountries error:', error);
    res.status(500).json({ error: 'Failed to load countries' });
  }
};

export const getStatesByCountry = async (req, res) => {
  try {
    const countryCode = normalizeCode(req.params.country_code);
    if (!countryCode) return res.json({ states: [] });

    if (statesCache.has(countryCode)) {
      return res.json({ states: statesCache.get(countryCode) });
    }

    const states = State.getStatesOfCountry(countryCode).map((s) => ({
      code: s.isoCode,
      name: s.name,
      countryCode: s.countryCode,
    }));

    statesCache.set(countryCode, states);
    res.json({ states });
  } catch (error) {
    console.error('getStatesByCountry error:', error);
    res.status(500).json({ error: 'Failed to load states' });
  }
};

// Accepts:
// - `state_code` as `US:CA` (preferred, unique)
// - or `state_code` as `CA` (non-unique; returns merged unique cities for matching states across all countries)
export const getCitiesByStateCode = async (req, res) => {
  try {
    const raw = String(req.params.state_code || '').trim();
    if (!raw) return res.json({ cities: [] });

    const parts = raw.split(/[:|_-]/g).map((p) => normalizeCode(p));
    const hasCountryAndState = parts.length >= 2 && parts[0] && parts[1];

    if (hasCountryAndState) {
      const [countryCode, stateCode] = parts;
      const cacheKey = `${countryCode}|${stateCode}`;
      if (citiesCache.has(cacheKey)) return res.json({ cities: citiesCache.get(cacheKey) });

      const cities = City.getCitiesOfState(countryCode, stateCode).map((c) => ({
        name: c.name,
        // lat/lng are optional; kept for debugging and future enhancements
        lat: c.latitude,
        lng: c.longitude,
      }));

      citiesCache.set(cacheKey, cities);
      return res.json({ cities });
    }

    // Fallback for non-unique state code: merge cities across all matching countries.
    const stateCodeOnly = parts[0];
    const cacheKey = `only:${stateCodeOnly}`;
    if (citiesCache.has(cacheKey)) return res.json({ cities: citiesCache.get(cacheKey) });

    const allStates = State.getAllStates();
    const matchingStates = allStates.filter((s) => normalizeCode(s.isoCode) === stateCodeOnly);

    const merged = new Map(); // `${name}|${lat}|${lng}` -> city
    for (const s of matchingStates) {
      const countryCode = normalizeCode(s.countryCode);
      const cities = City.getCitiesOfState(countryCode, stateCodeOnly);
      for (const c of cities) {
        const key = `${c.name}|${c.latitude}|${c.longitude}`;
        if (!merged.has(key)) {
          merged.set(key, { name: c.name, lat: c.latitude, lng: c.longitude });
        }
      }
    }

    const cities = Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));
    citiesCache.set(cacheKey, cities);
    res.json({ cities });
  } catch (error) {
    console.error('getCitiesByStateCode error:', error);
    res.status(500).json({ error: 'Failed to load cities' });
  }
};

