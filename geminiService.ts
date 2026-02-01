
import { GoogleGenAI, Type } from "@google/genai";
import { Transaction, AIAnalysis, BankStats, BankId, ApprovalRequest, RerouteOption } from "../types";
import { MIN_TXNS_FOR_ANALYSIS } from "../constants";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Analyzes payment health using Gemini 3 Flash.
 */
export async function analyzePaymentHealth(recentTxns: Transaction[]): Promise<AIAnalysis> {
  if (recentTxns.length < MIN_TXNS_FOR_ANALYSIS) {
    return {
      summary: "Gathering network data...",
      recommendations: ["Continue simulation"],
      anomaliesDetected: [],
    };
  }

  const summaryData = recentTxns.reduce((acc, txn) => {
    if (!acc[txn.bankId]) acc[txn.bankId] = { total: 0, success: 0, latencies: [] };
    acc[txn.bankId].total++;
    if (txn.success) acc[txn.bankId].success++;
    acc[txn.bankId].latencies.push(txn.latency);
    return acc;
  }, {} as Record<string, { total: number; success: number; latencies: number[] }>);

  const formattedStats = Object.keys(summaryData).map(id => {
    const stats = summaryData[id];
    const avgLatency = stats.latencies.reduce((a, b) => a + b, 0) / stats.total;
    const successRate = (stats.success / stats.total) * 100;
    return `${id}: ${successRate.toFixed(1)}% success rate, ${avgLatency.toFixed(0)}ms avg latency across ${stats.total} transactions.`;
  }).join("\n");

  const prompt = `
    Analyze these payment gateway metrics:
    ${formattedStats}

    Provide a JSON summary with:
    1. 'summary': One concise sentence on overall health.
    2. 'anomaliesDetected': List of specific issues (e.g., "HDFC latency spike").
    3. 'recommendations': Technical actions.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
            anomaliesDetected: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["summary", "recommendations", "anomaliesDetected"]
        }
      }
    });

    return JSON.parse(response.text || "{}") as AIAnalysis;
  } catch (error) {
    console.error("Gemini analysis failed", error);
    return {
      summary: "System check in progress...",
      recommendations: [],
      anomaliesDetected: []
    };
  }
}

/**
 * Generates multiple strategic options for rerouting traffic.
 */
export async function generateActionProposal(
  failingBank: BankId,
  allStats: BankStats[]
): Promise<ApprovalRequest> {
  const statsStr = allStats.map(s => 
    `${s.id}: Success ${(s.successRate*100).toFixed(0)}%, Latency ${s.avgLatency.toFixed(0)}ms`
  ).join('\n');

  const prompt = `
    You are a Payment Routing AI. 
    Primary bank ${failingBank} is failing.
    
    Here is the status of all available banks:
    ${statsStr}
    
    Identify the 2 best alternative banks to reroute traffic to.
    For each option, assign a strategy label (e.g., 'Stability', 'Performance', 'Balanced') and a short reason.
    Also provide a short analysis of why the primary bank failed.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            analysis: { type: Type.STRING, description: "Brief root cause analysis of the failure." },
            options: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  bankId: { type: Type.STRING },
                  confidence: { type: Type.NUMBER },
                  reason: { type: Type.STRING },
                  strategy: { type: Type.STRING, enum: ['Performance', 'Stability', 'Balanced', 'Cost'] }
                },
                required: ['bankId', 'confidence', 'reason', 'strategy']
              }
            }
          },
          required: ["analysis", "options"]
        }
      }
    });

    const data = JSON.parse(response.text || "{}");
    
    return {
      id: `PROP-${Date.now()}`,
      timestamp: Date.now(),
      type: 'REROUTE_TRAFFIC',
      failingBank: failingBank,
      analysis: data.analysis || `Detected critical failure in ${failingBank}. Immediate failover required.`,
      options: (data.options || []).map((opt: any) => ({
        ...opt,
        // Validate bankId is one of our known banks, fallback if AI hallucinates
        bankId: ['HDFC', 'ICICI', 'SBI', 'AXIS'].includes(opt.bankId) ? opt.bankId : 'ICICI'
      }))
    };
  } catch (error) {
    // Fallback logic
    const safeOption = allStats.find(b => b.id !== failingBank && b.status === 'Healthy') || allStats[0];
    return {
      id: `PROP-${Date.now()}`,
      timestamp: Date.now(),
      type: 'REROUTE_TRAFFIC',
      failingBank: failingBank,
      analysis: "Manual override protocol initiated due to signal loss.",
      options: [{
        bankId: safeOption.id,
        confidence: 85,
        reason: "Highest available availability score.",
        strategy: "Stability"
      }]
    };
  }
}

/**
 * Explains the likely root cause and best action for a specific bank's performance metrics.
 */
export async function explainRootCause(bankStats: BankStats): Promise<string> {
  const metrics = `
    Bank: ${bankStats.id}
    Success Rate: ${(bankStats.successRate * 100).toFixed(1)}%
    Avg Latency: ${bankStats.avgLatency.toFixed(0)}ms
  `;

  const prompt = `
    Bank metrics: ${metrics}
    Explain likely root cause and best action in 1 short sentence (max 20 words).
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
    });
    return response.text || "Analyzing metrics...";
  } catch (error) {
    return "Connection timeout.";
  }
}
