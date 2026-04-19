#!/usr/bin/env bun
import analyst from "./src/agents/analystAgent.js"
await analyst.start()
setTimeout(()=>process.exit(0), 5000)
