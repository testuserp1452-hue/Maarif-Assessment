import React, { useEffect, useMemo, useState } from 'react';
import { School } from '../types';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { geocodeAPI } from '../services/api';

interface SaudiArabiaMapProps {
  schools: School[];
}

type Coordinates = { lat: number; lng: number };

/**
 * Exact coordinates tied to current school IDs from database records.
 * This guarantees the map matches the city provided at school creation.
 */
const schoolIdCoordinates: Record<number, Coordinates> = {
  4: { lat: 24.4709, lng: 39.6122 }, // Al-Madinah
  5: { lat: 24.7136, lng: 46.6753 }, // Riyadh
  6: { lat: 26.4207, lng: 50.0888 }, // Dammam
  7: { lat: 21.5433, lng: 39.1728 }, // Jeddah
  8: { lat: 26.2172, lng: 50.1971 }, // Al Khobar
  9: { lat: 24.7743, lng: 46.7386 }, // Riyadh
  10: { lat: 24.758, lng: 46.606 }, // Riyadh (Irqah)
  11: { lat: 21.5433, lng: 39.1728 }, // Jeddah
  12: { lat: 26.4207, lng: 50.0888 }, // Dammam
  13: { lat: 24.4709, lng: 39.6122 }, // Al-Madinah
  14: { lat: 21.5803, lng: 39.1636 }, // Jeddah (Ar Rawdah)
  15: { lat: 21.5888, lng: 39.215 }, // Jeddah (Al-Rayyan)
  17: { lat: 40.7614, lng: -73.9797 }, // New York
  19: { lat: 20.8824, lng: 74.7849 }, // Parola/Jalgaon
  20: { lat: 18.5204, lng: 73.8567 }, // Pune
};

/** Exact pins for known schools (verified city-level coordinates). */
const namedSchoolCoordinates: Array<{ patterns: string[]; coords: Coordinates }> = [
  { patterns: ['ajyal international'], coords: { lat: 24.4709, lng: 39.6122 } },
  { patterns: ['al-faisaliah islamic', 'faisaliah islamic'], coords: { lat: 21.566, lng: 39.18 } },
  { patterns: ['bohra central school'], coords: { lat: 20.8824, lng: 74.7849 } },
  { patterns: ['green hills international', 'green hills'], coords: { lat: 21.5888, lng: 39.215 } },
  { patterns: ['ibn khaldun'], coords: { lat: 24.758, lng: 46.606 } },
  { patterns: ['manarat al-dammam', 'manarat aldammam'], coords: { lat: 26.4282, lng: 50.0956 } },
  { patterns: ['manarat al-khobar', 'manarat alkhobar', 'manarat khobar'], coords: { lat: 26.3128, lng: 50.1809 } },
  { patterns: ['manarat al-madinah', 'manarat almadinah'], coords: { lat: 24.4933, lng: 39.585 } },
  { patterns: ['manarat jeddah'], coords: { lat: 21.5433, lng: 39.1728 } },
  { patterns: ['manarat al-riyadh', 'manarat alriyadh', 'manarat riyadh'], coords: { lat: 24.7743, lng: 46.7386 } },
  { patterns: ['noor al-islam', 'noor alislam'], coords: { lat: 26.4334, lng: 50.1033 } },
  { patterns: ['saudi international school'], coords: { lat: 24.7136, lng: 46.6753 } },
  { patterns: ['sherborne school jeddah', 'sherborne'], coords: { lat: 21.62, lng: 39.17 } },
  { patterns: ['mcgraw hill'], coords: { lat: 24.7136, lng: 46.6753 } },
  { patterns: ['demo school'], coords: { lat: 18.5204, lng: 73.8567 } },
];

const cityCoordinates: Record<string, Coordinates> = {
  riyadh: { lat: 24.7136, lng: 46.6753 },
  jeddah: { lat: 21.5433, lng: 39.1728 },
  medina: { lat: 24.5247, lng: 39.5692 },
  madinah: { lat: 24.5247, lng: 39.5692 },
  dammam: { lat: 26.4207, lng: 50.0888 },
  mecca: { lat: 21.3891, lng: 39.8579 },
  makkah: { lat: 21.3891, lng: 39.8579 },
  taif: { lat: 21.4373, lng: 40.5127 },
  abha: { lat: 18.2164, lng: 42.5053 },
  tabuk: { lat: 28.3838, lng: 36.555 },
  buraydah: { lat: 26.326, lng: 43.975 },
  khobar: { lat: 26.2172, lng: 50.1971 },
  hail: { lat: 27.5114, lng: 41.7208 },
  jazan: { lat: 16.8892, lng: 42.5511 },
  najran: { lat: 17.565, lng: 44.2289 },
  'khamis mushait': { lat: 18.3, lng: 42.7333 },
  pune: { lat: 18.5204, lng: 73.8567 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  jalgaon: { lat: 21.0077, lng: 75.5626 },
};

const countryCenters: Record<string, Coordinates> = {
  'saudi arabia': { lat: 23.8859, lng: 45.0792 },
  ksa: { lat: 23.8859, lng: 45.0792 },
  saudi: { lat: 23.8859, lng: 45.0792 },
  uae: { lat: 23.4241, lng: 53.8478 },
  india: { lat: 20.5937, lng: 78.9629 },
  pakistan: { lat: 30.3753, lng: 69.3451 },
  usa: { lat: 37.0902, lng: -95.7129 },
  uk: { lat: 55.3781, lng: -3.436 },
};

const phoneCodeToCountryKey: Record<string, keyof typeof countryCenters> = {
  '+966': 'saudi',
  '+971': 'uae',
  '+91': 'india',
  '+92': 'pakistan',
  '+1': 'usa',
  '+44': 'uk',
};

function getCountryFromPhone(phone?: string): keyof typeof countryCenters | null {
  if (!phone) return null;
  const normalized = phone.replace(/\s+/g, '');
  const codes = Object.keys(phoneCodeToCountryKey).sort((a, b) => b.length - a.length);
  const match = codes.find((c) => normalized.startsWith(c));
  return match ? phoneCodeToCountryKey[match] : null;
}

function heuristicCoordinates(school: School): Coordinates {
  const address = (school.address || '').toLowerCase();
  const name = (school.name || '').toLowerCase();
  const city = (school.city || '').toLowerCase();
  const state = (school.state || '').toLowerCase();
  const country = (school.country || '').toLowerCase();
  const searchable = `${name} ${address} ${city} ${state} ${country}`;

  for (const item of namedSchoolCoordinates) {
    if (item.patterns.some((p) => name.includes(p))) {
      return item.coords;
    }
  }

  for (const [city, coords] of Object.entries(cityCoordinates)) {
    if (searchable.includes(city)) {
      return coords;
    }
  }

  for (const [country, coords] of Object.entries(countryCenters)) {
    if (searchable.includes(country)) {
      return coords;
    }
  }

  const phoneCountry = getCountryFromPhone(school.contact_phone);
  if (phoneCountry && countryCenters[phoneCountry]) {
    return countryCenters[phoneCountry];
  }

  return { lat: 23.8859, lng: 45.0792 };
}

const equalsIgnoreCase = (a?: string, b?: string) =>
  String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// Stored format in DB can be:
// `Actual Address, city, state, country`
// Parse it so we can build geocode queries without duplicating the geo tail.
function parseAddressGeoTail(address?: string | null) {
  const parts = String(address || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length < 4) return null;

  return {
    actualAddress: parts.slice(0, parts.length - 3).join(', '),
    city: parts[parts.length - 3],
    state: parts[parts.length - 2],
    country: parts[parts.length - 1],
  };
}

function buildGeocodeAddress(school: School): string {
  const rawAddress = String(school.address || '').trim();
  const city = String(school.city || '').trim();
  const state = String(school.state || '').trim();
  const country = String(school.country || '').trim();
  const name = String(school.name || '').trim();

  const parsed = parseAddressGeoTail(rawAddress);
  const tailMatches =
    parsed &&
    (!city || equalsIgnoreCase(parsed.city, city)) &&
    (!state || equalsIgnoreCase(parsed.state, state)) &&
    (!country || equalsIgnoreCase(parsed.country, country));

  const actualAddress = tailMatches ? parsed.actualAddress : rawAddress;
  const hierarchy = [actualAddress, city, state, country].filter(Boolean).join(', ');

  // Prefix school name to improve disambiguation.
  return [name, hierarchy].filter(Boolean).join(', ');
}

const getSchoolTypeColor = (schoolType?: string): string => {
  switch (schoolType) {
    case 'National & International':
      return '#2563eb';
    case 'National':
      return '#db2777';
    case 'International':
      return '#16a34a';
    default:
      return '#6b7280';
  }
};

const createPinIcon = (color: string): L.DivIcon =>
  L.divIcon({
    className: 'custom-school-pin',
    html: `
      <div style="position: relative; width: 20px; height: 28px;">
        <div style="
          width: 20px;
          height: 20px;
          background: ${color};
          border: 2px solid #fff;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          box-shadow: 0 3px 8px rgba(0,0,0,0.35);
        "></div>
        <div style="
          position: absolute;
          top: 5px;
          left: 5px;
          width: 6px;
          height: 6px;
          background: #fff;
          border-radius: 50%;
        "></div>
      </div>
    `,
    iconSize: [20, 28],
    iconAnchor: [10, 24],
    popupAnchor: [0, -22],
  });

const MapControls: React.FC = () => {
  const map = useMap();
  return (
    <div className="absolute top-4 right-4 z-[1000] flex flex-col gap-2">
      <button
        type="button"
        onClick={() => map.zoomIn()}
        className="w-10 h-10 bg-white/90 backdrop-blur-sm rounded-full flex items-center justify-center shadow-lg hover:bg-white transition-colors"
        title="Zoom In"
      >
        <ZoomIn className="w-5 h-5 text-gray-700" />
      </button>
      <button
        type="button"
        onClick={() => map.zoomOut()}
        className="w-10 h-10 bg-white/90 backdrop-blur-sm rounded-full flex items-center justify-center shadow-lg hover:bg-white transition-colors"
        title="Zoom Out"
      >
        <ZoomOut className="w-5 h-5 text-gray-700" />
      </button>
      <button
        type="button"
        onClick={() => map.setView([20, 10], 2)}
        className="w-10 h-10 bg-white/90 backdrop-blur-sm rounded-full flex items-center justify-center shadow-lg hover:bg-white transition-colors"
        title="Reset view (world)"
      >
        <RotateCcw className="w-5 h-5 text-gray-700" />
      </button>
    </div>
  );
};

const FitToMarkers: React.FC<{ positions: Array<[number, number]> }> = ({ positions }) => {
  const map = useMap();
  useEffect(() => {
    if (!positions.length) return;
    if (positions.length === 1) {
      map.setView(positions[0], 6);
      return;
    }
    map.fitBounds(positions, { padding: [28, 28], maxZoom: 8 });
  }, [map, positions]);
  return null;
};

const SaudiArabiaMap: React.FC<SaudiArabiaMapProps> = ({ schools }) => {
  const [selectedFilter, setSelectedFilter] = useState<string>('All');
  const [refinedById, setRefinedById] = useState<Record<number, Coordinates>>({});

  const filteredSchools = useMemo(() => {
    if (selectedFilter === 'All') return schools;
    return schools.filter((school) => school.school_type === selectedFilter);
  }, [schools, selectedFilter]);

  const schoolTypeCounts = useMemo(
    () => ({
      All: schools.length,
      'National & International': schools.filter((s) => s.school_type === 'National & International').length,
      National: schools.filter((s) => s.school_type === 'National').length,
      International: schools.filter((s) => s.school_type === 'International').length,
    }),
    [schools]
  );

  const filterOptions = [
    { label: 'All', value: 'All' },
    { label: 'National & International', value: 'National & International' },
    { label: 'National', value: 'National' },
    { label: 'International', value: 'International' },
  ];

  const getFilterButtonStyle = (value: string) => {
    const isActive = selectedFilter === value;
    const baseStyle =
      'w-full px-4 py-3.5 rounded-xl font-semibold text-white transition-all duration-200 shadow-md hover:shadow-lg';

    if (value === 'All') {
      return `${baseStyle} ${isActive ? 'bg-gray-700' : 'bg-gray-600'}`;
    }
    if (value === 'National & International') {
      return `${baseStyle} ${isActive ? 'bg-blue-600' : 'bg-blue-500'}`;
    }
    if (value === 'National') {
      return `${baseStyle} ${isActive ? 'bg-pink-600' : 'bg-pink-500'}`;
    }
    if (value === 'International') {
      return `${baseStyle} ${isActive ? 'bg-green-600' : 'bg-green-500'}`;
    }
    return baseStyle;
  };

  /** Server-side geocode (no CORS): refines heuristic positions when admin is logged in. */
  useEffect(() => {
    if (!schools.length) return;
    const token = localStorage.getItem('token');
    if (!token) return;

    const items = schools
      // Skip schools that already have deterministic coordinates from backend hierarchy.
      .filter((s) => s.id && !(Number.isFinite(s.lat) && Number.isFinite(s.lng)))
      .filter((s) => s.address || s.name || s.city || s.state || s.country)
      .map((s) => ({
        id: s.id,
        name: s.name || '',
        address: buildGeocodeAddress(s),
        phone: s.contact_phone || '',
        country: s.country || '',
      }));

    if (!items.length) return;

    let cancelled = false;
    (async () => {
      try {
        const { results } = await geocodeAPI.batch(items);
        if (cancelled || !results?.length) return;
        const next: Record<number, Coordinates> = {};
        for (const r of results) {
          if (r.lat != null && r.lng != null && Number.isFinite(r.lat) && Number.isFinite(r.lng)) {
            next[r.id] = { lat: r.lat, lng: r.lng };
          }
        }
        if (Object.keys(next).length) {
          setRefinedById((prev) => ({ ...prev, ...next }));
        }
      } catch {
        /* keep heuristic coords */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [schools]);

  const positionsForSchool = (school: School): Coordinates => {
    if (Number.isFinite(school.lat) && Number.isFinite(school.lng)) {
      return { lat: Number(school.lat), lng: Number(school.lng) };
    }
    if (school.id != null && refinedById[school.id]) {
      return refinedById[school.id];
    }
    if (school.id != null && schoolIdCoordinates[school.id]) {
      return schoolIdCoordinates[school.id];
    }
    return heuristicCoordinates(school);
  };

  const schoolPositions = useMemo(
    () =>
      filteredSchools.map((school) => {
        const isGeocoded = school.id != null && refinedById[school.id] != null;
        return {
          school,
          coords: positionsForSchool(school),
          icon: createPinIcon(getSchoolTypeColor(school.school_type)),
          source: isGeocoded ? 'Geocoded' : 'Heuristic',
        };
      }),
    [filteredSchools, refinedById]
  );

  const markerBounds = useMemo(
    () => schoolPositions.map(({ coords }) => [coords.lat, coords.lng] as [number, number]),
    [schoolPositions]
  );

  return (
    <div className="relative w-full h-full min-h-[420px] rounded-xl overflow-hidden">
      <div className="absolute left-0.2 top-4 z-10">
        <div className="flex flex-col gap-2 min-w-[170px] max-w-[170px]">
          <div className="flex flex-col gap-2">
            {filterOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setSelectedFilter(option.value)}
                className={getFilterButtonStyle(option.value)}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{option.label}</span>
                  {selectedFilter === option.value && (
                    <span className="text-xs bg-gray-500/80 text-white px-2.5 py-1 rounded-md font-bold">
                      {schoolTypeCounts[option.value as keyof typeof schoolTypeCounts] || 0}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>

          <div className="mt-2 pt-2 border-t border-gray-300/50">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span>
                {filteredSchools.length} {filteredSchools.length === 1 ? 'School' : 'Schools'} on map
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute left-[194px] top-4 right-0 bottom-0">
        <MapContainer
          center={[20, 10]}
          zoom={2}
          minZoom={2}
          maxZoom={18}
          zoomControl={false}
          attributionControl={false}
          className="w-full h-full rounded-xl shadow-[0_12px_32px_rgba(0,0,0,0.18)] z-0"
          worldCopyJump
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {schoolPositions.map(({ school, coords, icon, source }) => (
            <Marker key={school.id} position={[coords.lat, coords.lng]} icon={icon}>
              <Popup>
                <div className="text-sm max-w-[240px]">
                  <p className="font-semibold text-gray-900">{school.name || 'Unknown School'}</p>
                  <p className="text-gray-700">{school.address || 'No address'}</p>
                  <p className="text-gray-600 text-[12px] mt-1">
                    {[school.city, school.state, school.country].filter(Boolean).join(', ') || ''}
                  </p>
                  <p className="text-gray-500 text-xs mt-1">{school.school_type || '—'}</p>
                  <p className="text-gray-500 text-[10px] mt-1">{source}</p>
                  <p className="text-[10px] text-gray-400 mt-1">
                    {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                  </p>
                </div>
              </Popup>
            </Marker>
          ))}

          <FitToMarkers positions={markerBounds} />
          <MapControls />
        </MapContainer>
      </div>
    </div>
  );
};

export default SaudiArabiaMap;
