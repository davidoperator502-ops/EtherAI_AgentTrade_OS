/**
 * ETHERAI TRADE JOURNAL API
 * ==========================
 * Endpoints REST para Trade Journal
 * 
 * GET  /api/journal          - Obtener trades
 * GET  /api/journal/metrics  - Obtener métricas
 * GET  /api/journal/ranking  - Ranking de símbolos
 * GET  /api/journal/export   - Exportar CSV
 * GET  /api/journal/report   - Generar reporte PDF
 * POST /api/journal/log      - Registrar trade manualmente
 * 
 * @author EtherAI Lead AI Architect
 * @date 2026-04-25
 */

import express from 'express';
import tradeJournalService from '../services/tradeJournalService.js';

const router = express.Router();

/**
 * GET /api/journal
 * Obtiene lista de trades con filtros
 */
router.get('/', async (req, res) => {
  try {
    const {
      limit = '100',
      offset = '0',
      symbol,
      side,
      status,
      mode,
      days,
      startDate,
      endDate
    } = req.query;

    const options = {
      limit: parseInt(limit),
      offset: parseInt(offset)
    };

    if (symbol) options.symbol = symbol;
    if (side) options.side = side;
    if (status) options.status = status;
    if (mode) options.mode = mode;
    if (days) options.days = parseInt(days);
    if (startDate) options.startDate = new Date(startDate).getTime();
    if (endDate) options.endDate = new Date(endDate).getTime();

    const trades = await tradeJournalService.getTrades(options);

    res.json({
      success: true,
      data: trades,
      count: trades.length,
      pagination: {
        limit: options.limit,
        offset: options.offset
      }
    });
  } catch (error) {
    console.error('[API/JOURNAL] ❌ Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/journal/:id
 * Obtiene un trade específico
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const trade = await tradeJournalService.getTrade(id);

    if (!trade) {
      return res.status(404).json({
        success: false,
        error: 'Trade no encontrado'
      });
    }

    res.json({
      success: true,
      data: trade
    });
  } catch (error) {
    console.error('[API/JOURNAL] ❌ Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/journal/metrics/summary
 * Obtiene métricas resumidas
 */
router.get('/metrics/summary', async (req, res) => {
  try {
    const { days = '30', symbol } = req.query;
    const options = {
      days: parseInt(days)
    };
    if (symbol) options.symbol = symbol;

    const metrics = await tradeJournalService.getMetrics(parseInt(days));

    res.json({
      success: true,
      data: metrics,
      period: `${days} días`
    });
  } catch (error) {
    console.error('[API/JOURNAL] ❌ Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/journal/ranking/symbols
 * Obtiene ranking de símbolos
 */
router.get('/ranking/symbols', async (req, res) => {
  try {
    const { days = '30', limit = '20' } = req.query;
    const options = {
      days: parseInt(days),
      limit: parseInt(limit)
    };

    const ranking = await tradeJournalService.getSymbolRankings(days);

    res.json({
      success: true,
      data: ranking
    });
  } catch (error) {
    console.error('[API/JOURNAL] ❌ Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/journal/analysis/days
 * Obtiene análisis por día de la semana
 */
router.get('/analysis/days', async (req, res) => {
  try {
    const { days = '90' } = req.query;
    const analysis = await tradeJournalService.getDayOfWeekAnalysis(parseInt(days));

    res.json({
      success: true,
      data: analysis
    });
  } catch (error) {
    console.error('[API/JOURNAL] ❌ Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/journal/export/csv
 * Exporta trades a CSV
 */
router.get('/export/csv', async (req, res) => {
  try {
    const options = {};
    
    if (req.query.symbol) options.symbol = req.query.symbol;
    if (req.query.days) options.days = parseInt(req.query.days);
    if (req.query.status) options.status = req.query.status;

    const result = await tradeJournalService.exportToCSV(options);

    if (!result.success) {
      return res.status(404).json(result);
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.send(result.data);
  } catch (error) {
    console.error('[API/JOURNAL] ❌ Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/journal/export/excel
 * Exporta trades para Excel (JSON con arrays)
 */
router.get('/export/excel', async (req, res) => {
  try {
    const options = {};
    
    if (req.query.symbol) options.symbol = req.query.symbol;
    if (req.query.days) options.days = parseInt(req.query.days);
    if (req.query.status) options.status = req.query.status;

    const result = await tradeJournalService.exportToExcel(options);

    if (!result.success) {
      return res.status(404).json(result);
    }

    res.json({
      success: true,
      data: result.data,
      filename: result.filename,
      count: result.count
    });
  } catch (error) {
    console.error('[API/JOURNAL] ❌ Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/journal/report/pdf
 * Genera reporte completo
 */
router.get('/report/pdf', async (req, res) => {
  try {
    const { days = '30' } = req.query;
    const report = await tradeJournalService.generatePDFReport({ days: parseInt(days) });

    res.json(report);
  } catch (error) {
    console.error('[API/JOURNAL] ❌ Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/journal/log
 * Registra un trade manualmente
 */
router.post('/log', async (req, res) => {
  try {
    const tradeData = req.body;

    if (!tradeData.symbol || !tradeData.side) {
      return res.status(400).json({
        success: false,
        error: 'Se requiere symbol y side'
      });
    }

    const journalEntry = await tradeJournalService.logTrade(tradeData);

    res.json({
      success: true,
      data: journalEntry
    });
  } catch (error) {
    console.error('[API/JOURNAL] ❌ Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * PATCH /api/journal/:id
 * Actualiza un trade existente
 */
router.patch('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const updatedTrade = await tradeJournalService.updateTrade(id, updateData);

    if (!updatedTrade) {
      return res.status(404).json({
        success: false,
        error: 'Trade no encontrado'
      });
    }

    res.json({
      success: true,
      data: updatedTrade
    });
  } catch (error) {
    console.error('[API/JOURNAL] ❌ Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

export default router;