const test = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');
const { createCloudinaryImageStore } = require('../../src/storage');

test('Cloudinary storage requires all credentials together', () => {
  assert.equal(createCloudinaryImageStore({}), null);
  assert.throws(
    () => createCloudinaryImageStore({ CLOUDINARY_CLOUD_NAME: 'example' }),
    /Set CLOUDINARY_CLOUD_NAME/,
  );
});

test('Cloudinary storage uploads images and returns a secure URL', async () => {
  let configuration;
  let uploadOptions;
  const client = {
    config: (options) => { configuration = options; },
    uploader: {
      upload_stream: (options, callback) => {
        uploadOptions = options;
        const stream = new Writable({ write(chunk, encoding, done) { done(); } });
        stream.on('finish', () => callback(null, { secure_url: 'https://images.example/item.png' }));
        return stream;
      },
    },
  };
  const store = createCloudinaryImageStore({
    CLOUDINARY_CLOUD_NAME: 'cloud',
    CLOUDINARY_API_KEY: 'key',
    CLOUDINARY_API_SECRET: 'secret',
  }, client);

  assert.equal(await store(Buffer.from('image bytes')), 'https://images.example/item.png');
  assert.deepEqual(configuration, {
    cloud_name: 'cloud',
    api_key: 'key',
    api_secret: 'secret',
    secure: true,
  });
  assert.deepEqual(uploadOptions, { folder: 'claimback', resource_type: 'image' });
});
