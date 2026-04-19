#!/usr/bin/env bun
import { createOrchestrator } from '../backend/src/orchestrator/agentOrchestrator.js';

const run = async () => {
  console.log('🦅 Creando Orchestrator...');
  
  const orchestrator = await createOrchestrator();
  
  process.on('SIGINT', async () => {
    console.log('🛑 Cerrando...');
    await orchestrator.stop();
    process.exit(0);
  });
  
  process.on('SIGTERM', async () => {
    console.log('🛑 Cerrando...');
    await orchestrator.stop();
    process.exit(0);
  });
  
  await orchestrator.start();
  console.log('✅ Orchestrator iniciado');
  console.log('📊 Estado:', orchestrator.getStatus());
  
  setInterval(() => {
    console.log('📈 Estado actual:', orchestrator.getState());
  }, 15000);
};

run().catch(e => {
  console.error('Error fatal:', e.message);
  process.exit(1);
});