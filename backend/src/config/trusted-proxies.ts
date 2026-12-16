import { isIP } from 'node:net';

export function parseTrustedProxyCidrs(value: string | undefined): string[] {
  if (!value?.trim()) return [];

  const entries = value.split(',').map((entry) => entry.trim());
  if (entries.length > 64 || entries.some((entry) => entry.length === 0)) {
    throw new Error('TRUSTED_PROXY_CIDRS must contain between 1 and 64 valid CIDRs.');
  }

  const uniqueEntries = new Set<string>();
  for (const entry of entries) {
    const [address, prefix, ...extra] = entry.split('/');
    const version = isIP(address);
    const prefixLength = Number(prefix);
    const maxPrefix = version === 4 ? 32 : version === 6 ? 128 : 0;

    if (
      extra.length > 0 ||
      version === 0 ||
      !/^(0|[1-9]\d*)$/.test(prefix ?? '') ||
      !Number.isInteger(prefixLength) ||
      prefixLength < 1 ||
      prefixLength > maxPrefix
    ) {
      throw new Error('TRUSTED_PROXY_CIDRS contains an invalid or overly broad CIDR.');
    }

    uniqueEntries.add(entry);
  }

  return [...uniqueEntries];
}
