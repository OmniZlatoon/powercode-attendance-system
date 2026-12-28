import {
  addSample,
  canSurveyHalls,
  formatSurveyReport,
  haversineMeters,
  MAX_SURVEY_SAMPLES,
  networkCidr,
  summarizeSamples,
  type SurveySample,
} from './hall-survey';

function sample(
  latitude: number,
  longitude: number,
  overrides: Partial<SurveySample> = {},
): SurveySample {
  return {
    latitude,
    longitude,
    accuracyM: 20,
    provider: 'network',
    mocked: false,
    timestamp: 1,
    ...overrides,
  };
}

describe('canSurveyHalls', () => {
  it('allows only the test account', () => {
    expect(canSurveyHalls('LMUI-26-0021')).toBe(true);
    expect(canSurveyHalls(' lmui-26-0021 ')).toBe(true);
    expect(canSurveyHalls('LMUI-26-0001')).toBe(false);
    expect(canSurveyHalls('')).toBe(false);
    expect(canSurveyHalls(null)).toBe(false);
    expect(canSurveyHalls(undefined)).toBe(false);
  });
});

describe('haversineMeters', () => {
  it('measures short distances on the ground', () => {
    // 0.001 degrees of latitude is about 111 m everywhere.
    expect(haversineMeters(10, 20, 10.001, 20)).toBeCloseTo(111.2, 0);
    expect(haversineMeters(10, 20, 10, 20)).toBe(0);
  });
});

describe('summarizeSamples', () => {
  it('returns nothing without readings', () => {
    expect(summarizeSamples([])).toBeNull();
  });

  it('averages the readings and measures their spread', () => {
    const summary = summarizeSamples([
      sample(10.00001, 20.00001, { accuracyM: 30 }),
      sample(10.00003, 20.00003, { accuracyM: 15 }),
    ])!;
    expect(summary.count).toBe(2);
    expect(summary.latitude).toBeCloseTo(10.00002, 8);
    expect(summary.longitude).toBeCloseTo(20.00002, 8);
    // Each reading is about 1.6 m from the centre.
    expect(summary.spreadM).toBeGreaterThan(1);
    expect(summary.spreadM).toBeLessThan(2.5);
    expect(summary.bestAccuracyM).toBe(15);
    expect(summary.stable).toBe(false);
  });

  it('is stable after five close readings', () => {
    const close = Array.from({ length: 5 }, (_, index) =>
      sample(10 + index * 0.00001, 20),
    );
    expect(summarizeSamples(close)!.stable).toBe(true);
  });

  it('is not stable while readings wander more than 10 m', () => {
    const wandering = [
      ...Array.from({ length: 4 }, () => sample(10, 20)),
      sample(10.0005, 20),
    ];
    expect(summarizeSamples(wandering)!.stable).toBe(false);
  });

  it('ignores mock-location readings', () => {
    const summary = summarizeSamples([
      sample(10, 20),
      sample(50, 50, { mocked: true }),
    ])!;
    expect(summary.count).toBe(1);
    expect(summary.latitude).toBe(10);
  });
});

describe('addSample', () => {
  it('keeps only the most recent readings', () => {
    let samples: SurveySample[] = [];
    for (let index = 0; index < MAX_SURVEY_SAMPLES + 5; index += 1) {
      samples = addSample(samples, sample(10, 20, { timestamp: index }));
    }
    expect(samples).toHaveLength(MAX_SURVEY_SAMPLES);
    expect(samples[0].timestamp).toBe(5);
  });
});

describe('networkCidr', () => {
  it('derives the network range from the address and mask', () => {
    expect(networkCidr('192.168.50.77', '255.255.255.0')).toBe(
      '192.168.50.0/24',
    );
    expect(networkCidr('10.20.30.40', '255.255.0.0')).toBe('10.20.0.0/16');
    expect(networkCidr('172.16.5.9', '255.255.252.0')).toBe('172.16.4.0/22');
    expect(networkCidr('203.0.113.77', '255.255.255.240')).toBe(
      '203.0.113.64/28',
    );
  });

  it('rejects missing or invalid values', () => {
    expect(networkCidr(null, '255.255.255.0')).toBeNull();
    expect(networkCidr('192.168.1.5', null)).toBeNull();
    expect(networkCidr('192.168.1', '255.255.255.0')).toBeNull();
    expect(networkCidr('192.168.1.300', '255.255.255.0')).toBeNull();
    expect(networkCidr('192.168.1.5', '255.0.255.0')).toBeNull();
    expect(networkCidr('192.168.1.5', '0.0.0.0')).toBeNull();
    expect(networkCidr('192.168.1.5', '255.255.255.255')).toBeNull();
  });
});

describe('formatSurveyReport', () => {
  it('lists the values an admin needs', () => {
    const report = formatSurveyReport({
      summary: summarizeSamples([sample(10.1234564, 20.9876541)])!,
      ssid: 'Example Hall',
      bssid: '02:11:22:33:44:55',
      cidr: '192.0.2.0/24',
    });
    expect(report).toContain('Latitude: 10.123456');
    expect(report).toContain('Longitude: 20.987654');
    expect(report).toContain('Wi-Fi SSID: Example Hall');
    expect(report).toContain('Wi-Fi BSSID: 02:11:22:33:44:55');
    expect(report).toContain('Address range: 192.0.2.0/24');
  });
});
