import { describe, expect, test } from 'vitest';
import {
  clampCenteredRange,
  DEFAULT_GUARDRAILS,
  GUARDRAIL_PRESETS,
  type GuardrailsConfig,
  hasValidationErrors,
  MAX_INT24,
  MAX_TICK,
  MAX_UINT16,
  MIN_TICK,
  maxUsableTick,
  minUsableTick,
  snapTick,
  validateGuardrailsAndRange,
} from './guardrails';

// Golden vectors captured by running these helpers as shipped in the legacy UI (viem 2.58.8,
// Node 26). They pin the exact output the UI port must preserve.

const SPACING = 60;
const rails = (patch: Partial<GuardrailsConfig> = {}): GuardrailsConfig => ({
  ...DEFAULT_GUARDRAILS,
  ...patch,
});

describe('constants', () => {
  test('mirror TickMath and the Solidity integer widths', () => {
    expect(MIN_TICK).toBe(-887_272);
    expect(MAX_TICK).toBe(887_272);
    expect(MAX_INT24).toBe(8_388_607);
    expect(MAX_UINT16).toBe(65_535);
  });

  test('default guardrails match SeedDemoPool', () => {
    expect(DEFAULT_GUARDRAILS).toEqual({
      minWidth: 120,
      maxWidth: 600,
      maxDrift: 600,
      maxMovesPerDay: 4,
      minDeployedBps: 5000,
      maxTwapDeviation: 400,
    });
  });
});

describe('minUsableTick / maxUsableTick', () => {
  test.each([
    [1, 887_272],
    [10, 887_270],
    [60, 887_220],
    [200, 887_200],
  ])('spacing %i -> ±%i', (spacing, bound) => {
    expect(maxUsableTick(spacing)).toBe(bound);
    expect(minUsableTick(spacing)).toBe(-bound);
  });

  test('a non-positive spacing falls back to 60', () => {
    expect(maxUsableTick(0)).toBe(887_220);
    expect(minUsableTick(0)).toBe(-887_220);
    expect(maxUsableTick(-10)).toBe(887_220);
  });
});

describe('snapTick', () => {
  test.each([
    [29, 0],
    [30, 60],
    [31, 60],
    [-31, -60],
    [89, 60],
    [90, 120],
    [-90, -60],
  ])('snapTick(%i, 60) -> %i', (tick, expected) => {
    expect(snapTick(tick, SPACING)).toBe(expected);
  });

  test('rounds half towards +infinity, so -30 snaps to zero', () => {
    // Math.round(-0.5) is -0; adding 0 folds the sign so the assertion is about the value.
    expect(snapTick(-30, SPACING) + 0).toBe(0);
  });

  test('a non-positive spacing falls back to 60', () => {
    expect(snapTick(89, 0)).toBe(60);
  });
});

describe('clampCenteredRange', () => {
  test.each([
    [310, 240, 60, 120, 600, 180, 420],
    [-310, 240, 60, 120, 600, -420, -180],
    [0, 240, 60, 120, 600, -120, 120],
    [130, 120, 60, 120, 600, 60, 180],
    [310, 180, 60, 120, 600, 240, 420],
    [310, 1200, 60, 120, 600, 0, 600],
    [310, 60, 60, 120, 600, 240, 360],
    [887_000, 240, 60, 120, 600, 886_860, 887_100],
    [-887_000, 240, 60, 120, 600, -887_100, -886_860],
    [310, 300, 60, 100, 500, 180, 480],
  ])(
    'center %i, width %i, spacing %i, rails [%i, %i] -> [%i, %i]',
    (center, width, spacing, minWidth, maxWidth, tickLower, tickUpper) => {
      expect(clampCenteredRange(center, width, spacing, minWidth, maxWidth)).toEqual({
        tickLower,
        tickUpper,
      });
    },
  );
});

describe('validateGuardrailsAndRange', () => {
  test('default rails with the demo range are valid', () => {
    const errors = validateGuardrailsAndRange(DEFAULT_GUARDRAILS, SPACING, -120, 120);
    expect(errors).toEqual({});
    expect(hasValidationErrors(errors)).toBe(false);
  });

  test('every shipped preset is valid at spacing 60', () => {
    expect(GUARDRAIL_PRESETS.map((p) => p.id)).toEqual([
      'demo-default',
      'tight-scalp',
      'wide-vol',
      'strict-vault',
    ]);
    for (const preset of GUARDRAIL_PRESETS) {
      expect(
        validateGuardrailsAndRange(preset.rails, SPACING, preset.tickLower, preset.tickUpper),
      ).toEqual({});
    }
  });

  test('without a range only the rails are checked', () => {
    expect(validateGuardrailsAndRange(DEFAULT_GUARDRAILS, SPACING)).toEqual({});
  });

  describe('range', () => {
    test.each([
      [120, 120],
      [120, -120],
    ])('lower >= upper (%i, %i)', (lower, upper) => {
      expect(validateGuardrailsAndRange(rails(), SPACING, lower, upper)).toEqual({
        range: 'Lower tick must be strictly less than upper tick.',
      });
    });

    test('ticks off the spacing grid', () => {
      expect(validateGuardrailsAndRange(rails(), SPACING, -100, 120)).toEqual({
        range: 'Both ticks must be multiples of tickSpacing (60).',
      });
    });

    test.each([
      ['fractional', -120.5],
      ['NaN', Number('abc')],
    ])('%s tick', (_label, lower) => {
      expect(validateGuardrailsAndRange(rails(), SPACING, lower, 120)).toEqual({
        range: 'Ticks must be integers.',
      });
    });

    test('outside the usable Uniswap v4 bounds', () => {
      expect(
        validateGuardrailsAndRange(rails({ maxWidth: 2_000_000 }), SPACING, -887_280, 120),
      ).toEqual({
        maxWidth: 'Must be an integer in [120, 1,774,440].',
        range: 'Ticks must stay within usable Uniswap v4 bounds [-887220, 887220].',
      });
    });

    test('narrower than minWidth', () => {
      expect(validateGuardrailsAndRange(rails(), SPACING, -60, 0)).toEqual({
        range: 'Range width (60) must stay within [120, 600].',
      });
    });

    test('wider than maxWidth', () => {
      expect(validateGuardrailsAndRange(rails(), SPACING, -600, 600)).toEqual({
        range: 'Range width (1200) must stay within [120, 600].',
      });
    });
  });

  describe('rails', () => {
    test('minWidth below the tick spacing', () => {
      expect(validateGuardrailsAndRange(rails({ minWidth: 30 }), SPACING, -120, 120)).toEqual({
        minWidth: 'Must be an integer in [60, 1,774,440].',
      });
    });

    test('minWidth does not have to be a multiple of the spacing', () => {
      expect(validateGuardrailsAndRange(rails({ minWidth: 100 }), SPACING, -120, 120)).toEqual({});
    });

    test('a cleared number input (Number("") === 0) fails minWidth', () => {
      expect(Number('')).toBe(0);
      expect(
        validateGuardrailsAndRange(rails({ minWidth: Number('') }), SPACING, -120, 120),
      ).toEqual({ minWidth: 'Must be an integer in [60, 1,774,440].' });
    });

    test('a non-positive spacing falls back to 60', () => {
      expect(validateGuardrailsAndRange(rails({ minWidth: 30 }), 0, -120, 120)).toEqual({
        minWidth: 'Must be an integer in [60, 1,774,440].',
      });
    });

    test('maxWidth below minWidth also invalidates the range', () => {
      expect(validateGuardrailsAndRange(rails({ maxWidth: 60 }), SPACING, -120, 120)).toEqual({
        maxWidth: 'Must be an integer in [120, 1,774,440].',
        range: 'Range width (240) must stay within [120, 60].',
      });
    });

    test('maxDrift must be a non-negative int24', () => {
      expect(validateGuardrailsAndRange(rails({ maxDrift: -1 }), SPACING, -120, 120)).toEqual({
        maxDrift: 'Must be an integer in [0, 8,388,607].',
      });
    });

    test('maxMovesPerDay must fit a uint16', () => {
      expect(
        validateGuardrailsAndRange(rails({ maxMovesPerDay: 70_000 }), SPACING, -120, 120),
      ).toEqual({ maxMovesPerDay: 'Must be between 0 and 65,535.' });
    });

    test('minDeployedBps is capped at 100%', () => {
      expect(
        validateGuardrailsAndRange(rails({ minDeployedBps: 10_001 }), SPACING, -120, 120),
      ).toEqual({ minDeployedBps: 'Must be between 0 and 10,000 bps (100%).' });
    });

    test('maxTwapDeviation must be a non-negative int24', () => {
      expect(
        validateGuardrailsAndRange(rails({ maxTwapDeviation: -5 }), SPACING, -120, 120),
      ).toEqual({ maxTwapDeviation: 'Must be 0 (disabled) or up to 8,388,607.' });
    });
  });

  test('reports every failing field and surfaces the range error first', () => {
    const errors = validateGuardrailsAndRange(
      {
        minWidth: 1,
        maxWidth: 0,
        maxDrift: -1,
        maxMovesPerDay: -1,
        minDeployedBps: -1,
        maxTwapDeviation: -1,
      },
      SPACING,
      5,
      1,
    );
    expect(errors).toEqual({
      minWidth: 'Must be an integer in [60, 1,774,440].',
      maxWidth: 'Must be an integer in [1, 1,774,440].',
      maxDrift: 'Must be an integer in [0, 8,388,607].',
      maxMovesPerDay: 'Must be between 0 and 65,535.',
      minDeployedBps: 'Must be between 0 and 10,000 bps (100%).',
      maxTwapDeviation: 'Must be 0 (disabled) or up to 8,388,607.',
      range: 'Lower tick must be strictly less than upper tick.',
    });
    expect(hasValidationErrors(errors)).toBe(true);
  });
});
