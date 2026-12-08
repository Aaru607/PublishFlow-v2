require('dotenv').config();
const { createApp, bootstrap } = require('./app');

const app = createApp();

if (require.main === module) {
  const port = process.env.PORT || 5000;
  bootstrap()
    .then(() => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`PublishFlow API listening on http://0.0.0.0:${port}`);
      });
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}

module.exports = app;
