// Hall survey: a setup tool for measuring a lecture hall's centre point with
// the same location method students' phones use in that room. It reads only
// this phone's own sensors and sends nothing to the server.

/**
 * Accounts allowed to open the hall survey. TEST ACCOUNT ONLY: this is a
 * convenience gate for the setup tool, not a security control. The tool
 * shows readings from the phone itself and has no server privileges.
 */
export const HALL_SURVEY_MATRICULES: ReadonlySet<string> = new Set([
  'LMUI-26-0021',
]);

export function canSurveyHalls(matricule: string | null | undefined): boolean {
  return (
    typeof matricule === 'string' &&
    HALL_SURVEY_MATRICULES.has(matricule.trim().toUpperCase())
  );
}

export type SurveySample = {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  provider: string | null;
  mocked: boolean;
  timestamp: number;
};

export type SurveySummary = {
  count: number;
  latitude: number;
  longitude: number;
  /** Furthest reading from the averaged centre, in metres. */
  spreadM: number;
  /** Best (smallest) accuracy the phone reported, in metres. */
  bestAccuracyM: number | null;
  stable: boolean;
};

/** Readings kept for the average (about two minutes at one per second). */
export const MAX_SURVEY_SAMPLES = 120;
export const MIN_STABLE_SAMPLES = 5;
export const MAX_STABLE_SPREAD_M = 10;

const EARTH_RADIUS_M = 6_371_008.8;

export function haversineMeters(
  latitudeA: number,
  longitudeA: number,
  latitudeB: number,
  longitudeB: number,
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLatitude = toRadians(latitudeB - latitudeA);
  const deltaLongitude = toRadians(longitudeB - longitudeA);
  const h =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(toRadians(latitudeA)) *
      Math.cos(toRadians(latitudeB)) *
      Math.sin(deltaLongitude / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function addSample(
  samples: readonly SurveySample[],
  sample: SurveySample,
): SurveySample[] {
  return [...samples, sample].slice(-MAX_SURVEY_SAMPLES);
}

/**
 * Averages the readings. Within one room the plain mean of latitude and
 * longitude is accurate to well under a centimetre.
 */
export function summarizeSamples(
  samples: readonly SurveySample[],
): SurveySummary | null {
  const usable = samples.filter(
    sample =>
      Number.isFinite(sample.latitude) &&
      Number.isFinite(sample.longitude) &&
      !sample.mocked,
  );
  if (usable.length === 0) return null;
  const latitude =
    usable.reduce((sum, sample) => sum + sample.latitude, 0) / usable.length;
  const longitude =
    usable.reduce((sum, sample) => sum + sample.longitude, 0) / usable.length;
  const spreadM = Math.max(
    ...usable.map(sample =>
      haversineMeters(latitude, longitude, sample.latitude, sample.longitude),
    ),
  );
  const accuracies = usable
    .map(sample => sample.accuracyM)
    .filter((value): value is number => value !== null && value >= 0);
  return {
    count: usable.length,
    latitude,
    longitude,
    spreadM,
    bestAccuracyM: accuracies.length > 0 ? Math.min(...accuracies) : null,
    stable:
      usable.length >= MIN_STABLE_SAMPLES && spreadM <= MAX_STABLE_SPREAD_M,
  };
}

/** Six decimal places, as the lecture hall table stores them (~0.1 m). */
export function formatCoordinate(value: number): string {
  return value.toFixed(6);
}

function parseIpv4(value: string): number | null {
  const parts = value.trim().split('.');
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    result = result * 256 + octet;
  }
  return result;
}

/**
 * The network's address range in CIDR form, e.g. 192.168.50.77 with mask
 * 255.255.255.0 gives 192.168.50.0/24. Returns null for anything that is not
 * a valid IPv4 address and contiguous mask.
 */
export function networkCidr(
  ipAddress: string | null | undefined,
  subnetMask: string | null | undefined,
): string | null {
  if (!ipAddress || !subnetMask) return null;
  const ip = parseIpv4(ipAddress);
  const mask = parseIpv4(subnetMask);
  if (ip === null || mask === null) return null;
  const maskBits = mask.toString(2).padStart(32, '0');
  if (!/^1+0*$/.test(maskBits)) return null;
  const prefix = maskBits.indexOf('0') === -1 ? 32 : maskBits.indexOf('0');
  if (prefix === 0 || prefix === 32) return null;
  // Unsigned arithmetic: bitwise operators in JS are signed 32-bit.
  const network = Math.floor(ip / 2 ** (32 - prefix)) * 2 ** (32 - prefix);
  const octets = [24, 16, 8, 0].map(
    shift => Math.floor(network / 2 ** shift) % 256,
  );
  return `${octets.join('.')}/${prefix}`;
}

export function describeProvider(provider: string | null): string {
  switch (provider) {
    case 'gps':
      return 'Satellite GPS';
    case 'network':
      return 'Wi-Fi / cell network';
    case 'fused':
      return 'Fused (GPS + Wi-Fi)';
    case 'passive':
      return 'Passive';
    default:
      return 'Unknown source';
  }
}

export function formatSurveyReport(input: {
  summary: SurveySummary;
  ssid: string | null;
  bssid: string | null;
  cidr: string | null;
}): string {
  const { summary } = input;
  return [
    'Lecture hall centre (PowerCode hall survey)',
    `Latitude: ${formatCoordinate(summary.latitude)}`,
    `Longitude: ${formatCoordinate(summary.longitude)}`,
    `Readings: ${summary.count}, spread ${summary.spreadM.toFixed(1)} m` +
      (summary.bestAccuracyM !== null
        ? `, phone accuracy ±${Math.round(summary.bestAccuracyM)} m`
        : ''),
    `Wi-Fi SSID: ${input.ssid ?? 'not available'}`,
    `Wi-Fi BSSID: ${input.bssid ?? 'not available'}`,
    `Address range: ${input.cidr ?? 'not available'}`,
  ].join('\n');
}
