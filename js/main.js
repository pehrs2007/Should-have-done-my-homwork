// Game controller:
// Chess -> (after 7 moves) Quake & Crumble -> Follow Spinning Hero Pawn -> Flash White ->
// Pawn Falls & Spins into Open World -> Lands with Pixel Shadow -> Pixel Dialogue -> Explore
(function (Skak) {
  const { ChessEngine, chooseAIMove, IsometricRenderer, OpenWorld, soundFX } = Skak;

  const DIALOGUE_TEXT =
    'Midway upon the journey of our life I found myself within a forest dark, for the straightforward pathway had been lost';
  const TRIGGER_MOVES = 12;
  const CHEAT_CODE = 'virgil';
  let cheatBuffer = '';

  const engine = new ChessEngine();
  const canvas = document.getElementById('board-canvas');
  const renderer = new IsometricRenderer(canvas);
  const world = new OpenWorld(1321);

  // Phases: 'chess' | 'collapse' | 'world'
  let phase = 'chess';
  let mode = 'ai';
  const aiColor = 'b';
  const difficulty = 'medium';
  let aiThinking = false;
  let aiTimer = null;

  let collapse = null;
  let worldEnterTime = 0;

  // Landing state for the falling & spinning hero pawn in the open world
  const landingState = {
    landed: false,
    fallHeight: 68,
    spinAngle: 0,
    impactShake: 0,
    landTime: 0,
  };

  const dialogue = {
    active: false,
    text: DIALOGUE_TEXT,
    visibleChars: 0,
    lastCharTime: 0,
  };

  function isHumanTurn() {
    if (mode === 'pvp') return true;
    return engine.turn !== aiColor;
  }

  function clearSelection() {
    renderer.selectedSquare = null;
    renderer.legalMoves = [];
  }

  function syncRendererHighlights() {
    const lastRec = engine.history[engine.history.length - 1];
    renderer.lastMove = lastRec ? { from: lastRec.move.from, to: lastRec.move.to } : null;
    renderer.checkSquare = engine.isInCheck(engine.turn) ? engine.findKing(engine.turn) : null;
  }

  function findHeroPawn() {
    // Prefer the white pawn that moved most recently, otherwise nearest white pawn to center
    for (let i = engine.history.length - 1; i >= 0; i--) {
      const m = engine.history[i].move;
      if (m.piece.color === 'w' && m.piece.type === 'p') {
        const p = engine.board[m.to.r][m.to.c];
        if (p && p.color === 'w' && p.type === 'p') return { r: m.to.r, c: m.to.c };
      }
    }
    let best = { r: 6, c: 4 };
    let bestDist = Infinity;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = engine.board[r][c];
        if (p && p.color === 'w' && p.type === 'p') {
          const d = Math.hypot(r - 3.5, c - 3.5);
          if (d < bestDist) {
            bestDist = d;
            best = { r, c };
          }
        }
      }
    }
    return best;
  }

  function startCollapseSequence() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiThinking = false;
    clearSelection();
    renderer.activeAnim = null;

    const heroSq = findHeroPawn();
    const heroVis = renderer.boardToVisual(heroSq.r, heroSq.c);
    const heroDelay = 1.15;

    const tiles = [];
    for (let sum = 0; sum <= 14; sum++) {
      for (let vr = 0; vr < 8; vr++) {
        const vc = sum - vr;
        if (vc < 0 || vc > 7) continue;
        const { r, c } = renderer.visualToBoard(vr, vc);
        const piece = engine.board[r][c] ? { ...engine.board[r][c] } : null;
        const isHero = r === heroSq.r && c === heroSq.c;

        const distFromHero = Math.hypot(vr - heroVis.vr, vc - heroVis.vc);
        // Tiles farther from the hero pawn crumble first; hero's tile drops right around heroDelay
        const delay = isHero
          ? heroDelay
          : 0.7 + Math.max(0, (5.5 - distFromHero) * 0.12) + Math.random() * 0.25;
        const vx = isHero ? 0 : (Math.random() - 0.5) * 18;
        // Other tiles fall faster than the hero pawn so they scatter away while camera tracks the pawn
        const gravity = isHero ? 165 : 155 + Math.random() * 65;

        tiles.push({ vr, vc, r, c, piece, isHero, delay, vx, gravity });
      }
    }

    collapse = {
      startTime: performance.now(),
      tiles,
      hero: { vr: heroVis.vr, vc: heroVis.vc, r: heroSq.r, c: heroSq.c, delay: heroDelay },
      crumblePlayed: false,
      flashPlayed: false,
    };

    phase = 'collapse';
    soundFX.quake();
  }

  function enterOpenWorld(now) {
    phase = 'world';
    worldEnterTime = now;
    world.reset(1321);

    // Pawn enters the open world still falling and spinning from above!
    landingState.landed = false;
    landingState.fallHeight = 68;
    landingState.spinAngle = 0;
    landingState.impactShake = 0;
    landingState.landTime = 0;

    // Dialogue waits until the pawn lands
    dialogue.active = false;
    dialogue.visibleChars = 0;
  }

  function skipToOpenWorld() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiThinking = false;
    clearSelection();
    renderer.activeAnim = null;
    collapse = null;
    phase = 'world';
    worldEnterTime = performance.now() - 2000;
    world.reset(1321);
    landingState.landed = true;
    landingState.fallHeight = 0;
    landingState.spinAngle = 0;
    landingState.impactShake = 0;
    dialogue.active = false;
  }

  function executeMove(move) {
    const movingPiece = move.promotion
      ? { type: move.promotion, color: move.piece.color }
      : move.piece;

    renderer.startMoveAnimation(movingPiece, move.from, move.to, 160);
    engine.makeMove(move, true);
    clearSelection();
    syncRendererHighlights();

    const status = engine.getGameStatus();
    if (status.over) soundFX.gameOver();
    else if (status.inCheck) soundFX.check();
    else if (move.promotion) soundFX.promote();
    else if (move.isCastle) soundFX.castle();
    else if (move.captured) soundFX.capture();
    else soundFX.move();

    if (engine.history.length >= TRIGGER_MOVES) {
      setTimeout(() => {
        if (phase === 'chess') startCollapseSequence();
      }, 220);
      return;
    }

    if (!status.over && mode === 'ai' && engine.turn === aiColor) {
      scheduleAIMove();
    }
  }

  function scheduleAIMove() {
    if (aiTimer) clearTimeout(aiTimer);
    aiThinking = true;

    aiTimer = setTimeout(() => {
      const move = chooseAIMove(engine, difficulty);
      aiThinking = false;
      aiTimer = null;
      if (move && phase === 'chess') executeMove(move);
    }, 260);
  }

  function handleChessClick(sq) {
    if (!sq || aiThinking) return;
    const status = engine.getGameStatus();
    if (status.over || !isHumanTurn()) return;

    if (renderer.selectedSquare) {
      const matching = renderer.legalMoves.filter(
        m => m.to.r === sq.r && m.to.c === sq.c
      );
      if (matching.length > 0) {
        const chosen = matching.find(m => m.promotion === 'q') || matching[0];
        executeMove(chosen);
        return;
      }
    }

    const piece = engine.getPiece(sq.r, sq.c);
    if (piece && piece.color === engine.turn) {
      if (
        renderer.selectedSquare &&
        renderer.selectedSquare.r === sq.r &&
        renderer.selectedSquare.c === sq.c
      ) {
        clearSelection();
      } else {
        renderer.selectedSquare = sq;
        renderer.legalMoves = engine.getLegalMoves(sq.r, sq.c);
      }
    } else {
      clearSelection();
    }
  }

  function advanceOrCloseDialogue() {
    if (!dialogue.active) return;
    if (dialogue.visibleChars < dialogue.text.length) {
      dialogue.visibleChars = dialogue.text.length;
    } else {
      dialogue.active = false;
    }
  }

  function handleWorldClick(tile) {
    if (!landingState.landed) return;
    if (dialogue.active) {
      advanceOrCloseDialogue();
      return;
    }
    if (!tile) return;

    if (world.isAdjacentOrthogonal(tile.r, tile.c)) {
      const dr = tile.r - world.pawn.r;
      const dc = tile.c - world.pawn.c;
      if (world.tryStep(dr, dc)) {
        soundFX.step();
      }
    }
  }

  function resetToChess() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiThinking = false;
    phase = 'chess';
    collapse = null;
    dialogue.active = false;
    engine.reset();
    clearSelection();
    renderer.activeAnim = null;
    syncRendererHighlights();
  }

  function undoLastMove() {
    if (phase !== 'chess' || aiThinking || engine.history.length === 0) return;
    if (mode === 'ai') {
      engine.undoMove();
      if (engine.turn === aiColor && engine.history.length > 0) {
        engine.undoMove();
      }
    } else {
      engine.undoMove();
    }
    clearSelection();
    renderer.activeAnim = null;
    syncRendererHighlights();
  }

  canvas.addEventListener('pointermove', e => {
    if (phase === 'chess') {
      const sq = renderer.hitTestChess(e.clientX, e.clientY);
      renderer.hoverSquare = sq;
      canvas.style.cursor = sq ? 'pointer' : 'default';
    } else if (phase === 'world') {
      if (!landingState.landed) {
        renderer.hoverWorldTile = null;
        canvas.style.cursor = 'default';
      } else if (dialogue.active) {
        renderer.hoverWorldTile = null;
        canvas.style.cursor = 'pointer';
      } else {
        const tile = renderer.hitTestWorld(e.clientX, e.clientY, world);
        renderer.hoverWorldTile = tile;
        const canStep =
          tile && world.isAdjacentOrthogonal(tile.r, tile.c) && world.isWalkable(tile.r, tile.c);
        canvas.style.cursor = canStep ? 'pointer' : 'default';
      }
    } else {
      canvas.style.cursor = 'default';
    }
  });

  canvas.addEventListener('pointerleave', () => {
    renderer.hoverSquare = null;
    renderer.hoverWorldTile = null;
  });

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (phase === 'chess') {
      handleChessClick(renderer.hitTestChess(e.clientX, e.clientY));
    } else if (phase === 'world') {
      handleWorldClick(renderer.hitTestWorld(e.clientX, e.clientY, world));
    }
  });

  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();

    // Cheat code "virgil" skips straight into the open world
    if (k.length === 1 && k >= 'a' && k <= 'z') {
      cheatBuffer = (cheatBuffer + k).slice(-CHEAT_CODE.length);
      if (cheatBuffer === CHEAT_CODE) {
        cheatBuffer = '';
        skipToOpenWorld();
        return;
      }
    }

    if (phase === 'world') {
      if (!landingState.landed) return;
      if (dialogue.active) {
        if (k === ' ' || k === 'enter') {
          e.preventDefault();
          advanceOrCloseDialogue();
        }
        return;
      }

      // 4 orthogonal directions only (no diagonals)
      let dr = 0, dc = 0;
      if (k === 'w' || k === 'arrowup') { dr = -1; }
      else if (k === 's' || k === 'arrowdown') { dr = 1; }
      else if (k === 'a' || k === 'arrowleft') { dc = -1; }
      else if (k === 'd' || k === 'arrowright') { dc = 1; }

      if (dr !== 0 || dc !== 0) {
        e.preventDefault();
        if (world.tryStep(dr, dc)) soundFX.step();
        return;
      }
    }

    if (phase === 'chess') {
      if (k === 'z') undoLastMove();
      else if (k === 'r') renderer.rotation = (renderer.rotation + 1) % 4;
      else if (k === 'f') renderer.rotation = (renderer.rotation + 2) % 4;
      else if (k === 'p') {
        mode = mode === 'ai' ? 'pvp' : 'ai';
        resetToChess();
      }
    }

    if (k === 'n') resetToChess();
    else if (k === 'm') soundFX.muted = !soundFX.muted;
  });

  window.addEventListener('resize', () => renderer.resize());

  function loop(now) {
    if (phase === 'chess') {
      renderer.renderChess(engine, now);
    } else if (phase === 'collapse') {
      const elapsed = (now - collapse.startTime) / 1000;
      if (elapsed >= 0.7 && !collapse.crumblePlayed) {
        collapse.crumblePlayed = true;
        soundFX.crumble();
      }
      if (elapsed >= 2.65 && !collapse.flashPlayed) {
        collapse.flashPlayed = true;
        soundFX.flash();
      }
      if (elapsed >= 3.3) {
        enterOpenWorld(now);
      } else {
        renderer.renderCollapse(collapse, now);
      }
    } else if (phase === 'world') {
      const worldElapsed = (now - worldEnterTime) / 1000;
      const flashAlpha = Math.max(0, 1 - worldElapsed / 0.55);

      // Update pawn falling & spinning from the sky until it lands
      if (!landingState.landed) {
        const fallDuration = 1.05;
        const t = Math.min(1, worldElapsed / fallDuration);
        // Accelerating drop into the ground
        landingState.fallHeight = Math.round(68 * (1 - t * t));
        landingState.spinAngle = Math.floor(worldElapsed * 14) * (Math.PI / 4);

        if (t >= 1) {
          landingState.landed = true;
          landingState.fallHeight = 0;
          landingState.spinAngle = 0;
          landingState.impactShake = 2.5;
          landingState.landTime = now;
          soundFX.land();

          // Open dialogue box right after the pawn lands
          dialogue.active = true;
          dialogue.visibleChars = 0;
          dialogue.lastCharTime = now + 220;
        }
      } else if (landingState.impactShake > 0) {
        const sinceLand = (now - landingState.landTime) / 1000;
        landingState.impactShake = sinceLand < 0.18 ? 2.5 * (1 - sinceLand / 0.18) : 0;
      }

      if (dialogue.active && dialogue.visibleChars < dialogue.text.length && now >= dialogue.lastCharTime) {
        dialogue.visibleChars++;
        dialogue.lastCharTime = now + 28;
        if (dialogue.visibleChars % 3 === 0) soundFX.textBlip();
      }

      renderer.renderWorld(world, landingState, dialogue, flashAlpha, now);
    }

    requestAnimationFrame(loop);
  }

  renderer
    .loadAssets()
    .then(() => {
      syncRendererHighlights();
      requestAnimationFrame(loop);
    })
    .catch(err => console.error(err));
})(window.Skak = window.Skak || {});
