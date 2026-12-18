const path = require('node:path');
const dotenv = require('dotenv');

const result = dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
if (result.error && result.error.code !== 'ENOENT') {
  throw result.error;
}
