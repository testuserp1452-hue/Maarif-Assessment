const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org/search';

// Simple in-memory cache: key -> { lat, lng }
const cache = new Map();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function geocodeOne(query) {
  const key = String(query || '').trim().toLowerCase();
  if (!key) return null;
  if (cache.has(key)) return cache.get(key);

  const url = new URL(NOMINATIM_BASE);
  url.searchParams.set('format', 'json');
  url.searchParams.set('q', key);
  url.searchParams.set('limit', '1');

  const res = await fetch(url.toString(), {
    headers: {
      // Nominatim usage policy requests an identifying UA
      'User-Agent': 'MaarifAssessmentPortal/1.0 (local-dev)',
      'Accept': 'application/json',
    },
  });

  if (!res.ok) return null;
  const data = await res.json();
  const first = Array.isArray(data) ? data[0] : null;
  if (!first?.lat || !first?.lon) return null;

  const result = { lat: Number(first.lat), lng: Number(first.lon) };
  if (!Number.isFinite(result.lat) || !Number.isFinite(result.lng)) return null;

  cache.set(key, result);
  return result;
}

export const batchGeocode = async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) return res.json({ results: [] });

    const results = [];

    // Be polite: sequential requests with a small delay to reduce rate-limit risk.
    for (const item of items) {
      const id = item?.id;
      const address = item?.address;
      const q = String(address || '').trim();

      const coord = q ? await geocodeOne(q) : null;
      results.push({
        id,
        address: q || null,
        lat: coord?.lat ?? null,
        lng: coord?.lng ?? null,
      });

      await sleep(250);
    }

    res.json({ results });
  } catch (error) {
    console.error('Geocode error:', error);
    res.status(500).json({ error: 'Failed to geocode addresses' });
  }
};

