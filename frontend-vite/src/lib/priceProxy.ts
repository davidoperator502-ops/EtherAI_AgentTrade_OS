const API_BASE = import.meta.env.VITE_API_URL || 'http://158.180.47.254:3001';

export const fetchPrice = async (symbol: string): Promise<number | null> => {
  try {
    const res = await fetch(`${API_BASE}/api/price/${symbol}`);
    if (res.ok) {
      const data = await res.json();
      return data.price;
    }
    return null;
  } catch (e) {
    console.error('[PriceProxy] Error:', e);
    return null;
  }
};

export const fetchPrices = async (symbols: string[]): Promise<Record<string, number>> => {
  try {
    const res = await fetch(`${API_BASE}/api/prices?symbols=${symbols.join(',')}`);
    if (res.ok) {
      const data = await res.json();
      const prices: Record<string, number> = {};
      for (const [sym, val] of Object.entries(data)) {
        if (val && typeof val === 'object' && 'price' in val) {
          prices[sym] = val.price;
        }
      }
      return prices;
    }
    return {};
  } catch (e) {
    console.error('[PriceProxy] Error:', e);
    return {};
  }
};

export const fetchKlines = async (symbol: string, interval = '1h', limit = 24): Promise<any[]> => {
  try {
    const res = await fetch(`${API_BASE}/api/ohlcv/${symbol}?interval=${interval}&limit=${limit}`);
    if (res.ok) {
      const data = await res.json();
      return data.klines || [];
    }
    return [];
  } catch (e) {
    console.error('[PriceProxy] Klines error:', e);
    return [];
  }
};