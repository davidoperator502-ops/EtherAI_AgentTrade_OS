import { z } from 'zod';

export const LiveProjectionSchema = z.object({
  time: z.string(),
  action: z.enum(['LONG', 'CLOSE', 'SHORT']),
  price_level: z.number(),
  probability: z.number().min(0).max(100),
  rr_ratio: z.number(),
  reason: z.string().max(80),
});

export const ConfidenceMatrixSchema = z.object({
  rebote: z.number().min(0).max(100),
  caida: z.number().min(0).max(100),
  consolidacion: z.number().min(0).max(100),
});

export const LivePredictiveBroadcastResponseSchema = z.object({
  current_price: z.number(),
  historical_summary: z.string(),
  live_projections: z.array(LiveProjectionSchema),
  confidence_matrix: ConfidenceMatrixSchema,
});

export const AssetSchema = z.object({
  id: z.string(),
  symbol: z.string(),
  name: z.string(),
  color: z.string(),
});

export const TimeframeSchema = z.object({
  value: z.string(),
  label: z.string(),
});

export const ChartDataPointSchema = z.object({
  time: z.string(),
  timestamp: z.number(),
  price: z.number(),
  volume: z.number().optional(),
  type: z.enum(['historical', 'projection']),
  displayTime: z.string().optional(),
  probability: z.number().optional(),
  action: z.string().optional(),
  upper: z.number().optional(),
  lower: z.number().optional(),
});

export type LiveProjection = z.infer<typeof LiveProjectionSchema>;
export type ConfidenceMatrix = z.infer<typeof ConfidenceMatrixSchema>;
export type LivePredictiveBroadcastResponse = z.infer<typeof LivePredictiveBroadcastResponseSchema>;
export type Asset = z.infer<typeof AssetSchema>;
export type Timeframe = z.infer<typeof TimeframeSchema>;
export type ChartDataPoint = z.infer<typeof ChartDataPointSchema>;
