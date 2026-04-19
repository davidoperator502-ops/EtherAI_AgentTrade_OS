export class RiskEngine {
    static calculateDynamicMargin(balance, atr14 = 0) {
        const baseKelly = balance * 0.5;
        
        const volatilityFactor = atr14 > 0 ? Math.max(0.3, 1 - (atr14 / balance) * 0.02) : 1.0; 
        
        let calculatedMargin = baseKelly * volatilityFactor;
        
        calculatedMargin = Math.min(calculatedMargin, 50.00);
        
        return Math.max(calculatedMargin, 10.00); 
    }
}