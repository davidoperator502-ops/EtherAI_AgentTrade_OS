import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createChart, CrosshairMode, IChartApi, ISeriesApi, CandlestickSeries, LineSeries, HistogramSeries, CandlestickData, LineData, HistogramData, Time } from 'lightweight-charts';
import { Play, Pause, RotateCcw, Lock, Zap, TrendingUp, TrendingDown, X, Crown, ChevronRight, Trophy, Target, AlertTriangle, DollarSign, Clock, Brain, Sparkles } from 'lucide-react';

interface KLine {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

interface Trade {
  time: number;
  side: 'LONG' | 'SHORT';
  entryPrice: number;
  exitPrice?: number;
  netPnl?: number;
}

interface Mission {
  id: number;
  name: string;
  description: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | 'EXPERT';
  isLocked: boolean;
  icon: string;
}

const FTX_CRASH_DATA: KLine[] = [
  { time: 1668134400, open: 16800, high: 17200, low: 16500, close: 17000, volume: 1250 },
  { time: 1668138000, open: 17000, high: 17450, low: 16900, close: 17300, volume: 1480 },
  { time: 1668141600, open: 17300, high: 17500, low: 17100, close: 17200, volume: 1320 },
  { time: 1668145200, open: 17200, high: 17350, low: 16900, close: 17000, volume: 1650 },
  { time: 1668148800, open: 17000, high: 17100, low: 16700, close: 16800, volume: 1890 },
  { time: 1668152400, open: 16800, high: 16950, low: 16500, close: 16600, volume: 2100 },
  { time: 1668156000, open: 16600, high: 16700, low: 16200, close: 16300, volume: 2450 },
  { time: 1668159600, open: 16300, high: 16450, low: 16000, close: 16100, volume: 2780 },
  { time: 1668163200, open: 16100, high: 16200, low: 15800, close: 15900, volume: 3100 },
  { time: 1668166800, open: 15900, high: 16000, low: 15600, close: 15700, volume: 3450 },
  { time: 1668170400, open: 15700, high: 15800, low: 15400, close: 15500, volume: 3800 },
  { time: 1668174000, open: 15500, high: 15600, low: 15200, close: 15300, volume: 4200 },
  { time: 1668177600, open: 15300, high: 15400, low: 14900, close: 15000, volume: 4650 },
  { time: 1668181200, open: 15000, high: 15100, low: 14600, close: 14700, volume: 5100 },
  { time: 1668184800, open: 14700, high: 14800, low: 14300, close: 14400, volume: 5600 },
  { time: 1668188400, open: 14400, high: 14500, low: 14000, close: 14100, volume: 6100 },
  { time: 1668192000, open: 14100, high: 14200, low: 13700, close: 13800, volume: 6700 },
  { time: 1668195600, open: 13800, high: 13900, low: 13400, close: 13500, volume: 7300 },
  { time: 1668199200, open: 13500, high: 13600, low: 13100, close: 13200, volume: 7900 },
  { time: 1668202800, open: 13200, high: 13300, low: 12800, close: 12900, volume: 8500 },
  { time: 1668206400, open: 12900, high: 13000, low: 12500, close: 12600, volume: 9100 },
  { time: 1668210000, open: 12600, high: 12700, low: 12200, close: 12300, volume: 9700 },
  { time: 1668213600, open: 12300, high: 12400, low: 11900, close: 12000, volume: 10400 },
  { time: 1668217200, open: 12000, high: 12100, low: 11600, close: 11700, volume: 11000 },
  { time: 1668220800, open: 11700, high: 11800, low: 11300, close: 11400, volume: 11600 },
  { time: 1668224400, open: 11400, high: 11500, low: 11000, close: 11100, volume: 12200 },
  { time: 1668228000, open: 11100, high: 11200, low: 10700, close: 10800, volume: 12800 },
  { time: 1668231600, open: 10800, high: 10900, low: 10400, close: 10500, volume: 13400 },
  { time: 1668235200, open: 10500, high: 10600, low: 10100, close: 10200, volume: 14000 },
  { time: 1668238800, open: 10200, high: 10300, low: 9800, close: 9900, volume: 14600 },
  { time: 1668242400, open: 9900, high: 10000, low: 9500, close: 9600, volume: 15200 },
  { time: 1668246000, open: 9600, high: 9700, low: 9200, close: 9300, volume: 15800 },
  { time: 1668249600, open: 9300, high: 9400, low: 8900, close: 9000, volume: 16400 },
  { time: 1668253200, open: 9000, high: 9100, low: 8600, close: 8700, volume: 17000 },
  { time: 1668256800, open: 8700, high: 8800, low: 8300, close: 8400, volume: 17600 },
  { time: 1668260400, open: 8400, high: 8500, low: 8000, close: 8100, volume: 18200 },
  { time: 1668264000, open: 8100, high: 8200, low: 7700, close: 7800, volume: 18800 },
  { time: 1668267600, open: 7800, high: 7900, low: 7400, close: 7500, volume: 19400 },
  { time: 1668271200, open: 7500, high: 7600, low: 7100, close: 7200, volume: 20000 },
  { time: 1668274800, open: 7200, high: 7300, low: 6800, close: 6900, volume: 20600 },
  { time: 1668278400, open: 6900, high: 7000, low: 6500, close: 6600, volume: 21200 },
  { time: 1668282000, open: 6600, high: 6700, low: 6200, close: 6300, volume: 21800 },
  { time: 1668285600, open: 6300, high: 6400, low: 5900, close: 6000, volume: 22400 },
  { time: 1668289200, open: 6000, high: 6100, low: 5600, close: 5700, volume: 23000 },
  { time: 1668292800, open: 5700, high: 5800, low: 5300, close: 5400, volume: 23600 },
  { time: 1668296400, open: 5400, high: 5500, low: 5000, close: 5100, volume: 24200 },
  { time: 1668300000, open: 5100, high: 5200, low: 4700, close: 4800, volume: 24800 },
  { time: 1668303600, open: 4800, high: 4900, low: 4400, close: 4500, volume: 25400 },
  { time: 1668307200, open: 4500, high: 4600, low: 4100, close: 4200, volume: 26000 },
  { time: 1668310800, open: 4200, high: 4300, low: 3800, close: 3900, volume: 26600 },
  { time: 1668314400, open: 3900, high: 4000, low: 3500, close: 3600, volume: 27200 },
  { time: 1668318000, open: 3600, high: 3700, low: 3200, close: 3300, volume: 27800 },
  { time: 1668321600, open: 3300, high: 3400, low: 2900, close: 3000, volume: 28400 },
  { time: 1668325200, open: 3000, high: 3100, low: 2600, close: 2700, volume: 29000 },
  { time: 1668328800, open: 2700, high: 2800, low: 2300, close: 2400, volume: 29600 },
  { time: 1668332400, open: 2400, high: 2500, low: 2000, close: 2100, volume: 30200 },
  { time: 1668336000, open: 2100, high: 2200, low: 1700, close: 1800, volume: 30800 },
  { time: 1668339600, open: 1800, high: 1900, low: 1400, close: 1500, volume: 31400 },
  { time: 1668343200, open: 1500, high: 1600, low: 1100, close: 1200, volume: 32000 },
  { time: 1668346800, open: 1200, high: 1300, low: 800, close: 900, volume: 32600 },
  { time: 1668350400, open: 900, high: 1000, low: 500, close: 600, volume: 33200 },
  { time: 1668354000, open: 600, high: 700, low: 300, close: 400, volume: 33800 },
  { time: 1668357600, open: 400, high: 500, low: 200, close: 300, volume: 34400 },
  { time: 1668361200, open: 300, high: 800, low: 200, close: 700, volume: 35000 },
  { time: 1668364800, open: 700, high: 1500, low: 600, close: 1400, volume: 34000 },
  { time: 1668368400, open: 1400, high: 2500, low: 1300, close: 2400, volume: 32000 },
  { time: 1668372000, open: 2400, high: 3500, low: 2300, close: 3400, volume: 30000 },
  { time: 1668375600, open: 3400, high: 4500, low: 3300, close: 4400, volume: 28000 },
  { time: 1668379200, open: 4400, high: 5500, low: 4300, close: 5400, volume: 26000 },
  { time: 1668382800, open: 5400, high: 6500, low: 5300, close: 6400, volume: 24000 },
  { time: 1668386400, open: 6400, high: 7500, low: 6300, close: 7400, volume: 22000 },
  { time: 1668390000, open: 7400, high: 8500, low: 7300, close: 8400, volume: 20000 },
  { time: 1668393600, open: 8400, high: 9500, low: 8300, close: 9400, volume: 18000 },
  { time: 1668397200, open: 9400, high: 10500, low: 9300, close: 10400, volume: 16000 },
  { time: 1668400800, open: 10400, high: 11500, low: 10300, close: 11400, volume: 14000 },
  { time: 1668404400, open: 11400, high: 12500, low: 11300, close: 12400, volume: 12000 },
  { time: 1668408000, open: 12400, high: 13500, low: 12300, close: 13400, volume: 10000 },
  { time: 1668411600, open: 13400, high: 14500, low: 13300, close: 14400, volume: 9000 },
  { time: 1668415200, open: 14400, high: 15400, low: 14300, close: 15300, volume: 8000 },
  { time: 1668418800, open: 15300, high: 16300, low: 15200, close: 16200, volume: 7000 },
  { time: 1668422400, open: 16200, high: 17200, low: 16100, close: 17100, volume: 6000 },
  { time: 1668426000, open: 17100, high: 18100, low: 17000, close: 18000, volume: 5500 },
  { time: 1668429600, open: 18000, high: 19000, low: 17900, close: 18900, volume: 5000 },
  { time: 1668433200, open: 18900, high: 19900, low: 18800, close: 19800, volume: 4500 },
  { time: 1668436800, open: 19800, high: 20800, low: 19700, close: 20700, volume: 4000 },
  { time: 1668440400, open: 20700, high: 21700, low: 20600, close: 21600, volume: 3800 },
  { time: 1668444000, open: 21600, high: 22600, low: 21500, close: 22500, volume: 3600 },
  { time: 1668447600, open: 22500, high: 23500, low: 22400, close: 23400, volume: 3400 },
  { time: 1668451200, open: 23400, high: 24400, low: 23300, close: 24300, volume: 3200 },
  { time: 1668454800, open: 24300, high: 25300, low: 24200, close: 25200, volume: 3000 },
  { time: 1668458400, open: 25200, high: 26200, low: 25100, close: 26100, volume: 2800 },
  { time: 1668462000, open: 26100, high: 27100, low: 26000, close: 27000, volume: 2600 },
  { time: 1668465600, open: 27000, high: 28000, low: 26900, close: 27900, volume: 2400 },
  { time: 1668469200, open: 27900, high: 28900, low: 27800, close: 28800, volume: 2200 },
  { time: 1668472800, open: 28800, high: 29800, low: 28700, close: 29700, volume: 2000 },
  { time: 1668476400, open: 29700, high: 30700, low: 29600, close: 30600, volume: 1800 },
  { time: 1668480000, open: 30600, high: 31600, low: 30500, close: 31500, volume: 1600 },
  { time: 1668483600, open: 31500, high: 32500, low: 31400, close: 32400, volume: 1400 },
  { time: 1668487200, open: 32400, high: 33400, low: 32300, close: 33300, volume: 1200 },
  { time: 1668490800, open: 33300, high: 34300, low: 33200, close: 34200, volume: 1000 },
  { time: 1668494400, open: 34200, high: 35200, low: 34100, close: 35100, volume: 900 },
  { time: 1668498000, open: 35100, high: 36100, low: 35000, close: 36000, volume: 800 },
  { time: 1668501600, open: 36000, high: 37000, low: 35900, close: 36900, volume: 700 },
  { time: 1668505200, open: 36900, high: 37900, low: 36800, close: 37800, volume: 600 },
  { time: 1668508800, open: 37800, high: 38800, low: 37700, close: 38700, volume: 500 },
  { time: 1668512400, open: 38700, high: 39700, low: 38600, close: 39600, volume: 450 },
  { time: 1668516000, open: 39600, high: 40600, low: 39500, close: 40500, volume: 400 },
  { time: 1668519600, open: 40500, high: 41500, low: 40400, close: 41400, volume: 350 },
  { time: 1668523200, open: 41400, high: 42400, low: 41300, close: 42300, volume: 300 },
  { time: 1668526800, open: 42300, high: 43300, low: 42200, close: 43200, volume: 280 },
  { time: 1668530400, open: 43200, high: 44200, low: 43100, close: 44100, volume: 260 },
  { time: 1668534000, open: 44100, high: 45100, low: 44000, close: 45000, volume: 240 },
  { time: 1668537600, open: 45000, high: 46000, low: 44900, close: 45900, volume: 220 },
  { time: 1668541200, open: 45900, high: 46900, low: 45800, close: 46800, volume: 200 },
  { time: 1668544800, open: 46800, high: 47800, low: 46700, close: 47700, volume: 180 },
  { time: 1668548400, open: 47700, high: 48700, low: 47600, close: 48600, volume: 160 },
  { time: 1668552000, open: 48600, high: 49600, low: 48500, close: 49500, volume: 140 },
  { time: 1668555600, open: 49500, high: 50500, low: 49400, close: 50400, volume: 120 },
  { time: 1668559200, open: 50400, high: 51400, low: 50300, close: 51300, volume: 100 },
  { time: 1668562800, open: 51300, high: 52300, low: 51200, close: 52200, volume: 90 },
  { time: 1668566400, open: 52200, high: 53200, low: 52100, close: 53100, volume: 80 },
  { time: 1668570000, open: 53100, high: 54100, low: 53000, close: 54000, volume: 70 },
  { time: 1668573600, open: 54000, high: 55000, low: 53900, close: 54900, volume: 60 },
  { time: 1668577200, open: 54900, high: 55900, low: 54800, close: 55800, volume: 50 },
  { time: 1668580800, open: 55800, high: 56800, low: 55700, close: 56700, volume: 45 },
  { time: 1668584400, open: 56700, high: 57700, low: 56600, close: 57600, volume: 40 },
  { time: 1668588000, open: 57600, high: 58600, low: 57500, close: 58500, volume: 35 },
  { time: 1668591600, open: 58500, high: 59500, low: 58400, close: 59400, volume: 30 },
  { time: 1668595200, open: 59400, high: 60400, low: 59300, close: 60300, volume: 28 },
  { time: 1668598800, open: 60300, high: 61300, low: 60200, close: 61200, volume: 26 },
  { time: 1668602400, open: 61200, high: 62200, low: 61100, close: 62100, volume: 24 },
  { time: 1668606000, open: 62100, high: 63100, low: 62000, close: 63000, volume: 22 },
  { time: 1668609600, open: 63000, high: 64000, low: 62900, close: 63900, volume: 20 },
  { time: 1668613200, open: 63900, high: 64900, low: 63800, close: 64800, volume: 18 },
  { time: 1668616800, open: 64800, high: 65800, low: 64700, close: 65700, volume: 16 },
  { time: 1668620400, open: 65700, high: 66700, low: 65600, close: 66600, volume: 14 },
  { time: 1668624000, open: 66600, high: 67600, low: 66500, close: 67500, volume: 12 },
  { time: 1668627600, open: 67500, high: 68500, low: 67400, close: 68400, volume: 10 },
  { time: 1668631200, open: 68400, high: 69400, low: 68300, close: 69300, volume: 9 },
  { time: 1668634800, open: 69300, high: 70300, low: 69200, close: 70200, volume: 8 },
  { time: 1668638400, open: 70200, high: 71200, low: 70100, close: 71100, volume: 7 },
  { time: 1668642000, open: 71100, high: 72100, low: 71000, close: 72000, volume: 6 },
  { time: 1668645600, open: 72000, high: 73000, low: 71900, close: 72900, volume: 5 },
  { time: 1668649200, open: 72900, high: 73900, low: 72800, close: 73800, volume: 4 },
  { time: 1668652800, open: 73800, high: 74800, low: 73700, close: 74700, volume: 3 },
  { time: 1668656400, open: 74700, high: 75700, low: 74600, close: 75600, volume: 2 },
  { time: 1668660000, open: 75600, high: 76600, low: 75500, close: 76500, volume: 1 },
  { time: 1668663600, open: 76500, high: 77500, low: 76400, close: 77400, volume: 1 },
  { time: 1668667200, open: 77400, high: 78400, low: 77300, close: 78300, volume: 1 },
  { time: 1668670800, open: 78300, high: 79300, low: 78200, close: 79200, volume: 1 },
  { time: 1668674400, open: 79200, high: 80200, low: 79100, close: 80100, volume: 1 },
  { time: 1668678000, open: 80100, high: 81100, low: 80000, close: 81000, volume: 1 },
  { time: 1668681600, open: 81000, high: 82000, low: 80900, close: 81900, volume: 1 },
  { time: 1668685200, open: 81900, high: 82900, low: 81800, close: 82800, volume: 1 },
  { time: 1668688800, open: 82800, high: 83800, low: 82700, close: 83700, volume: 1 },
  { time: 1668692400, open: 83700, high: 84700, low: 83600, close: 84600, volume: 1 },
  { time: 1668696000, open: 84600, high: 85600, low: 84500, close: 85500, volume: 1 },
  { time: 1668699600, open: 85500, high: 86500, low: 85400, close: 86400, volume: 1 },
  { time: 1668703200, open: 86400, high: 87400, low: 86300, close: 87300, volume: 1 },
  { time: 1668706800, open: 87300, high: 88300, low: 87200, close: 88200, volume: 1 },
  { time: 1668710400, open: 88200, high: 89200, low: 88100, close: 89100, volume: 1 },
  { time: 1668714000, open: 89100, high: 90100, low: 89000, close: 90000, volume: 1 },
  { time: 1668717600, open: 90000, high: 91000, low: 89900, close: 90900, volume: 1 },
  { time: 1668721200, open: 90900, high: 91900, low: 90800, close: 91800, volume: 1 },
  { time: 1668724800, open: 91800, high: 92800, low: 91700, close: 92700, volume: 1 },
  { time: 1668728400, open: 92700, high: 93700, low: 92600, close: 93600, volume: 1 },
  { time: 1668732000, open: 93600, high: 94600, low: 93500, close: 94500, volume: 1 },
  { time: 1668735600, open: 94500, high: 95500, low: 94400, close: 95400, volume: 1 },
  { time: 1668739200, open: 95400, high: 96400, low: 95300, close: 96300, volume: 1 },
  { time: 1668742800, open: 96300, high: 97300, low: 96200, close: 97200, volume: 1 },
  { time: 1668746400, open: 97200, high: 98200, low: 97100, close: 98100, volume: 1 },
  { time: 1668750000, open: 98100, high: 99100, low: 98000, close: 99000, volume: 1 },
  { time: 1668753600, open: 99000, high: 100000, low: 98900, close: 99900, volume: 1 },
  { time: 1668757200, open: 99900, high: 100900, low: 99800, close: 100800, volume: 1 },
  { time: 1668760800, open: 100800, high: 101800, low: 100700, close: 101700, volume: 1 },
  { time: 1668764400, open: 101700, high: 102700, low: 101600, close: 102600, volume: 1 },
  { time: 1668768000, open: 102600, high: 103600, low: 102500, close: 103500, volume: 1 },
  { time: 1668771600, open: 103500, high: 104500, low: 103400, close: 104400, volume: 1 },
  { time: 1668775200, open: 104400, high: 105400, low: 104300, close: 105300, volume: 1 },
  { time: 1668778800, open: 105300, high: 106300, low: 105200, close: 106200, volume: 1 },
  { time: 1668782400, open: 106200, high: 107200, low: 106100, close: 107100, volume: 1 },
  { time: 1668786000, open: 107100, high: 108100, low: 107000, close: 108000, volume: 1 },
  { time: 1668789600, open: 108000, high: 109000, low: 107900, close: 108900, volume: 1 },
  { time: 1668793200, open: 108900, high: 109900, low: 108800, close: 109800, volume: 1 },
  { time: 1668796800, open: 109800, high: 110800, low: 109700, close: 110700, volume: 1 },
  { time: 1668800400, open: 110700, high: 111700, low: 110600, close: 111600, volume: 1 },
  { time: 1668804000, open: 111600, high: 112600, low: 111500, close: 112500, volume: 1 },
  { time: 1668807600, open: 112500, high: 113500, low: 112400, close: 113400, volume: 1 },
  { time: 1668811200, open: 113400, high: 114400, low: 113300, close: 114300, volume: 1 },
  { time: 1668814800, open: 114300, high: 115300, low: 114200, close: 115200, volume: 1 },
  { time: 1668818400, open: 115200, high: 116200, low: 115100, close: 116100, volume: 1 },
  { time: 1668822000, open: 116100, high: 117100, low: 116000, close: 117000, volume: 1 },
  { time: 1668825600, open: 117000, high: 118000, low: 116900, close: 117900, volume: 1 },
  { time: 1668829200, open: 117900, high: 118900, low: 117800, close: 118800, volume: 1 },
  { time: 1668832800, open: 118800, high: 119800, low: 118700, close: 119700, volume: 1 },
  { time: 1668836400, open: 119700, high: 120700, low: 119600, close: 120600, volume: 1 },
  { time: 1668840000, open: 120600, high: 121600, low: 120500, close: 121500, volume: 1 },
  { time: 1668843600, open: 121500, high: 122500, low: 121400, close: 122400, volume: 1 },
  { time: 1668847200, open: 122400, high: 123400, low: 122300, close: 123300, volume: 1 },
  { time: 1668850800, open: 123300, high: 124300, low: 123200, close: 124200, volume: 1 },
  { time: 1668854400, open: 124200, high: 125200, low: 124100, close: 125100, volume: 1 },
  { time: 1668858000, open: 125100, high: 126100, low: 125000, close: 126000, volume: 1 },
  { time: 1668861600, open: 126000, high: 127000, low: 125900, close: 126900, volume: 1 },
  { time: 1668865200, open: 126900, high: 127900, low: 126800, close: 127800, volume: 1 },
  { time: 1668868800, open: 127800, high: 128800, low: 127700, close: 128700, volume: 1 },
  { time: 1668872400, open: 128700, high: 129700, low: 128600, close: 129600, volume: 1 },
  { time: 1668876000, open: 129600, high: 130600, low: 129500, close: 130500, volume: 1 },
  { time: 1668879600, open: 130500, high: 131500, low: 130400, close: 131400, volume: 1 },
  { time: 1668883200, open: 131400, high: 132400, low: 131300, close: 132300, volume: 1 },
  { time: 1668886800, open: 132300, high: 133300, low: 132200, close: 133200, volume: 1 },
  { time: 1668890400, open: 133200, high: 134200, low: 133100, close: 134100, volume: 1 },
  { time: 1668894000, open: 134100, high: 135100, low: 134000, close: 135000, volume: 1 },
  { time: 1668897600, open: 135000, high: 136000, low: 134900, close: 135900, volume: 1 },
  { time: 1668901200, open: 135900, high: 136900, low: 135800, close: 136800, volume: 1 },
  { time: 1668904800, open: 136800, high: 137800, low: 136700, close: 137700, volume: 1 },
  { time: 1668908400, open: 137700, high: 138700, low: 137600, close: 138600, volume: 1 },
  { time: 1668912000, open: 138600, high: 139600, low: 138500, close: 139500, volume: 1 },
  { time: 1668915600, open: 139500, high: 140500, low: 139400, close: 140400, volume: 1 },
  { time: 1668919200, open: 140400, high: 141400, low: 140300, close: 141300, volume: 1 },
  { time: 1668922800, open: 141300, high: 142300, low: 141200, close: 142200, volume: 1 },
  { time: 1668926400, open: 142200, high: 143200, low: 142100, close: 143100, volume: 1 },
  { time: 1668930000, open: 143100, high: 144100, low: 143000, close: 144000, volume: 1 },
  { time: 1668933600, open: 144000, high: 145000, low: 143900, close: 144900, volume: 1 },
  { time: 1668937200, open: 144900, high: 145900, low: 144800, close: 145800, volume: 1 },
  { time: 1668940800, open: 145800, high: 146800, low: 145700, close: 146700, volume: 1 },
  { time: 1668944400, open: 146700, high: 147700, low: 146600, close: 147600, volume: 1 },
  { time: 1668948000, open: 147600, high: 148600, low: 147500, close: 148500, volume: 1 },
  { time: 1668951600, open: 148500, high: 149500, low: 148400, close: 149400, volume: 1 },
  { time: 1668955200, open: 149400, high: 150400, low: 149300, close: 150300, volume: 1 },
  { time: 1668958800, open: 150300, high: 151300, low: 150200, close: 151200, volume: 1 },
  { time: 1668962400, open: 151200, high: 152200, low: 151100, close: 152100, volume: 1 },
  { time: 1668966000, open: 152100, high: 153100, low: 152000, close: 153000, volume: 1 },
  { time: 1668969600, open: 153000, high: 154000, low: 152900, close: 153900, volume: 1 },
  { time: 1668973200, open: 153900, high: 154900, low: 153800, close: 154800, volume: 1 },
  { time: 1668976800, open: 154800, high: 155800, low: 154700, close: 155700, volume: 1 },
  { time: 1668980400, open: 155700, high: 156700, low: 155600, close: 156600, volume: 1 },
  { time: 1668984000, open: 156600, high: 157600, low: 156500, close: 157500, volume: 1 },
  { time: 1668987600, open: 157500, high: 158500, low: 157400, close: 158400, volume: 1 },
  { time: 1668991200, open: 158400, high: 159400, low: 158300, close: 159300, volume: 1 },
  { time: 1668994800, open: 159300, high: 160300, low: 159200, close: 160200, volume: 1 },
  { time: 1668998400, open: 160200, high: 161200, low: 160100, close: 161100, volume: 1 },
  { time: 1669002000, open: 161100, high: 162100, low: 161000, close: 162000, volume: 1 },
  { time: 1669005600, open: 162000, high: 163000, low: 161900, close: 162900, volume: 1 },
  { time: 1669009200, open: 162900, high: 163900, low: 162800, close: 163800, volume: 1 },
  { time: 1669012800, open: 163800, high: 164800, low: 163700, close: 164700, volume: 1 },
  { time: 1669016400, open: 164700, high: 165700, low: 164600, close: 165600, volume: 1 },
  { time: 1669020000, open: 165600, high: 166600, low: 165500, close: 166500, volume: 1 },
  { time: 1669023600, open: 166500, high: 167500, low: 166400, close: 167400, volume: 1 },
  { time: 1669027200, open: 167400, high: 168400, low: 167300, close: 168300, volume: 1 },
  { time: 1669030800, open: 168300, high: 169300, low: 168200, close: 169200, volume: 1 },
  { time: 1669034400, open: 169200, high: 170200, low: 169100, close: 170100, volume: 1 },
  { time: 1669038000, open: 170100, high: 171100, low: 170000, close: 171000, volume: 1 },
  { time: 1669041600, open: 171000, high: 172000, low: 170900, close: 171900, volume: 1 },
  { time: 1669045200, open: 171900, high: 172900, low: 171800, close: 172800, volume: 1 },
  { time: 1669048800, open: 172800, high: 173800, low: 172700, close: 173700, volume: 1 },
  { time: 1669052400, open: 173700, high: 174700, low: 173600, close: 174600, volume: 1 },
  { time: 1669056000, open: 174600, high: 175600, low: 174500, close: 175500, volume: 1 },
  { time: 1669059600, open: 175500, high: 176500, low: 175400, close: 176400, volume: 1 },
  { time: 1669063200, open: 176400, high: 177400, low: 176300, close: 177300, volume: 1 },
  { time: 1669066800, open: 177300, high: 178300, low: 177200, close: 178200, volume: 1 },
  { time: 1669070400, open: 178200, high: 179200, low: 178100, close: 179100, volume: 1 },
  { time: 1669074000, open: 179100, high: 180100, low: 179000, close: 180000, volume: 1 },
  { time: 1669077600, open: 180000, high: 181000, low: 179900, close: 180900, volume: 1 },
  { time: 1669081200, open: 180900, high: 181900, low: 180800, close: 181800, volume: 1 },
  { time: 1669084800, open: 181800, high: 182800, low: 181700, close: 182700, volume: 1 },
  { time: 1669088400, open: 182700, high: 183700, low: 182600, close: 183600, volume: 1 },
  { time: 1669092000, open: 183600, high: 184600, low: 183500, close: 184500, volume: 1 },
  { time: 1669095600, open: 184500, high: 185500, low: 184400, close: 185400, volume: 1 },
  { time: 1669099200, open: 185400, high: 186400, low: 185300, close: 186300, volume: 1 },
  { time: 1669102800, open: 186300, high: 187300, low: 186200, close: 187200, volume: 1 },
  { time: 1669106400, open: 187200, high: 188200, low: 187100, close: 188100, volume: 1 },
  { time: 1669110000, open: 188100, high: 189100, low: 188000, close: 189000, volume: 1 },
  { time: 1669113600, open: 189000, high: 190000, low: 188900, close: 189900, volume: 1 },
  { time: 1669117200, open: 189900, high: 190900, low: 189800, close: 190800, volume: 1 },
  { time: 1669120800, open: 190800, high: 191800, low: 190700, close: 191700, volume: 1 },
  { time: 1669124400, open: 191700, high: 192700, low: 191600, close: 192600, volume: 1 },
  { time: 1669128000, open: 192600, high: 193600, low: 192500, close: 193500, volume: 1 },
  { time: 1669131600, open: 193500, high: 194500, low: 193400, close: 194400, volume: 1 },
  { time: 1669135200, open: 194400, high: 195400, low: 194300, close: 195300, volume: 1 },
  { time: 1669138800, open: 195300, high: 196300, low: 195200, close: 196200, volume: 1 },
  { time: 1669142400, open: 196200, high: 197200, low: 196100, close: 197100, volume: 1 },
];

const AI_OPTIMAL_TRADES = [
  { time: 1668134400, side: 'SHORT', entryPrice: 17000, exitPrice: 15300, pnl: 1700 },
  { time: 1668177600, side: 'SHORT', entryPrice: 15000, exitPrice: 12900, pnl: 2100 },
  { time: 1668213600, side: 'SHORT', entryPrice: 12300, exitPrice: 10200, pnl: 2100 },
  { time: 1668256800, side: 'SHORT', entryPrice: 8400, exitPrice: 6600, pnl: 1800 },
  { time: 1668300000, side: 'SHORT', entryPrice: 5100, exitPrice: 3000, pnl: 2100 },
  { time: 1668343200, side: 'LONG', entryPrice: 1200, exitPrice: 5400, pnl: 4200 },
  { time: 1668386400, side: 'LONG', entryPrice: 7400, exitPrice: 11400, pnl: 4000 },
  { time: 1668429600, side: 'LONG', entryPrice: 18000, exitPrice: 27000, pnl: 9000 },
  { time: 1668472800, side: 'LONG', entryPrice: 36000, exitPrice: 54000, pnl: 18000 },
  { time: 1668516000, side: 'LONG', entryPrice: 63000, exitPrice: 84000, pnl: 21000 },
  { time: 1668559200, side: 'LONG', entryPrice: 100800, exitPrice: 126000, pnl: 25200 },
  { time: 1668602400, side: 'LONG', entryPrice: 138600, exitPrice: 168300, pnl: 29700 },
];

const MISSIONS: Mission[] = [
  { id: 1, name: "FTX Crash Survival", description: "Supervive el colapso más grande de la historia cripto", difficulty: "EASY", isLocked: false, icon: "💀" },
  { id: 2, name: "Bull Run Asimétrico", description: "Captura el rebound post-crash con momentum", difficulty: "MEDIUM", isLocked: true, icon: "🐂" },
  { id: 3, name: "Flash Crash BTC", description: "Navega la volatilidad extrema en minutos", difficulty: "MEDIUM", isLocked: true, icon: "⚡" },
  { id: 4, name: "Liquidation Cascade", description: "Evita ser liquidado durante cascadas de margen", difficulty: "HARD", isLocked: true, icon: "🌊" },
  { id: 5, name: " Whale Hunt", description: "Siguelo institucionales en dark pools", difficulty: "HARD", isLocked: true, icon: "🐋" },
  { id: 6, name: "Regime Change", description: "Transiciona de bull a bear sin pérdidas", difficulty: "EXPERT", isLocked: true, icon: "🔄" },
  { id: 7, name: "Arbitrage Hunter", description: "Explota diferenciales de precio entre exchanges", difficulty: "EXPERT", isLocked: true, icon: "⚖️" },
  { id: 8, name: "Macro Event Storm", description: "Opera durante anuncios macroeconómicos", difficulty: "EXPERT", isLocked: true, icon: "🌐" },
];

const INITIAL_CAPITAL = 10000;

export default function WarRoomView() {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candlestickSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [capital, setCapital] = useState(INITIAL_CAPITAL);
  const [currentPosition, setCurrentPosition] = useState<{ side: 'LONG' | 'SHORT'; entryPrice: number } | null>(null);
  const [userTrades, setUserTrades] = useState<Trade[]>([]);
  const [showAIMarkers, setShowAIMarkers] = useState(false);
  const [showEndModal, setShowEndModal] = useState(false);
  const [showMissionSelect, setShowMissionSelect] = useState(false);
  const [selectedMission, setSelectedMission] = useState<Mission>(MISSIONS[0]);
  const [showLockedModal, setShowLockedModal] = useState(false);
  
  const playbackRef = useRef<NodeJS.Timeout | null>(null);
  const currentDataRef = useRef<KLine[]>([]);

  const currentCandle = FTX_CRASH_DATA[currentIndex];
  const currentPrice = currentCandle?.close || 0;
  
  const calculateUnrealizedPnl = useCallback(() => {
    if (!currentPosition || !currentCandle) return 0;
    const priceChange = currentPosition.side === 'LONG' 
      ? currentCandle.close - currentPosition.entryPrice
      : currentPosition.entryPrice - currentCandle.close;
    return priceChange * 100;
  }, [currentPosition, currentCandle]);

  const unrealizedPnl = calculateUnrealizedPnl();
  const totalPnl = userTrades.reduce((sum, t) => sum + (t.netPnl || 0), 0) + unrealizedPnl;

  useEffect(() => {
    if (!chartContainerRef.current) return;

    if (chartRef.current) {
      chartRef.current.remove();
    }

    const chart = createChart(chartContainerRef.current, {
      layout: { 
        background: { color: '#000000' }, 
        textColor: '#8E8E93',
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif'
      },
      grid: { 
        vertLines: { color: '#1a1a1a', style: 1 }, 
        horzLines: { color: '#1a1a1a', style: 1 } 
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { 
        borderColor: '#2C2C2E',
        scaleMargins: { top: 0.05, bottom: 0.2 }
      },
      timeScale: { 
        borderColor: '#2C2C2E', 
        timeVisible: true,
        secondsVisible: false,
        barSpacing: 4,
        rightOffset: 12,
      },
      handleScroll: { mouseWheel: false, pressedMouseMove: false, horzTouchDrag: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false, pinch: false, axisPressedMouseMove: false },
    });
    chartRef.current = chart;

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#32D74B', 
      downColor: '#FF453A', 
      borderVisible: false, 
      wickUpColor: '#32D74B', 
      wickDownColor: '#FF453A',
      visible: true
    });
    candlestickSeriesRef.current = candlestickSeries as ISeriesApi<'Candlestick'>;

    const volumeSeries = chart.addSeries(HistogramSeries, {
      color: '#64D2FF',
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });
    volumeSeriesRef.current = volumeSeries as ISeriesApi<'Histogram'>;
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    const initData = FTX_CRASH_DATA.slice(0, 1);
    currentDataRef.current = initData;
    
    const candleData: CandlestickData<Time>[] = initData.map(k => ({
      time: k.time as Time,
      open: k.open,
      high: k.high,
      low: k.low,
      close: k.close
    }));
    candlestickSeriesRef.current.setData(candleData);

    const volumeData: HistogramData<Time>[] = initData.map(k => ({
      time: k.time as Time,
      value: k.volume || 0,
      color: k.close >= k.open ? '#64D2FF40' : '#FF453A40'
    }));
    volumeSeriesRef.current.setData(volumeData);

    chart.timeScale().fitContent();

    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ 
          width: chartContainerRef.current.clientWidth,
          height: chartContainerRef.current.clientHeight 
        });
      }
    };
    window.addEventListener('resize', handleResize);
    handleResize();

    return () => {
      window.removeEventListener('resize', handleResize);
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (isPlaying && currentIndex < FTX_CRASH_DATA.length - 1) {
      const interval = 1000 / playbackSpeed;
      playbackRef.current = setInterval(() => {
        setCurrentIndex(prev => {
          if (prev >= FTX_CRASH_DATA.length - 1) {
            setIsPlaying(false);
            handleSimulationEnd();
            return prev;
          }
          return prev + 1;
        });
      }, interval);
    }

    return () => {
      if (playbackRef.current) {
        clearInterval(playbackRef.current);
      }
    };
  }, [isPlaying, playbackSpeed]);

  useEffect(() => {
    if (currentIndex > 0 && candlestickSeriesRef.current && currentCandle) {
      const newCandle: CandlestickData<Time> = {
        time: currentCandle.time as Time,
        open: currentCandle.open,
        high: currentCandle.high,
        low: currentCandle.low,
        close: currentCandle.close
      };
      candlestickSeriesRef.current.update(newCandle);

      if (volumeSeriesRef.current) {
        const volData: HistogramData<Time> = {
          time: currentCandle.time as Time,
          value: currentCandle.volume || 0,
          color: currentCandle.close >= currentCandle.open ? '#64D2FF40' : '#FF453A40'
        };
        volumeSeriesRef.current.update(volData);
      }

      if (capital <= 0) {
        setIsPlaying(false);
        handleSimulationEnd();
      }
    }
  }, [currentIndex, currentCandle, capital]);

  const handleSimulationEnd = useCallback(() => {
    if (currentPosition) {
      const exitPrice = currentCandle?.close || 0;
      const pnl = currentPosition.side === 'LONG'
        ? (exitPrice - currentPosition.entryPrice) * 100
        : (currentPosition.entryPrice - exitPrice) * 100;
      const closedTrade: Trade = {
        time: currentCandle?.time || 0,
        side: currentPosition.side,
        entryPrice: currentPosition.entryPrice,
        exitPrice,
        netPnl: pnl
      };
      setUserTrades(prev => [...prev, closedTrade]);
      setCapital(prev => prev + pnl);
      setCurrentPosition(null);
    }

    setTimeout(() => {
      setShowAIMarkers(true);
      
      const markers = AI_OPTIMAL_TRADES.map(trade => ({
        time: trade.time as Time,
        position: trade.side === 'LONG' ? 'belowBar' : 'aboveBar',
        color: trade.side === 'LONG' ? '#00ff88' : '#ff3333',
        shape: trade.side === 'LONG' ? 'arrowUp' : 'arrowDown',
        size: 2,
        text: `AI ${trade.side}`
      }));

      try {
        if (candlestickSeriesRef.current && typeof (candlestickSeriesRef.current as any).setMarkers === 'function') {
          (candlestickSeriesRef.current as any).setMarkers(markers);
        }
      } catch (e) {
        console.warn('Error setting markers:', e);
      }

      setShowEndModal(true);
    }, 500);
  }, [currentPosition, currentCandle]);

  const handleStart = () => {
    setIsPlaying(true);
    setShowMissionSelect(false);
  };

  const handleReset = () => {
    setIsPlaying(false);
    setCurrentIndex(0);
    setCapital(INITIAL_CAPITAL);
    setCurrentPosition(null);
    setUserTrades([]);
    setShowAIMarkers(false);
    setShowEndModal(false);
    
    if (candlestickSeriesRef.current && volumeSeriesRef.current) {
      const initData = FTX_CRASH_DATA.slice(0, 1);
      const candleData: CandlestickData<Time>[] = initData.map(k => ({
        time: k.time as Time,
        open: k.open,
        high: k.high,
        low: k.low,
        close: k.close
      }));
      candlestickSeriesRef.current.setData(candleData);

      const volumeData: HistogramData<Time>[] = initData.map(k => ({
        time: k.time as Time,
        value: k.volume || 0,
        color: k.close >= k.open ? '#64D2FF40' : '#FF453A40'
      }));
      volumeSeriesRef.current.setData(volumeData);
    }
  };

  const handleLong = () => {
    if (!currentCandle || currentPosition) return;
    setCurrentPosition({ side: 'LONG', entryPrice: currentCandle.close });
  };

  const handleShort = () => {
    if (!currentCandle || currentPosition) return;
    setCurrentPosition({ side: 'SHORT', entryPrice: currentCandle.close });
  };

  const handleClose = () => {
    if (!currentPosition || !currentCandle) return;
    
    const exitPrice = currentCandle.close;
    const pnl = currentPosition.side === 'LONG'
      ? (exitPrice - currentPosition.entryPrice) * 100
      : (currentPosition.entryPrice - exitPrice) * 100;
    
    const closedTrade: Trade = {
      time: currentCandle.time,
      side: currentPosition.side,
      entryPrice: currentPosition.entryPrice,
      exitPrice,
      netPnl: pnl
    };
    
    setUserTrades(prev => [...prev, closedTrade]);
    setCapital(prev => Math.max(0, prev + pnl));
    setCurrentPosition(null);
  };

  const handleMissionClick = (mission: Mission) => {
    if (mission.isLocked) {
      setShowLockedModal(true);
    } else {
      setSelectedMission(mission);
      setShowMissionSelect(false);
    }
  };

  const aiTotalPnl = AI_OPTIMAL_TRADES.reduce((sum, t) => sum + t.pnl, 0);

  return (
    <div className="h-screen w-screen bg-[#050505] flex flex-col overflow-hidden text-white">
      {/* Header */}
      <div className="h-14 bg-[#0a0a0a] border-b border-[#222] flex items-center justify-between px-4 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-gradient-to-br from-[#00e5ff] to-[#0066ff] rounded-lg flex items-center justify-center">
            <Brain className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold font-mono text-[#00e5ff]">WAR ROOM</h1>
            <p className="text-[10px] text-gray-500 font-mono">ACADEMIA INTERACTIVA V186.1</p>
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowMissionSelect(true)}
            className="flex items-center gap-2 px-3 py-1.5 bg-[#1a1a1a] hover:bg-[#252525] border border-[#333] rounded-lg text-sm font-mono transition-colors"
          >
            <Target className="w-4 h-4 text-[#ffea00]" />
            MISIÓN: {selectedMission.name}
            <ChevronRight className="w-4 h-4 text-gray-500" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Chart Area */}
        <div className="flex-1 relative">
          <div ref={chartContainerRef} className="absolute inset-0" />
          
          {/* Chart Overlay Stats */}
          <div className="absolute top-4 left-4 flex gap-4">
            <div className="bg-[#0a0a0a]/90 backdrop-blur border border-[#222] rounded-lg p-3 font-mono">
              <div className="text-[10px] text-gray-500">PRECIO ACTUAL</div>
              <div className="text-xl font-bold text-white">${currentPrice.toFixed(2)}</div>
            </div>
            <div className="bg-[#0a0a0a]/90 backdrop-blur border border-[#222] rounded-lg p-3 font-mono">
              <div className="text-[10px] text-gray-500">VELA #</div>
              <div className="text-xl font-bold text-[#00e5ff]">{currentIndex + 1}/{FTX_CRASH_DATA.length}</div>
            </div>
          </div>

          {/* Mission Banner */}
          <div className="absolute top-4 right-4 bg-[#0a0a0a]/90 backdrop-blur border border-[#333] rounded-lg p-3 font-mono max-w-xs">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-2xl">{selectedMission.icon}</span>
              <div>
                <div className="text-xs text-gray-400">MISIÓN ACTIVA</div>
                <div className="text-sm font-bold text-white">{selectedMission.name}</div>
              </div>
            </div>
            <div className="text-[10px text-gray-500">{selectedMission.description}</div>
            <div className={`text-xs mt-2 font-bold ${
              selectedMission.difficulty === 'EASY' ? 'text-[#32D74B]' :
              selectedMission.difficulty === 'MEDIUM' ? 'text-[#FFD60A]' :
              selectedMission.difficulty === 'HARD' ? 'text-[#FF9500]' : 'text-[#FF453A]'
            }`}>
              {selectedMission.difficulty}
            </div>
          </div>
        </div>

        {/* HUD Panel */}
        <div className="w-80 bg-[#0a0a0a] border-l border-[#222] flex flex-col flex-shrink-0">
          {/* Capital Section */}
          <div className="p-4 border-b border-[#222]">
            <div className="text-[10px] text-gray-500 font-mono mb-1">CAPITAL VIRTUAL</div>
            <div className="text-3xl font-bold font-mono text-white">${capital.toFixed(2)}</div>
            <div className={`text-lg font-mono font-bold mt-1 ${totalPnl >= 0 ? 'text-[#32D74B]' : 'text-[#FF453A]'}`}>
              {totalPnl >= 0 ? '+' : ''}${totalPnl.toFixed(2)}
            </div>
          </div>

          {/* Position Info */}
          <div className="p-4 border-b border-[#222]">
            <div className="text-[10px] text-gray-500 font-mono mb-2">POSICIÓN ACTUAL</div>
            {currentPosition ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className={`px-2 py-1 rounded text-xs font-bold font-mono ${
                    currentPosition.side === 'LONG' ? 'bg-[#32D74B]/20 text-[#32D74B]' : 'bg-[#FF453A]/20 text-[#FF453A]'
                  }`}>
                    {currentPosition.side}
                  </span>
                  <span className="font-mono text-sm">@{currentPosition.entryPrice.toFixed(2)}</span>
                </div>
                <div className={`text-lg font-bold font-mono ${unrealizedPnl >= 0 ? 'text-[#32D74B]' : 'text-[#FF453A]'}`}>
                  {unrealizedPnl >= 0 ? '+' : ''}${unrealizedPnl.toFixed(2)}
                </div>
              </div>
            ) : (
              <div className="text-gray-500 font-mono text-sm">Sin posición abierta</div>
            )}
          </div>

          {/* Trading Buttons */}
          <div className="p-4 flex-1">
            <div className="text-[10px] text-gray-500 font-mono mb-3">ÓRDENES TÁCTICAS</div>
            <div className="grid grid-cols-1 gap-3">
              <button
                onClick={handleLong}
                disabled={!!currentPosition || isPlaying}
                className="w-full py-4 bg-[#32D74B]/20 hover:bg-[#32D74B]/30 border border-[#32D74B] rounded-xl flex items-center justify-center gap-2 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <TrendingUp className="w-6 h-6 text-[#32D74B]" />
                <span className="text-xl font-bold text-[#32D74B]">LONG</span>
              </button>
              <button
                onClick={handleShort}
                disabled={!!currentPosition || isPlaying}
                className="w-full py-4 bg-[#FF453A]/20 hover:bg-[#FF453A]/30 border border-[#FF453A] rounded-xl flex items-center justify-center gap-2 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <TrendingDown className="w-6 h-6 text-[#FF453A]" />
                <span className="text-xl font-bold text-[#FF453A]">SHORT</span>
              </button>
              <button
                onClick={handleClose}
                disabled={!currentPosition || isPlaying}
                className="w-full py-4 bg-[#8E8E93]/20 hover:bg-[#8E8E93]/30 border border-[#8E8E93] rounded-xl flex items-center justify-center gap-2 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <X className="w-6 h-6 text-[#8E8E93]" />
                <span className="text-xl font-bold text-[#8E8E93]">CLOSE</span>
              </button>
            </div>
          </div>

          {/* Playback Controls */}
          <div className="p-4 border-t border-[#222]">
            <div className="text-[10px] text-gray-500 font-mono mb-3">CONTROL DE TIEMPO</div>
            <div className="flex items-center gap-2 mb-3">
              <button
                onClick={handleReset}
                className="p-3 bg-[#1a1a1a] hover:bg-[#252525] border border-[#333] rounded-lg transition-colors"
              >
                <RotateCcw className="w-5 h-5 text-gray-400" />
              </button>
              <button
                onClick={() => setIsPlaying(!isPlaying)}
                disabled={currentIndex >= FTX_CRASH_DATA.length - 1 || capital <= 0}
                className="flex-1 py-3 bg-[#00e5ff]/20 hover:bg-[#00e5ff]/30 border border-[#00e5ff] rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-30"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 text-[#00e5ff]" />
                ) : (
                  <Play className="w-5 h-5 text-[#00e5ff]" />
                )}
                <span className="text-[#00e5ff] font-bold font-mono">
                  {isPlaying ? 'PAUSE' : currentIndex === 0 ? 'START' : 'RESUME'}
                </span>
              </button>
            </div>
            <div className="flex gap-1">
              {[1, 5, 10].map(speed => (
                <button
                  key={speed}
                  onClick={() => setPlaybackSpeed(speed)}
                  className={`flex-1 py-2 rounded font-mono text-sm transition-colors ${
                    playbackSpeed === speed 
                      ? 'bg-[#ffea00]/20 border border-[#ffea00] text-[#ffea00]' 
                      : 'bg-[#1a1a1a] border border-[#333] text-gray-400 hover:text-white'
                  }`}
                >
                  {speed}x
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Mission Select Modal */}
      {showMissionSelect && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur flex items-center justify-center">
          <div className="bg-[#0a0a0a] border border-[#333] rounded-2xl p-6 w-[500px] max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold font-mono text-[#00e5ff]">SELECCIONAR MISIÓN</h2>
              <button onClick={() => setShowMissionSelect(false)} className="p-2 hover:bg-[#1a1a1a] rounded-lg">
                <X className="w-6 h-6 text-gray-400" />
              </button>
            </div>
            <div className="space-y-3">
              {MISSIONS.map(mission => (
                <button
                  key={mission.id}
                  onClick={() => handleMissionClick(mission)}
                  disabled={!mission.isLocked}
                  className={`w-full p-4 rounded-xl border transition-all flex items-center gap-4 ${
                    mission.isLocked 
                      ? 'bg-[#1a1a1a]/50 border-[#333] hover:border-[#ffea00]/50 cursor-pointer' 
                      : 'bg-[#1a1a1a] border-[#00e5ff]/50 hover:border-[#00e5ff] cursor-pointer'
                  }`}
                >
                  <span className="text-3xl">{mission.icon}</span>
                  <div className="flex-1 text-left">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white">{mission.name}</span>
                      {mission.isLocked && <Lock className="w-4 h-4 text-gray-500" />}
                    </div>
                    <div className="text-xs text-gray-500 mt-1">{mission.description}</div>
                  </div>
                  <div className={`text-xs font-bold font-mono px-2 py-1 rounded ${
                    mission.difficulty === 'EASY' ? 'bg-[#32D74B]/20 text-[#32D74B]' :
                    mission.difficulty === 'MEDIUM' ? 'bg-[#FFD60A]/20 text-[#FFD60A]' :
                    mission.difficulty === 'HARD' ? 'bg-[#FF9500]/20 text-[#FF9500]' : 'bg-[#FF453A]/20 text-[#FF453A]'
                  }`}>
                    {mission.difficulty}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Locked Mission Modal */}
      {showLockedModal && (
        <div className="fixed inset-0 z-[60] bg-black/90 backdrop-blur flex items-center justify-center">
          <div className="bg-[#0a0a0a] border-2 border-[#ffea00] rounded-2xl p-8 w-[450px] text-center">
            <div className="w-20 h-20 bg-[#ffea00]/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <Lock className="w-10 h-10 text-[#ffea00]" />
            </div>
            <h2 className="text-2xl font-bold font-mono text-white mb-2">MISIÓN BLOQUEADA</h2>
            <p className="text-gray-400 font-mono mb-6">
              Desbloquea esta misión y todas las demás con <span className="text-[#00e5ff]">EtherAI Sentinel Pro</span>
            </p>
            <button
              onClick={() => setShowLockedModal(false)}
              className="w-full py-4 bg-gradient-to-r from-[#00e5ff] to-[#0066ff] hover:from-[#00ccee] hover:to-[#0055dd] rounded-xl flex items-center justify-center gap-2 transition-all"
            >
              <Crown className="w-6 h-6 text-white" />
              <span className="text-xl font-bold text-white">DESBLOQUEAR SENTINEL PRO</span>
            </button>
            <p className="text-xs text-gray-500 mt-4 font-mono">$49/mes • Acceso ilimitado a todas las misiones</p>
          </div>
        </div>
      )}

      {/* AI Reveal Modal */}
      {showEndModal && (
        <div className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-xl flex items-center justify-center animate-fade-in">
          <div className="bg-[#0a0a0a] border-2 border-[#00e5ff] rounded-2xl p-8 w-[600px] relative overflow-hidden">
            {/* Animated background */}
            <div className="absolute inset-0 bg-gradient-to-br from-[#00e5ff]/5 to-transparent pointer-events-none" />
            
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-gradient-to-br from-[#00e5ff] to-[#0066ff] rounded-xl flex items-center justify-center">
                    <Sparkles className="w-6 h-6 text-white" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold font-mono text-white">SIMULACIÓN FINALIZADA</h2>
                    <p className="text-sm text-[#00e5ff] font-mono">ANÁLISIS FORENSE COMPLETO</p>
                  </div>
                </div>
              </div>

              {/* Results Comparison */}
              <div className="grid grid-cols-2 gap-4 mb-6">
                <div className="bg-[#1a1a1a] rounded-xl p-4 border border-[#333]">
                  <div className="text-xs text-gray-500 font-mono mb-2 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" /> TU RENDIMIENTO
                  </div>
                  <div className={`text-4xl font-bold font-mono ${totalPnl >= 0 ? 'text-[#32D74B]' : 'text-[#FF453A]'}`}>
                    {totalPnl >= 0 ? '+' : ''}${totalPnl.toFixed(2)}
                  </div>
                  <div className="text-xs text-gray-500 mt-2 font-mono">
                    {userTrades.length} operaciones ejecutadas
                  </div>
                </div>
                <div className="bg-[#1a1a1a] rounded-xl p-4 border-2 border-[#00e5ff]/50 relative overflow-hidden">
                  <div className="absolute inset-0 bg-[#00e5ff]/5" />
                  <div className="relative z-10">
                    <div className="text-xs text-gray-500 font-mono mb-2 flex items-center gap-2">
                      <Brain className="w-4 h-4 text-[#00e5ff]" /> ETHERAI SENTINEL
                    </div>
                    <div className="text-4xl font-bold font-mono text-[#00e5ff]">
                      +${aiTotalPnl.toLocaleString()}
                    </div>
                    <div className="text-xs text-[#00e5ff] mt-2 font-mono flex items-center gap-1">
                      <Zap className="w-3 h-3" /> {AI_OPTIMAL_TRADES.length} operaciones óptimas
                    </div>
                  </div>
                </div>
              </div>

              {/* Performance Diff */}
              <div className="bg-gradient-to-r from-[#FF453A]/10 to-[#32D74B]/10 rounded-xl p-4 mb-6 border border-[#333]">
                <div className="text-center">
                  <div className="text-sm text-gray-400 font-mono mb-1">DIFERENCIA DE RENDIMIENTO</div>
                  <div className="text-5xl font-bold font-mono text-white">
                    ${(aiTotalPnl - totalPnl).toLocaleString()}
                  </div>
                  <div className="text-sm text-gray-500 mt-2 font-mono">
                    La emoción humana cuesta dinero. El algoritmo no siente miedo.
                  </div>
                </div>
              </div>

              {/* CTA Button */}
              <button
                onClick={() => window.location.href = '/sentinel'}
                className="w-full py-5 bg-gradient-to-r from-[#00e5ff] via-[#00aaff] to-[#0066ff] hover:from-[#00ccee] hover:to-[#0055dd] rounded-xl flex items-center justify-center gap-3 transition-all shadow-lg shadow-[#00e5ff]/20"
              >
                <Crown className="w-7 h-7 text-white" />
                <span className="text-2xl font-bold text-white">DESBLOQUEAR ETHERAI SENTINEL PRO</span>
                <span className="text-lg text-white/80">$49/mes</span>
              </button>

              {/* Stats Row */}
              <div className="flex items-center justify-center gap-8 mt-6 pt-6 border-t border-[#222]">
                <div className="text-center">
                  <DollarSign className="w-5 h-5 text-[#32D74B] mx-auto mb-1" />
                  <div className="text-xs text-gray-500 font-mono">Protección de capital</div>
                </div>
                <div className="text-center">
                  <Trophy className="w-5 h-5 text-[#ffea00] mx-auto mb-1" />
                  <div className="text-xs text-gray-500 font-mono">50+ escenarios</div>
                </div>
                <div className="text-center">
                  <Target className="w-5 h-5 text-[#00e5ff] mx-auto mb-1" />
                  <div className="text-xs text-gray-500 font-mono">IA en tiempo real</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
