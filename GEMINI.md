# EtherAI AgentTrade OS - Workspace Instructions

## Execution Environment Mandate
**CRITICAL:** The tactical ecosystem (SmartLiveFire, RiskManager, Executor-LIVE, Analyst, etc.) must **NEVER** be executed on the local machine. The local environment is strictly a "Passive/Engineering" node used ONLY for coding, patching, and drafting new strategies. 

**ALL execution and operational tasks must occur on the Frankfurt server (`158.180.47.254`).**

To apply changes to the live environment, ALWAYS use the automated deployment script:
```bash
./deploy-to-frankfurt.sh
```
This script handles surgical syncing via `rsync` (safeguarding production `.env` files) and restarts the PM2 processes on the remote server automatically. Do not manually start PM2 processes locally unless explicitly requested for local unit testing isolated components.