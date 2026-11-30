// Complete standard chess rules engine (zero dependencies)
(function (Skak) {
  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  function squareName(r, c) {
    return `${FILES[c]}${8 - r}`;
  }

  class ChessEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
    const backRank = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];

    for (let c = 0; c < 8; c++) {
      this.board[0][c] = { type: backRank[c], color: 'b' };
      this.board[1][c] = { type: 'p', color: 'b' };
      this.board[6][c] = { type: 'p', color: 'w' };
      this.board[7][c] = { type: backRank[c], color: 'w' };
    }

    this.turn = 'w';
    this.castling = { wK: true, wQ: true, bK: true, bQ: true };
    this.enPassant = null; // { r, c } target square behind double-pushed pawn
    this.halfMoveClock = 0;
    this.fullMoveNumber = 1;
    this.history = [];
    this.positionCounts = new Map();
    this._recordPosition();
  }

  clone() {
    const copy = Object.create(ChessEngine.prototype);
    copy.board = this.board.map(row => row.map(cell => (cell ? { ...cell } : null)));
    copy.turn = this.turn;
    copy.castling = { ...this.castling };
    copy.enPassant = this.enPassant ? { ...this.enPassant } : null;
    copy.halfMoveClock = this.halfMoveClock;
    copy.fullMoveNumber = this.fullMoveNumber;
    copy.history = [];
    copy.positionCounts = new Map(this.positionCounts);
    return copy;
  }

  getPiece(r, c) {
    if (r < 0 || r > 7 || c < 0 || c > 7) return null;
    return this.board[r][c];
  }

  _positionKey() {
    let key = '';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        key += p ? (p.color === 'w' ? p.type.toUpperCase() : p.type) : '.';
      }
    }
    const cStr =
      (this.castling.wK ? 'K' : '') +
      (this.castling.wQ ? 'Q' : '') +
      (this.castling.bK ? 'k' : '') +
      (this.castling.bQ ? 'q' : '');
    const epStr = this.enPassant ? `${this.enPassant.r},${this.enPassant.c}` : '-';
    return `${key}|${this.turn}|${cStr || '-'}|${epStr}`;
  }

  _recordPosition() {
    const k = this._positionKey();
    this.positionCounts.set(k, (this.positionCounts.get(k) || 0) + 1);
    return k;
  }

  findKing(color) {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (p && p.color === color && p.type === 'k') return { r, c };
      }
    }
    return null;
  }

  isSquareAttacked(r, c, byColor) {
    // Pawn attacks
    const pawnRow = byColor === 'w' ? r + 1 : r - 1;
    if (pawnRow >= 0 && pawnRow < 8) {
      for (const dc of [-1, 1]) {
        const pc = c + dc;
        if (pc >= 0 && pc < 8) {
          const p = this.board[pawnRow][pc];
          if (p && p.color === byColor && p.type === 'p') return true;
        }
      }
    }

    // Knight attacks
    const knightDirs = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of knightDirs) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = this.board[nr][nc];
        if (p && p.color === byColor && p.type === 'n') return true;
      }
    }

    // King attacks
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const p = this.board[nr][nc];
          if (p && p.color === byColor && p.type === 'k') return true;
        }
      }
    }

    // Sliding: rook / queen
    const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of orthoDirs) {
      let nr = r + dr, nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = this.board[nr][nc];
        if (p) {
          if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    // Sliding: bishop / queen
    const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (const [dr, dc] of diagDirs) {
      let nr = r + dr, nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = this.board[nr][nc];
        if (p) {
          if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    return false;
  }

  isInCheck(color) {
    const king = this.findKing(color);
    if (!king) return false;
    return this.isSquareAttacked(king.r, king.c, color === 'w' ? 'b' : 'w');
  }

  _generatePseudoMoves(r, c) {
    const piece = this.board[r][c];
    if (!piece) return [];
    const { type, color } = piece;
    const enemy = color === 'w' ? 'b' : 'w';
    const moves = [];

    const addMove = (tr, tc, extra = {}) => {
      moves.push({
        from: { r, c },
        to: { r: tr, c: tc },
        piece: { ...piece },
        captured: this.board[tr][tc] ? { ...this.board[tr][tc] } : null,
        ...extra,
      });
    };

    if (type === 'p') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? 6 : 1;
      const promoRow = color === 'w' ? 0 : 7;

      const oneStep = r + dir;
      if (oneStep >= 0 && oneStep < 8 && !this.board[oneStep][c]) {
        if (oneStep === promoRow) {
          for (const promo of ['q', 'r', 'b', 'n']) {
            addMove(oneStep, c, { promotion: promo });
          }
        } else {
          addMove(oneStep, c);
        }
        const twoStep = r + dir * 2;
        if (r === startRow && !this.board[twoStep][c]) {
          addMove(twoStep, c, { isDoublePush: true });
        }
      }

      for (const dc of [-1, 1]) {
        const tc = c + dc;
        if (tc < 0 || tc > 7 || oneStep < 0 || oneStep > 7) continue;
        const target = this.board[oneStep][tc];
        if (target && target.color === enemy) {
          if (oneStep === promoRow) {
            for (const promo of ['q', 'r', 'b', 'n']) {
              addMove(oneStep, tc, { promotion: promo });
            }
          } else {
            addMove(oneStep, tc);
          }
        } else if (this.enPassant && this.enPassant.r === oneStep && this.enPassant.c === tc) {
          addMove(oneStep, tc, {
            isEnPassant: true,
            captured: { ...this.board[r][tc] },
          });
        }
      }
    } else if (type === 'n') {
      const dirs = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ];
      for (const [dr, dc] of dirs) {
        const tr = r + dr, tc = c + dc;
        if (tr >= 0 && tr < 8 && tc >= 0 && tc < 8) {
          const target = this.board[tr][tc];
          if (!target || target.color === enemy) addMove(tr, tc);
        }
      }
    } else if (type === 'b' || type === 'r' || type === 'q') {
      const dirs = [];
      if (type === 'b' || type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      if (type === 'r' || type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      for (const [dr, dc] of dirs) {
        let tr = r + dr, tc = c + dc;
        while (tr >= 0 && tr < 8 && tc >= 0 && tc < 8) {
          const target = this.board[tr][tc];
          if (!target) {
            addMove(tr, tc);
          } else {
            if (target.color === enemy) addMove(tr, tc);
            break;
          }
          tr += dr;
          tc += dc;
        }
      }
    } else if (type === 'k') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const tr = r + dr, tc = c + dc;
          if (tr >= 0 && tr < 8 && tc >= 0 && tc < 8) {
            const target = this.board[tr][tc];
            if (!target || target.color === enemy) addMove(tr, tc);
          }
        }
      }

      // Castling
      const homeRow = color === 'w' ? 7 : 0;
      if (r === homeRow && c === 4 && !this.isSquareAttacked(homeRow, 4, enemy)) {
        const canK = color === 'w' ? this.castling.wK : this.castling.bK;
        const canQ = color === 'w' ? this.castling.wQ : this.castling.bQ;
        if (
          canK &&
          !this.board[homeRow][5] &&
          !this.board[homeRow][6] &&
          this.board[homeRow][7]?.type === 'r' &&
          this.board[homeRow][7]?.color === color &&
          !this.isSquareAttacked(homeRow, 5, enemy) &&
          !this.isSquareAttacked(homeRow, 6, enemy)
        ) {
          addMove(homeRow, 6, { isCastle: 'K' });
        }
        if (
          canQ &&
          !this.board[homeRow][3] &&
          !this.board[homeRow][2] &&
          !this.board[homeRow][1] &&
          this.board[homeRow][0]?.type === 'r' &&
          this.board[homeRow][0]?.color === color &&
          !this.isSquareAttacked(homeRow, 3, enemy) &&
          !this.isSquareAttacked(homeRow, 2, enemy)
        ) {
          addMove(homeRow, 2, { isCastle: 'Q' });
        }
      }
    }

    return moves;
  }

  _leavesKingInCheck(move) {
    const { from, to, piece, isEnPassant, isCastle } = move;
    const savedFrom = this.board[from.r][from.c];
    const savedTo = this.board[to.r][to.c];
    let savedEP = null;

    this.board[to.r][to.c] = move.promotion
      ? { type: move.promotion, color: piece.color }
      : savedFrom;
    this.board[from.r][from.c] = null;

    if (isEnPassant) {
      savedEP = this.board[from.r][to.c];
      this.board[from.r][to.c] = null;
    }

    let rookFrom = null, rookTo = null;
    if (isCastle === 'K') {
      rookFrom = 7; rookTo = 5;
      this.board[from.r][rookTo] = this.board[from.r][rookFrom];
      this.board[from.r][rookFrom] = null;
    } else if (isCastle === 'Q') {
      rookFrom = 0; rookTo = 3;
      this.board[from.r][rookTo] = this.board[from.r][rookFrom];
      this.board[from.r][rookFrom] = null;
    }

    const inCheck = this.isInCheck(piece.color);

    // Restore
    this.board[from.r][from.c] = savedFrom;
    this.board[to.r][to.c] = savedTo;
    if (isEnPassant) this.board[from.r][to.c] = savedEP;
    if (rookFrom !== null) {
      this.board[from.r][rookFrom] = this.board[from.r][rookTo];
      this.board[from.r][rookTo] = null;
    }

    return inCheck;
  }

  getLegalMoves(r, c) {
    const piece = this.board[r][c];
    if (!piece || piece.color !== this.turn) return [];
    return this._generatePseudoMoves(r, c).filter(m => !this._leavesKingInCheck(m));
  }

  getAllLegalMoves(color = this.turn) {
    const savedTurn = this.turn;
    this.turn = color;
    const all = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (this.board[r][c]?.color === color) {
          all.push(...this.getLegalMoves(r, c));
        }
      }
    }
    this.turn = savedTurn;
    return all;
  }

  _computeSAN(move, allLegalMovesBefore) {
    if (move.isCastle === 'K') return 'O-O';
    if (move.isCastle === 'Q') return 'O-O-O';

    const { from, to, piece, captured, promotion } = move;
    let san = '';
    if (piece.type === 'p') {
      if (captured) san += FILES[from.c] + 'x';
      san += squareName(to.r, to.c);
      if (promotion) san += '=' + promotion.toUpperCase();
    } else {
      san += piece.type.toUpperCase();
      // Disambiguation
      const siblings = allLegalMovesBefore.filter(
        m =>
          m.piece.type === piece.type &&
          m.to.r === to.r &&
          m.to.c === to.c &&
          (m.from.r !== from.r || m.from.c !== from.c)
      );
      if (siblings.length > 0) {
        const sameFile = siblings.some(m => m.from.c === from.c);
        const sameRank = siblings.some(m => m.from.r === from.r);
        if (!sameFile) san += FILES[from.c];
        else if (!sameRank) san += String(8 - from.r);
        else san += squareName(from.r, from.c);
      }
      if (captured) san += 'x';
      san += squareName(to.r, to.c);
    }
    return san;
  }

  makeMove(move, computeNotation = true) {
    const allBefore = computeNotation ? this.getAllLegalMoves(this.turn) : null;
    let san = computeNotation ? this._computeSAN(move, allBefore) : '';

    const record = {
      move: { ...move, from: { ...move.from }, to: { ...move.to } },
      prevCastling: { ...this.castling },
      prevEnPassant: this.enPassant ? { ...this.enPassant } : null,
      prevHalfMoveClock: this.halfMoveClock,
      prevFullMoveNumber: this.fullMoveNumber,
      san,
      posKey: null,
    };

    const { from, to, piece, captured, isEnPassant, isCastle, promotion } = move;

    // Move piece
    this.board[to.r][to.c] = promotion
      ? { type: promotion, color: piece.color }
      : { ...piece };
    this.board[from.r][from.c] = null;

    if (isEnPassant) {
      this.board[from.r][to.c] = null;
    }

    if (isCastle === 'K') {
      this.board[from.r][5] = this.board[from.r][7];
      this.board[from.r][7] = null;
    } else if (isCastle === 'Q') {
      this.board[from.r][3] = this.board[from.r][0];
      this.board[from.r][0] = null;
    }

    // Update castling rights
    if (piece.type === 'k') {
      if (piece.color === 'w') {
        this.castling.wK = false;
        this.castling.wQ = false;
      } else {
        this.castling.bK = false;
        this.castling.bQ = false;
      }
    }
    if (from.r === 7 && from.c === 0) this.castling.wQ = false;
    if (from.r === 7 && from.c === 7) this.castling.wK = false;
    if (from.r === 0 && from.c === 0) this.castling.bQ = false;
    if (from.r === 0 && from.c === 7) this.castling.bK = false;
    if (to.r === 7 && to.c === 0) this.castling.wQ = false;
    if (to.r === 7 && to.c === 7) this.castling.wK = false;
    if (to.r === 0 && to.c === 0) this.castling.bQ = false;
    if (to.r === 0 && to.c === 7) this.castling.bK = false;

    // Update en passant
    if (piece.type === 'p' && Math.abs(to.r - from.r) === 2) {
      this.enPassant = { r: (from.r + to.r) / 2, c: from.c };
    } else {
      this.enPassant = null;
    }

    // Clocks
    if (piece.type === 'p' || captured) this.halfMoveClock = 0;
    else this.halfMoveClock++;

    if (this.turn === 'b') this.fullMoveNumber++;
    this.turn = this.turn === 'w' ? 'b' : 'w';

    record.posKey = this._recordPosition();

    if (computeNotation) {
      const status = this.getGameStatus();
      if (status.over && status.reason === 'checkmate') record.san += '#';
      else if (status.inCheck) record.san += '+';
    }

    this.history.push(record);
    return record;
  }

  undoMove() {
    if (this.history.length === 0) return null;
    const record = this.history.pop();
    const { move, prevCastling, prevEnPassant, prevHalfMoveClock, prevFullMoveNumber, posKey } = record;

    // Decrement position count
    const cnt = this.positionCounts.get(posKey) || 0;
    if (cnt <= 1) this.positionCounts.delete(posKey);
    else this.positionCounts.set(posKey, cnt - 1);

    const { from, to, piece, captured, isEnPassant, isCastle } = move;
    this.turn = piece.color;
    this.castling = prevCastling;
    this.enPassant = prevEnPassant;
    this.halfMoveClock = prevHalfMoveClock;
    this.fullMoveNumber = prevFullMoveNumber;

    this.board[from.r][from.c] = { ...piece };
    if (isEnPassant) {
      this.board[to.r][to.c] = null;
      this.board[from.r][to.c] = { ...captured };
    } else {
      this.board[to.r][to.c] = captured ? { ...captured } : null;
    }

    if (isCastle === 'K') {
      this.board[from.r][7] = this.board[from.r][5];
      this.board[from.r][5] = null;
    } else if (isCastle === 'Q') {
      this.board[from.r][0] = this.board[from.r][3];
      this.board[from.r][3] = null;
    }

    return record;
  }

  _isInsufficientMaterial() {
    const pieces = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (p && p.type !== 'k') pieces.push({ ...p, r, c });
      }
    }
    if (pieces.length === 0) return true; // K vs K
    if (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b')) return true;
    if (
      pieces.length === 2 &&
      pieces[0].type === 'b' &&
      pieces[1].type === 'b' &&
      pieces[0].color !== pieces[1].color &&
      (pieces[0].r + pieces[0].c) % 2 === (pieces[1].r + pieces[1].c) % 2
    ) {
      return true; // K+B vs K+B same color
    }
    return false;
  }

  getGameStatus() {
    const inCheck = this.isInCheck(this.turn);
    const legalMoves = this.getAllLegalMoves(this.turn);

    if (legalMoves.length === 0) {
      if (inCheck) {
        const winner = this.turn === 'w' ? 'b' : 'w';
        return { over: true, result: winner, reason: 'checkmate', inCheck: true };
      }
      return { over: true, result: 'draw', reason: 'stalemate', inCheck: false };
    }

    if (this.halfMoveClock >= 100) {
      return { over: true, result: 'draw', reason: '50-move rule', inCheck };
    }

    const posKey = this._positionKey();
    if ((this.positionCounts.get(posKey) || 0) >= 3) {
      return { over: true, result: 'draw', reason: 'threefold repetition', inCheck };
    }

    if (this._isInsufficientMaterial()) {
      return { over: true, result: 'draw', reason: 'insufficient material', inCheck };
    }

    return { over: false, result: null, reason: null, inCheck };
  }

  getCapturedPieces() {
    const capturedByWhite = [];
    const capturedByBlack = [];
    for (const rec of this.history) {
      if (rec.move.captured) {
        if (rec.move.piece.color === 'w') capturedByWhite.push(rec.move.captured.type);
        else capturedByBlack.push(rec.move.captured.type);
      }
    }
    const order = { q: 0, r: 1, b: 2, n: 3, p: 4 };
    capturedByWhite.sort((a, b) => order[a] - order[b]);
    capturedByBlack.sort((a, b) => order[a] - order[b]);

    let wMat = 0, bMat = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (!p) continue;
        if (p.color === 'w') wMat += PIECE_VALUES[p.type];
        else bMat += PIECE_VALUES[p.type];
      }
    }
    return { w: capturedByWhite, b: capturedByBlack, advantage: wMat - bMat };
  }
}

  Skak.FILES = FILES;
  Skak.PIECE_VALUES = PIECE_VALUES;
  Skak.squareName = squareName;
  Skak.ChessEngine = ChessEngine;
})(window.Skak = window.Skak || {});
