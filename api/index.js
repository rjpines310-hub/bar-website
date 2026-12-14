// Vercel serverless entry point. Every /api/* request (plus /sitemap.xml and /robots.txt)
// is rewritten here by vercel.json. The Express app is compiled to server/dist during the build.
const { createApp } = require('../server/dist/app');

module.exports = createApp();
