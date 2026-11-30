// Lightweight minimax + alpha-beta pruning chess AI with piece-square tables
(function (Skak) {
const MAT_SCORE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

// Piece-square tables from White's perspective (row 0 = rank 8, row 7 = rank 1)
const PST = {
  p: [
    [0,  0,  0,  0,  0,  0,  0,  0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5,  5, 10, 25, 25, 10,  5,  5],
    [0,  0,  0, 20, 20,  0,  0,  0],
    [5, -5,-10,  0,  0,-10, -5,  5],
    [5, 10, 10,-20,-20, 10, 10,  5],
    [0,  0,  0,  0,  0,  0,  0,  0],
  ],
  n: [
    [-50,-40,-30,-30,-30,-30,-40,-50],
    [-40,-20,  0,  0,  0,  0,-20,-40],
    [-30,  0, 10, 15, 15, 10,  0,-30],
    [-30,  5, 15, 20, 20, 15,  5,-30],
    [-30,  0, 15, 20, 20, 15,  0,-30],
    [-30,  5, 10, 15, 15, 10,  5,-30],
    [-40,-20,  0,  5,  5,  0,-20,-40],
    [-50,-40,-30,-30,-30,-30,-40,-50],
  ],
  b: [
    [-20,-10,-10,-10,-10,-10,-10,-20],
    [-10,  0,  0,  0,  0,  0,  0,-10],
    [-10,  0,  5, 10, 10,  5,  0,-10],
    [-10,  5,  5, 10, 10,  5,  5,-10],
    [-10,  0, 10, 10, 10, 10,  0,-10],
    [-10, 10, 10, 10, 10, 10, 10,-10],
    [-10,  5,  0,  0,  0,  0,  5,-10],
    [-20,-10,-10,-10,-10,-10,-10,-20],
  ],
  r: [
    [0,  0,  0,  0,  0,  0,  0,  0],
    [5, 10, 10, 10, 10, 10, 10,  5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [-5,  0,  0,  0,  0,  0,  0, -5],
    [0,  0,  0,  5,  5,  0,  0,  0],
  ],
  q: [
    [-20,-10,-10, -5, -5,-10,-10,-20],
    [-10,  0,  0,  0,  0,  0,  0,-10],
    [-10,  0,  5,  5,  5,  5,  0,-10],
    [-5,  0,  5,  5,  5,  5,  0, -5],
    [0,  0,  5,  5,  5,  5,  0, -5],
    [-10,  5,  5,  5,  5,  5,  0,-10],
    [-10,  0,  5,  0,  0,  0,  0,-10],
    [-20,-10,-10, -5, -5,-10,-10,-20],
  ],
  k: [
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-20,-30,-30,-40,-40,-30,-30,-20],
    [-10,-20,-20,-20,-20,-20,-20,-10],
    [20, 20,  0,  0,  0,  0, 20, 20],
    [20, 30, 10,  0,  0, 10, 30, 20],
  ],
};

function evaluate(engine) {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = engine.board[r][c];
      if (!p) continue;
      const pstRow = p.color === 'w' ? r : 7 - r;
      const val = MAT_SCORE[p.type] + PST[p.type][pstRow][c];
      score += p.color === 'w' ? val : -val;
    }
  }
  return score;
}

function orderMoves(moves) {
  return moves.sort((a, b) => {
    const scoreA =
      (a.captured ? 10 * MAT_SCORE[a.captured.type] - MAT_SCORE[a.piece.type] : 0) +
      (a.promotion ? MAT_SCORE[a.promotion] : 0);
    const scoreB =
      (b.captured ? 10 * MAT_SCORE[b.captured.type] - MAT_SCORE[b.piece.type] : 0) +
      (b.promotion ? MAT_SCORE[b.promotion] : 0);
    return scoreB - scoreA;
  });
}

function minimax(engine, depth, alpha, beta, maximizing) {
  const moves = engine.getAllLegalMoves(engine.turn);
  if (moves.length === 0) {
    if (engine.isInCheck(engine.turn)) {
      return maximizing ? -100000 - depth : 100000 + depth;
    }
    return 0; // stalemate
  }
  if (depth === 0) return evaluate(engine);

  orderMoves(moves);

  if (maximizing) {
    let best = -Infinity;
    for (const move of moves) {
      engine.makeMove(move, false);
      const val = minimax(engine, depth - 1, alpha, beta, false);
      engine.undoMove();
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of moves) {
      engine.makeMove(move, false);
      const val = minimax(engine, depth - 1, alpha, beta, true);
      engine.undoMove();
      if (val < best) best = val;
      if (val < beta) beta = val;
      if (beta <= alpha) break;
    }
    return best;
  }
}

function chooseAIMove(engine, difficulty = 'medium') {
  const copy = engine.clone();
  const moves = copy.getAllLegalMoves(copy.turn);
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    // Mix of greedy captures and playful randomness
    if (Math.random() < 0.35) {
      return moves[Math.floor(Math.random() * moves.length)];
    }
  }

  const depth = difficulty === 'hard' ? 3 : difficulty === 'medium' ? 2 : 1;
  const maximizing = copy.turn === 'w';
  orderMoves(moves);

  let bestScore = maximizing ? -Infinity : Infinity;
  let bestMoves = [];

  for (const move of moves) {
    copy.makeMove(move, false);
    const val = minimax(copy, depth - 1, -Infinity, Infinity, !maximizing);
    copy.undoMove();

    if (maximizing) {
      if (val > bestScore) {
        bestScore = val;
        bestMoves = [move];
      } else if (val === bestScore) {
        bestMoves.push(move);
      }
    } else {
      if (val < bestScore) {
        bestScore = val;
        bestMoves = [move];
      } else if (val === bestScore) {
        bestMoves.push(move);
      }
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

  Skak.chooseAIMove = chooseAIMove;
})(window.Skak = window.Skak || {});
