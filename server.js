const express = require('express');
const webhookRouter = require('./routes/webhookRouter');
const { initScheduler } = require('./services/scheduler');
require('dotenv').config();

const app = express();
app.use(express.json());

// 挂载 MIA 标准 Webhook 端点
app.use('/api/webhook', webhookRouter);

app.get('/health', (req, res) => {
  res.status(200).send('Campaign Manager Service is Running');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
  initScheduler();
});
