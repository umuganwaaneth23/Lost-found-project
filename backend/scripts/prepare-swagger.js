const fs = require('node:fs');
const path = require('node:path');

const source = require('swagger-ui-dist/absolute-path')();
const target = path.resolve(__dirname, '../public/documentation/vendor');
fs.mkdirSync(target, { recursive: true });
for (const file of ['swagger-ui.css', 'swagger-ui-bundle.js', 'swagger-ui-bundle.js.LICENSE.txt', 'LICENSE', 'NOTICE']) {
  fs.copyFileSync(path.join(source, file), path.join(target, file));
}
