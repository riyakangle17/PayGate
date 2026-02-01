
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { 
  Activity, 
  AlertTriangle, 
  ShieldCheck, 
  Zap, 
  History,
  BrainCircuit,
  Settings2,
  RefreshCw,
  Search,
  Flame,
  CheckCircle2,
  XCircle,
  CreditCard,
  ShoppingCart,
  ArrowRight,
  Siren,
  Waves,
  Split,
  Undo2,
  ChevronRight,
  Network
} from 'lucide-react';
import { 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from 'recharts';

import { Transaction, BankId, AIAnalysis, BankStats, ApprovalRequest } from './types';
import { 
  BANKS as STATIC_BANKS, 
  BANK_LIST, 
  SIMULATION_TICK_MS,
  MIN_TXNS_FOR_ANALYSIS,
  SUCCESS_RATE_WEIGHT,
  INVERSE_LATENCY_WEIGHT,
  RETRY_COST_WEIGHT,
  MIN_LATENCY_FOR_NORMALIZATION,
  MAX_LATENCY_FOR_NORMALIZATION,
  QUARANTINE_SCORE_PENALTY,
  OUTAGE_SCORE_PENALTY,
} from './constants';
import { StatsCard } from './components/StatsCard';
import { analyzePaymentHealth, explainRootCause, generateActionProposal } from './services/geminiService';

// --- Components ---

const CheckoutWidget: React.FC<{
  onPay: (amount: number) => void;
  status: 'idle' | 'processing' | 'success' | 'failed';
  retryCount: number;
  activeRoute?: BankId;
  isRerouted: boolean;
}> = ({ onPay, status, retryCount, activeRoute = 'HDFC', isRerouted }) => {
  const [amount, setAmount] = useState<string>("2500");

  return (
    <div className="glass p-8 rounded-3xl border border-white/10 shadow-2xl relative overflow-hidden group transition-all duration-500 hover:border-white/20">
      <div className={`absolute top-0 left-0 w-full h-1 bg-gradient-to-r ${status === 'failed' ? 'from-red-500 via-orange-500 to-red-500' : 'from-blue-500 via-indigo-500 to-cyan-500'} transition-all duration-500`} />
      
      <div className="flex justify-between items-center mb-8">
        <div className="flex items-center gap-3">
          <div className="bg-white/10 p-2 rounded-xl">
            <ShoppingCart size={20} className="text-white" />
          </div>
          <div>
            <h3 className="font-bold text-lg text-white">PayGate Checkout</h3>
            <div className="flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider">
               <span className="text-slate-500">Routing via</span>
               <span className={`${isRerouted ? 'text-amber-400' : 'text-blue-400'}`}>{activeRoute}</span>
               {isRerouted && <Split size={10} className="text-amber-400 ml-1" />}
            </div>
          </div>
        </div>
      </div>

      <div className="bg-slate-900/50 rounded-xl p-4 mb-8 border border-white/5 space-y-4">
        <div>
           <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Enter Amount (₹)</label>
           <div className="relative">
             <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-lg">₹</span>
             <input 
               type="number"
               value={amount}
               onChange={(e) => setAmount(e.target.value)}
               disabled={status === 'processing' || status === 'success'}
               className="w-full bg-slate-800 border border-slate-700 rounded-lg py-3 pl-8 pr-4 text-white font-mono text-lg focus:outline-none focus:border-indigo-500 transition-colors"
             />
           </div>
        </div>
      </div>

      {status === 'success' ? (
        <div className="text-center py-4 animate-in zoom-in duration-300">
          <div className="w-16 h-16 bg-emerald-500 rounded-full flex items-center justify-center mx-auto mb-4 shadow-lg shadow-emerald-500/30">
            <CheckCircle2 size={32} className="text-white" />
          </div>
          <h3 className="text-xl font-bold text-emerald-400 mb-1">Payment Successful</h3>
          <p className="text-xs text-slate-400">Ref: PG-{Math.random().toString(36).substr(2,8).toUpperCase()}</p>
          <button 
            onClick={() => onPay(parseFloat(amount))}
            className="mt-6 text-sm text-slate-400 hover:text-white underline"
          >
            New Transaction
          </button>
        </div>
      ) : (
        <div>
          {status === 'failed' && (
             <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 mb-4 flex items-start gap-3 animate-in slide-in-from-bottom-2">
               <AlertTriangle className="text-red-500 shrink-0 mt-0.5" size={16} />
               <div>
                 <p className="text-sm font-bold text-red-400">Transaction Failed</p>
                 <p className="text-xs text-red-300/80 mt-1">Gateway timeout. {retryCount > 0 ? `Retry attempt ${retryCount}...` : 'Retrying automatically...'}</p>
               </div>
             </div>
          )}
          
          <button
            onClick={() => onPay(parseFloat(amount) || 0)}
            disabled={status === 'processing'}
            className={`w-full py-4 rounded-xl font-bold text-sm tracking-wide transition-all shadow-xl flex items-center justify-center gap-2 ${
              status === 'failed' 
                ? 'bg-white text-slate-900 hover:bg-slate-200'
                : 'bg-indigo-600 text-white hover:bg-indigo-500 shadow-indigo-500/30'
            } ${status === 'processing' ? 'opacity-80 cursor-wait' : ''}`}
          >
            {status === 'processing' ? (
              <>
                <RefreshCw className="animate-spin" size={16} /> PROCESSING...
              </>
            ) : status === 'failed' ? (
              <>
                <RefreshCw size={16} /> RETRY (₹ {amount})
              </>
            ) : (
              <>
                <CreditCard size={16} /> PAY ₹{amount}
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};


const App: React.FC = () => {
  // --- Simulation State ---
  const [isRunning, setIsRunning] = useState(true);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  // Map of FailingBankId -> TargetBankId
  const [rerouteRules, setRerouteRules] = useState<Map<BankId, BankId>>(new Map());
  
  // --- Checkout State ---
  const [checkoutStatus, setCheckoutStatus] = useState<'idle' | 'processing' | 'success' | 'failed'>('idle');
  const [checkoutRetryCount, setCheckoutRetryCount] = useState(0);

  // --- Governance / Approval State ---
  const [approvalRequest, setApprovalRequest] = useState<ApprovalRequest | null>(null);
  
  // --- Config State ---
  const [bankConfigs, setBankConfigs] = useState(() => 
    Object.fromEntries(BANK_LIST.map(id => [id, { ...STATIC_BANKS[id] }]))
  );
  const [outages, setOutages] = useState<Record<BankId, boolean>>({
    HDFC: false, ICICI: false, SBI: false, AXIS: false
  });
  const [analysisWindowSize, setAnalysisWindowSize] = useState(15);
  
  // --- AI Analysis State ---
  const [aiAnalysis, setAiAnalysis] = useState<AIAnalysis | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [investigationReports, setInvestigationReports] = useState<Record<string, { text: string, loading: boolean }>>({});

  const tickRef = useRef<number>(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  // --- Derived Data ---
  const activeOutageCount = useMemo(() => Object.values(outages).filter(Boolean).length, [outages]);

  const currentBankStats = useMemo(() => BANK_LIST.map(id => {
    const bankTxns = transactions.filter(t => t.originalBankId === id || (t.bankId === id && !t.isRerouted));
    const total = bankTxns.length;
    const success = bankTxns.filter(t => t.success).length;
    const latencies = bankTxns.map(t => t.latency);
    const avgLatency = latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0;
    const successRate = total > 0 ? success / total : 1;

    return {
      id,
      totalTxns: total,
      successfulTxns: success,
      failTxns: total - success,
      avgLatency,
      successRate,
      status: successRate > 0.85 ? 'Healthy' : successRate > 0.65 ? 'Degraded' : 'Critical'
    } as BankStats;
  }), [transactions]);

  const systemMetrics = useMemo(() => {
    if (transactions.length === 0) return { sr: 100, lat: 0 };
    const sr = (transactions.filter(t => t.success).length / transactions.length) * 100;
    const lat = transactions.reduce((a, b) => a + b.latency, 0) / transactions.length;
    return { sr, lat };
  }, [transactions]);

  const chartData = useMemo(() => {
    return transactions.slice(-50).map((t, i) => ({
      name: i,
      latency: t.latency,
      status: t.success ? 'Success' : 'Fail'
    }));
  }, [transactions]);

  // --- Actions ---

  const processTransaction = async (isManual: boolean = false, retryNum: number = 0) => {
    const originalTargetId: BankId = 'HDFC'; // Default primary bank for the store
    
    // Check for active rule
    let selectedId: BankId = originalTargetId;
    let isRerouted = false;

    if (rerouteRules.has(originalTargetId)) {
        selectedId = rerouteRules.get(originalTargetId)!;
        isRerouted = true;
    }

    const config = bankConfigs[selectedId];
    const isOutage = outages[selectedId];
    
    // Simulate Global Congestion: If there are active outages, other networks get slower due to load displacement
    const congestionLatency = activeOutageCount > 0 && !isOutage ? (350 * activeOutageCount) + (Math.random() * 200) : 0;

    // Simulate Processing Delay
    if (isManual) {
        setCheckoutStatus('processing');
        // Add artificial delay for user experience, especially if routed or congested
        const uxDelay = isRerouted ? 1200 : 600;
        await new Promise(resolve => setTimeout(resolve, uxDelay + congestionLatency * 0.5)); 
    }

    // Determine Outcome
    const effectiveSuccessRate = isOutage ? 0.05 : config.baseSuccessRate;
    const success = Math.random() < effectiveSuccessRate;
    
    // Calculate final latency
    const baseLatencyVariance = (Math.random() - 0.5) * 200;
    const failureLatencyPenalty = success ? 0 : 400;
    const latency = Math.floor(config.baseLatency + baseLatencyVariance + congestionLatency + failureLatencyPenalty);

    const newTxn: Transaction = {
      id: `TXN-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
      timestamp: Date.now(),
      bankId: selectedId,
      success,
      latency,
      isRerouted,
      originalBankId: isRerouted ? originalTargetId : undefined,
      retryAttempt: retryNum
    };

    setTransactions(prev => [...prev.slice(-99), newTxn]);

    if (isManual) {
        if (success) {
            setCheckoutStatus('success');
            setCheckoutRetryCount(0);
        } else {
            setCheckoutStatus('failed');
            setCheckoutRetryCount(prev => prev + 1);
        }
    }
  };

  const handleManualPay = (amount: number) => {
    if (checkoutStatus === 'success') {
        setCheckoutStatus('idle'); // Reset
        return;
    }
    processTransaction(true, checkoutRetryCount);
  };

  // --- AI Governance Logic ---
  const checkForAnomalies = async () => {
      if (approvalRequest) return;

      // Check for a failing bank that DOES NOT already have a reroute rule
      // We prioritize checking the default bank ('HDFC') first if it's failing
      const failingBank = currentBankStats.find(b => b.successRate < 0.45 && !rerouteRules.has(b.id));
      
      if (failingBank) {
          const proposal = await generateActionProposal(failingBank.id, currentBankStats);
          setApprovalRequest(proposal);
      }
  };

  const handleApplyReroute = (targetBank: BankId) => {
      if (!approvalRequest) return;
      setRerouteRules(prev => new Map(prev).set(approvalRequest.failingBank, targetBank));
      setApprovalRequest(null);
  };

  const handleClearRule = (bankId: BankId) => {
      setRerouteRules(prev => {
          const next = new Map(prev);
          next.delete(bankId);
          return next;
      });
  };

  const handleRejectProposal = () => {
      setApprovalRequest(null);
  };

  // --- Simulation Engine ---
  const runTick = useCallback(async () => {
    tickRef.current += 1;

    // Traffic Generation Logic:
    // If we have outages (system stress), increase random traffic (panic retries/system noise)
    const baseTrafficProbability = 0.4; // 40% chance of txn per tick normal
    const stressTrafficProbability = activeOutageCount > 0 ? 0.8 : 0.0; // Higher chance if outage
    
    if (Math.random() < (baseTrafficProbability + (stressTrafficProbability * 0.5))) {
        processTransaction(false);
    }

    if (tickRef.current % 5 === 0) {
        checkForAnomalies();
    }
    
    if (tickRef.current % 60 === 0 && transactions.length > MIN_TXNS_FOR_ANALYSIS) {
        setIsAnalyzing(true);
        analyzePaymentHealth(transactions.slice(-analysisWindowSize)).then(res => {
            setAiAnalysis(res);
            setIsAnalyzing(false);
        });
    }

  }, [transactions, rerouteRules, outages, activeOutageCount, analysisWindowSize, approvalRequest]);

  useEffect(() => {
    let interval: number;
    if (isRunning) {
      interval = window.setInterval(runTick, SIMULATION_TICK_MS);
    }
    return () => clearInterval(interval);
  }, [isRunning, runTick]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transactions]);

  // --- Handlers for UI ---
  const toggleOutage = (id: BankId) => {
    setOutages(prev => ({ ...prev, [id]: !prev[id] }));
    // When toggling, force a burst of transactions to immediately reflect the change in stats
    // This makes the AI "feel" faster
    setTimeout(() => {
        processTransaction(false);
        processTransaction(false);
    }, 100);
  };

  const updateSuccessRate = (id: BankId, rate: number) => {
    setBankConfigs(prev => ({
      ...prev,
      [id]: { ...prev[id], baseSuccessRate: rate / 100 }
    }));
  };

  const resetData = () => {
    setTransactions([]);
    setRerouteRules(new Map());
    setAiAnalysis(null);
    setInvestigationReports({});
    setCheckoutStatus('idle');
    setCheckoutRetryCount(0);
    setApprovalRequest(null);
    setOutages({ HDFC: false, ICICI: false, SBI: false, AXIS: false });
    tickRef.current = 0;
  };

  const handleExplainIssue = async (id: BankId) => {
    setInvestigationReports(prev => ({ ...prev, [id]: { text: '', loading: true } }));
    const stats = currentBankStats.find(s => s.id === id);
    if (stats) {
      const explanation = await explainRootCause(stats);
      setInvestigationReports(prev => ({ ...prev, [id]: { text: explanation, loading: false } }));
    }
  };

  // Helper to get active route for HDFC (default store bank)
  const activeCheckoutRoute = rerouteRules.has('HDFC') ? rerouteRules.get('HDFC') : 'HDFC';
  const isCheckoutRerouted = rerouteRules.has('HDFC');

  return (
    <div className="min-h-screen flex flex-col bg-[#020617] text-slate-200 font-sans">
      
      {/* Top Navigation */}
      <nav className={`h-16 glass border-b transition-colors duration-500 px-8 flex items-center justify-between sticky top-0 z-50 ${activeOutageCount > 0 ? 'border-red-500/30 bg-red-900/10' : 'border-white/5'}`}>
        <div className="flex items-center gap-3">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center accent-glow transition-colors ${activeOutageCount > 0 ? 'bg-red-600 animate-pulse' : 'bg-blue-600'}`}>
            <Waves size={18} className="text-white fill-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">PayGate</h1>
          </div>
        </div>
        <div className="flex items-center gap-4">
             {activeOutageCount > 0 && (
                 <div className="flex items-center gap-2 px-3 py-1 bg-red-500/20 rounded-full border border-red-500/30 animate-pulse">
                     <AlertTriangle size={12} className="text-red-400" />
                     <span className="text-xs font-bold text-red-400">NETWORK UNSTABLE</span>
                 </div>
             )}
             <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
                <div className={`w-2 h-2 rounded-full ${isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-slate-600'}`} />
                BACKEND CONNECTED
             </div>
        </div>
      </nav>

      <main className="flex-1 p-8 grid grid-cols-12 gap-8 max-w-[1920px] mx-auto w-full">
        
        {/* LEFT COLUMN: Consumer Simulation & Controls (4 Cols) */}
        <div className="col-span-12 xl:col-span-4 space-y-8">
            
            {/* 1. The Manual Checkout Widget */}
            <div className="space-y-4">
                <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500 flex items-center gap-2">
                    <CreditCard size={14} /> Live Simulation
                </h2>
                <CheckoutWidget 
                    onPay={handleManualPay} 
                    status={checkoutStatus} 
                    retryCount={checkoutRetryCount}
                    activeRoute={activeCheckoutRoute}
                    isRerouted={isCheckoutRerouted}
                />
            </div>

            {/* 2. Chaos Controls */}
            <div className={`glass rounded-3xl p-6 border transition-all duration-500 ${activeOutageCount > 0 ? 'border-red-500/30 shadow-lg shadow-red-900/20' : 'border-white/5'}`}>
                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500 flex items-center gap-2">
                        <Settings2 size={14} /> Network Sabotage
                    </h2>
                    {activeOutageCount > 0 && <span className="text-[10px] font-bold text-red-400 bg-red-500/10 px-2 py-1 rounded">SYSTEM STRESS ACTIVE</span>}
                </div>
                
                <div className="space-y-6">
                    {BANK_LIST.map(id => (
                        <div key={id} className="space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: STATIC_BANKS[id].color }} />
                                    <span className="text-sm font-bold text-slate-300">{id}</span>
                                </div>
                                <button 
                                    onClick={() => toggleOutage(id)}
                                    className={`relative p-2 rounded-lg transition-all overflow-hidden ${
                                        outages[id] 
                                        ? 'bg-red-500 text-white shadow-lg shadow-red-500/30 w-24' 
                                        : 'bg-slate-800 text-slate-500 hover:text-red-400 w-12'
                                    }`}
                                >
                                    <div className="flex items-center justify-center gap-2">
                                        <Flame size={14} className={outages[id] ? 'animate-bounce' : ''} />
                                        {outages[id] && <span className="text-[10px] font-bold">CRITICAL</span>}
                                    </div>
                                </button>
                            </div>
                            <input 
                                type="range" min="0" max="100" 
                                value={outages[id] ? 0 : bankConfigs[id].baseSuccessRate * 100}
                                disabled={outages[id]}
                                onChange={(e) => updateSuccessRate(id, parseInt(e.target.value))}
                                className={`w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500 ${outages[id] ? 'opacity-30' : ''}`}
                            />
                        </div>
                    ))}
                    <button onClick={resetData} className="w-full py-3 rounded-xl border border-white/10 text-xs font-bold text-slate-400 hover:bg-white/5 transition-all">
                        RESET SIMULATION
                    </button>
                </div>
            </div>

        </div>


        {/* RIGHT COLUMN: Ops Dashboard (8 Cols) */}
        <div className="col-span-12 xl:col-span-8 space-y-6">
            
            {/* Latency Wave Chart */}
            <div className="glass p-6 rounded-3xl border border-white/5">
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                        <Activity size={14} /> Latency Waves (Real-time)
                    </h3>
                    <div className="flex gap-2">
                         <span className={`text-[10px] px-2 py-1 rounded transition-colors ${activeOutageCount > 0 ? 'bg-red-500/20 text-red-300' : 'bg-slate-800 text-slate-400'}`}>
                             {activeOutageCount > 0 ? 'Congestion Detected' : 'Live Feed'}
                         </span>
                    </div>
                </div>
                <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartData}>
                            <defs>
                                <linearGradient id="colorLatency" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor={activeOutageCount > 0 ? "#ef4444" : "#3b82f6"} stopOpacity={0.4}/>
                                    <stop offset="95%" stopColor={activeOutageCount > 0 ? "#ef4444" : "#3b82f6"} stopOpacity={0}/>
                                </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                            <XAxis dataKey="name" hide />
                            <YAxis hide domain={[0, 3000]} />
                            <Tooltip 
                                contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '12px', fontSize: '12px' }}
                                itemStyle={{ color: '#cbd5e1' }}
                                labelStyle={{ display: 'none' }}
                                formatter={(value) => [`${value}ms`, 'Latency']}
                            />
                            <Area 
                                type="monotone" 
                                dataKey="latency" 
                                stroke={activeOutageCount > 0 ? "#ef4444" : "#3b82f6"} 
                                strokeWidth={2}
                                fillOpacity={1} 
                                fill="url(#colorLatency)" 
                                isAnimationActive={true}
                                animationDuration={300}
                            />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* AI Governance Alert (Strategic Option Selector) */}
            {approvalRequest && (
                <div className="bg-gradient-to-br from-indigo-900/50 to-slate-900/50 border border-indigo-500/30 rounded-3xl p-8 animate-in slide-in-from-top-4 shadow-2xl relative overflow-hidden backdrop-blur-xl">
                    <div className="absolute top-0 right-0 p-8 opacity-5">
                        <BrainCircuit size={200} className="text-white" />
                    </div>
                    
                    <div className="relative z-10">
                        <div className="flex items-center gap-4 mb-6">
                            <div className="w-12 h-12 rounded-2xl bg-indigo-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
                                <Siren className="text-white" size={24} />
                            </div>
                            <div>
                                <h2 className="text-2xl font-bold text-white">Critical Failure Detected: {approvalRequest.failingBank}</h2>
                                <p className="text-indigo-200/70 text-sm mt-1">
                                    {approvalRequest.analysis}
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 mb-6">
                             {approvalRequest.options.map((option, idx) => (
                                 <button 
                                    key={idx}
                                    onClick={() => handleApplyReroute(option.bankId)}
                                    className="group relative flex flex-col items-start p-5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 hover:border-emerald-400/50 transition-all text-left"
                                 >
                                     <div className="absolute top-4 right-4">
                                         <div className="w-4 h-4 rounded-full border border-white/20 group-hover:bg-emerald-400 group-hover:border-emerald-400 transition-colors" />
                                     </div>
                                     <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded mb-3 ${
                                         option.strategy === 'Stability' ? 'bg-emerald-500/20 text-emerald-300' :
                                         option.strategy === 'Performance' ? 'bg-blue-500/20 text-blue-300' :
                                         'bg-purple-500/20 text-purple-300'
                                     }`}>
                                         {option.strategy} Strategy
                                     </span>
                                     <div className="flex items-center gap-2 text-xl font-bold text-white mb-1">
                                         Reroute to {option.bankId}
                                         <ArrowRight size={16} className="text-slate-500 group-hover:text-emerald-400 group-hover:translate-x-1 transition-all" />
                                     </div>
                                     <p className="text-xs text-slate-400">{option.reason}</p>
                                     <div className="mt-4 w-full bg-white/5 rounded-full h-1 overflow-hidden">
                                         <div className="h-full bg-emerald-500" style={{ width: `${option.confidence}%` }} />
                                     </div>
                                     <span className="text-[10px] text-slate-500 mt-1">{option.confidence}% Match</span>
                                 </button>
                             ))}
                        </div>

                        <div className="flex justify-end">
                            <button 
                                onClick={handleRejectProposal}
                                className="px-6 py-3 text-slate-400 hover:text-white text-sm font-bold transition-colors"
                            >
                                IGNORE ALERT
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Metrics Cards */}
            <div className="grid grid-cols-2 gap-6">
                <StatsCard 
                  label="Network Success Rate" 
                  value={`${systemMetrics.sr.toFixed(1)}%`} 
                  icon={<ShieldCheck className="text-emerald-400" size={20} />}
                  trend={systemMetrics.sr > 90 ? 'up' : 'down'}
                />
                <StatsCard 
                  label="Avg Latency" 
                  value={`${systemMetrics.lat.toFixed(0)}ms`} 
                  icon={<Activity className="text-blue-400" size={20} />}
                  trend={systemMetrics.lat < 800 ? 'up' : 'down'}
                />
            </div>

            {/* Bank Matrix */}
            <div className="grid grid-cols-2 gap-4">
              {currentBankStats.map(stats => {
                const activeRuleTarget = rerouteRules.get(stats.id);
                // Calculate if this bank is being congested by OTHER outages
                const isSufferingCongestion = activeOutageCount > 0 && !outages[stats.id];
                
                return (
                <div key={stats.id} className={`glass p-4 rounded-2xl border transition-all relative overflow-hidden ${activeRuleTarget ? 'border-amber-500/30' : 'border-white/5'} ${outages[stats.id] ? 'bg-red-500/5' : ''}`}>
                  {/* Reroute Overlay */}
                  {activeRuleTarget && (
                      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm z-20 flex flex-col items-center justify-center text-center p-4">
                          <div className="flex items-center gap-3 text-amber-500 mb-2">
                              <Split size={24} />
                              <span className="font-bold">TRAFFIC REROUTED</span>
                          </div>
                          <div className="flex items-center gap-2 text-white font-bold text-lg mb-4">
                              {stats.id} <ChevronRight size={16} className="text-slate-500" /> {activeRuleTarget}
                          </div>
                          <button 
                            onClick={() => handleClearRule(stats.id)}
                            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black font-bold rounded-lg text-xs flex items-center gap-2 transition-all"
                          >
                              <Undo2 size={14} /> RESTORE TRAFFIC
                          </button>
                      </div>
                  )}

                  <div className="flex justify-between items-start mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold text-white shadow-lg" style={{ backgroundColor: STATIC_BANKS[stats.id].color }}>
                        {stats.id[0]}
                      </div>
                      <div>
                        <div className="font-bold text-slate-200">{STATIC_BANKS[stats.id].name}</div>
                        <div className="flex gap-2">
                            {outages[stats.id] ? (
                                <span className="text-[10px] font-bold bg-red-500/20 text-red-400 px-2 py-0.5 rounded-full border border-red-500/20">OUTAGE</span>
                            ) : (
                                <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-500/20">ACTIVE</span>
                            )}
                            {isSufferingCongestion && (
                                <span className="text-[10px] font-bold bg-orange-500/20 text-orange-400 px-2 py-0.5 rounded-full border border-orange-500/20">HIGH LOAD</span>
                            )}
                        </div>
                      </div>
                    </div>
                    <button onClick={() => handleExplainIssue(stats.id)} className="p-2 hover:bg-white/10 rounded-lg text-slate-500 hover:text-blue-400 transition-colors">
                        {investigationReports[stats.id]?.loading ? <RefreshCw size={14} className="animate-spin" /> : <Search size={14} />}
                    </button>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4 mb-2">
                      <div>
                          <p className="text-[10px] uppercase text-slate-500 font-bold">Success</p>
                          <p className={`text-xl font-mono font-bold ${stats.successRate < 0.6 ? 'text-red-400' : 'text-slate-200'}`}>{(stats.successRate * 100).toFixed(0)}%</p>
                      </div>
                      <div>
                          <p className="text-[10px] uppercase text-slate-500 font-bold">Latency</p>
                          <div className="flex items-center gap-2">
                             <p className={`text-xl font-mono font-bold ${stats.avgLatency > 1500 ? 'text-amber-400' : 'text-slate-200'}`}>
                                 {stats.avgLatency.toFixed(0)}<span className="text-xs text-slate-500 ml-1">ms</span>
                             </p>
                             {isSufferingCongestion && <ArrowRight size={12} className="text-orange-400 rotate-[-45deg]" />}
                          </div>
                      </div>
                  </div>

                  {investigationReports[stats.id]?.text && (
                      <div className="mt-2 text-[10px] text-blue-300 bg-blue-500/10 p-2 rounded-lg border border-blue-500/20">
                          {investigationReports[stats.id].text}
                      </div>
                  )}
                </div>
              )})}
            </div>
            
            {/* Live Transaction Log */}
            <div className="glass rounded-3xl overflow-hidden border border-white/5">
                <div className="px-6 py-4 bg-white/5 border-b border-white/5 flex justify-between items-center">
                    <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                        <History size={14} /> Transaction Stream
                    </h3>
                </div>
                <div ref={scrollRef} className="h-48 overflow-y-auto p-2 space-y-1">
                    {transactions.slice().reverse().map(t => (
                        <div key={t.id} className="flex items-center justify-between p-2 rounded-lg hover:bg-white/5 transition-colors text-xs font-mono">
                             <div className="flex items-center gap-3">
                                <span className="text-slate-600 w-16">{t.id.split('-')[1]}</span>
                                <span className={`font-bold ${t.success ? 'text-emerald-400' : 'text-red-400'}`}>
                                    {t.success ? 'SUCCESS' : 'FAILED'}
                                </span>
                                {t.isRerouted && (
                                    <span className="text-[9px] bg-amber-500/10 text-amber-400 px-1.5 rounded border border-amber-500/20">
                                        REROUTED
                                    </span>
                                )}
                             </div>
                             <div className="flex items-center gap-4 text-slate-500">
                                <span>{t.bankId}</span>
                                <span className={`${t.latency > 1500 ? 'text-orange-400' : ''}`}>{t.latency}ms</span>
                             </div>
                        </div>
                    ))}
                </div>
            </div>

        </div>
      </main>
    </div>
  );
};

export default App;
