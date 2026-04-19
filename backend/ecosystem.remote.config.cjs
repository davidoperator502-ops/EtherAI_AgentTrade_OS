module.exports = {
  apps: [
    // --- TUS 13 AGENTES ORIGINALES ---
    { name: "EtherAI-Backend", script: "./server.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "2G", env: { NODE_ENV: "production", PORT: 3001 }},
    { name: "EtherAI-Analyst", script: "./src/agents/analystAgent.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-Executor", script: "./src/agents/executorAgent.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-Hedging", script: "./src/agents/hedgingAgent.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-Institutional", script: "./src/agents/institutionalCapitalAgent.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-Operator", script: "./src/agents/operatorAgent.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-Optimizer", script: "./src/agents/optimizerAgent.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-Predictive", script: "./src/agents/predictiveIAAgent.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-RiskManager", script: "./src/agents/riskManager.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-Scout", script: "./src/agents/scoutAgent.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-SelfLearning", script: "./src/agents/selfLearningEngine.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-Sentinel", script: "./src/agents/sentinelAgent.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-Capital", script: "./src/agents/capitalAllocationAgent.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    
    // --- LA EXPANSIÓN: LOS 12 NUEVOS AGENTES ---
    { name: "EtherAI-WhaleTracker", script: "./src/agents/whaleTracker.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-SentimentNews", script: "./src/agents/sentimentNews.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-SocialPulse", script: "./src/agents/socialPulse.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-ArbitrageScanner", script: "./src/agents/arbitrageScanner.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-LiquiditySniper", script: "./src/agents/liquiditySniper.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-OptionsFlow", script: "./src/agents/optionsFlow.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-CorrelationEngine", script: "./src/agents/correlationEngine.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-VolatilityHunter", script: "./src/agents/volatilityHunter.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-FlashCrashGuardian", script: "./src/agents/flashCrashGuardian.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-PortfolioRebalancer", script: "./src/agents/portfolioRebalancer.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-OrderFlowTox", script: "./src/agents/orderFlowTox.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }},
    { name: "EtherAI-QuantumBacktester", script: "./src/agents/quantumBacktester.js", cwd: "/home/ubuntu/home/opc/etherai/backend", instances: 1, exec_mode: "fork", max_memory_restart: "1G", env: { NODE_ENV: "production" }}
  ]
};
