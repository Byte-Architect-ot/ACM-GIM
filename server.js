// server.js
require('dotenv').config();
const express = require('express');
const { MongoClient } = require('mongodb');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 4000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const DB_NAME = process.env.DB_NAME || 'leaderboardDB';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'pirate_admin_2025';

let db;

// Middleware
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:4000', 'http://127.0.0.1:3000', 'http://127.0.0.1:4000'],
  credentials: true
}));
app.use(express.json());

// ----------------------------
// Connect to MongoDB
// ----------------------------
async function connectDB() {
  try {
    console.log('🏴‍☠️ Connecting to MongoDB...');
    const client = new MongoClient(MONGODB_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true
    });
    await client.connect();
    db = client.db(DB_NAME);
    console.log('⚔ Connected to MongoDB:', DB_NAME);

    // Insert dummy data if empty
    const count = await db.collection('scores').countDocuments();
    if (count === 0) {
      const dummyData = [
        { name: 'Captain Blackbeard', score: 2500, submittedAt: new Date().toISOString() },
        { name: 'Anne Bonny', score: 2200, submittedAt: new Date().toISOString() },
        { name: 'Calico Jack', score: 1800, submittedAt: new Date().toISOString() },
        { name: 'Mary Read', score: 1500, submittedAt: new Date().toISOString() },
        { name: 'Henry Morgan', score: 1200, submittedAt: new Date().toISOString() }
      ];
      await db.collection('scores').insertMany(dummyData);
      console.log('💰 Pirate dummy data inserted!');
    }
  } catch (error) {
    console.error('💀 MongoDB connection failed:', error);
    process.exit(1);
  }
}

// ----------------------------
// Middleware to check admin password
// ----------------------------
function requireAdmin(req, res, next) {
  const adminPassword = req.headers['admin-password'] || req.query.adminPassword;
  if (adminPassword !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Admin access required' });
  }
  next();
}

// ----------------------------
// Serve static files
// ----------------------------
app.use(express.static(path.join(__dirname, 'public')));

// ----------------------------
// API ROUTES
// ----------------------------

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'Ahoy! Server is sailing smoothly! 🏴‍☠️',
    timestamp: new Date().toISOString(),
    database: db ? 'Connected' : 'Disconnected',
    apiBase: '/api'
  });
});

// GET leaderboard
app.get('/api/leaderboard', async (req, res) => {
  try {
    const isAdmin = req.headers['admin-password'] === ADMIN_PASSWORD || req.query.adminPassword === ADMIN_PASSWORD;
    const limit = isAdmin ? 50 : 10;

    const scores = await db.collection('scores')
      .find()
      .sort({ score: -1, lastUpdated: -1, submittedAt: -1 })
      .limit(limit)
      .toArray();

    const currentTime = new Date();
    const enhancedScores = scores.map(score => {
      const lastUpdate = new Date(score.lastUpdated || score.submittedAt);
      const timeDiff = (currentTime - lastUpdate) / 1000 / 60;
      return {
        ...score,
        isActive: timeDiff < 5,
        timeSinceUpdate: Math.round(timeDiff),
        status: score.gameComplete ? 'completed' : 'playing'
      };
    });

    res.json(enhancedScores);
  } catch (error) {
    console.error('Error fetching leaderboard:', error);
    res.status(500).json({ error: 'Failed to fetch leaderboard', details: error.message });
  }
});

// POST live score update
app.post('/api/score-update', async (req, res) => {
  try {
    const { name, score, currentLevel, isLevelComplete, gameComplete } = req.body;
    if (!name || score === undefined) {
      return res.status(400).json({ success: false, message: 'Name and score are required' });
    }

    const parsedScore = parseInt(score, 10);
    if (Number.isNaN(parsedScore)) {
      return res.status(400).json({ success: false, message: 'Score must be a number' });
    }

    if (parsedScore < 0 || parsedScore > 3000) {
      return res.status(400).json({ success: false, message: 'Invalid score range' });
    }

    const playerName = name.trim();
    const currentTime = new Date().toISOString();

    await db.collection('scores').findOneAndUpdate(
      { name: playerName },
      {
        $set: {
          score: parsedScore,
          currentLevel: currentLevel || 1,
          lastUpdated: currentTime,
          gameComplete: gameComplete || false,
          isLevelComplete: isLevelComplete || false
        },
        $setOnInsert: {
          name: playerName,
          submittedAt: currentTime,
          ipAddress: req.ip || req.connection.remoteAddress
        }
      },
      { upsert: true, returnDocument: 'after' }
    );

    res.json({ success: true, message: 'Live score updated!' });
  } catch (error) {
    console.error('POST /api/score-update error:', error);
    res.status(500).json({ success: false, message: 'Failed to update live score', error: error.message });
  }
});

// POST final score
app.post('/api/score', async (req, res) => {
  try {
    const { name, score } = req.body;
    if (!name || score === undefined) {
      return res.status(400).json({ success: false, message: 'Name and score are required' });
    }

    const parsedScore = parseInt(score, 10);
    if (Number.isNaN(parsedScore)) {
      return res.status(400).json({ success: false, message: 'Score must be a number' });
    }

    const playerName = name.trim();
    const currentTime = new Date().toISOString();

    await db.collection('scores').findOneAndUpdate(
      { name: playerName },
      {
        $set: {
          score: parsedScore,
          gameComplete: true,
          lastUpdated: currentTime
        },
        $setOnInsert: {
          name: playerName,
          submittedAt: currentTime,
          ipAddress: req.ip || req.connection.remoteAddress
        }
      },
      { upsert: true, returnDocument: 'after' }
    );

    res.json({ success: true, message: 'Score added to treasure vault!' });
  } catch (error) {
    console.error('POST /api/score error:', error);
    res.status(500).json({ success: false, message: 'Failed to add score', error: error.message });
  }
});

// ----------------------------
// Fallback routes
// ----------------------------

// Serve leaderboard explicitly
app.get('/leaderboard.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'leaderboard.html'));
});

// SPA fallback
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ----------------------------
// Start server
// ----------------------------
async function startServer() {
  await connectDB();
  app.listen(PORT, () => {
    console.log(`🚀 Pirate Puzzle Server running on http://localhost:${PORT}`);
    console.log(`🏴‍☠️ Main game: http://localhost:${PORT}/`);
    console.log(`👑 Admin leaderboard: http://localhost:${PORT}/leaderboard.html`);
    console.log(`📊 API Health: http://localhost:${PORT}/api/health`);
  });
}

startServer().catch(err => {
  console.error('💀 Failed to start pirate server:', err);
  process.exit(1);
});