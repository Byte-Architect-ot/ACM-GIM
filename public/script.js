document.addEventListener('DOMContentLoaded', () => {
  // ---------------------------
  // Levels & constants
  // ---------------------------
  const LEVELS = [
    { id: 1, size: 3, timeLimit: 90, image: "images/pirate1.jpeg" },
    { id: 2, size: 4, timeLimit: 120, image: "images/pirate2.jpeg" },
    { id: 3, size: 5, timeLimit: 180, image: "images/pirate3.jpeg" }
  ];

  const MAX_PER_LEVEL = 1000;
  const MOVE_PENALTY = 2;
  const SESSION_KEY = 'pirate_puzzle_session';
  const SESSION_DURATION = 30 * 60 * 1000; // 30 minutes

  // ---------------------------
  // Screens
  // ---------------------------
  const welcomeScreen     = document.getElementById('welcome-screen');
  const puzzleScreen      = document.getElementById('puzzle-screen');
  const resultsScreen     = document.getElementById('results-screen');
  const leaderboardScreen = document.getElementById('leaderboard-screen');

  // Buttons
  const startBtn        = document.getElementById('start-btn');
  const leaderboardBtn  = document.getElementById('leaderboard-btn');
  const backToQuizBtn   = document.getElementById('back-to-quiz-btn');

  // Puzzle UI
  const puzzleTitle   = document.getElementById('puzzle-title');
  const puzzleLevelEl = document.getElementById('puzzle-level');
  const puzzleTimeEl  = document.getElementById('puzzle-time');
  const puzzleMovesEl = document.getElementById('puzzle-moves');
  const puzzleBoardEl = document.getElementById('puzzle-board');
  const originalImgEl = document.getElementById('original-image');

  // Results UI
  const finalScoreElement   = document.getElementById('final-score');
  const performanceComment  = document.getElementById('performance-comment');
  const usernameInput       = document.getElementById('username');
  const passwordInput       = document.getElementById('password');

  const API_BASE_URL = window.location.hostname.includes("localhost")
    ? "http://localhost:4000/api"
    : "/api";

  // ---------------------------
  // Game state
  // ---------------------------
  let currentLevelIndex = 0;
  let totalScore = 0;
  let levelMoves = 0;
  let levelTimer = null;
  let levelTimeLeft = 0;
  let grid = [];
  let size = 3;
  let firstSelected = null;
  let username = '';
  let gameStartTime = null;
  let gameInProgress = false;
  let sessionSaveTimeout = null;

  // ---------------------------
  // Session Management (with localStorage)
  // ---------------------------
  function saveSession() {
    if (!gameInProgress || !username) return;

    const sessionData = {
      username,
      currentLevelIndex,
      totalScore,
      levelMoves,
      levelTimeLeft,
      grid: [...grid],
      size,
      gameStartTime,
      timestamp: Date.now(),
      version: '1.0'
    };

    try {
      if (sessionSaveTimeout) {
        clearTimeout(sessionSaveTimeout);
      }
      localStorage.setItem(SESSION_KEY, JSON.stringify(sessionData));
      console.log('Session saved:', { level: currentLevelIndex + 1, score: totalScore });
    } catch (error) {
      console.warn('Failed to save session:', error);
    }
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const sessionData = JSON.parse(raw);
        if (
          sessionData.timestamp &&
          Date.now() - sessionData.timestamp < SESSION_DURATION &&
          sessionData.username
        ) {
          return sessionData;
        }
      }
      return null;
    } catch (error) {
      console.warn('Failed to load session:', error);
      return null;
    }
  }

  function clearSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
      gameInProgress = false;
      if (sessionSaveTimeout) {
        clearTimeout(sessionSaveTimeout);
        sessionSaveTimeout = null;
      }
      console.log('Session cleared');
    } catch (error) {
      console.warn('Failed to clear session:', error);
    }
  }

  function debouncedSaveSession() {
    if (sessionSaveTimeout) {
      clearTimeout(sessionSaveTimeout);
    }
    sessionSaveTimeout = setTimeout(saveSession, 1000);
  }

  function restoreSession(sessionData) {
    username = sessionData.username;
    currentLevelIndex = sessionData.currentLevelIndex;
    totalScore = sessionData.totalScore;
    levelMoves = sessionData.levelMoves;
    levelTimeLeft = sessionData.levelTimeLeft;
    grid = [...sessionData.grid];
    size = sessionData.size;
    gameStartTime = sessionData.gameStartTime;
    gameInProgress = true;

    usernameInput.value = username;
    showScreen('puzzle');

    const lvl = LEVELS[currentLevelIndex];
    puzzleLevelEl.textContent = lvl.id;
    puzzleTimeEl.textContent = levelTimeLeft;
    puzzleMovesEl.textContent = levelMoves;
    puzzleTitle.textContent = `Level ${lvl.id} — ${size}×${size}`;
    originalImgEl.src = lvl.image;

    renderBoard();
    startLevelTimer();
    console.log(`Session restored: Level ${currentLevelIndex + 1}, Score: ${totalScore}`);
  }

  // ---------------------------
  // Screen Management
  // ---------------------------
  function showScreen(screen) {
    const screens = {
      welcome: welcomeScreen,
      puzzle: puzzleScreen,
      results: resultsScreen,
      leaderboard: leaderboardScreen
    };

    Object.values(screens).forEach(s => s.classList.add('hidden'));
    if (screens[screen]) {
      screens[screen].classList.remove('hidden');
    }
  }

  // ---------------------------
  // Event listeners
  // ---------------------------
  startBtn.addEventListener('click', startGame);
  leaderboardBtn.addEventListener('click', showLeaderboard);
  backToQuizBtn.addEventListener('click', resetToWelcome);

  // ---------------------------
  // Game functions
  // ---------------------------
  function startGame() {
    username = usernameInput.value.trim();
    if (!username) {
      usernameInput.focus();
      return;
    }
    const password = (passwordInput && passwordInput.value) ? passwordInput.value : '';
    if (password !== 'WCEACM') {
      alert('Incorrect password');
      if (passwordInput) passwordInput.focus();
      return;
    }

    clearSession();
    totalScore = 0;
    currentLevelIndex = 0;
    gameStartTime = Date.now();
    gameInProgress = true;

    showScreen('puzzle');
    startLevel(0);
  }

  function startLevel(index) {
    stopLevelTimer();
    firstSelected = null;
    levelMoves = 0;
    currentLevelIndex = index;
    const lvl = LEVELS[index];
    size = lvl.size;
    levelTimeLeft = lvl.timeLimit;

    puzzleLevelEl.textContent = lvl.id;
    puzzleTimeEl.textContent  = levelTimeLeft;
    puzzleMovesEl.textContent = levelMoves;
    puzzleTitle.textContent   = `Level ${lvl.id} — ${size}×${size}`;

    originalImgEl.src = lvl.image;
    originalImgEl.onerror = () => {
      originalImgEl.src = "https://via.placeholder.com/200x200/4A90E2/FFFFFF?text=Puzzle+" + lvl.id;
    };

    buildBoard(size);
    shuffleBoard();
    renderBoard();
    startLevelTimer();
    debouncedSaveSession();
  }

  function buildBoard(n) {
    grid = [];
    for (let i = 1; i <= n * n; i++) grid.push(i);
  }

  function shuffleBoard() {
    do {
      for (let i = grid.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [grid[i], grid[j]] = [grid[j], grid[i]];
      }
    } while (isSolved());
    levelMoves = 0;
  }

  function renderBoard() {
    puzzleBoardEl.innerHTML = '';
    puzzleBoardEl.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    puzzleBoardEl.style.gridTemplateRows    = `repeat(${size}, 1fr)`;

    grid.forEach((value, i) => {
      const tile = document.createElement('div');
      tile.classList.add('puzzle-tile');
      tile.dataset.index = i;
      tile.dataset.value = value;

      const r = Math.floor((value - 1) / size);
      const c = (value - 1) % size;
      const x = size === 1 ? 0 : (c / (size - 1)) * 100;
      const y = size === 1 ? 0 : (r / (size - 1)) * 100;

      const imageUrl = LEVELS[currentLevelIndex].image;
      tile.style.backgroundImage = `url(${imageUrl})`;
      tile.style.backgroundSize = `${size * 100}% ${size * 100}%`;
      tile.style.backgroundPosition = `${x}% ${y}%`;

      tile.addEventListener('click', () => onTileClick(i));
      puzzleBoardEl.appendChild(tile);
    });
    puzzleMovesEl.textContent = levelMoves;
  }

  function onTileClick(idx) {
    if (!gameInProgress) return;

    if (firstSelected === null) {
      firstSelected = idx;
      puzzleBoardEl.children[idx].classList.add('selected');
    } else if (firstSelected === idx) {
      puzzleBoardEl.children[idx].classList.remove('selected');
      firstSelected = null;
    } else {
      [grid[firstSelected], grid[idx]] = [grid[idx], grid[firstSelected]];
      puzzleBoardEl.children[firstSelected].classList.remove('selected');
      firstSelected = null;
      levelMoves++;
      renderBoard();
      debouncedSaveSession();
      if (isSolved()) onLevelCleared();
    }
  }

  function isSolved() {
    return grid.every((v, i) => v === i + 1);
  }

  function startLevelTimer() {
    stopLevelTimer();
    levelTimer = setInterval(() => {
      levelTimeLeft--;
      puzzleTimeEl.textContent = levelTimeLeft;

      if (levelTimeLeft % 30 === 0) {
        debouncedSaveSession();
      }

      if (levelTimeLeft <= 0) {
        stopLevelTimer();
        onLevelFailed();
      }
    }, 1000);
  }

  function stopLevelTimer() {
    if (levelTimer) {
      clearInterval(levelTimer);
      levelTimer = null;
    }
  }

  function onLevelCleared() {
    stopLevelTimer();
    let levelScore = MAX_PER_LEVEL - levelMoves * MOVE_PENALTY;
    if (levelScore < 0) levelScore = 0;
    totalScore += levelScore;

    sendLevelScore();

    if (currentLevelIndex + 1 >= LEVELS.length) {
      finishGame();
    } else {
      currentLevelIndex++;
      startLevel(currentLevelIndex);
    }
  }

  function onLevelFailed() {
    stopLevelTimer();
    let correctTiles = grid.filter((v, i) => v === i + 1).length;
    let levelScore = Math.round((correctTiles / (size * size)) * MAX_PER_LEVEL) - levelMoves * MOVE_PENALTY;
    if (levelScore < 0) levelScore = 0;
    totalScore += levelScore;
    finishGame();
  }

  async function sendLevelScore() {
    try {
      await fetch(`${API_BASE_URL}/score-update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: username,
          score: totalScore,
          currentLevel: currentLevelIndex + 1,
          isLevelComplete: true,
          gameComplete: currentLevelIndex + 1 >= LEVELS.length
        })
      });
    } catch (err) {
      console.error("Live score update failed", err);
    }
  }

  async function finishGame() {
    gameInProgress = false;
    clearSession();

    showScreen('results');
    finalScoreElement.textContent = totalScore;
    const pct = (totalScore / (MAX_PER_LEVEL * LEVELS.length)) * 100;
    performanceComment.textContent =
      pct >= 90 ? "Legendary Pirate Captain!" :
      pct >= 70 ? "Great job, First Mate!" :
      pct >= 50 ? "Nice effort, Sailor!" : "Keep practicing, Landlubber!";

    try {
      await fetch(`${API_BASE_URL}/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: username, score: totalScore })
      });
    } catch (err) {
      console.error("Save failed", err);
    }

    setTimeout(showLeaderboard, 2000);
  }

  function resetToWelcome() {
    clearSession();
    showScreen('welcome');
    currentLevelIndex = 0;
    totalScore = 0;
    levelMoves = 0;
    levelTimeLeft = 0;
    grid = [];
    firstSelected = null;
    gameInProgress = false;
    stopLevelTimer();
  }

  async function showLeaderboard() {
    showScreen('leaderboard');
    try {
      const res = await fetch(`${API_BASE_URL}/leaderboard`);
      const data = await res.json();
      const list = document.getElementById('leaderboard-list');
      list.innerHTML = '';
      data.forEach((entry, i) => {
        const div = document.createElement('div');
        div.className = "flex justify-between bg-gray-800 p-2 rounded";
        div.innerHTML = `
          <span>${i + 1}. ${entry.name}</span>
          <span class="text-yellow-400">${entry.score} 💰</span>
        `;
        list.appendChild(div);
      });
    } catch (error) {
      const list = document.getElementById('leaderboard-list');
      list.innerHTML = '<div class="text-red-400 text-center">Failed to load leaderboard</div>';
    }
  }

  // ---------------------------
  // Session Recovery on Page Load
  // ---------------------------
  function checkForExistingSession() {
    const savedSession = loadSession();
    if (savedSession && savedSession.username) {
      const timeSinceLastActivity = Date.now() - savedSession.timestamp;
      if (timeSinceLastActivity < 5 * 60 * 1000) {
        const resume = confirm(
          `Welcome back, ${savedSession.username}!\n\n` +
          `You were on Level ${savedSession.currentLevelIndex + 1} with ${savedSession.totalScore} points.\n` +
          `Would you like to continue your treasure hunt?`
        );
        if (resume) {
          restoreSession(savedSession);
          return;
        }
      }
      clearSession();
    }
    showScreen('welcome');
  }

  // ---------------------------
  // Init
  // ---------------------------
  checkForExistingSession();
});