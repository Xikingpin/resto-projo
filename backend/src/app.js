import express from 'express';

const app = express();

// Parse incoming JSON request bodies.
app.use(express.json());

// Basic health endpoint.
app.get('/health', (req, res) => {
  res.status(200).json({
    data: {
      status: 'ok',
    },
  });
});

export default app;
