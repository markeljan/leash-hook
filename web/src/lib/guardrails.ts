export interface GuardrailsConfig {
  minWidth: number;
  maxWidth: number;
  maxDrift: number;
  maxMovesPerDay: number;
  minDeployedBps: number;
  maxTwapDeviation: number;
}

export const DEFAULT_GUARDRAILS: GuardrailsConfig = {
  minWidth: 120,
  maxWidth: 600,
  maxDrift: 600,
  maxMovesPerDay: 4,
  minDeployedBps: 5000,
  maxTwapDeviation: 400,
};

export interface GuardrailPreset {
  id: string;
  label: string;
  summary: string;
  rails: GuardrailsConfig;
  tickLower: number;
  tickUpper: number;
}

export const GUARDRAIL_PRESETS: readonly GuardrailPreset[] = [
  {
    id: 'demo-default',
    label: 'Demo Balanced',
    summary: 'Matches SeedDemoPool defaults (±120 start, 4 moves/day)',
    rails: DEFAULT_GUARDRAILS,
    tickLower: -120,
    tickUpper: 120,
  },
  {
    id: 'tight-scalp',
    label: 'Tight Concentration',
    summary: 'Narrow 120–300 tick band, higher turnover cap',
    rails: {
      minWidth: 120,
      maxWidth: 300,
      maxDrift: 360,
      maxMovesPerDay: 8,
      minDeployedBps: 5500,
      maxTwapDeviation: 250,
    },
    tickLower: -60,
    tickUpper: 60,
  },
  {
    id: 'wide-vol',
    label: 'Volatility Adaptive',
    summary: 'Wide 180–1200 allowance for VolatilityWidth resizing',
    rails: {
      minWidth: 180,
      maxWidth: 1200,
      maxDrift: 900,
      maxMovesPerDay: 6,
      minDeployedBps: 4000,
      maxTwapDeviation: 600,
    },
    tickLower: -180,
    tickUpper: 180,
  },
  {
    id: 'strict-vault',
    label: 'Strict Guardrails',
    summary: 'Tight TWAP deviation & low daily drift cap',
    rails: {
      minWidth: 240,
      maxWidth: 480,
      maxDrift: 240,
      maxMovesPerDay: 2,
      minDeployedBps: 7000,
      maxTwapDeviation: 120,
    },
    tickLower: -120,
    tickUpper: 120,
  },
];

export interface ValidationErrors {
  minWidth?: string;
  maxWidth?: string;
  maxDrift?: string;
  maxMovesPerDay?: string;
  minDeployedBps?: string;
  maxTwapDeviation?: string;
  range?: string;
}

export const MIN_TICK = -887_272;
export const MAX_TICK = 887_272;
export const MAX_INT24 = 8_388_607;
export const MAX_UINT16 = 65_535;

export function minUsableTick(tickSpacing: number): number {
  const s = tickSpacing > 0 ? tickSpacing : 60;
  return -Math.floor(MAX_TICK / s) * s;
}

export function maxUsableTick(tickSpacing: number): number {
  const s = tickSpacing > 0 ? tickSpacing : 60;
  return Math.floor(MAX_TICK / s) * s;
}

/**
 * Mirrors Solidity `GuardrailsLib.valid`, `GuardrailsLib.fits`, and `TickMath` usable tick bounds.
 */
export function validateGuardrailsAndRange(
  rails: GuardrailsConfig,
  tickSpacing: number,
  tickLower?: number,
  tickUpper?: number,
): ValidationErrors {
  const errors: ValidationErrors = {};
  const spacing = tickSpacing > 0 ? tickSpacing : 60;
  const minUsable = minUsableTick(spacing);
  const maxUsable = maxUsableTick(spacing);
  const maxUsableWidth = maxUsable - minUsable;

  if (
    !Number.isInteger(rails.minWidth) ||
    rails.minWidth < spacing ||
    rails.minWidth > maxUsableWidth
  ) {
    errors.minWidth = `Must be an integer in [${spacing}, ${maxUsableWidth.toLocaleString('en-US')}].`;
  }
  if (
    !Number.isInteger(rails.maxWidth) ||
    rails.maxWidth < rails.minWidth ||
    rails.maxWidth > maxUsableWidth
  ) {
    errors.maxWidth = `Must be an integer in [${rails.minWidth}, ${maxUsableWidth.toLocaleString('en-US')}].`;
  }
  if (
    !Number.isInteger(rails.maxDrift) ||
    rails.maxDrift < 0 ||
    rails.maxDrift > MAX_INT24
  ) {
    errors.maxDrift = `Must be an integer in [0, ${MAX_INT24.toLocaleString('en-US')}].`;
  }
  if (
    !Number.isInteger(rails.maxMovesPerDay) ||
    rails.maxMovesPerDay < 0 ||
    rails.maxMovesPerDay > MAX_UINT16
  ) {
    errors.maxMovesPerDay = 'Must be between 0 and 65,535.';
  }
  if (
    !Number.isInteger(rails.minDeployedBps) ||
    rails.minDeployedBps < 0 ||
    rails.minDeployedBps > 10_000
  ) {
    errors.minDeployedBps = 'Must be between 0 and 10,000 bps (100%).';
  }
  if (
    !Number.isInteger(rails.maxTwapDeviation) ||
    rails.maxTwapDeviation < 0 ||
    rails.maxTwapDeviation > MAX_INT24
  ) {
    errors.maxTwapDeviation = `Must be 0 (disabled) or up to ${MAX_INT24.toLocaleString('en-US')}.`;
  }

  if (tickLower !== undefined && tickUpper !== undefined) {
    if (!Number.isInteger(tickLower) || !Number.isInteger(tickUpper)) {
      errors.range = 'Ticks must be integers.';
    } else if (tickLower >= tickUpper) {
      errors.range = 'Lower tick must be strictly less than upper tick.';
    } else if (tickLower % spacing !== 0 || tickUpper % spacing !== 0) {
      errors.range = `Both ticks must be multiples of tickSpacing (${spacing}).`;
    } else if (tickLower < minUsable || tickUpper > maxUsable) {
      errors.range = `Ticks must stay within usable Uniswap v4 bounds [${minUsable}, ${maxUsable}].`;
    } else {
      const width = tickUpper - tickLower;
      if (width < rails.minWidth || width > rails.maxWidth) {
        errors.range = `Range width (${width}) must stay within [${rails.minWidth}, ${rails.maxWidth}].`;
      }
    }
  }

  return errors;
}

export function hasValidationErrors(errors: ValidationErrors): boolean {
  return Object.keys(errors).length > 0;
}

export function firstValidationError(errors: ValidationErrors): string | undefined {
  return (
    errors.range ??
    errors.minWidth ??
    errors.maxWidth ??
    errors.maxDrift ??
    errors.maxMovesPerDay ??
    errors.minDeployedBps ??
    errors.maxTwapDeviation
  );
}

export function snapTick(tick: number, spacing: number): number {
  const s = spacing > 0 ? spacing : 60;
  return Math.round(tick / s) * s;
}

export function clampCenteredRange(
  centerTick: number,
  currentWidth: number,
  spacing: number,
  minWidth: number,
  maxWidth: number,
): { tickLower: number; tickUpper: number } {
  const s = spacing > 0 ? spacing : 60;
  const minUsable = minUsableTick(s);
  const maxUsable = maxUsableTick(s);

  const minAllowedWidth = Math.max(s, Math.ceil(minWidth / s) * s);
  const maxAllowedWidth = Math.max(minAllowedWidth, Math.floor(maxWidth / s) * s);
  const clampedWidth = Math.max(
    minAllowedWidth,
    Math.min(maxAllowedWidth, snapTick(currentWidth, s)),
  );

  const half = Math.floor(clampedWidth / (2 * s)) * s;
  const center = snapTick(centerTick, s);
  let nextLower = center - half;
  let nextUpper = nextLower + clampedWidth;

  if (nextLower < minUsable) {
    nextLower = minUsable;
    nextUpper = Math.min(maxUsable, nextLower + clampedWidth);
  }
  if (nextUpper > maxUsable) {
    nextUpper = maxUsable;
    nextLower = Math.max(minUsable, nextUpper - clampedWidth);
  }

  return { tickLower: nextLower, tickUpper: nextUpper };
}
