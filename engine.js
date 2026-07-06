// engine.js
// Interacts with the stockfish.js worker using the UCI protocol.

export class ChessEngine {
  constructor() {
    this.worker = null;
    this.isReady = false;
    this.onBestMoveCallback = null;
    this.initWorker();
  }

  initWorker() {
    try {
      // Initialize the worker pointing to our local stockfish.js script
      this.worker = new Worker('stockfish.js');
      
      this.worker.onmessage = (event) => {
        const line = event.data;
        // console.log('[Stockfish Output]:', line); // Useful for debugging

        if (line === 'readyok') {
          this.isReady = true;
        } else if (line.startsWith('bestmove')) {
          const parts = line.split(' ');
          const bestMove = parts[1]; // e.g. "e2e4" or "g1f3"
          
          if (this.onBestMoveCallback && bestMove && bestMove !== '(none)') {
            const callback = this.onBestMoveCallback;
            this.onBestMoveCallback = null; // Clear before invoking to avoid race conditions
            callback(bestMove);
          }
        }
      };

      // Initialize UCI
      this.sendCommand('uci');
      this.sendCommand('isready');
    } catch (error) {
      console.error('Failed to initialize Stockfish worker:', error);
    }
  }

  /**
   * Send a raw UCI command to the Stockfish worker.
   * @param {string} command 
   */
  sendCommand(command) {
    if (this.worker) {
      this.worker.postMessage(command);
    } else {
      console.warn('Worker not initialized. Cannot send command:', command);
    }
  }

  /**
   * Maps a user difficulty level (1-10) to Stockfish Skill Level (0-20) and Depth (1-20).
   * @param {number} level - 1 to 10
   * @returns {{skillLevel: number, depth: number}}
   */
  getDifficultySettings(level) {
    const clampedLevel = Math.max(1, Math.min(10, level));
    const difficultyMap = {
      1:  { skillLevel: 0,  depth: 1 },
      2:  { skillLevel: 2,  depth: 2 },
      3:  { skillLevel: 5,  depth: 3 },
      4:  { skillLevel: 8,  depth: 5 },
      5:  { skillLevel: 11, depth: 7 },
      6:  { skillLevel: 14, depth: 10 },
      7:  { skillLevel: 16, depth: 12 },
      8:  { skillLevel: 18, depth: 14 },
      9:  { skillLevel: 20, depth: 16 },
      10: { skillLevel: 20, depth: 20 }
    };
    return difficultyMap[clampedLevel];
  }

  /**
   * Request Stockfish to find the best move for a given FEN.
   * @param {string} fen - Current game position in Forsyth-Edwards Notation.
   * @param {number} level - Difficulty level from 1 to 10.
   * @returns {Promise<string>} - Resolves with the best move (e.g. "e2e4").
   */
  getBestMove(fen, level) {
    return new Promise((resolve) => {
      // If there was an active search, stop it
      this.sendCommand('stop');

      const settings = this.getDifficultySettings(level);

      // Configure engine options
      this.sendCommand(`setoption name Skill Level value ${settings.skillLevel}`);
      
      // Set the board position
      this.sendCommand(`position fen ${fen}`);
      
      // Set the callback
      this.onBestMoveCallback = resolve;

      // Start calculation
      this.sendCommand(`go depth ${settings.depth}`);
    });
  }

  /**
   * Terminate the worker engine.
   */
  terminate() {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
      this.isReady = false;
    }
  }
}
