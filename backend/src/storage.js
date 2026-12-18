const cloudinary = require('cloudinary').v2;

const CLOUDINARY_KEYS = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];

function createCloudinaryImageStore(env = process.env, client = cloudinary) {
  const credentials = Object.fromEntries(CLOUDINARY_KEYS.map((key) => [key, env[key] || '']));
  const configured = Object.values(credentials).filter(Boolean).length;
  if (configured === 0) return null;
  if (configured !== CLOUDINARY_KEYS.length) {
    throw new Error('Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET together.');
  }

  client.config({
    cloud_name: credentials.CLOUDINARY_CLOUD_NAME,
    api_key: credentials.CLOUDINARY_API_KEY,
    api_secret: credentials.CLOUDINARY_API_SECRET,
    secure: true,
  });

  return (buffer) => new Promise((resolve, reject) => {
    const stream = client.uploader.upload_stream(
      { folder: 'claimback', resource_type: 'image' },
      (error, result) => {
        if (error) return reject(error);
        if (!result || !result.secure_url) {
          return reject(new Error('Cloudinary returned no secure image URL.'));
        }
        return resolve(result.secure_url);
      },
    );
    stream.end(buffer);
  });
}

module.exports = { createCloudinaryImageStore };
