
import { BankConfig, BankId } from './types';

export const BANKS: Record<BankId, BankConfig> = {
  HDFC: {
    id: 'HDFC',
    name: 'HDFC Bank',
    baseSuccessRate: 0.60,
    baseLatency: 1200,
    color: '#ef4444', // Red-500
  },
  ICICI: {
    id: 'ICICI',
    name: 'ICICI Bank',
    baseSuccessRate: 0.96,
    baseLatency: 450,
    color: '#22c55e', // Green-500
  },
  SBI: {
    id: 'SBI',
    name: 'State Bank of India',
    baseSuccessRate: 0.82,
    baseLatency: 800,
    color: '#3b82f6', // Blue-500
  },
  AXIS: {
    id: 'AXIS',
    name: 'Axis Bank',
    baseSuccessRate: 0.78,
    baseLatency: 950,
    color: '#a855f7', // Purple-500
  },
};

export const BANK_LIST: BankId[] = ['HDFC', 'ICICI', 'SBI', 'AXIS'];
export const REROUTE_TARGET: BankId = 'ICICI'; // Fallback target, though now dynamic scoring will determine the best target
export const FAILURE_THRESHOLD = 0.35; // 35% failure triggers bad bank status
export const MIN_TXNS_FOR_ANALYSIS = 10; // Minimum transactions required for reliable detection and scoring
export const SIMULATION_TICK_MS = 800;

// --- Scoring Constants ---
export const SUCCESS_RATE_WEIGHT = 0.6;
export const INVERSE_LATENCY_WEIGHT = 0.3;
export const RETRY_COST_WEIGHT = 0.1;
export const RETRY_COST_FACTOR = 0.1; // Cost multiplier for (1 - successRate)
export const MIN_LATENCY_FOR_NORMALIZATION = 50; // Milliseconds, best possible latency
export const MAX_LATENCY_FOR_NORMALIZATION = 2000; // Milliseconds, worst plausible latency
export const QUARANTINE_SCORE_PENALTY = 0.3; // Score deduction for quarantined banks
export const OUTAGE_SCORE_PENALTY = -100; // Very low score to effectively disable banks in outage

// --- Retry Constants ---
export const MAX_RETRIES = 2; // 0 (original) + 1st retry + 2nd retry = 3 attempts total
export const RETRY_DELAY_BASE_MS = 1500; // Base delay for the first retry
export const RETRY_DELAY_MULTIPLIER = 1.5; // Delay increases by this factor for subsequent retries
