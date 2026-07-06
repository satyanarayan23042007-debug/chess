// app.js
// Main controller coordinates chess.js logic, ChessBoard rendering, Stockfish Web Worker communications, and timer clocks.

import { Chess } from 'https://cdn.jsdelivr.net/npm/chess.js@1.0.0-beta.6/+esm';
import { ChessBoard } from './board.js';
import { ChessEngine } from './engine.js';
import { PIECE_IMAGES } from './pieces.js';

class App {
  constructor() {
    this.chess = new Chess();
    this.engine = new ChessEngine();
    
    // Core game state
    this.gameMode = 'vs-computer'; // 'vs-computer' or 'local'
    this.aiLevel = 5;
    this.aiColor = 'black'; // 'black', 'white', or 'random'
    this.playerColor = 'white'; // Color the human plays when vs computer
    this.isAiThinking = false;
    this.autoFlip = true;
    
    // Timers state
    this.whiteTime = 300000; // 5 mins in ms
    this.blackTime = 300000;
    this.initialTime = 300000;
    this.increment = 0; // ms
    this.clockInterval = null;
    this.activeClockColor = null;
    this.isClockUnlimited = false;
    
    // History Scrubbing State
    this.historyFens = [this.chess.fen()];
    this.historyMoves = []; // Array of verbose move objects {from, to, san, color}
    this.historyIndex = 0;
    
    // DOM Element queries
    this.boardEl = document.getElementById('board');
    this.gameModeSelect = document.getElementById('game-mode-select');
    this.aiSettingsRow = document.getElementById('ai-settings-row');
    this.aiLevelSelect = document.getElementById('ai-level-select');
    this.aiColorSelect = document.getElementById('ai-color-select');
    this.localSettingsRow = document.getElementById('local-settings-row');
    this.autoFlipToggle = document.getElementById('auto-flip-toggle');
    this.clockTimeSelect = document.getElementById('clock-time-select');
    this.clockIncrementSelect = document.getElementById('clock-increment-select');
    this.boardThemeSelect = document.getElementById('board-theme-select');
    
    this.opponentNameEl = document.getElementById('opponent-name');
    this.opponentClockEl = document.getElementById('opponent-clock');
    this.opponentCapturedEl = document.getElementById('opponent-captured');
    this.opponentAdvantageEl = document.getElementById('opponent-advantage');
    this.opponentCard = document.getElementById('opponent-card');
    
    this.playerNameEl = document.getElementById('player-name');
    this.playerClockEl = document.getElementById('player-clock');
    this.playerCapturedEl = document.getElementById('player-captured');
    this.playerAdvantageEl = document.getElementById('player-advantage');
    this.playerCard = document.getElementById('player-card');
    
    this.moveListEl = document.getElementById('move-list');
    this.noMovesMsg = document.getElementById('no-moves-msg');
    this.statusPanel = document.getElementById('status-panel');
    this.statusTitle = document.getElementById('status-title');
    this.statusDesc = document.getElementById('status-desc');
    this.scrubBanner = document.getElementById('scrub-banner');
    
    // Scrubber Navigation Buttons
    this.scrubFirstBtn = document.getElementById('scrub-first-btn');
    this.scrubPrevBtn = document.getElementById('scrub-prev-btn');
    this.scrubNextBtn = document.getElementById('scrub-next-btn');
    this.scrubLastBtn = document.getElementById('scrub-last-btn');
    
    // Action Controls
    this.newGameBtn = document.getElementById('new-game-btn');
    this.resignBtn = document.getElementById('resign-btn');
    this.flipBoardBtn = document.getElementById('flip-board-btn');
    this.themeToggleBtn = document.getElementById('theme-toggle-btn');
    
    this.initBoard();
    this.setupEvents();
    this.startNewGame();
  }

  initBoard() {
    this.board = new ChessBoard(this.boardEl, {
      onMoveAttempt: (from, to, promotion, dragRect) => this.handleMoveAttempt(from, to, promotion, dragRect),
      getValidMoves: (square) => this.getValidMovesForSquare(square),
      getTurn: () => this.chess.turn(),
      getPieceAt: (square) => this.chess.get(square),
      isGameActive: () => this.isGameActive()
    });
  }

  setupEvents() {
    // Configuration controls change listeners
    this.gameModeSelect.addEventListener('change', () => {
      this.gameMode = this.gameModeSelect.value;
      if (this.gameMode === 'vs-computer') {
        this.aiSettingsRow.style.display = 'grid';
        this.localSettingsRow.style.display = 'none';
      } else {
        this.aiSettingsRow.style.display = 'none';
        this.localSettingsRow.style.display = 'flex';
      }
      this.startNewGame();
    });

    this.aiLevelSelect.addEventListener('change', () => {
      this.aiLevel = parseInt(this.aiLevelSelect.value, 10);
    });

    this.aiColorSelect.addEventListener('change', () => {
      this.aiColor = this.aiColorSelect.value;
      this.startNewGame();
    });

    this.autoFlipToggle.addEventListener('change', () => {
      this.autoFlip = this.autoFlipToggle.checked;
    });

    this.clockTimeSelect.addEventListener('change', () => this.setupTimerSettings());
    this.clockIncrementSelect.addEventListener('change', () => this.setupTimerSettings());
    
    // Theme setup
    this.boardThemeSelect.addEventListener('change', () => {
      const selected = this.boardThemeSelect.value;
      document.body.classList.remove('theme-blue', 'theme-wood');
      if (selected === 'blue') {
        document.body.classList.add('theme-blue');
      } else if (selected === 'wood') {
        document.body.classList.add('theme-wood');
      }
    });

    // Theme Toggle (Dark/Light mode)
    this.themeToggleBtn.addEventListener('click', () => {
      document.body.classList.toggle('light-theme');
      const isLight = document.body.classList.contains('light-theme');
      const icon = this.themeToggleBtn.querySelector('svg');
      
      if (isLight) {
        // Sun Icon
        icon.innerHTML = `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m12.728 0l-.707-.707M6.343 6.364l-.707-.707M12 8a4 4 0 100 8 4 4 0 000-8z" />`;
      } else {
        // Moon Icon
        icon.innerHTML = `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />`;
      }
    });

    // Actions listeners
    this.newGameBtn.addEventListener('click', () => this.startNewGame());
    this.resignBtn.addEventListener('click', () => this.handleResign());
    this.flipBoardBtn.addEventListener('click', () => {
      const nextOrientation = this.board.orientation === 'white' ? 'black' : 'white';
      this.board.setOrientation(nextOrientation);
      this.updatePlayerBanners();
    });

    // Historical scrubbing controls
    this.scrubFirstBtn.addEventListener('click', () => this.scrubTo(0));
    this.scrubPrevBtn.addEventListener('click', () => this.scrubTo(this.historyIndex - 1));
    this.scrubNextBtn.addEventListener('click', () => this.scrubTo(this.historyIndex + 1));
    this.scrubLastBtn.addEventListener('click', () => this.scrubTo(this.historyFens.length - 1));
    
    this.scrubBanner.addEventListener('click', () => this.scrubTo(this.historyFens.length - 1));
  }

  isGameActive() {
    // Player cannot interact if it's the computer's turn or game is over or we are looking at history
    if (this.gameMode === 'vs-computer' && this.chess.turn() !== this.playerColor[0]) {
      return false;
    }
    if (this.isAiThinking) return false;
    if (this.chess.isGameOver()) return false;
    if (this.historyIndex !== this.historyFens.length - 1) return false; // Lock board during history scrubbing
    return true;
  }

  getValidMovesForSquare(square) {
    if (!this.isGameActive()) return [];
    return this.chess.moves({ square: square, verbose: true });
  }

  setupTimerSettings() {
    const timeVal = this.clockTimeSelect.value;
    const incVal = parseInt(this.clockIncrementSelect.value, 10);
    
    this.increment = incVal * 1000;
    
    if (timeVal === 'unlimited') {
      this.isClockUnlimited = true;
      this.whiteTime = 0;
      this.blackTime = 0;
    } else {
      this.isClockUnlimited = false;
      this.initialTime = parseInt(timeVal, 10) * 1000;
      this.whiteTime = this.initialTime;
      this.blackTime = this.initialTime;
    }
    
    this.drawClocks();
    this.startNewGame();
  }

  startNewGame() {
    // Clear clocks interval
    if (this.clockInterval) {
      clearInterval(this.clockInterval);
      this.clockInterval = null;
    }
    
    this.chess = new Chess();
    this.isAiThinking = false;
    this.activeClockColor = null;
    
    // Set clocks
    if (!this.isClockUnlimited) {
      this.whiteTime = this.initialTime;
      this.blackTime = this.initialTime;
    }
    
    // Set colors & mode
    if (this.gameMode === 'vs-computer') {
      if (this.aiColor === 'random') {
        this.playerColor = Math.random() < 0.5 ? 'white' : 'black';
      } else {
        this.playerColor = this.aiColor === 'white' ? 'black' : 'white';
      }
    } else {
      this.playerColor = 'white'; // local multiplayer starts with white on bottom
    }
    
    // Setup initial history
    this.historyFens = [this.chess.fen()];
    this.historyMoves = [];
    this.historyIndex = 0;
    
    // Configure Board Orientation
    this.board.setOrientation(this.playerColor);
    
    // Clear GUI states
    this.statusPanel.style.display = 'none';
    this.scrubBanner.style.display = 'none';
    this.board.clearIndicators();
    this.updatePlayerBanners();
    this.drawCapturedPiecesAndAdvantage();
    this.renderMoveLog();
    
    // Refresh board elements
    this.board.updateBoardState(this.chess);
    
    // If AI is white, trigger first move
    if (this.gameMode === 'vs-computer' && this.playerColor === 'black') {
      this.makeAiMove();
    }
  }

  /**
   * Evaluates checked state and king position coordinates for highlights.
   * @returns {string|null} - Coordinate e.g. 'e1' or null
   */
  getKingCheckSquare() {
    if (!this.chess.inCheck()) return null;
    const color = this.chess.turn();
    
    // Locate checking color's King
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const file = String.fromCharCode(97 + f);
        const rank = (r + 1).toString();
        const sq = file + rank;
        const piece = this.chess.get(sq);
        
        if (piece && piece.type === 'k' && piece.color === color) {
          return sq;
        }
      }
    }
    return null;
  }

  handleMoveAttempt(from, to, promotion = null, dragRect = null) {
    try {
      const move = this.chess.move({ from, to, promotion });
      
      if (move) {
        // Sync Clocks (Add increment to player who just completed their turn)
        if (this.clockInterval && !this.isClockUnlimited) {
          if (move.color === 'w') {
            this.whiteTime += this.increment;
          } else {
            this.blackTime += this.increment;
          }
        }
        
        // Start timers on the first move
        if (!this.clockInterval && !this.isClockUnlimited) {
          this.startClocks();
        }
        
        // Push state to scrubbing lists
        this.historyFens.push(this.chess.fen());
        this.historyMoves.push(move);
        this.historyIndex = this.historyFens.length - 1;
        
        // Update turn highlight clock
        this.activeClockColor = this.chess.turn();
        
        // Render Board Updates
        const checkSq = this.getKingCheckSquare();
        this.board.updateBoardState(this.chess, { from, to }, checkSq);
        
        // Run smooth drop snap-to-grid animation
        if (dragRect) {
          const pieceEl = this.board.squareElements[to].querySelector('.chess-piece');
          this.board.animateDrop(pieceEl, dragRect);
        }
        
        // Sync side logs and advantages
        this.drawCapturedPiecesAndAdvantage();
        this.renderMoveLog();
        this.checkGameEndState();
        
        // Setup orientation toggling or trigger AI calculations
        if (this.gameMode === 'local') {
          if (this.autoFlip) {
            // Smooth delay to let player view the move before auto-flipping
            setTimeout(() => {
              if (!this.chess.isGameOver()) {
                const turnColor = this.chess.turn() === 'w' ? 'white' : 'black';
                this.board.setOrientation(turnColor);
                this.updatePlayerBanners();
                this.board.updateBoardState(this.chess, { from, to }, this.getKingCheckSquare());
              }
            }, 600);
          } else {
            this.updatePlayerBanners();
          }
        } else if (this.gameMode === 'vs-computer' && !this.chess.isGameOver()) {
          this.updatePlayerBanners();
          this.makeAiMove();
        }
      }
    } catch (err) {
      console.warn('Invalid move attempted:', err);
    }
  }

  async makeAiMove() {
    this.isAiThinking = true;
    this.updatePlayerBanners();
    
    // Add small delay to feel more natural
    await new Promise((resolve) => setTimeout(resolve, 300));
    
    const fen = this.chess.fen();
    try {
      const bestMoveUci = await this.engine.getBestMove(fen, this.aiLevel);
      
      this.isAiThinking = false;
      
      if (bestMoveUci && bestMoveUci !== '(none)') {
        const from = bestMoveUci.slice(0, 2);
        const to = bestMoveUci.slice(2, 4);
        const promotion = bestMoveUci.length > 4 ? bestMoveUci.charAt(4) : null;
        
        // Make move
        const move = this.chess.move({ from, to, promotion });
        
        if (move) {
          // Increment AI Clock
          if (this.clockInterval && !this.isClockUnlimited) {
            if (move.color === 'w') {
              this.whiteTime += this.increment;
            } else {
              this.blackTime += this.increment;
            }
          }
          
          this.historyFens.push(this.chess.fen());
          this.historyMoves.push(move);
          this.historyIndex = this.historyFens.length - 1;
          
          this.activeClockColor = this.chess.turn();
          
          // Animate and draw AI move
          const checkSq = this.getKingCheckSquare();
          this.board.updateBoardState(this.chess, { from, to }, checkSq);
          
          this.drawCapturedPiecesAndAdvantage();
          this.renderMoveLog();
          this.checkGameEndState();
        }
      }
    } catch (e) {
      console.error('AI calculation failed:', e);
      this.isAiThinking = false;
    }
    
    this.updatePlayerBanners();
  }

  /**
   * Starts the 100ms chess clocks interval tick.
   */
  startClocks() {
    this.activeClockColor = this.chess.turn();
    
    this.clockInterval = setInterval(() => {
      if (this.activeClockColor === 'w') {
        this.whiteTime = Math.max(0, this.whiteTime - 100);
        if (this.whiteTime === 0) this.handleTimeOut('w');
      } else {
        this.blackTime = Math.max(0, this.blackTime - 100);
        if (this.blackTime === 0) this.handleTimeOut('b');
      }
      this.drawClocks();
    }, 100);
  }

  handleTimeOut(lostColor) {
    clearInterval(this.clockInterval);
    this.clockInterval = null;
    
    const winner = lostColor === 'w' ? 'Black' : 'White';
    this.showGameEndAlert('Time Out!', `${winner} wins on time.`);
  }

  handleResign() {
    if (this.chess.isGameOver()) return;
    
    // Stop clocks
    if (this.clockInterval) {
      clearInterval(this.clockInterval);
      this.clockInterval = null;
    }
    
    const activeColor = this.chess.turn();
    const winner = activeColor === 'w' ? 'Black' : 'White';
    
    this.showGameEndAlert('Resignation', `${winner} wins by resignation.`);
  }

  checkGameEndState() {
    if (this.chess.isGameOver()) {
      if (this.clockInterval) {
        clearInterval(this.clockInterval);
        this.clockInterval = null;
      }
      
      let title = 'Game Over';
      let desc = '';
      
      if (this.chess.isCheckmate()) {
        title = 'Checkmate!';
        const winner = this.chess.turn() === 'w' ? 'Black' : 'White';
        desc = `${winner} wins by checkmate.`;
      } else if (this.chess.isStalemate()) {
        title = 'Draw';
        desc = 'Stalemate reached.';
      } else if (this.chess.isThreefoldRepetition()) {
        title = 'Draw';
        desc = 'Threefold repetition repetition rules.';
      } else if (this.chess.isInsufficientMaterial()) {
        title = 'Draw';
        desc = 'Insufficient material to checkmate.';
      } else if (this.chess.isDraw()) {
        title = 'Draw';
        desc = 'Game drawn.';
      }
      
      this.showGameEndAlert(title, desc);
    }
  }

  showGameEndAlert(title, desc) {
    this.statusTitle.textContent = title;
    this.statusDesc.textContent = desc;
    this.statusPanel.style.display = 'flex';
  }

  /**
   * Helper formatting times into MM:SS or SS.hh.
   */
  formatClock(timeMs) {
    if (this.isClockUnlimited) return '∞';
    
    const totalSecs = timeMs / 1000;
    if (totalSecs < 10) {
      // Under 10s: show seconds and tenths of seconds (e.g. 9.4)
      return totalSecs.toFixed(1);
    }
    
    const minutes = Math.floor(totalSecs / 60);
    const seconds = Math.floor(totalSecs % 60);
    
    const minsStr = minutes.toString();
    const secsStr = seconds < 10 ? '0' + seconds : seconds.toString();
    
    return `${minsStr}:${secsStr}`;
  }

  drawClocks() {
    this.playerClockEl.textContent = this.formatClock(this.board.orientation === 'white' ? this.whiteTime : this.blackTime);
    this.opponentClockEl.textContent = this.formatClock(this.board.orientation === 'white' ? this.blackTime : this.whiteTime);
    
    // Warning alerts (red flashing clocks under 20s)
    const whiteSecs = this.whiteTime / 1000;
    const blackSecs = this.blackTime / 1000;
    
    if (this.board.orientation === 'white') {
      this.playerClockEl.classList.toggle('low-time', whiteSecs < 20 && !this.isClockUnlimited);
      this.opponentClockEl.classList.toggle('low-time', blackSecs < 20 && !this.isClockUnlimited);
    } else {
      this.playerClockEl.classList.toggle('low-time', blackSecs < 20 && !this.isClockUnlimited);
      this.opponentClockEl.classList.toggle('low-time', whiteSecs < 20 && !this.isClockUnlimited);
    }
  }

  /**
   * Sync player text details and active highlights on profile banners.
   */
  updatePlayerBanners() {
    const isPlayerWhite = this.board.orientation === 'white';
    
    // 1. Text Labels
    if (this.gameMode === 'vs-computer') {
      if (isPlayerWhite) {
        this.playerNameEl.textContent = 'Player (White)';
        this.opponentNameEl.textContent = `Stockfish AI (Level ${this.aiLevel})`;
      } else {
        this.playerNameEl.textContent = 'Player (Black)';
        this.opponentNameEl.textContent = `Stockfish AI (Level ${this.aiLevel})`;
      }
    } else {
      if (isPlayerWhite) {
        this.playerNameEl.textContent = 'White';
        this.opponentNameEl.textContent = 'Black';
      } else {
        this.playerNameEl.textContent = 'Black';
        this.opponentNameEl.textContent = 'White';
      }
    }
    
    // Add "Thinking" suffix to AI if running
    if (this.gameMode === 'vs-computer' && this.isAiThinking) {
      this.opponentNameEl.textContent += ' [Thinking...]';
    }

    // 2. Active Clock Turn Highlights
    const currentTurn = this.chess.turn();
    
    // Clear active flags
    this.playerCard.classList.remove('active-turn');
    this.opponentCard.classList.remove('active-turn');
    
    if (currentTurn === 'w') {
      if (isPlayerWhite) this.playerCard.classList.add('active-turn');
      else this.opponentCard.classList.add('active-turn');
    } else {
      if (isPlayerWhite) this.opponentCard.classList.add('active-turn');
      else this.playerCard.classList.add('active-turn');
    }
    
    this.drawClocks();
  }

  /**
   * Calculates captured pieces lists and material advantage scoring sums.
   */
  drawCapturedPiecesAndAdvantage() {
    const startingCount = {
      p: 8, n: 2, b: 2, r: 2, q: 1
    };
    
    const activeCount = {
      w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
      b: { p: 0, n: 0, b: 0, r: 0, q: 0 }
    };
    
    // Count active pieces on the board
    this.chess.board().forEach((row) => {
      row.forEach((piece) => {
        if (piece && piece.type !== 'k') {
          activeCount[piece.color][piece.type]++;
        }
      });
    });
    
    // Calculate differences
    const capturedByWhite = [];
    const capturedByBlack = [];
    
    const pieceOrder = ['p', 'n', 'b', 'r', 'q'];
    const pieceValues = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    
    let whiteScore = 0;
    let blackScore = 0;
    
    pieceOrder.forEach((type) => {
      // White captures Black's pieces
      const wCapturesCount = startingCount[type] - activeCount.b[type];
      if (wCapturesCount > 0) {
        for (let i = 0; i < wCapturesCount; i++) {
          capturedByWhite.push('b' + type.toUpperCase());
        }
      }
      // Black captures White's pieces
      const bCapturesCount = startingCount[type] - activeCount.w[type];
      if (bCapturesCount > 0) {
        for (let i = 0; i < bCapturesCount; i++) {
          capturedByBlack.push('w' + type.toUpperCase());
        }
      }
      
      // Calculate current board values (exclude pawns for standard capture calculations if preferred, but standard is all material)
      whiteScore += activeCount.w[type] * pieceValues[type];
      blackScore += activeCount.b[type] * pieceValues[type];
    });
    
    // Advantage math
    const diff = whiteScore - blackScore;
    
    // Sync advantage tags UI
    this.playerAdvantageEl.style.display = 'none';
    this.opponentAdvantageEl.style.display = 'none';
    
    const isPlayerWhite = this.board.orientation === 'white';
    
    if (diff > 0) {
      // White has material advantage
      if (isPlayerWhite) {
        this.playerAdvantageEl.textContent = `+${diff}`;
        this.playerAdvantageEl.style.display = 'inline-block';
      } else {
        this.opponentAdvantageEl.textContent = `+${diff}`;
        this.opponentAdvantageEl.style.display = 'inline-block';
      }
    } else if (diff < 0) {
      // Black has material advantage
      if (isPlayerWhite) {
        this.opponentAdvantageEl.textContent = `+${Math.abs(diff)}`;
        this.opponentAdvantageEl.style.display = 'inline-block';
      } else {
        this.playerAdvantageEl.textContent = `+${Math.abs(diff)}`;
        this.playerAdvantageEl.style.display = 'inline-block';
      }
    }
    
    // Render Captured icons
    const renderCaptured = (container, pieceList) => {
      container.innerHTML = '';
      pieceList.forEach((code) => {
        const img = document.createElement('img');
        img.src = PIECE_IMAGES[code];
        img.alt = code;
        container.appendChild(img);
      });
    };
    
    if (isPlayerWhite) {
      renderCaptured(this.playerCapturedEl, capturedByWhite); // White captured pieces (Black's pieces) shown on Player Card
      renderCaptured(this.opponentCapturedEl, capturedByBlack); // Black captured pieces (White's pieces) shown on Opponent Card
    } else {
      renderCaptured(this.playerCapturedEl, capturedByBlack);
      renderCaptured(this.opponentCapturedEl, capturedByWhite);
    }
  }

  /**
   * Generates PGN scroll log entries.
   */
  renderMoveLog() {
    this.moveListEl.innerHTML = '';
    
    if (this.historyMoves.length === 0) {
      this.moveListEl.appendChild(this.noMovesMsg);
      this.toggleScrubberButtons(true);
      return;
    }
    
    this.toggleScrubberButtons(false);
    
    let moveRow = null;
    
    this.historyMoves.forEach((move, index) => {
      const turnNum = Math.floor(index / 2) + 1;
      
      if (index % 2 === 0) {
        // Create new move number row
        moveRow = document.createElement('div');
        moveRow.className = 'move-row';
        
        const numSpan = document.createElement('span');
        numSpan.className = 'move-number';
        numSpan.textContent = `${turnNum}.`;
        moveRow.appendChild(numSpan);
        
        this.moveListEl.appendChild(moveRow);
      }
      
      const btn = document.createElement('button');
      btn.className = 'move-btn';
      btn.textContent = move.san;
      btn.title = `View board at move ${turnNum} (${move.color === 'w' ? 'White' : 'Black'})`;
      
      // Check if this move index matches our current history scrub view
      if (this.historyIndex === index + 1) {
        btn.classList.add('active-history');
      }
      
      btn.addEventListener('click', () => this.scrubTo(index + 1));
      moveRow.appendChild(btn);
    });
    
    // Auto scroll move list to bottom
    this.moveListEl.scrollTop = this.moveListEl.scrollHeight;
  }

  toggleScrubberButtons(disabled) {
    this.scrubFirstBtn.disabled = disabled || this.historyIndex === 0;
    this.scrubPrevBtn.disabled = disabled || this.historyIndex === 0;
    this.scrubNextBtn.disabled = disabled || this.historyIndex === this.historyFens.length - 1;
    this.scrubLastBtn.disabled = disabled || this.historyIndex === this.historyFens.length - 1;
  }

  /**
   * Moves board view state dynamically to historical points in time.
   */
  scrubTo(index) {
    const targetIdx = Math.max(0, Math.min(this.historyFens.length - 1, index));
    this.historyIndex = targetIdx;
    
    // Update active move styling in logs
    this.renderMoveLog();
    this.toggleScrubberButtons(false);
    
    const targetFen = this.historyFens[targetIdx];
    
    // Create temporary mock game object representing the historic point in time
    const mockGame = {
      get: (sq) => {
        // We instantiate a temporary Chess instance just to inspect the piece placement at that FEN
        const temp = new Chess(targetFen);
        return temp.get(sq);
      }
    };
    
    // Identify historic move highlights
    let lastMove = null;
    if (targetIdx > 0) {
      const lastMoveObj = this.historyMoves[targetIdx - 1];
      lastMove = { from: lastMoveObj.from, to: lastMoveObj.to };
    }
    
    // Determine checking status at that specific historic state
    const temp = new Chess(targetFen);
    let checkSq = null;
    if (temp.inCheck()) {
      const turn = temp.turn();
      // Locate checking color's King
      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          const sq = String.fromCharCode(97 + f) + (r + 1).toString();
          const p = temp.get(sq);
          if (p && p.type === 'k' && p.color === turn) {
            checkSq = sq;
            break;
          }
        }
        if (checkSq) break;
      }
    }
    
    // Update the board UI with this historic snapshot
    this.board.updateBoardState(mockGame, lastMove, checkSq);
    this.board.clearIndicators();
    
    // Manage banners overlay warnings
    const isLive = targetIdx === this.historyFens.length - 1;
    if (isLive) {
      this.scrubBanner.style.display = 'none';
      // Sync clock indicators and flags
      this.updatePlayerBanners();
    } else {
      this.scrubBanner.style.display = 'flex';
      
      // Clear active card indicators while scrubbing
      this.playerCard.classList.remove('active-turn');
      this.opponentCard.classList.remove('active-turn');
    }
  }
}

// Instantiate App
document.addEventListener('DOMContentLoaded', () => {
  window.chessApp = new App();
});
