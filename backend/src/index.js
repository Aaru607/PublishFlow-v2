require('dotenv').config();
const { createApp, bootstrap } = require('./app');

const app = createApp();

if (require.main === module) {
  const port = process.env.PORT || 5000;
  bootstrap()
    .then(() => {
      app.listen(port, () => {
        console.log(`PublishFlow API listening on http://localhost:${port}`);
      });
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}

module.exports = app;
