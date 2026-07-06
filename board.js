// board.js
// Handles all DOM rendering, dragging (Pointer Events), highlights, and FLIP animations for the chess board.

import { createPieceElement } from './pieces.js';

export class ChessBoard {
  /**
   * @param {HTMLElement} boardElement - The container for the chess board
   * @param {Object} options
   * @param {Function} options.onMoveAttempt - Callback (from, to, promotion) when a move is attempted
   * @param {Function} options.getValidMoves - Callback (square) returning list of valid moves
   * @param {Function} options.getTurn - Callback returning current turn ('w' or 'b')
   * @param {Function} options.getPieceAt - Callback (square) returning piece at square e.g. {type: 'p', color: 'w'}
   * @param {Function} options.isGameActive - Callback returning if game is playable
   */
  constructor(boardElement, options) {
    this.boardEl = boardElement;
    this.options = options;
    
    this.orientation = 'white'; // 'white' or 'black'
    this.squareElements = {}; // Maps square code (e.g. 'e4') to HTMLElement
    
    // Drag and drop state
    this.draggedPiece = null;
    this.sourceSquare = null;
    this.validMoves = [];
    this.startPointerX = 0;
    this.startPointerY = 0;
    this.draggedPieceRect = null;
    
    // Click-to-move state
    this.selectedSquare = null;
    
    // Last move highlight squares
    this.lastMoveSource = null;
    this.lastMoveTarget = null;
    
    this.init();
  }

  init() {
    this.renderBoardSkeleton();
    this.setupGlobalEvents();
  }

  /**
   * Set the board orientation ('white' or 'black') and re-render.
   * @param {string} orientation 
   */
  setOrientation(orientation) {
    if (this.orientation !== orientation) {
      this.orientation = orientation;
      this.renderBoardSkeleton();
      this.selectedSquare = null;
      this.clearIndicators();
    }
  }

  /**
   * Generates the board skeleton (64 squares) in the DOM in the correct orientation.
   */
  renderBoardSkeleton() {
    this.boardEl.innerHTML = '';
    this.squareElements = {};
    
    const ranks = this.orientation === 'white' 
      ? ['8', '7', '6', '5', '4', '3', '2', '1'] 
      : ['1', '2', '3', '4', '5', '6', '7', '8'];
      
    const files = this.orientation === 'white' 
      ? ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] 
      : ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'];

    // Generate squares grid
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const squareCode = files[f] + ranks[r];
        const isDark = (r + f) % 2 === 1;
        
        const squareEl = document.createElement('div');
        squareEl.className = `square ${isDark ? 'dark-square' : 'light-square'}`;
        squareEl.dataset.square = squareCode;
        squareEl.id = `square-${squareCode}`;
        
        // Add notation coordinate labels
        // Render Rank notation on the left column (file index 0)
        if (f === 0) {
          const rankLabel = document.createElement('span');
          rankLabel.className = 'coordinate-label rank-label';
          rankLabel.textContent = ranks[r];
          squareEl.appendChild(rankLabel);
        }
        
        // Render File notation on the bottom row (rank index 7)
        if (r === 7) {
          const fileLabel = document.createElement('span');
          fileLabel.className = 'coordinate-label file-label';
          fileLabel.textContent = files[f];
          squareEl.appendChild(fileLabel);
        }
        
        this.boardEl.appendChild(squareEl);
        this.squareElements[squareCode] = squareEl;
        
        // Square interaction
        squareEl.addEventListener('pointerdown', (e) => this.handleSquarePointerDown(e, squareCode));
      }
    }
  }

  /**
   * Syncs the DOM board state with the model, animating changed pieces.
   * @param {Object} game - Instance of Chess or object with board details
   * @param {string} lastMove - Optional last move object {from, to}
   * @param {string} checkSquare - Optional square containing King in check (e.g. 'e1')
   */
  updateBoardState(game, lastMove = null, checkSquare = null) {
    const updatedSquares = new Set();
    const animationPromises = [];
    
    // Save current positions of all pieces for FLIP animations
    const initialRects = {};
    for (const squareCode in this.squareElements) {
      const squareEl = this.squareElements[squareCode];
      const pieceEl = squareEl.querySelector('.chess-piece');
      if (pieceEl && pieceEl !== this.draggedPiece) {
        initialRects[squareCode] = {
          rect: pieceEl.getBoundingClientRect(),
          piece: pieceEl.dataset.piece,
          el: pieceEl
        };
      }
    }

    // Sync board squares
    for (const squareCode in this.squareElements) {
      const squareEl = this.squareElements[squareCode];
      const piece = game.get(squareCode); // {type: 'p', color: 'w'}
      
      const currentPieceEl = squareEl.querySelector('.chess-piece');
      
      if (!piece) {
        // Square is empty. If it has a piece, remove it
        if (currentPieceEl && currentPieceEl !== this.draggedPiece) {
          currentPieceEl.remove();
        }
      } else {
        const pieceCode = piece.color + piece.type.toUpperCase(); // e.g. 'wP', 'bK'
        
        if (currentPieceEl && currentPieceEl !== this.draggedPiece) {
          if (currentPieceEl.dataset.piece !== pieceCode) {
            // Piece changed type/color, replace it
            currentPieceEl.remove();
            const newPieceEl = createPieceElement(pieceCode);
            squareEl.appendChild(newPieceEl);
            updatedSquares.add(squareCode);
          }
        } else if (currentPieceEl !== this.draggedPiece) {
          // New piece on empty square
          const newPieceEl = createPieceElement(pieceCode);
          squareEl.appendChild(newPieceEl);
          updatedSquares.add(squareCode);
        }
      }
    }

    // Process FLIP animations for pieces that moved
    for (const squareCode in this.squareElements) {
      const squareEl = this.squareElements[squareCode];
      const pieceEl = squareEl.querySelector('.chess-piece');
      
      if (pieceEl && pieceEl !== this.draggedPiece) {
        const pieceCode = pieceEl.dataset.piece;
        
        // Find where this piece came from
        let sourceSquare = null;
        for (const src in initialRects) {
          const info = initialRects[src];
          // Match piece signature and verify that the source square is now different or empty
          if (info.piece === pieceCode && src !== squareCode && !game.get(src)) {
            sourceSquare = src;
            break;
          }
        }

        if (sourceSquare && initialRects[sourceSquare]) {
          const startRect = initialRects[sourceSquare].rect;
          const endRect = pieceEl.getBoundingClientRect();
          
          const dx = startRect.left - endRect.left;
          const dy = startRect.top - endRect.top;
          
          // Apply FLIP transition
          pieceEl.style.transition = 'none';
          pieceEl.style.transform = `translate(${dx}px, ${dy}px)`;
          
          // Trigger reflow
          pieceEl.offsetHeight;
          
          pieceEl.style.transition = 'transform 200ms cubic-bezier(0.4, 0, 0.2, 1)';
          pieceEl.style.transform = 'translate(0, 0)';
          
          const transitionPromise = new Promise((resolve) => {
            pieceEl.addEventListener('transitionend', () => {
              pieceEl.style.transition = '';
              pieceEl.style.transform = '';
              resolve();
            }, { once: true });
          });
          animationPromises.push(transitionPromise);
        }
      }
    }

    // Set highlights for last move
    this.updateLastMoveHighlight(lastMove);

    // Set highlight for check
    this.updateCheckHighlight(checkSquare);

    // Re-verify that dragged piece is cleaned up if it was dropped
    if (this.draggedPiece && !this.draggedPiece.isConnected) {
      this.draggedPiece = null;
    }
  }

  /**
   * Slide the dragged piece from its visual drop coordinate to its new center square.
   * @param {HTMLElement} pieceEl 
   * @param {DOMRect} dragRect 
   */
  animateDrop(pieceEl, dragRect) {
    if (!pieceEl) return;
    const targetRect = pieceEl.getBoundingClientRect();
    const dx = dragRect.left - targetRect.left;
    const dy = dragRect.top - targetRect.top;
    
    pieceEl.style.transition = 'none';
    pieceEl.style.transform = `translate(${dx}px, ${dy}px)`;
    pieceEl.style.zIndex = '1000';
    
    pieceEl.offsetHeight; // Reflow
    
    pieceEl.style.transition = 'transform 200ms cubic-bezier(0.25, 1, 0.5, 1)';
    pieceEl.style.transform = 'translate(0, 0)';
    
    pieceEl.addEventListener('transitionend', () => {
      pieceEl.style.transition = '';
      pieceEl.style.transform = '';
      pieceEl.style.zIndex = '';
    }, { once: true });
  }

  /**
   * Highlights the squares of the last move.
   * @param {Object} lastMove - {from, to}
   */
  updateLastMoveHighlight(lastMove) {
    // Clear old highlights
    if (this.lastMoveSource && this.squareElements[this.lastMoveSource]) {
      this.squareElements[this.lastMoveSource].classList.remove('last-move-source');
    }
    if (this.lastMoveTarget && this.squareElements[this.lastMoveTarget]) {
      this.squareElements[this.lastMoveTarget].classList.remove('last-move-target');
    }

    if (lastMove) {
      this.lastMoveSource = lastMove.from;
      this.lastMoveTarget = lastMove.to;
      
      if (this.squareElements[this.lastMoveSource]) {
        this.squareElements[this.lastMoveSource].classList.add('last-move-source');
      }
      if (this.squareElements[this.lastMoveTarget]) {
        this.squareElements[this.lastMoveTarget].classList.add('last-move-target');
      }
    } else {
      this.lastMoveSource = null;
      this.lastMoveTarget = null;
    }
  }

  /**
   * Highlights the King's square in red when in check.
   * @param {string|null} checkSquare 
   */
  updateCheckHighlight(checkSquare) {
    // Clear all check highlights first
    for (const square in this.squareElements) {
      this.squareElements[square].classList.remove('king-in-check');
    }
    
    if (checkSquare && this.squareElements[checkSquare]) {
      this.squareElements[checkSquare].classList.add('king-in-check');
    }
  }

  /**
   * Highlights valid target squares for the selected piece.
   */
  showValidMoveIndicators(validMoves) {
    this.clearIndicators();
    this.validMoves = validMoves;
    
    validMoves.forEach((moveStr) => {
      // Moves from chess.js verbose are typically like {to: 'e4', flags: '...'}
      // We look at the 'to' square.
      const toSquare = typeof moveStr === 'string' ? moveStr.slice(-2) : moveStr.to;
      const squareEl = this.squareElements[toSquare];
      if (squareEl) {
        squareEl.classList.add('valid-move-target');
        
        // Capture indicator or Standard move indicator
        const isCapture = typeof moveStr === 'object' 
          ? moveStr.flags.includes('c') || moveStr.flags.includes('e') // 'c' = standard capture, 'e' = en passant
          : squareEl.querySelector('.chess-piece') !== null;
          
        if (isCapture) {
          const ring = document.createElement('div');
          ring.className = 'valid-move-capture-ring';
          squareEl.appendChild(ring);
        } else {
          const dot = document.createElement('div');
          dot.className = 'valid-move-dot';
          squareEl.appendChild(dot);
        }
      }
    });
  }

  clearIndicators() {
    for (const squareCode in this.squareElements) {
      const squareEl = this.squareElements[squareCode];
      squareEl.classList.remove('valid-move-target', 'selected-square', 'drag-hover');
      
      const dot = squareEl.querySelector('.valid-move-dot');
      if (dot) dot.remove();
      
      const ring = squareEl.querySelector('.valid-move-capture-ring');
      if (ring) ring.remove();
    }
    this.validMoves = [];
  }

  /**
   * Square click / pointer interaction. Handles drag-and-drop initialization and click-to-move logic.
   */
  handleSquarePointerDown(event, squareCode) {
    if (!this.options.isGameActive()) return;
    
    const squareEl = this.squareElements[squareCode];
    const pieceEl = squareEl.querySelector('.chess-piece');
    const turn = this.options.getTurn();
    
    // Check if clicking a valid destination square (Click-To-Move destination)
    const isTargetMove = this.validMoves.some(m => (typeof m === 'string' ? m.slice(-2) : m.to) === squareCode);
    
    if (isTargetMove && this.selectedSquare) {
      // Clicked on a valid target square: Make the move
      this.attemptMove(this.selectedSquare, squareCode);
      return;
    }
    
    // If we click on a piece of the current turn's color, initialize drag and selection
    if (pieceEl) {
      const pieceColor = pieceEl.dataset.piece[0]; // 'w' or 'b'
      
      if (pieceColor === turn) {
        // Selection highlight
        this.clearIndicators();
        this.selectedSquare = squareCode;
        squareEl.classList.add('selected-square');
        
        // Show valid moves
        const validMoves = this.options.getValidMoves(squareCode);
        this.showValidMoveIndicators(validMoves);
        
        // Initialize dragging
        this.draggedPiece = pieceEl;
        this.sourceSquare = squareCode;
        this.startPointerX = event.clientX;
        this.startPointerY = event.clientY;
        this.draggedPieceRect = pieceEl.getBoundingClientRect();
        
        pieceEl.classList.add('dragging');
        pieceEl.style.zIndex = '1000';
        
        // Prevent default browser dragging behaviors
        event.preventDefault();
      } else {
        // Clicked on enemy piece that isn't a valid move target: Clear selection
        this.clearIndicators();
        this.selectedSquare = null;
      }
    } else {
      // Clicked on empty square that isn't a valid target: Clear selection
      this.clearIndicators();
      this.selectedSquare = null;
    }
  }

  setupGlobalEvents() {
    // Handle pointer moves across the entire document during drag
    document.addEventListener('pointermove', (e) => this.handlePointerMove(e));
    document.addEventListener('pointerup', (e) => this.handlePointerUp(e));
  }

  handlePointerMove(event) {
    if (!this.draggedPiece || !this.sourceSquare) return;
    
    const dx = event.clientX - this.startPointerX;
    const dy = event.clientY - this.startPointerY;
    
    // Update dragging position
    this.draggedPiece.style.transform = `translate(${dx}px, ${dy}px) scale(1.08)`;
    
    // Find square elements currently hovered by the pointer
    const targetEl = document.elementFromPoint(event.clientX, event.clientY);
    const hoveredSquareEl = targetEl ? targetEl.closest('.square') : null;
    
    // Clear hover status from all squares
    for (const squareCode in this.squareElements) {
      this.squareElements[squareCode].classList.remove('drag-hover');
    }
    
    if (hoveredSquareEl) {
      const hoveredSquare = hoveredSquareEl.dataset.square;
      const isValid = this.validMoves.some(m => (typeof m === 'string' ? m.slice(-2) : m.to) === hoveredSquare);
      if (isValid) {
        hoveredSquareEl.classList.add('drag-hover');
      }
    }
  }

  handlePointerUp(event) {
    if (!this.draggedPiece || !this.sourceSquare) return;
    
    const pieceEl = this.draggedPiece;
    const sourceSq = this.sourceSquare;
    const dragRect = pieceEl.getBoundingClientRect();
    
    // Reset piece styles
    pieceEl.classList.remove('dragging');
    pieceEl.style.transform = '';
    pieceEl.style.zIndex = '';
    
    // Clear drag state variables BEFORE any callbacks that might redraw the board
    this.draggedPiece = null;
    this.sourceSquare = null;
    
    // Clear hover styling from squares
    for (const squareCode in this.squareElements) {
      this.squareElements[squareCode].classList.remove('drag-hover');
    }
    
    // Find target square under the mouse pointer
    const targetEl = document.elementFromPoint(event.clientX, event.clientY);
    const hoveredSquareEl = targetEl ? targetEl.closest('.square') : null;
    
    if (hoveredSquareEl) {
      const targetSq = hoveredSquareEl.dataset.square;
      const isValid = this.validMoves.some(m => (typeof m === 'string' ? m.slice(-2) : m.to) === targetSq);
      
      if (isValid) {
        // Attempt the move!
        this.attemptMove(sourceSq, targetSq, dragRect);
        this.clearIndicators();
        this.selectedSquare = null;
      } else {
        // Snap back to source center
        this.animateSnapBack(pieceEl, dragRect);
      }
    } else {
      // Snap back to source center
      this.animateSnapBack(pieceEl, dragRect);
    }
  }

  /**
   * Snaps the piece back to its starting square center if a drag is cancelled/invalid.
   * @param {HTMLElement} pieceEl 
   * @param {DOMRect} dragRect 
   */
  animateSnapBack(pieceEl, dragRect) {
    const parentEl = pieceEl.parentElement;
    if (!parentEl) return;
    
    const targetRect = parentEl.getBoundingClientRect();
    const dx = dragRect.left - targetRect.left;
    const dy = dragRect.top - targetRect.top;
    
    pieceEl.style.transition = 'none';
    pieceEl.style.transform = `translate(${dx}px, ${dy}px)`;
    pieceEl.style.zIndex = '1000';
    
    pieceEl.offsetHeight; // Reflow
    
    pieceEl.style.transition = 'transform 200ms cubic-bezier(0.25, 1, 0.5, 1)';
    pieceEl.style.transform = 'translate(0, 0)';
    
    pieceEl.addEventListener('transitionend', () => {
      pieceEl.style.transition = '';
      pieceEl.style.transform = '';
      pieceEl.style.zIndex = '';
    }, { once: true });
  }

  /**
   * Coordinates pawn promotion checks before submitting moves to the controller.
   */
  async attemptMove(from, to, dragRect = null) {
    const piece = this.options.getPieceAt(from);
    if (!piece) return;
    
    // Check if this move is a Pawn Promotion
    const isPawn = piece.type.toLowerCase() === 'p';
    const isTargetRank = to.endsWith('8') || to.endsWith('1');
    
    if (isPawn && isTargetRank) {
      // Trigger pawn promotion modal selection
      const promotionPiece = await this.showPromotionModal(piece.color);
      if (promotionPiece) {
        this.options.onMoveAttempt(from, to, promotionPiece, dragRect);
      } else {
        // User cancelled or closed the modal, return piece to original square
        const pieceEl = this.squareElements[from].querySelector('.chess-piece');
        if (pieceEl) {
          if (dragRect) {
            this.animateSnapBack(pieceEl, dragRect);
          } else {
            this.clearIndicators();
          }
        }
      }
    } else {
      // Normal move
      this.options.onMoveAttempt(from, to, null, dragRect);
    }
  }

  /**
   * Spawns a clean glassmorphic pawn promotion selector modal overlay.
   * @param {string} color - 'w' or 'b'
   * @returns {Promise<string>} - Resolves with 'q', 'r', 'b', 'n'
   */
  showPromotionModal(color) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'promotion-overlay';
      
      const modal = document.createElement('div');
      modal.className = 'promotion-modal';
      
      const title = document.createElement('h3');
      title.textContent = 'Pawn Promotion';
      modal.appendChild(title);
      
      const piecesContainer = document.createElement('div');
      piecesContainer.className = 'promotion-pieces';
      
      const choices = [
        { type: 'q', label: 'Queen' },
        { type: 'r', label: 'Rook' },
        { type: 'b', label: 'Bishop' },
        { type: 'n', label: 'Knight' }
      ];
      
      choices.forEach((choice) => {
        const btn = document.createElement('button');
        btn.className = 'promotion-btn';
        
        const pieceCode = color + choice.type.toUpperCase(); // e.g. 'wQ', 'bN'
        const img = createPieceElement(pieceCode, choice.label);
        
        btn.appendChild(img);
        
        const text = document.createElement('span');
        text.textContent = choice.label;
        btn.appendChild(text);
        
        btn.addEventListener('click', () => {
          overlay.remove();
          resolve(choice.type);
        });
        
        piecesContainer.appendChild(btn);
      });
      
      modal.appendChild(piecesContainer);
      overlay.appendChild(modal);
      document.body.appendChild(overlay);
      
      // Allow closing overlay by clicking outside (cancels promotion)
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          overlay.remove();
          resolve(null);
        }
      });
    });
  }
}
