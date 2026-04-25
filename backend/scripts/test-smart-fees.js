const sf = require('./src/utils/smartFees.js');
console.log('BTC taker:', sf.getSmartFeeRate('BTCUSDT', false));
console.log('BTC maker:', sf.getSmartFeeRate('BTCUSDT', true));
console.log('PERP:', sf.getSmartFeeRate('BTCUSDT_PERP', false));
console.log('BNB taker:', sf.getSmartFeeRate('BNBUSDT', false));
console.log('Fee 1000 USD:', sf.calculateFeeAmount(1000, 'BTCUSDT', false));
console.log('✅ smartFees module working!');