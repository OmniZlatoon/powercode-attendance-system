import { TOOLTIP_WIDTH, tooltipLeft } from './ChartTooltip';

describe('tooltipLeft', () => {
  it('puts the reading to the right of a point on the left half', () => {
    expect(tooltipLeft(100, 0, 800)).toBe(114);
  });

  it('puts the reading to the left of a point on the right half', () => {
    expect(tooltipLeft(700, 0, 800)).toBe(700 - 14 - TOOLTIP_WIDTH);
  });

  it('never covers the latest point at the right edge', () => {
    const x = 790;
    const left = tooltipLeft(x, 0, 800);
    expect(left + TOOLTIP_WIDTH).toBeLessThan(x);
  });

  it('centres the reading inside the bounds when neither side has room', () => {
    expect(tooltipLeft(160, 0, 320)).toBe(160 - TOOLTIP_WIDTH / 2);
    expect(tooltipLeft(10, 0, 200)).toBe(24);
  });
});
