const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org/search';
const cache = new Map(); // key -> { lat, lng }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const phoneCodeToIso = {
  '+966': 'sa',
  '+971': 'ae',
  '+974': 'qa',
  '+965': 'kw',
  '+973': 'bh',
  '+968': 'om',
  '+962': 'jo',
  '+20': 'eg',
  '+91': 'in',
  '+92': 'pk',
  '+44': 'gb',
  '+1': 'us',
};

const countryWordToIso = {
  saudi: 'sa',
  'saudi arabia': 'sa',
  india: 'in',
  pakistan: 'pk',
  uae: 'ae',
  'united arab emirates': 'ae',
  qatar: 'qa',
  kuwait: 'kw',
  bahrain: 'bh',
  oman: 'om',
  jordan: 'jo',
  egypt: 'eg',
  uk: 'gb',
  'united kingdom': 'gb',
  usa: 'us',
  'united states': 'us',
};

function inferCountryIso({ address, phone, country }) {
  const explicit = String(country || '').trim().toLowerCase();
  if (explicit.length === 2) return explicit;
  if (countryWordToIso[explicit]) return countryWordToIso[explicit];

  const normalizedPhone = String(phone || '').replace(/\s+/g, '');
  const sortedCodes = Object.keys(phoneCodeToIso).sort((a, b) => b.length - a.length);
  const matchedCode = sortedCodes.find((c) => normalizedPhone.startsWith(c));
  if (matchedCode) return phoneCodeToIso[matchedCode];

  const addr = String(address || '').toLowerCase();
  for (const [word, iso] of Object.entries(countryWordToIso)) {
    if (addr.includes(word)) return iso;
  }
  return undefined;
}

async function geocodeOne(query, countryIso) {
  const raw = String(query || '').trim();
  if (!raw) return null;
  const q = raw.toLowerCase();
  const key = `${q}::${countryIso || ''}`;
  if (cache.has(key)) return cache.get(key);

  const url = new URL(NOMINATIM_BASE);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('q', raw);
  url.searchParams.set('limit', '8');
  if (countryIso) url.searchParams.set('countrycodes', countryIso);

  // Retry on rate limiting / transient upstream issues.
  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'MetronomeAssessmentPortal/1.0 (local-dev)',
        Accept: 'application/json',
      },
    });

    if (res.status === 429 || res.status === 503) {
      await sleep(1000 * (attempt + 1));
      continue;
    }

    if (!res.ok) return null;

    const data = await res.json();
    const candidates = Array.isArray(data) ? data : [];
    if (!candidates.length) return null;

    // Score candidates: strongly prefer candidates that match more tokens.
    const tokens = q
      .split(/[^a-z0-9]+/g)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3 && !['the', 'and', 'for', 'with', 'dist'].includes(t));

    const scored = candidates
      .map((c) => {
        const lat = Number(c?.lat);
        const lng = Number(c?.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

        const display = String(c?.display_name || '').toLowerCase();
        const importance = Number(c?.importance || 0) || 0;
        let matchCount = 0;
        for (const tok of tokens) {
          if (tok && display.includes(tok)) matchCount += 1;
        }

        // Weighted scoring: token match dominates, importance only breaks ties.
        const score = matchCount * 1000 + importance * 10;
        return { lat, lng, score };
      })
      .filter(Boolean);

    scored.sort((a, b) => b.score - a.score);
    const best = scored[0];
    if (!best) return null;

    const result = { lat: best.lat, lng: best.lng };
    cache.set(key, result);
    return result;
  }

  return null;
}

export const batchGeocode = async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) return res.json({ results: [] });

    const results = [];

    // Sequential requests with delay to avoid upstream rate-limit bursts.
    for (const item of items) {
      const id = item?.id;
      const name = String(item?.name || '').trim();
      const address = String(item?.address || '').trim();
      const phone = String(item?.phone || '').trim();
      const country = String(item?.country || '').trim();
      const countryIso = inferCountryIso({ address, phone, country });

      const queryCandidates = [
        address,
        [name, address].filter(Boolean).join(', '),
        countryIso ? `${address}, ${countryIso.toUpperCase()}` : '',
        countryIso ? `${[name, address].filter(Boolean).join(', ')}, ${countryIso.toUpperCase()}` : '',
      ].filter(Boolean);

      let coord = null;
      for (const q of queryCandidates) {
        coord = await geocodeOne(q, countryIso);
        if (coord) break;
        coord = await geocodeOne(q);
        if (coord) break;
      }

      results.push({
        id,
        address: address || null,
        lat: coord?.lat ?? null,
        lng: coord?.lng ?? null,
      });
      await sleep(900);
    }

    res.json({ results });
  } catch (error) {
    console.error('Geocode error:', error);
    res.status(500).json({ error: 'Failed to geocode addresses' });
  }
};

