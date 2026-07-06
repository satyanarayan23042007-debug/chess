// pieces.js
// Maps chess piece codes (e.g., 'wP' for White Pawn, 'bK' for Black King)
// to high-resolution transparent SVG vector images hosted on Wikimedia Commons.

export const PIECE_IMAGES = {
  wK: 'https://upload.wikimedia.org/wikipedia/commons/4/42/Chess_klt45.svg',
  wQ: 'https://upload.wikimedia.org/wikipedia/commons/1/15/Chess_qlt45.svg',
  wR: 'https://upload.wikimedia.org/wikipedia/commons/7/72/Chess_rlt45.svg',
  wB: 'https://upload.wikimedia.org/wikipedia/commons/b/b1/Chess_blt45.svg',
  wN: 'https://upload.wikimedia.org/wikipedia/commons/7/70/Chess_nlt45.svg',
  wP: 'https://upload.wikimedia.org/wikipedia/commons/4/45/Chess_plt45.svg',
  bK: 'https://upload.wikimedia.org/wikipedia/commons/f/f0/Chess_kdt45.svg',
  bQ: 'https://upload.wikimedia.org/wikipedia/commons/4/47/Chess_qdt45.svg',
  bR: 'https://upload.wikimedia.org/wikipedia/commons/f/ff/Chess_rdt45.svg',
  bB: 'https://upload.wikimedia.org/wikipedia/commons/9/98/Chess_bdt45.svg',
  bN: 'https://upload.wikimedia.org/wikipedia/commons/e/ef/Chess_ndt45.svg',
  bP: 'https://upload.wikimedia.org/wikipedia/commons/c/c7/Chess_pdt45.svg',
};

/**
 * Helper to get the image element string or element for a piece
 * @param {string} piece - Code like 'wP' or 'bK'
 * @param {string} alt - Alt text
 * @returns {HTMLImageElement}
 */
export function createPieceElement(piece, alt = '') {
  const img = document.createElement('img');
  img.src = PIECE_IMAGES[piece];
  img.alt = alt || piece;
  img.className = 'chess-piece';
  img.draggable = false; // We use Pointer Events for dragging, disable default HTML5 drag
  img.dataset.piece = piece;
  return img;
}
