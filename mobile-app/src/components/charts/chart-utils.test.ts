import { labelStep, niceMax } from './chart-utils';

describe('niceMax', () => {
  it('keeps small maximums as whole numbers', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(3)).toBe(3);
    expect(niceMax(4.2)).toBe(5);
  });

  it('rounds larger maximums up to a round number', () => {
    expect(niceMax(7)).toBe(10);
    expect(niceMax(21)).toBe(25);
    expect(niceMax(26)).toBe(50);
    expect(niceMax(120)).toBe(200);
  });
});

describe('labelStep', () => {
  it('labels every point when there are few', () => {
    expect(labelStep(5)).toBe(1);
    expect(labelStep(6)).toBe(1);
  });

  it('skips points so that at most the requested labels show', () => {
    expect(labelStep(14)).toBe(3);
    expect(labelStep(12, 4)).toBe(3);
  });
});
