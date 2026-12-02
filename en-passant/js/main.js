// Game controller:
// Chess -> (after 7 moves) Quake & Crumble -> Follow Spinning Hero Pawn -> Flash White ->
// Pawn Falls & Spins into Open World -> Lands with Pixel Shadow -> Pixel Dialogue -> Explore
(function (Skak) {
  const { ChessEngine, chooseAIMove, IsometricRenderer, OpenWorld, DungeonWorld, LimboWorld, soundFX } = Skak;

  // Opening Paradiso Canto I quote before the chess game begins
  const OPENING_QUOTE_SCRIPT = [
    {
      speaker: null,
      text: 'Glory, from Him who moves all things that are, penetrates the universe and then shines back, reflected more in one part, less elsewhere. For, drawing near to what it most desires, our intellect so sinks into the deep no memory can follow it that far',
    },
  ];

  // Dante's Inferno post-chess narrative scripts
  const FOREST_INTRO_SCRIPT = [
    {
      speaker: null,
      text: 'Midway upon the journey of our life I found myself within a forest dark, for the straightforward pathway had been lost.',
    },
  ];

  const FOREST_FEAR_SCRIPT = [
    {
      speaker: null,
      text: 'Ah, how hard a thing it is to tell what a wild, rough, and stubborn wood this is, which in my thought renews the fear! So bitter is it, death is little more.',
    },
  ];

  const VIRGIL_MEET_SCRIPT = [
    {
      speaker: 'VIRGIL',
      text: 'Fear not, lone pawn. Not a living piece am I, though once I walked the board. I am Virgil, a shade sent to guide thee from this dark wood.',
    },
    {
      speaker: 'VIRGIL',
      text: 'The straight path back to the sunlit squares is barred. Another road thou must take to leave this wild place - downward, through the eternal realm.',
    },
    {
      speaker: 'VIRGIL',
      text: 'Walk on, and I shall follow at thy side. When the sky darkens and thunder breaks, the broken tiles of the old board will lead us to the Gate.',
    },
  ];

  const STORM_WARNING_SCRIPT = [
    {
      speaker: 'VIRGIL',
      text: 'The heavens turn to iron and the air trembles. Hold fast, pilgrim - the threshold of the grieving city draws near.',
    },
  ];

  const GATE_APPROACH_SCRIPT = [
    {
      speaker: null,
      text: 'Abandon all hope, ye who enter here.',
    },
    {
      speaker: 'VIRGIL',
      text: 'Here must all distrust be left behind; all cowardice must here be dead. Step through the Gate, and I shall lead thee into the secret things.',
    },
  ];

  const DUNGEON_INTRO_SCRIPT = [
    {
      speaker: 'VIRGIL',
      text: 'Observe the shades of those who lived such undistinguished lives that they are refused entry either to Heaven or to Hell. Racing after a banner that never comes to a stop, these cowardly souls are repeatedly stung by flies and wasps, their blood and tears becoming food for the worms at their feet.',
    },
  ];

  const ROOK_COMBAT_START_SCRIPT = [
    {
      speaker: 'VIRGIL',
      text: 'Stay thy step! A Black Rook guards this hall. Command either thyself or my shade (click a piece or press Tab) - thou steppest one tile in any direction, while I glide diagonally as a Bishop!',
    },
  ];

  const VIRGIL_FALLEN_SCRIPT = [
    {
      speaker: 'VIRGIL',
      text: 'My shade is scattered for a moment... Fight on alone, pilgrim, and strike the Rook from the diagonals!',
    },
  ];

  const ROOK_VICTORY_SCRIPT = [
    {
      speaker: 'VIRGIL',
      text: 'Well struck, pilgrim. Even iron towers crumble before a pawn that keeps its wits. Step onto the glowing stone where it fell - the River Acheron and the First Circle await.',
    },
  ];

  const LIMBO_ARRIVAL_SCRIPT = [
    {
      speaker: 'VIRGIL',
      text: 'Now we descend into the blind world here below - this is Limbo, the First Circle. Follow the stone way past the misty meadow to the Noble Castle.',
    },
  ];

  const ROOK_DEFEAT_SCRIPT = [
    {
      speaker: 'VIRGIL',
      text: 'Thou art struck down... Yet in this realm, even death cannot end the march. Rise again, and strike the Rook from the diagonals.',
    },
  ];

  const TRIGGER_MOVES = 12;
  const FOREST_FEAR_STEPS = 5;
  const VIRGIL_SPAWN_STEPS = 10;
  const STORM_STEPS = 100;
  const GATE_STEPS_AFTER_THUNDER = 20;
  const CHEAT_CODE = 'virgil';
  const STORM_CHEAT = 'storm';
  const GATE_CHEAT = 'gate';
  const HELL_CHEAT = 'hell';
  const ROOK_CHEAT = 'rook';
  const LIMBO_CHEAT = 'limbo';
  let cheatBuffer = '';

  const engine = new ChessEngine();
  const canvas = document.getElementById('board-canvas');
  const renderer = new IsometricRenderer(canvas);
  const world = new OpenWorld(1321);
  const dungeonWorld = new DungeonWorld(1321);
  const limboWorld = new LimboWorld();

  // Phases: 'opening' | 'chess' | 'collapse' | 'world' | 'gateFade' | 'dungeonIntro' | 'dungeon' | 'limbo'
  let phase = 'opening';
  let mode = 'ai';
  const aiColor = 'b';
  const difficulty = 'medium';
  let aiThinking = false;
  let aiTimer = null;

  let collapse = null;
  let worldEnterTime = 0;
  let gateFadeStartTime = 0;
  let dungeonDropStartTime = 0;

  // Landing state for the falling & spinning hero pawn in the open world
  const landingState = {
    landed: false,
    fallHeight: 68,
    spinAngle: 0,
    impactShake: 0,
    landTime: 0,
  };

  // 5-second spinning drop state when falling into the dungeon
  const DUNGEON_DROP_DURATION = 5.0;
  const dungeonLanding = {
    landed: false,
    fallHeight: 260,
    spinAngle: 0,
    impactShake: 0,
    landTime: 0,
  };

  const dialogue = {
    active: false,
    speaker: null,
    text: '',
    queue: [],
    page: 0,
    centered: false,
    visibleChars: 0,
    lastCharTime: 0,
    onComplete: null,
  };

  // Storm state (begins after walking 100 tiles in the open world)
  const storm = {
    active: false,
    startTime: 0,
    startSteps: 0,
    thunderBeganSteps: null,
    intensity: 0,
    lightningAlpha: 0,
    thunderShake: 0,
    nextStrikeTime: 0,
    strikeStartTime: 0,
    drops: [],
    lastUpdate: 0,
  };

  let gateDialogueShown = false;
  let stormDialogueShown = false;
  let fearDialogueShown = false;
  let rookTurnPending = false;
  let rookTurnTimer = null;
  let rookIntroShown = false;

  function _loadDialogueEntry(entry, now, delayMs) {
    dialogue.speaker = entry.speaker || null;
    dialogue.text = entry.text;
    dialogue.page = 0;
    dialogue.visibleChars = 0;
    dialogue.lastCharTime = now + delayMs;
  }

  function openDialogueSequence(entries, now = performance.now(), delayMs = 120, centered = false, onComplete = null) {
    if (!entries || entries.length === 0) return;
    dialogue.queue = entries.slice(1);
    dialogue.centered = centered;
    dialogue.active = true;
    dialogue.onComplete = onComplete;
    _loadDialogueEntry(entries[0], now, delayMs);
  }

  function spawnVirgilAhead(forceRelocate = false) {
    if (world.virgil && !forceRelocate) return;
    const dir = world.lastDir || { dr: -1, dc: 0 };
    const dist = 5;
    world.spawnVirgil(world.pawn.r + dir.dr * dist, world.pawn.c + dir.dc * dist, forceRelocate);
    if (!forceRelocate) soundFX.promote();
  }

  function updateVirgilEncounter(now) {
    if (!landingState.landed) return;

    // While wandering alone in the dark wood, the pawn quotes Dante's Canto I dread
    if (!fearDialogueShown && world.stepsWalked >= FOREST_FEAR_STEPS && !dialogue.active) {
      fearDialogueShown = true;
      openDialogueSequence(FOREST_FEAR_SCRIPT, now, 120, false);
    }

    // Appear in the dark forest after walking 10 tiles (fades in smoothly)
    if (!world.virgil && world.stepsWalked >= VIRGIL_SPAWN_STEPS) {
      spawnVirgilAhead(false);
    }

    if (!world.virgil || world.virgil.met) return;

    const dist = Math.hypot(world.pawn.r - world.virgil.r, world.pawn.c - world.virgil.c);
    // If player wanders away before meeting Virgil, gently relocate him ahead
    if (dist > 14) {
      spawnVirgilAhead(true);
      return;
    }

    // Trigger Virgil's introduction when approaching within 2.5 tiles
    if (dist <= 2.5 && !dialogue.active) {
      world.virgil.met = true;
      openDialogueSequence(VIRGIL_MEET_SCRIPT, now, 120, false, () => {
        if (world.virgil) world.virgil.following = true;
      });
    }
  }

  function startDungeonDrop(now = performance.now()) {
    phase = 'dungeon';
    if (rookTurnTimer) {
      clearTimeout(rookTurnTimer);
      rookTurnTimer = null;
    }
    rookTurnPending = false;
    rookIntroShown = false;
    dungeonDropStartTime = now;
    dungeonLanding.landed = false;
    dungeonLanding.fallHeight = 260;
    dungeonLanding.spinAngle = 0;
    dungeonLanding.impactShake = 0;
    dungeonLanding.landTime = 0;
  }

  function triggerDungeonCombatCheck(now) {
    if (!dungeonLanding.landed || !dungeonWorld.rook || !dungeonWorld.rook.alive) return;
    if (dungeonWorld.rook.inCombat) return;

    const dist = Math.hypot(
      dungeonWorld.pawn.r - dungeonWorld.rook.r,
      dungeonWorld.pawn.c - dungeonWorld.rook.c
    );
    if (dist <= 5) {
      dungeonWorld.rook.inCombat = true;
      if (!rookIntroShown && !dialogue.active) {
        rookIntroShown = true;
        soundFX.check();
        openDialogueSequence(ROOK_COMBAT_START_SCRIPT, now, 100, false);
      }
    }
  }

  function executeDungeonCombatMove(tr, tc) {
    if (rookTurnPending || dialogue.active) return false;
    const res = dungeonWorld.tryCombatMove(tr, tc);
    if (!res) return false;

    if (res.isCapture) {
      soundFX.capture();
      dungeonLanding.impactShake = 2.6;
      dungeonLanding.landTime = performance.now();
      openDialogueSequence(ROOK_VICTORY_SCRIPT, performance.now(), 260, false);
      return true;
    }

    soundFX.step();

    // Schedule the Black Rook's chess turn
    rookTurnPending = true;
    if (rookTurnTimer) clearTimeout(rookTurnTimer);
    rookTurnTimer = setTimeout(() => {
      rookTurnPending = false;
      rookTurnTimer = null;
      if (phase !== 'dungeon') return;
      const rookMove = dungeonWorld.performRookTurn();
      if (!rookMove) return;

      if (rookMove.capturesPawn) {
        soundFX.capture();
        dungeonLanding.impactShake = 3.2;
        dungeonLanding.landTime = performance.now();
        openDialogueSequence(ROOK_DEFEAT_SCRIPT, performance.now(), 240, false, () => {
          dungeonWorld.resetAfterDefeat();
        });
      } else if (rookMove.capturesVirgil) {
        soundFX.capture();
        dungeonLanding.impactShake = 2.4;
        dungeonLanding.landTime = performance.now();
        openDialogueSequence(VIRGIL_FALLEN_SCRIPT, performance.now(), 180, false);
      } else {
        soundFX.move();
      }
    }, 300);

    return true;
  }

  function startLimboDrop(now = performance.now(), depth = 1) {
    phase = 'limbo';
    if (rookTurnTimer) {
      clearTimeout(rookTurnTimer);
      rookTurnTimer = null;
    }
    rookTurnPending = false;
    rookIntroShown = false;
    limboWorld.generate((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, depth);
    dungeonDropStartTime = now;
    dungeonLanding.landed = false;
    dungeonLanding.fallHeight = 260;
    dungeonLanding.spinAngle = 0;
    dungeonLanding.impactShake = 0;
    dungeonLanding.landTime = 0;
  }

  function enterDungeonIntro(now = performance.now()) {
    resetStorm();
    clearSelection();
    renderer.hoverWorldTile = null;
    phase = 'dungeonIntro';
    openDialogueSequence(DUNGEON_INTRO_SCRIPT, now, 220, true, () => {
      startLimboDrop(performance.now(), 1);
    });
  }

  function enterDungeonSequence(now = performance.now()) {
    // Fade open world to black with shaking before showing the black-screen dialogue
    clearSelection();
    renderer.hoverWorldTile = null;
    gateFadeStartTime = now;
    phase = 'gateFade';
    soundFX.quake();
    soundFX.thunder();
  }

  function spawnGateOutOfBounds(forceRelocate = false) {
    if (world.gate && !forceRelocate) return;
    // Place the single Gate of Hell just outside the visible viewport edge in the player's heading
    const dir = world.lastDir || { dr: -1, dc: 0 };
    const offscreenDist = Math.max(
      10,
      Math.ceil(Math.max(renderer.bufW / (2 * 7), renderer.bufH / (2 * 4))) + 2
    );
    const gr = world.pawn.r + dir.dr * offscreenDist;
    const gc = world.pawn.c + dir.dc * offscreenDist;
    world.spawnGate(gr, gc, world.pawn.r, world.pawn.c, forceRelocate);
  }

  function initRainDrops() {
    storm.drops = [];
    for (let i = 0; i < 65; i++) {
      storm.drops.push({
        x: Math.random() * 320,
        y: Math.random() * 220,
        speed: 0.85 + Math.random() * 0.45,
      });
    }
  }

  function resetStorm() {
    storm.active = false;
    storm.startTime = 0;
    storm.startSteps = 0;
    storm.thunderBeganSteps = null;
    storm.intensity = 0;
    storm.lightningAlpha = 0;
    storm.thunderShake = 0;
    storm.nextStrikeTime = 0;
    storm.strikeStartTime = 0;
    storm.lastUpdate = 0;
    gateDialogueShown = false;
    stormDialogueShown = false;
    fearDialogueShown = false;
    soundFX.setRainLevel(0);
  }

  function startStorm(now) {
    if (storm.active) return;
    storm.active = true;
    storm.startTime = now;
    storm.startSteps = world.stepsWalked;
    storm.lastUpdate = now;
    storm.nextStrikeTime = now + 1300;
    if (storm.drops.length === 0) initRainDrops();
    if (!stormDialogueShown && !dialogue.active) {
      stormDialogueShown = true;
      openDialogueSequence(STORM_WARNING_SCRIPT, now, 260, false);
    }
  }

  function updateStorm(now) {
    if (!storm.active) {
      if (world.stepsWalked >= STORM_STEPS) {
        startStorm(now);
      } else {
        return;
      }
    }

    const dt = Math.min(0.05, (now - storm.lastUpdate) / 1000);
    storm.lastUpdate = now;

    // Smoothly darken & ramp up rain over 3.5 seconds
    const elapsed = (now - storm.startTime) / 1000;
    storm.intensity = Math.min(1, elapsed / 3.5);
    soundFX.setRainLevel(storm.intensity);

    // Move rain droplets along the diagonal slope of Rain.png (-1x, +2.2y)
    for (const d of storm.drops) {
      d.x -= 42 * d.speed * dt;
      d.y += 92 * d.speed * dt;
    }

    // Periodic lightning flash & thunder boom
    if (now >= storm.nextStrikeTime && storm.intensity > 0.35) {
      storm.strikeStartTime = now;
      storm.nextStrikeTime = now + 5200 + Math.random() * 6200;
      if (storm.thunderBeganSteps === null) {
        storm.thunderBeganSteps = world.stepsWalked;
      }
      soundFX.thunder();
    }

    // Spawn the single Gate of Hell out of bounds 20 steps after thunder begins
    if (
      !world.gate &&
      storm.thunderBeganSteps !== null &&
      world.stepsWalked - storm.thunderBeganSteps >= GATE_STEPS_AFTER_THUNDER
    ) {
      spawnGateOutOfBounds(false);
    }

    // Relocate only until the broken-tile trail enters the visible frame.
    if (world.gate && !world.gateTrailSeen) {
      const dist = Math.hypot(world.pawn.r - world.gate.r, world.pawn.c - world.gate.c);
      if (dist > 18) {
        spawnGateOutOfBounds(true);
      }
    }

    // Open Dante's gate inscription & Virgil's Canto III words when within 5 tiles of the Gate of Hell
    if (world.gate && !gateDialogueShown && !dialogue.active) {
      const dist = Math.hypot(world.pawn.r - world.gate.r, world.pawn.c - world.gate.c);
      if (dist <= 5) {
        gateDialogueShown = true;
        openDialogueSequence(GATE_APPROACH_SCRIPT, now, 100, false);
      }
    }

    if (storm.strikeStartTime > 0) {
      const sElapsed = (now - storm.strikeStartTime) / 1000;
      if (sElapsed < 0.08) {
        storm.lightningAlpha = 1.0;
        storm.thunderShake = 2.0;
      } else if (sElapsed < 0.14) {
        storm.lightningAlpha = 0.25;
        storm.thunderShake = 1.5;
      } else if (sElapsed < 0.23) {
        storm.lightningAlpha = 0.85;
        storm.thunderShake = 2.0;
      } else if (sElapsed < 0.55) {
        const fade = 1 - (sElapsed - 0.23) / 0.32;
        storm.lightningAlpha = fade * 0.6;
        storm.thunderShake = fade * 1.5;
      } else {
        storm.lightningAlpha = 0;
        storm.thunderShake = 0;
        storm.strikeStartTime = 0;
      }
    }
  }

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
    resetStorm();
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
    resetStorm();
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
    const info = renderer.getDialoguePageInfo(dialogue.text, dialogue.centered);
    const pageText = info.pages[Math.min(dialogue.page, info.pages.length - 1)] || '';

    if (dialogue.visibleChars < pageText.length) {
      dialogue.visibleChars = pageText.length;
    } else if (dialogue.page + 1 < info.pages.length) {
      dialogue.page++;
      dialogue.visibleChars = 0;
      dialogue.lastCharTime = performance.now() + 80;
    } else if (dialogue.queue.length > 0) {
      const nextEntry = dialogue.queue.shift();
      _loadDialogueEntry(nextEntry, performance.now(), 80);
    } else {
      dialogue.active = false;
      dialogue.speaker = null;
      const cb = dialogue.onComplete;
      dialogue.onComplete = null;
      if (cb) cb();
    }
  }

  function checkGateEntry() {
    if (world.gate && world.pawn.r === world.gate.r && world.pawn.c === world.gate.c) {
      enterDungeonSequence(performance.now());
      return true;
    }
    return false;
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
        checkGateEntry();
      }
    }
  }

  function enterLimbo(now = performance.now(), depth = 1, skipDrop = false) {
    resetStorm();
    clearSelection();
    renderer.hoverWorldTile = null;
    if (rookTurnTimer) {
      clearTimeout(rookTurnTimer);
      rookTurnTimer = null;
    }
    rookTurnPending = false;
    limboWorld.generate((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, depth);
    phase = 'limbo';
    if (skipDrop) {
      dungeonLanding.landed = true;
      dungeonLanding.fallHeight = 0;
      dungeonLanding.spinAngle = 0;
      dungeonLanding.impactShake = 0;
      soundFX.promote();
      openDialogueSequence(LIMBO_ARRIVAL_SCRIPT, now, 180, false);
    } else {
      startLimboDrop(now, depth);
    }
  }

  function applyNpcBlessing(npc) {
    if (!npc || !npc.blessing) return;
    if (npc.blessing === 'vision') {
      limboWorld.visionRadius = Math.max(limboWorld.visionRadius, 7);
      limboWorld.markExplored();
      soundFX.promote();
    } else if (npc.blessing === 'revealStairs') {
      limboWorld.revealStairsArea();
      soundFX.promote();
    } else if (npc.blessing === 'restoreVirgil') {
      if (limboWorld.virgil && !limboWorld.virgil.alive) {
        limboWorld.virgil.alive = true;
        limboWorld.virgil.r = limboWorld.pawn.r;
        limboWorld.virgil.c = limboWorld.pawn.c;
        limboWorld.virgil.spawnTime = performance.now();
      }
      soundFX.promote();
    }
  }

  function checkLimboStairs() {
    if (
      limboWorld.stairs &&
      !limboWorld.isInCombat() &&
      limboWorld.pawn.r === limboWorld.stairs.r &&
      limboWorld.pawn.c === limboWorld.stairs.c
    ) {
      soundFX.promote();
      startLimboDrop(performance.now(), limboWorld.depth + 1);
      return true;
    }
    return false;
  }

  function executeLimboCombatMove(tr, tc) {
    if (rookTurnPending || dialogue.active) return false;
    const res = limboWorld.tryCombatMove(tr, tc);
    if (!res) return false;

    if (res.isCapture) {
      soundFX.capture();
      dungeonLanding.impactShake = 2.6;
      dungeonLanding.landTime = performance.now();
      if (!limboWorld.isInCombat()) {
        checkLimboStairs();
        return true;
      }
    } else {
      soundFX.step();
    }

    if (!limboWorld.isInCombat()) {
      checkLimboStairs();
      return true;
    }

    rookTurnPending = true;
    if (rookTurnTimer) clearTimeout(rookTurnTimer);
    rookTurnTimer = setTimeout(() => {
      rookTurnPending = false;
      rookTurnTimer = null;
      if (phase !== 'limbo') return;
      const turn = limboWorld.performEnemyTurns();
      if (turn.capturedPawn) {
        soundFX.capture();
        dungeonLanding.impactShake = 3.2;
        dungeonLanding.landTime = performance.now();
        openDialogueSequence(ROOK_DEFEAT_SCRIPT, performance.now(), 220, false, () => {
          enterLimbo(performance.now(), 1, true);
        });
      } else if (turn.capturedVirgil) {
        soundFX.capture();
        dungeonLanding.impactShake = 2.4;
        dungeonLanding.landTime = performance.now();
        openDialogueSequence(VIRGIL_FALLEN_SCRIPT, performance.now(), 180, false);
      } else if (turn.anyMoved) {
        soundFX.move();
      }
    }, 290);

    return true;
  }

  function handleLimboClick(tile) {
    if (!dungeonLanding.landed) return;
    if (dialogue.active) {
      advanceOrCloseDialogue();
      return;
    }
    if (!tile || rookTurnPending) return;

    const inCombat = limboWorld.isInCombat();
    if (inCombat) {
      if (tile.r === limboWorld.pawn.r && tile.c === limboWorld.pawn.c) {
        limboWorld.selectedUnit = 'pawn';
        return;
      }
      if (
        limboWorld.virgil &&
        limboWorld.virgil.alive &&
        tile.r === limboWorld.virgil.r &&
        tile.c === limboWorld.virgil.c
      ) {
        limboWorld.selectedUnit = 'virgil';
        return;
      }
      executeLimboCombatMove(tile.r, tile.c);
      return;
    }

    // Clicking an NPC within 3.5 tiles talks to them
    const npc = limboWorld.getNpcAt(tile.r, tile.c);
    if (npc) {
      const dist = Math.hypot(limboWorld.pawn.r - npc.r, limboWorld.pawn.c - npc.c);
      if (dist <= 3.5) {
        npc.spoke = true;
        openDialogueSequence(npc.lines, performance.now(), 90, false, () => applyNpcBlessing(npc));
      }
      return;
    }

    if (limboWorld.isAdjacentOrthogonal(tile.r, tile.c)) {
      const dr = tile.r - limboWorld.pawn.r;
      const dc = tile.c - limboWorld.pawn.c;
      if (limboWorld.tryStep(dr, dc)) {
        soundFX.step();
        checkLimboStairs();
      }
    }
  }

  function checkLimboNpcProximity(now) {
    if (!dungeonLanding.landed || dialogue.active || limboWorld.isInCombat()) return;
    for (const npc of limboWorld.npcs) {
      if (npc.spoke) continue;
      const dist = Math.hypot(limboWorld.pawn.r - npc.r, limboWorld.pawn.c - npc.c);
      if (dist <= 2.1) {
        npc.spoke = true;
        openDialogueSequence(npc.lines, now, 120, false, () => applyNpcBlessing(npc));
        break;
      }
    }
  }

  function triggerLimboCombatCheck(now) {
    if (!dungeonLanding.landed || dialogue.active) return;
    if (limboWorld.isInCombat() && !rookIntroShown) {
      rookIntroShown = true;
      soundFX.check();
      openDialogueSequence(ROOK_COMBAT_START_SCRIPT, now, 100, false);
    }
  }

  function handleDungeonClick(tile) {
    if (!dungeonLanding.landed) return;
    if (dialogue.active) {
      advanceOrCloseDialogue();
      return;
    }
    if (!tile || rookTurnPending) return;

    const inCombat =
      dungeonWorld.rook && dungeonWorld.rook.alive && dungeonWorld.rook.inCombat;
    if (inCombat) {
      // Clicking Pawn or Virgil selects that piece to move
      if (tile.r === dungeonWorld.pawn.r && tile.c === dungeonWorld.pawn.c) {
        dungeonWorld.selectedUnit = 'pawn';
        return;
      }
      if (
        dungeonWorld.virgil &&
        dungeonWorld.virgil.alive &&
        tile.r === dungeonWorld.virgil.r &&
        tile.c === dungeonWorld.virgil.c
      ) {
        dungeonWorld.selectedUnit = 'virgil';
        return;
      }
      executeDungeonCombatMove(tile.r, tile.c);
      return;
    }

    if (dungeonWorld.isAdjacentOrthogonal(tile.r, tile.c)) {
      const dr = tile.r - dungeonWorld.pawn.r;
      const dc = tile.c - dungeonWorld.pawn.c;
      if (dungeonWorld.tryStep(dr, dc)) {
        soundFX.step();
        checkLimboPortal();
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
    resetStorm();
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
    } else if (phase === 'opening' || phase === 'dungeonIntro') {
      renderer.hoverWorldTile = null;
      canvas.style.cursor = 'pointer';
    } else if (phase === 'limbo') {
      if (!dungeonLanding.landed) {
        renderer.hoverWorldTile = null;
        canvas.style.cursor = 'default';
      } else if (dialogue.active) {
        renderer.hoverWorldTile = null;
        canvas.style.cursor = 'pointer';
      } else {
        const tile = renderer.hitTestLimbo(e.clientX, e.clientY, limboWorld);
        renderer.hoverWorldTile = tile;
        const inCombat = limboWorld.isInCombat();
        let canInteract = false;
        if (tile && !rookTurnPending) {
          if (inCombat) {
            const onOwn =
              (tile.r === limboWorld.pawn.r && tile.c === limboWorld.pawn.c) ||
              (limboWorld.virgil &&
                limboWorld.virgil.alive &&
                tile.r === limboWorld.virgil.r &&
                tile.c === limboWorld.virgil.c);
            canInteract =
              onOwn ||
              limboWorld.getSelectedCombatMoves().some(m => m.r === tile.r && m.c === tile.c);
          } else {
            canInteract =
              Boolean(limboWorld.getNpcAt(tile.r, tile.c)) ||
              (limboWorld.isAdjacentOrthogonal(tile.r, tile.c) && limboWorld.isWalkable(tile.r, tile.c));
          }
        }
        canvas.style.cursor = canInteract ? 'pointer' : 'default';
      }
    } else if (phase === 'dungeon') {
      if (!dungeonLanding.landed) {
        renderer.hoverWorldTile = null;
        canvas.style.cursor = 'default';
      } else if (dialogue.active) {
        renderer.hoverWorldTile = null;
        canvas.style.cursor = 'pointer';
      } else {
        const tile = renderer.hitTestDungeon(e.clientX, e.clientY, dungeonWorld);
        renderer.hoverWorldTile = tile;
        const inCombat =
          dungeonWorld.rook && dungeonWorld.rook.alive && dungeonWorld.rook.inCombat;
        let canStep = false;
        if (tile && !rookTurnPending) {
          if (inCombat) {
            const onOwnPiece =
              (tile.r === dungeonWorld.pawn.r && tile.c === dungeonWorld.pawn.c) ||
              (dungeonWorld.virgil &&
                dungeonWorld.virgil.alive &&
                tile.r === dungeonWorld.virgil.r &&
                tile.c === dungeonWorld.virgil.c);
            canStep =
              onOwnPiece ||
              dungeonWorld
                .getSelectedCombatMoves()
                .some(m => m.r === tile.r && m.c === tile.c);
          } else {
            canStep =
              dungeonWorld.isAdjacentOrthogonal(tile.r, tile.c) &&
              dungeonWorld.isWalkable(tile.r, tile.c);
          }
        }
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
    if (phase === 'opening' || phase === 'dungeonIntro') {
      advanceOrCloseDialogue();
    } else if (phase === 'chess') {
      handleChessClick(renderer.hitTestChess(e.clientX, e.clientY));
    } else if (phase === 'world') {
      handleWorldClick(renderer.hitTestWorld(e.clientX, e.clientY, world));
    } else if (phase === 'dungeon') {
      handleDungeonClick(renderer.hitTestDungeon(e.clientX, e.clientY, dungeonWorld));
    } else if (phase === 'limbo') {
      handleLimboClick(renderer.hitTestLimbo(e.clientX, e.clientY, limboWorld));
    }
  });

  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();

    // Cheat codes: "virgil" skips to open world, "storm" jumps to 100 steps & triggers rain/thunder
    if (k.length === 1 && k >= 'a' && k <= 'z') {
      cheatBuffer = (cheatBuffer + k).slice(-8);
      if (cheatBuffer.endsWith(CHEAT_CODE)) {
        cheatBuffer = '';
        skipToOpenWorld();
        return;
      }
      if (cheatBuffer.endsWith(STORM_CHEAT)) {
        cheatBuffer = '';
        if (phase !== 'world') skipToOpenWorld();
        world.stepsWalked = Math.max(world.stepsWalked, STORM_STEPS);
        startStorm(performance.now());
        return;
      }
      if (cheatBuffer.endsWith(GATE_CHEAT)) {
        cheatBuffer = '';
        if (phase !== 'world') skipToOpenWorld();
        world.stepsWalked = Math.max(world.stepsWalked, STORM_STEPS + GATE_STEPS_AFTER_THUNDER);
        startStorm(performance.now());
        storm.thunderBeganSteps = STORM_STEPS;
        // Spawn the Gate of Hell just ahead (7 tiles up-right) for quick testing
        world.spawnGate(world.pawn.r - 7, world.pawn.c);
        return;
      }
      if (cheatBuffer.endsWith(HELL_CHEAT)) {
        cheatBuffer = '';
        if (phase !== 'world') skipToOpenWorld();
        enterDungeonSequence(performance.now());
        return;
      }
      if (cheatBuffer.endsWith(ROOK_CHEAT)) {
        cheatBuffer = '';
        resetStorm();
        dungeonWorld.generate(1321);
        phase = 'dungeon';
        dungeonLanding.landed = true;
        dungeonLanding.fallHeight = 0;
        dungeonLanding.spinAngle = 0;
        dungeonLanding.impactShake = 0;
        rookTurnPending = false;
        rookIntroShown = false;
        dialogue.active = false;
        // Place pawn and Virgil near the Black Rook for instant combat testing
        if (dungeonWorld.rook) {
          const candidates = [
            [dungeonWorld.rook.r + 2, dungeonWorld.rook.c + 1],
            [dungeonWorld.rook.r - 2, dungeonWorld.rook.c - 1],
            [dungeonWorld.rook.r + 1, dungeonWorld.rook.c + 2],
            [dungeonWorld.rook.r + 1, dungeonWorld.rook.c + 1],
          ];
          for (const [r, c] of candidates) {
            if (dungeonWorld.isFloor(r, c)) {
              dungeonWorld.pawn = { r, c };
              dungeonWorld.camR = r;
              dungeonWorld.camC = c;
              // Place Virgil beside pawn
              for (const [vr, vc] of [[r, c - 1], [r - 1, c], [r + 1, c], [r, c + 1]]) {
                if (
                  dungeonWorld.isFloor(vr, vc) &&
                  !(vr === dungeonWorld.rook.r && vc === dungeonWorld.rook.c)
                ) {
                  dungeonWorld.virgil.r = vr;
                  dungeonWorld.virgil.c = vc;
                  break;
                }
              }
              break;
            }
          }
        }
        return;
      }
      if (cheatBuffer.endsWith(LIMBO_CHEAT)) {
        cheatBuffer = '';
        enterLimbo(performance.now(), 1, true);
        return;
      }
    }

    if (phase === 'gateFade') return;

    if (phase === 'opening' || phase === 'dungeonIntro') {
      if (k === ' ' || k === 'enter') {
        e.preventDefault();
        advanceOrCloseDialogue();
      }
      return;
    }

    if (phase === 'world' || phase === 'dungeon' || phase === 'limbo') {
      if (phase === 'world' && !landingState.landed) return;
      if ((phase === 'dungeon' || phase === 'limbo') && !dungeonLanding.landed) return;
      if (dialogue.active) {
        if (k === ' ' || k === 'enter') {
          e.preventDefault();
          advanceOrCloseDialogue();
        }
        return;
      }

      // In roguelike Limbo combat, Tab / Q / E toggles between Pawn and Virgil the Bishop
      if (
        phase === 'limbo' &&
        (k === 'tab' || k === 'q' || k === 'e') &&
        limboWorld.isInCombat() &&
        limboWorld.virgil &&
        limboWorld.virgil.alive
      ) {
        e.preventDefault();
        limboWorld.selectedUnit = limboWorld.selectedUnit === 'pawn' ? 'virgil' : 'pawn';
        return;
      }

      if (phase === 'limbo' && (k === ' ' || k === 'enter') && limboWorld.isInCombat()) {
        const cap = limboWorld.getSelectedCombatMoves().find(m => m.isCapture);
        if (cap) {
          e.preventDefault();
          executeLimboCombatMove(cap.r, cap.c);
          return;
        }
      }

      // In dungeon combat, Tab / Q / E toggles between controlling Pawn and Virgil the Bishop
      if (
        phase === 'dungeon' &&
        (k === 'tab' || k === 'q' || k === 'e') &&
        dungeonWorld.rook &&
        dungeonWorld.rook.alive &&
        dungeonWorld.rook.inCombat &&
        dungeonWorld.virgil &&
        dungeonWorld.virgil.alive
      ) {
        e.preventDefault();
        dungeonWorld.selectedUnit = dungeonWorld.selectedUnit === 'pawn' ? 'virgil' : 'pawn';
        return;
      }

      // In dungeon combat, pressing Space/Enter strikes the Black Rook if selected unit can capture it
      if (
        phase === 'dungeon' &&
        (k === ' ' || k === 'enter') &&
        dungeonWorld.rook &&
        dungeonWorld.rook.alive &&
        dungeonWorld.rook.inCombat
      ) {
        const cap = dungeonWorld.getSelectedCombatMoves().find(m => m.isCapture);
        if (cap) {
          e.preventDefault();
          executeDungeonCombatMove(cap.r, cap.c);
          return;
        }
      }

      // 4 orthogonal directions only (no diagonals), rotated to match current camera direction
      let sdr = 0, sdc = 0;
      if (k === 'w' || k === 'arrowup') { sdr = -1; }
      else if (k === 's' || k === 'arrowdown') { sdr = 1; }
      else if (k === 'a' || k === 'arrowleft') { sdc = -1; }
      else if (k === 'd' || k === 'arrowright') { sdc = 1; }

      if (sdr !== 0 || sdc !== 0) {
        e.preventDefault();
        const { dr, dc } = renderer.screenDirToWorld(sdr, sdc);
        if (phase === 'world') {
          if (world.tryStep(dr, dc)) {
            soundFX.step();
            checkGateEntry();
          }
        } else if (phase === 'limbo') {
          if (limboWorld.isInCombat()) {
            limboWorld.selectedUnit = 'pawn';
            executeLimboCombatMove(limboWorld.pawn.r + dr, limboWorld.pawn.c + dc);
          } else {
            if (limboWorld.tryStep(dr, dc)) {
              soundFX.step();
              checkLimboStairs();
            }
          }
        } else {
          const inCombat =
            dungeonWorld.rook && dungeonWorld.rook.alive && dungeonWorld.rook.inCombat;
          if (inCombat) {
            dungeonWorld.selectedUnit = 'pawn';
            executeDungeonCombatMove(dungeonWorld.pawn.r + dr, dungeonWorld.pawn.c + dc);
          } else {
            if (dungeonWorld.tryStep(dr, dc)) {
              soundFX.step();
              checkLimboPortal();
            }
          }
        }
        return;
      }
    }

    // Camera rotation works in chess, forest, dungeon, and Limbo (R = +90deg, Shift+R = -90deg, F = 180deg)
    if (phase === 'chess' || phase === 'world' || phase === 'dungeon' || phase === 'limbo') {
      if (k === 'r') {
        renderer.rotateCamera(e.shiftKey ? -1 : 1);
        return;
      }
      if (k === 'f') {
        renderer.rotateCamera(2);
        return;
      }
    }

    if (phase === 'chess') {
      if (k === 'z') undoLastMove();
      else if (k === 'p') {
        mode = mode === 'ai' ? 'pvp' : 'ai';
        resetToChess();
      }
    }

    if (k === 'n') resetToChess();
    else if (k === 'm') {
      soundFX.muted = !soundFX.muted;
      if (soundFX.muted) soundFX.setRainLevel(0);
    }
  });

  window.addEventListener('resize', () => renderer.resize());

  function tickDialogue(now) {
    if (!dialogue.active) return;
    const info = renderer.getDialoguePageInfo(dialogue.text, dialogue.centered);
    const pageText = info.pages[Math.min(dialogue.page, info.pages.length - 1)] || '';
    if (dialogue.visibleChars < pageText.length && now >= dialogue.lastCharTime) {
      dialogue.visibleChars++;
      dialogue.lastCharTime = now + 26;
      if (dialogue.visibleChars % 3 === 0) soundFX.textBlip();
    }
  }

  function loop(now) {
    if (phase === 'opening') {
      tickDialogue(now);
      renderer.renderBlackDialogue(dialogue, now);
    } else if (phase === 'chess') {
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
        landingState.fallHeight = Math.round(68 * (1 - t * t));
        landingState.spinAngle = Math.floor(worldElapsed * 14) * (Math.PI / 4);

        if (t >= 1) {
          landingState.landed = true;
          landingState.fallHeight = 0;
          landingState.spinAngle = 0;
          landingState.impactShake = 2.5;
          landingState.landTime = now;
          soundFX.land();

          openDialogueSequence(FOREST_INTRO_SCRIPT, now, 220, false);
        }
      } else if (landingState.impactShake > 0) {
        const sinceLand = (now - landingState.landTime) / 1000;
        landingState.impactShake = sinceLand < 0.18 ? 2.5 * (1 - sinceLand / 0.18) : 0;
      }

      tickDialogue(now);
      updateVirgilEncounter(now);
      updateStorm(now);
      renderer.renderWorld(world, landingState, dialogue, flashAlpha, storm, now);
    } else if (phase === 'gateFade') {
      const fadeElapsed = (now - gateFadeStartTime) / 1000;
      const fadeDur = 1.25;
      const t = Math.min(1, fadeElapsed / fadeDur);
      const blackAlpha = t * t;
      const shakeMag = 1.2 + t * 2.6;
      updateStorm(now);
      renderer.renderWorld(world, landingState, dialogue, 0, storm, now, blackAlpha, shakeMag);
      if (t >= 1) {
        enterDungeonIntro(now);
      }
    } else if (phase === 'dungeonIntro') {
      tickDialogue(now);
      renderer.renderBlackDialogue(dialogue, now);
    } else if (phase === 'dungeon') {
      if (!dungeonLanding.landed) {
        const dropElapsed = (now - dungeonDropStartTime) / 1000;
        const t = Math.min(1, dropElapsed / DUNGEON_DROP_DURATION);
        // Smooth accelerating 5-second drop while spinning
        dungeonLanding.fallHeight = Math.round(260 * (1 - t * t));
        dungeonLanding.spinAngle = Math.floor(dropElapsed * 14) * (Math.PI / 4);

        if (t >= 1) {
          dungeonLanding.landed = true;
          dungeonLanding.fallHeight = 0;
          dungeonLanding.spinAngle = 0;
          dungeonLanding.impactShake = 2.8;
          dungeonLanding.landTime = now;
          dungeonWorld.resetVirgilFade(now);
          soundFX.land();
        }
      } else if (dungeonLanding.impactShake > 0) {
        const sinceLand = (now - dungeonLanding.landTime) / 1000;
        dungeonLanding.impactShake = sinceLand < 0.22 ? 2.8 * (1 - sinceLand / 0.22) : 0;
      }

      tickDialogue(now);
      triggerDungeonCombatCheck(now);
      renderer.renderDungeon(dungeonWorld, dungeonLanding, dialogue, now);
    } else if (phase === 'limbo') {
      if (!dungeonLanding.landed) {
        const dropElapsed = (now - dungeonDropStartTime) / 1000;
        const t = Math.min(1, dropElapsed / DUNGEON_DROP_DURATION);
        dungeonLanding.fallHeight = Math.round(260 * (1 - t * t));
        dungeonLanding.spinAngle = Math.floor(dropElapsed * 14) * (Math.PI / 4);

        if (t >= 1) {
          dungeonLanding.landed = true;
          dungeonLanding.fallHeight = 0;
          dungeonLanding.spinAngle = 0;
          dungeonLanding.impactShake = 2.8;
          dungeonLanding.landTime = now;
          limboWorld.resetVirgilFade(now);
          soundFX.land();
          if (limboWorld.depth === 1) {
            openDialogueSequence(LIMBO_ARRIVAL_SCRIPT, now, 220, false);
          }
        }
      } else if (dungeonLanding.impactShake > 0) {
        const sinceLand = (now - dungeonLanding.landTime) / 1000;
        dungeonLanding.impactShake = sinceLand < 0.22 ? 2.8 * (1 - sinceLand / 0.22) : 0;
      }

      tickDialogue(now);
      triggerLimboCombatCheck(now);
      checkLimboNpcProximity(now);
      renderer.renderLimbo(limboWorld, dungeonLanding, dialogue, now);
    }

    requestAnimationFrame(loop);
  }

  // Expose camera direction helpers on window.Skak
  Skak.setCameraDirection = dir => renderer.setCameraDirection(dir);
  Skak.rotateCamera = (delta = 1) => renderer.rotateCamera(delta);

  renderer
    .loadAssets()
    .then(() => {
      syncRendererHighlights();
      openDialogueSequence(OPENING_QUOTE_SCRIPT, performance.now(), 160, true, () => {
        phase = 'chess';
      });
      requestAnimationFrame(loop);
    })
    .catch(err => console.error(err));
})(window.Skak = window.Skak || {});
