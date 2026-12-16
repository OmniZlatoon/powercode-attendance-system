const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5173'];

export function parseAllowedOrigins(value: string | undefined): string[] {
  if (value === undefined) {
    return DEFAULT_ALLOWED_ORIGINS;
  }

  const entries = value.split(',').map((entry) => entry.trim());
  if (
    entries.length === 0 ||
    entries.length > 32 ||
    entries.some((entry) => !entry)
  ) {
    throw new Error('ALLOWED_ORIGINS must contain between 1 and 32 origins.');
  }

  const origins = new Set<string>();
  for (const entry of entries) {
    let url: URL;
    try {
      url = new URL(entry);
    } catch {
      throw new Error('ALLOWED_ORIGINS must contain valid HTTP(S) origins.');
    }

    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      throw new Error(
        'ALLOWED_ORIGINS must contain valid HTTP(S) origins without paths or credentials.',
      );
    }

    origins.add(url.origin);
  }

  return [...origins];
}
