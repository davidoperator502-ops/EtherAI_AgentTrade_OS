const QRCode = require('qrcode');
const path = require('path');

const OUTPUT_PATH = path.join(__dirname, '..', 'public', 'qr-checkout.png');

QRCode.toFile(OUTPUT_PATH, 'https://etherai-foresight-api.vercel.app/pricing', {
  color: {
    dark: '#00ff88',
    light: '#00000000'
  },
  width: 512,
  margin: 2
}, (err) => {
  if (err) {
    console.error('Error generating QR:', err);
    process.exit(1);
  }
  console.log('QR generated:', OUTPUT_PATH);
});
