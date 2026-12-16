import { isIP } from 'node:net';
import { HttpError } from '../../../middleware/http-error';

export interface CampusWifiNetwork {
  ssid: string;
  bssids: string[];
  cidrs: string[];
}

export interface CampusWifiBaseline {
  networks: CampusWifiNetwork[];
}

export class CampusBaselineConfigurationError extends Error {
  constructor() {
    super('CAMPUS_WIFI_BASELINE_JSON is missing required fields or contains invalid values.');
    this.name = 'CampusBaselineConfigurationError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidBssid(value: unknown): value is string {
  if (typeof value !== 'string' || !/^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/.test(value)) {
    return false;
  }

  const octets = value.split(':').map((octet) => Number.parseInt(octet, 16));
  const isMulticast = (octets[0] & 1) === 1;
  const isAllZero = octets.every((octet) => octet === 0);
  const isBroadcast = octets.every((octet) => octet === 255);
  return !isMulticast && !isAllZero && !isBroadcast;
}

function isValidCidr(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const [address, prefix, ...extra] = value.split('/');
  const version = isIP(address);
  const prefixLength = Number(prefix);
  const maxPrefix = version === 4 ? 32 : version === 6 ? 128 : 0;

  return (
    extra.length === 0 &&
    version !== 0 &&
    /^(0|[1-9]\d*)$/.test(prefix ?? '') &&
    Number.isInteger(prefixLength) &&
    prefixLength > 0 &&
    prefixLength <= maxPrefix
  );
}

export function parseCampusWifiBaseline(
  raw: string | undefined = process.env.CAMPUS_WIFI_BASELINE_JSON,
): CampusWifiBaseline | null {
  if (!raw?.trim()) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new CampusBaselineConfigurationError();
  }

  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => key !== 'networks') ||
    !Array.isArray(value.networks) ||
    value.networks.length === 0 ||
    value.networks.length > 32
  ) {
    throw new CampusBaselineConfigurationError();
  }

  const networks: CampusWifiNetwork[] = [];
  const seenBssids = new Set<string>();
  let cidrCount = 0;

  for (const candidate of value.networks) {
    if (
      !isRecord(candidate) ||
      Object.keys(candidate).some((key) => !['ssid', 'bssids', 'cidrs'].includes(key)) ||
      typeof candidate.ssid !== 'string' ||
      candidate.ssid.length === 0 ||
      Buffer.byteLength(candidate.ssid, 'utf8') > 32 ||
      /[\u0000-\u001f\u007f]/.test(candidate.ssid) ||
      !Array.isArray(candidate.bssids) ||
      candidate.bssids.length === 0 ||
      candidate.bssids.length > 64 ||
      !candidate.bssids.every(isValidBssid) ||
      !Array.isArray(candidate.cidrs) ||
      candidate.cidrs.length === 0 ||
      candidate.cidrs.length > 64 ||
      !candidate.cidrs.every(isValidCidr)
    ) {
      throw new CampusBaselineConfigurationError();
    }

    const normalizedBssids = candidate.bssids.map((bssid) => bssid.toLowerCase());
    if (normalizedBssids.some((bssid) => seenBssids.has(bssid))) {
      throw new CampusBaselineConfigurationError();
    }
    normalizedBssids.forEach((bssid) => seenBssids.add(bssid));

    cidrCount += candidate.cidrs.length;
    if (cidrCount > 256) throw new CampusBaselineConfigurationError();

    networks.push({
      ssid: candidate.ssid,
      bssids: normalizedBssids,
      cidrs: [...new Set(candidate.cidrs)],
    });
  }

  return { networks };
}

export function requireCampusWifiBaseline(): CampusWifiBaseline {
  const baseline = parseCampusWifiBaseline();
  if (!baseline) {
    throw new HttpError(
      503,
      'CAMPUS_BASELINE_NOT_CONFIGURED',
      'Campus network verification is unavailable until the approved baseline is configured.',
    );
  }
  return baseline;
}

export function getCampusCidrs(baseline: CampusWifiBaseline): string[] {
  return [...new Set(baseline.networks.flatMap((network) => network.cidrs))];
}

export function isCidrSyntaxValid(value: string): boolean {
  return isValidCidr(value);
}
