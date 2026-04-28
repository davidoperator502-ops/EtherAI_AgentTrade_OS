import { createRequire } from 'module';
const require = createRequire(import.meta.url);

if (typeof global.window === 'undefined') {
  global.window = global;
}
if (typeof global.navigator === 'undefined') {
  global.navigator = { userAgent: 'node.js' };
}

try {
  const MetaApi = require('metaapi.cloud-sdk');
  console.log('Require successful with polyfills');
  console.log('MetaApi keys:', Object.keys(MetaApi));
} catch (e) {
  console.error('Require failed:', e);
}
