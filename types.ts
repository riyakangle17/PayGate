
export type BankId = 'HDFC' | 'ICICI' | 'SBI' | 'AXIS';

export interface BankConfig {
  id: BankId;
  name: string;
  baseSuccessRate: number;
  baseLatency: number;
  color: string;
}

export interface Transaction {
  id: string;
  timestamp: number;
  bankId: BankId;
  success: boolean;
  latency: number;
  isRerouted: boolean;
  originalBankId?: BankId; // The bank originally targeted if rerouted
  retryAttempt?: number; // 0 for original, 1 for first retry, etc.
  originalTransactionId?: string; // Links this transaction to its original attempt
  delayUntil?: number; // Timestamp until which this retry should be delayed
}

export interface BankStats {
  id: BankId;
  totalTxns: number;
  successfulTxns: number;
  failTxns: number;
  avgLatency: number;
  successRate: number;
  status: 'Healthy' | 'Degraded' | 'Critical';
}

export interface AIAnalysis {
  summary: string;
  recommendations: string[];
  anomaliesDetected: string[];
}

export interface RerouteOption {
  bankId: BankId;
  confidence: number;
  reason: string;
  strategy: 'Performance' | 'Stability' | 'Cost' | 'Balanced';
}

export interface ApprovalRequest {
  id: string;
  timestamp: number;
  type: 'REROUTE_TRAFFIC';
  failingBank: BankId;
  options: RerouteOption[];
  analysis: string;
}
