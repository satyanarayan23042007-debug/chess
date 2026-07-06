// stockfish.js
// This file runs inside the Web Worker context.
// It imports the Stockfish engine from a secure CDN.
// Emscripten-compiled Stockfish.js automatically registers self.onmessage
// and listens for UCI commands from the main thread.

importScripts('https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js');
