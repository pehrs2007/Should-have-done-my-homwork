// Procedural River-Valley Roguelike Limbo (First Circle of Hell — Canto IV)
// - Meandering Murky River Acheron running through the bottom of a procedural valley
// - Organic elevated hillsides built from REFCUBE.png cubes and 2-wide REFSLOPE.png ramps
// - Players & pieces can walk BOTH UP AND DOWN slopes (sheer cliffs still block)
// - Spread-out classical NPCs (Charon, Homer, Socrates, Plato) along the valley
// - Only Black Pawns ('p') and Black Knights/Horses ('n') spawn as enemies
(function (Skak) {
  function hash2D(ix, iy, seed) {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function smoothNoise(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2D(ix, iy, seed);
    const b = hash2D(ix + 1, iy, seed);
    const c = hash2D(ix, iy + 1, seed);
    const d = hash2D(ix + 1, iy + 1, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  class LimboWorld {
    constructor() {
      this.seed = 1304;
      this.depth = 1;
      // Map of "r,c" -> { type: 'limboGrass'|'limboBank'|'limboWater'|'dungeonFloor', elev: 0..4, slope: null|'S'|'E' }
      this.cells = new Map();
      this.pillars = new Set();
      this.explored = new Set();
      this.visionRadius = 6;

      this.pawn = { r: 0, c: 0 };
      this.virgil = null;
      this.selectedUnit = 'pawn';
      this.npcs = [];
      this.enemies = [];
      this.stairs = null;

      this.anim = null;
      this.camR = 0;
      this.camC = 0;
    }

    _setCell(r, c, type, elev, slope = null) {
      this.cells.set(`${r},${c}`, { type, elev, slope });
    }

    getCell(r, c) {
      return this.cells.get(`${r},${c}`) || null;
    }

    _riverCenterC(r) {
      const s = (this.seed % 1000) * 0.01;
      return Math.round(
        Math.sin(r * 0.14 + s) * 3.5 + Math.cos(r * 0.06 + s * 1.7) * 2.2
      );
    }

    generate(seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, depth = 1) {
      this.seed = seed || 1304;
      this.depth = depth;
      this.cells.clear();
      this.pillars.clear();
      this.explored.clear();
      this.npcs = [];
      this.enemies = [];
      this.selectedUnit = 'pawn';
      if (depth === 1) this.visionRadius = 6;

      let rngState = this.seed >>> 0;
      const rand = () => {
        let t = (rngState += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;

      // Valley spans r = -4..42 (following the meandering River Acheron) and c around riverCenterC(r) ± 12
      const rMin = -4;
      const rMax = 42;
      const halfWidth = 12;

      // 1. Generate organic valley heightmap around the meandering River Acheron
      for (let r = rMin; r <= rMax; r++) {
        const rc = this._riverCenterC(r);
        for (let c = rc - halfWidth; c <= rc + halfWidth; c++) {
          const dRiver = Math.abs(c - rc);
          const n =
            smoothNoise(r * 0.16, c * 0.16, this.seed + 19) * 0.7 +
            smoothNoise(r * 0.34, c * 0.34, this.seed + 73) * 0.3;

          if (dRiver <= 1) {
            // Murky River Acheron at the bottom of the valley
            this._setCell(r, c, 'limboWater', 0, null);
            continue;
          }

          if (dRiver <= 3) {
            // Flat dark Ashy Bank along both sides of the river (elev 0)
            this._setCell(r, c, 'limboBank', 0, null);
            continue;
          }

          // Rising valley walls & hills on both sides of the river (elev 1..3)
          const rawH = (dRiver - 2.6) * 0.32 + (n - 0.42) * 1.65;
          const elev = Math.max(0, Math.min(3, Math.floor(rawH)));

          let type = 'limboGrass';
          if (elev === 0) type = 'limboBank';
          else if (elev >= 3 || (elev === 2 && n > 0.62)) type = 'dungeonFloor';
          else type = 'limboGrass';

          this._setCell(r, c, type, elev, null);
        }
      }

      // 2. Build a stone crossing bridge over the river near the middle of the valley (2 tiles wide)
      const bridgeR = randInt(16, 22);
      const bridgeC = this._riverCenterC(bridgeR);
      for (let br = bridgeR; br <= bridgeR + 1; br++) {
        for (let bc = bridgeC - 2; bc <= bridgeC + 2; bc++) {
          this._setCell(br, bc, 'dungeonFloor', 0, null);
        }
      }

      // 3. Place strictly 2-wide walkable slopes (REFSLOPE.png) wherever adjacent tiles step by 1 elevation
      //    Scan for clean 2-wide 'E' ramps (descending left->right toward river on west bank)
      //    and 2-wide 'S' ramps (descending north->south along the valley hills)
      const usedSlope = new Set();
      for (let r = rMin + 2; r <= rMax - 2; r++) {
        const rc = this._riverCenterC(r);
        for (let c = rc - halfWidth + 1; c <= rc + halfWidth - 2; c++) {
          if (usedSlope.has(`${r},${c}`) || usedSlope.has(`${r + 1},${c}`) || usedSlope.has(`${r},${c + 1}`)) {
            continue;
          }

          // Check 2-wide 'E' slope: (r, c) & (r+1, c) bridging high (c-1) at e+1 to low (c+1) at e
          const aL = this.getCell(r, c - 1);
          const bL = this.getCell(r + 1, c - 1);
          const aM = this.getCell(r, c);
          const bM = this.getCell(r + 1, c);
          const aR = this.getCell(r, c + 1);
          const bR = this.getCell(r + 1, c + 1);
          if (
            aL && bL && aM && bM && aR && bR &&
            !aL.slope && !bL.slope && !aM.slope && !bM.slope && !aR.slope && !bR.slope &&
            aR.type !== 'limboWater' && bR.type !== 'limboWater' &&
            aL.type !== 'limboWater' && bL.type !== 'limboWater' &&
            aL.elev === bL.elev &&
            aR.elev === bR.elev &&
            aL.elev === aR.elev + 1 &&
            hash2D(r, c, this.seed + 311) < 0.35
          ) {
            const baseE = aR.elev;
            this._setCell(r, c, aM.type === 'limboWater' ? 'limboBank' : aM.type, baseE, 'E');
            this._setCell(r + 1, c, bM.type === 'limboWater' ? 'limboBank' : bM.type, baseE, 'E');
            for (let dr = -1; dr <= 2; dr++) {
              for (let dc = -1; dc <= 1; dc++) usedSlope.add(`${r + dr},${c + dc}`);
            }
            continue;
          }

          // Check 2-wide 'S' slope: (r, c) & (r, c+1) bridging high (r-1) at e+1 to low (r+1) at e
          const aU = this.getCell(r - 1, c);
          const bU = this.getCell(r - 1, c + 1);
          const aD = this.getCell(r + 1, c);
          const bD = this.getCell(r + 1, c + 1);
          if (
            aU && bU && aM && aR && aD && bD &&
            !aU.slope && !bU.slope && !aM.slope && !aR.slope && !aD.slope && !bD.slope &&
            aD.type !== 'limboWater' && bD.type !== 'limboWater' &&
            aU.type !== 'limboWater' && bU.type !== 'limboWater' &&
            aU.elev === bU.elev &&
            aD.elev === bD.elev &&
            aU.elev === aD.elev + 1 &&
            hash2D(r, c, this.seed + 521) < 0.35
          ) {
            const baseE = aD.elev;
            this._setCell(r, c, aM.type === 'limboWater' ? 'limboBank' : aM.type, baseE, 'S');
            this._setCell(r, c + 1, aR.type === 'limboWater' ? 'limboBank' : aR.type, baseE, 'S');
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 2; dc++) usedSlope.add(`${r + dr},${c + dc}`);
            }
          }
        }
      }

      // 4. Spawn Pawn & Virgil on the west Ashy Bank near the head of the river valley (r = 2)
      const startR = 2;
      const startC = this._riverCenterC(startR) - 3;
      this._setCell(startR, startC, 'limboBank', 0, null);
      this._setCell(startR - 1, startC, 'limboBank', 0, null);
      this.pawn = { r: startR, c: startC };
      this.camR = startR;
      this.camC = startC;
      this.anim = null;
      this.virgil = {
        r: startR - 1,
        c: startC,
        alive: true,
        following: true,
        anim: null,
        spawnTime: performance.now(),
      };

      // Descent Portal at the far downstream end of the river valley (r = 38)
      const stairsR = 38;
      const stairsC = this._riverCenterC(stairsR) - 2;
      this._setCell(stairsR, stairsC, 'dungeonFloor', 0, null);
      this.stairs = { r: stairsR, c: stairsC };

      const occupied = new Set([`${startR},${startC}`, `${startR - 1},${startC}`, `${stairsR},${stairsC}`]);

      const pickValleyTile = (minR, maxR, preferBank = false) => {
        for (let tries = 0; tries < 90; tries++) {
          const r = randInt(minR, maxR);
          const rc = this._riverCenterC(r);
          const offset = preferBank
            ? (rand() < 0.5 ? -2 : 2)
            : randInt(-halfWidth + 2, halfWidth - 2);
          const c = rc + offset;
          const k = `${r},${c}`;
          const cell = this.getCell(r, c);
          if (!cell || cell.slope || cell.type === 'limboWater' || occupied.has(k)) continue;
          occupied.add(k);
          return { r, c };
        }
        return null;
      };

      // 5. Spread classical NPCs out along the river valley & hills
      const charonPos = pickValleyTile(3, 7, true);
      if (charonPos) {
        this.npcs.push({
          id: 'charon',
          name: 'CHARON',
          piece: { type: 'b', color: 'b' },
          tint: 'rgba(130, 145, 165, 0.28)',
          r: charonPos.r,
          c: charonPos.c,
          spoke: false,
          blessing: null,
          lines: [
            {
              speaker: 'CHARON',
              text: 'Woe to you, wicked souls! Follow the dark waters of Acheron down this valley, living pawn.',
            },
            {
              speaker: 'CHARON',
              text: 'Only lost pawns and phantom steeds roam these banks. Seek the ancient poets scattered along the hills.',
            },
          ],
        });
      }

      const homerPos = pickValleyTile(10, 17, false);
      if (homerPos) {
        this.npcs.push({
          id: 'homer',
          name: 'HOMER',
          piece: { type: 'k', color: 'w' },
          tint: 'rgba(220, 232, 255, 0.36)',
          r: homerPos.r,
          c: homerPos.c,
          spoke: false,
          blessing: 'restoreVirgil',
          lines: [
            {
              speaker: 'HOMER',
              text: 'Honor the highest poet! His shade returns, that had departed!',
            },
            {
              speaker: 'HOMER',
              text: 'I am Homer. My verse strengthens Virgil at thy side along the misty banks of Limbo.',
            },
          ],
        });
      }

      const socratesPos = pickValleyTile(18, 26, false);
      if (socratesPos) {
        this.npcs.push({
          id: 'socrates',
          name: 'SOCRATES',
          piece: { type: 'n', color: 'w' },
          tint: 'rgba(205, 225, 255, 0.36)',
          r: socratesPos.r,
          c: socratesPos.c,
          spoke: false,
          blessing: 'vision',
          lines: [
            {
              speaker: 'SOCRATES',
              text: 'Here there is no lamentation, only sighs that make the eternal air tremble.',
            },
            {
              speaker: 'SOCRATES',
              text: 'Take the clarity of reason, pilgrim - thy sight shall reach further across the valley.',
            },
          ],
        });
      }

      const platoPos = pickValleyTile(27, 34, false);
      if (platoPos) {
        this.npcs.push({
          id: 'plato',
          name: 'PLATO',
          piece: { type: 'r', color: 'w' },
          tint: 'rgba(205, 225, 255, 0.36)',
          r: platoPos.r,
          c: platoPos.c,
          spoke: false,
          blessing: 'revealStairs',
          lines: [
            {
              speaker: 'PLATO',
              text: 'The river carries all things downward toward the deeper circles.',
            },
            {
              speaker: 'PLATO',
              text: 'I have revealed the glowing descent downstream. Beware the black pawns and knights guarding the shore.',
            },
          ],
        });
      }

      // 6. Spawn ONLY Black Pawns ('p') and Black Knights/Horses ('n') across the valley!
      const bands = [
        [7, 13, 'p'],
        [12, 19, 'n'],
        [18, 25, 'p'],
        [24, 31, 'n'],
        [30, 36, 'p'],
        [32, 37, 'n'],
      ];
      for (let i = 0; i < bands.length; i++) {
        const [bMin, bMax, type] = bands[i];
        const pos = pickValleyTile(bMin, bMax, false);
        if (!pos) continue;
        this.enemies.push({
          id: `enemy_${i}`,
          type, // strictly 'p' (pawn) or 'n' (horse/knight)
          r: pos.r,
          c: pos.c,
          alive: true,
          alerted: false,
          anim: null,
        });
      }

      // Scatter ancient pillars along the valley ridges
      for (let i = 0; i < 8; i++) {
        const pos = pickValleyTile(5, 36, false);
        if (pos) this.pillars.add(`${pos.r},${pos.c}`);
      }

      this.markExplored();
    }

    isFloor(r, c) {
      const cell = this.getCell(r, c);
      return Boolean(cell && cell.type !== 'limboWater');
    }

    getTile(r, c) {
      const cell = this.getCell(r, c);
      return cell ? cell.type : null;
    }

    getVisualElev(r, c) {
      const cell = this.getCell(Math.round(r), Math.round(c));
      if (!cell) return 0;
      return cell.slope ? cell.elev + 0.5 : cell.elev;
    }

    getSortElev(r, c) {
      const cell = this.getCell(Math.round(r), Math.round(c));
      return cell ? cell.elev : 0;
    }

    hasPillar(r, c) {
      return this.pillars.has(`${r},${c}`);
    }

    getNpcAt(r, c) {
      return this.npcs.find(n => n.r === r && n.c === c) || null;
    }

    getEnemyAt(r, c) {
      return this.enemies.find(e => e.alive && e.r === r && e.c === c) || null;
    }

    // Players & pieces can walk BOTH UP AND DOWN slopes (sheer cliffs without a slope still block)
    canTraverseElevation(fr, fc, tr, tc) {
      const fromCell = this.getCell(fr, fc);
      const toCell = this.getCell(tr, tc);
      if (!fromCell || !toCell || toCell.type === 'limboWater') return false;

      const dr = tr - fr;
      const dc = tc - fc;

      // Stepping ONTO a slope (either from its high side going down OR its low side going up, or sideways)
      if (toCell.slope === 'S') {
        if (dr === 1 && dc === 0 && !fromCell.slope && fromCell.elev === toCell.elev + 1) return true; // down
        if (dr === -1 && dc === 0 && !fromCell.slope && fromCell.elev === toCell.elev) return true;    // up
        if (dr === 0 && fromCell.slope === 'S' && fromCell.elev === toCell.elev) return true;          // sideways
        return false;
      }
      if (toCell.slope === 'E') {
        if (dc === 1 && dr === 0 && !fromCell.slope && fromCell.elev === toCell.elev + 1) return true; // down
        if (dc === -1 && dr === 0 && !fromCell.slope && fromCell.elev === toCell.elev) return true;    // up
        if (dc === 0 && fromCell.slope === 'E' && fromCell.elev === toCell.elev) return true;          // sideways
        return false;
      }

      // Stepping OFF a slope onto a flat tile (either down onto low side OR up onto high side)
      if (fromCell.slope === 'S') {
        if (dr === 1 && dc === 0 && toCell.elev === fromCell.elev) return true;      // finish going down
        if (dr === -1 && dc === 0 && toCell.elev === fromCell.elev + 1) return true; // finish going up
        return false;
      }
      if (fromCell.slope === 'E') {
        if (dc === 1 && dr === 0 && toCell.elev === fromCell.elev) return true;      // finish going down
        if (dc === -1 && dr === 0 && toCell.elev === fromCell.elev + 1) return true; // finish going up
        return false;
      }

      // Flat to flat: same elevation
      return toCell.elev === fromCell.elev;
    }

    isWalkableFrom(fr, fc, tr, tc) {
      if (!this.canTraverseElevation(fr, fc, tr, tc)) return false;
      if (this.hasPillar(tr, tc)) return false;
      if (this.getNpcAt(tr, tc)) return false;
      if (this.getEnemyAt(tr, tc)) return false;
      return true;
    }

    isWalkable(r, c) {
      return this.isWalkableFrom(this.pawn.r, this.pawn.c, r, c);
    }

    isAdjacentOrthogonal(r, c) {
      return Math.abs(r - this.pawn.r) + Math.abs(c - this.pawn.c) === 1;
    }

    markExplored() {
      const pr = this.pawn.r;
      const pc = this.pawn.c;
      const rad = this.visionRadius;
      for (let r = pr - rad; r <= pr + rad; r++) {
        for (let c = pc - rad; c <= pc + rad; c++) {
          if (Math.hypot(r - pr, c - pc) <= rad) {
            this.explored.add(`${r},${c}`);
          }
        }
      }
    }

    revealStairsArea() {
      if (!this.stairs) return;
      for (let r = this.stairs.r - 3; r <= this.stairs.r + 3; r++) {
        for (let c = this.stairs.c - 3; c <= this.stairs.c + 3; c++) {
          this.explored.add(`${r},${c}`);
        }
      }
    }

    getActiveEnemies() {
      const active = [];
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const dist = Math.hypot(e.r - this.pawn.r, e.c - this.pawn.c);
        if (dist <= this.visionRadius) e.alerted = true;
        if (e.alerted && dist <= this.visionRadius + 4) {
          active.push(e);
        }
      }
      return active;
    }

    isInCombat() {
      return this.getActiveEnemies().length > 0;
    }

    getPawnCombatMoves() {
      const moves = [];
      const pr = this.pawn.r;
      const pc = this.pawn.c;
      const pCell = this.getCell(pr, pc);

      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = pr + dr;
        const nc = pc + dc;
        if (!this.isWalkableFrom(pr, pc, nr, nc)) continue;
        if (this.virgil && this.virgil.alive && nr === this.virgil.r && nc === this.virgil.c) continue;
        moves.push({ r: nr, c: nc, isCapture: false });
      }

      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const nr = pr + dr;
        const nc = pc + dc;
        const enemy = this.getEnemyAt(nr, nc);
        if (enemy) {
          const eCell = this.getCell(nr, nc);
          if (pCell && eCell && Math.abs(eCell.elev - pCell.elev) <= 1) {
            moves.push({ r: nr, c: nc, isCapture: true, target: enemy });
          }
        }
      }
      return moves;
    }

    getVirgilCombatMoves() {
      if (!this.virgil || !this.virgil.alive) return [];
      const moves = [];
      const vCell = this.getCell(this.virgil.r, this.virgil.c);
      if (!vCell) return moves;

      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        let nr = this.virgil.r + dr;
        let nc = this.virgil.c + dc;
        while (this.isFloor(nr, nc) && !this.hasPillar(nr, nc) && !this.getNpcAt(nr, nc)) {
          const cell = this.getCell(nr, nc);
          if (!cell || Math.abs(cell.elev - vCell.elev) > 1) break;
          if (nr === this.pawn.r && nc === this.pawn.c) break;
          const enemy = this.getEnemyAt(nr, nc);
          if (enemy) {
            moves.push({ r: nr, c: nc, isCapture: true, target: enemy });
            break;
          }
          moves.push({ r: nr, c: nc, isCapture: false });
          nr += dr;
          nc += dc;
        }
      }
      return moves;
    }

    getSelectedCombatMoves() {
      if (this.selectedUnit === 'virgil' && this.virgil && this.virgil.alive) {
        return this.getVirgilCombatMoves();
      }
      return this.getPawnCombatMoves();
    }

    // Legal chess moves for Limbo's Black Pawns ('p') and Black Knights/Horses ('n')
    getEnemyMoves(enemy) {
      if (!enemy || !enemy.alive) return [];
      const moves = [];
      const eCell = this.getCell(enemy.r, enemy.c);
      if (!eCell) return moves;

      if (enemy.type === 'n') {
        const jumps = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1],
        ];
        for (const [dr, dc] of jumps) {
          const nr = enemy.r + dr;
          const nc = enemy.c + dc;
          const cell = this.getCell(nr, nc);
          if (!cell || cell.type === 'limboWater' || Math.abs(cell.elev - eCell.elev) > 1) continue;
          if (this.hasPillar(nr, nc) || this.getNpcAt(nr, nc) || this.getEnemyAt(nr, nc)) continue;
          const capturesPawn = nr === this.pawn.r && nc === this.pawn.c;
          const capturesVirgil =
            this.virgil && this.virgil.alive && nr === this.virgil.r && nc === this.virgil.c;
          moves.push({ r: nr, c: nc, capturesPawn, capturesVirgil });
        }
        return moves;
      }

      // Black Pawn ('p'): 1 tile orthogonal step (obeying slopes), 1 tile diagonal capture
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = enemy.r + dr;
        const nc = enemy.c + dc;
        if (!this.canTraverseElevation(enemy.r, enemy.c, nr, nc)) continue;
        if (this.hasPillar(nr, nc) || this.getNpcAt(nr, nc) || this.getEnemyAt(nr, nc)) continue;
        if (nr === this.pawn.r && nc === this.pawn.c) continue;
        if (this.virgil && this.virgil.alive && nr === this.virgil.r && nc === this.virgil.c) continue;
        moves.push({ r: nr, c: nc, capturesPawn: false, capturesVirgil: false });
      }
      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const nr = enemy.r + dr;
        const nc = enemy.c + dc;
        const cell = this.getCell(nr, nc);
        if (!cell || Math.abs(cell.elev - eCell.elev) > 1) continue;
        const capturesPawn = nr === this.pawn.r && nc === this.pawn.c;
        const capturesVirgil =
          this.virgil && this.virgil.alive && nr === this.virgil.r && nc === this.virgil.c;
        if (capturesPawn || capturesVirgil) {
          moves.push({ r: nr, c: nc, capturesPawn, capturesVirgil });
        }
      }
      return moves;
    }

    tryStep(dr, dc) {
      if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
      if (this.anim) return false;

      const nr = this.pawn.r + dr;
      const nc = this.pawn.c + dc;
      if (!this.isWalkableFrom(this.pawn.r, this.pawn.c, nr, nc)) return false;

      const prevR = this.pawn.r;
      const prevC = this.pawn.c;

      this.anim = {
        fromR: prevR,
        fromC: prevC,
        toR: nr,
        toC: nc,
        startTime: performance.now(),
        duration: 135,
      };
      this.pawn.r = nr;
      this.pawn.c = nc;
      this.markExplored();

      if (this.virgil && this.virgil.alive && this.virgil.following) {
        const dist = Math.abs(this.virgil.r - nr) + Math.abs(this.virgil.c - nc);
        if (dist > 1) {
          this.virgil.anim = {
            fromR: this.virgil.r,
            fromC: this.virgil.c,
            toR: prevR,
            toC: prevC,
            startTime: performance.now(),
            duration: 170,
          };
          this.virgil.r = prevR;
          this.virgil.c = prevC;
        }
      }
      return true;
    }

    tryCombatMove(tr, tc) {
      if (this.anim || (this.virgil && this.virgil.anim)) return null;
      const unit =
        this.selectedUnit === 'virgil' && this.virgil && this.virgil.alive ? 'virgil' : 'pawn';
      const legal = (unit === 'virgil' ? this.getVirgilCombatMoves() : this.getPawnCombatMoves()).find(
        m => m.r === tr && m.c === tc
      );
      if (!legal) return null;

      if (unit === 'virgil') {
        this.virgil.anim = {
          fromR: this.virgil.r,
          fromC: this.virgil.c,
          toR: tr,
          toC: tc,
          startTime: performance.now(),
          duration: 180,
        };
        this.virgil.r = tr;
        this.virgil.c = tc;
      } else {
        this.anim = {
          fromR: this.pawn.r,
          fromC: this.pawn.c,
          toR: tr,
          toC: tc,
          startTime: performance.now(),
          duration: 145,
        };
        this.pawn.r = tr;
        this.pawn.c = tc;
        this.markExplored();
      }

      if (legal.isCapture && legal.target) {
        legal.target.alive = false;
        legal.target.alerted = false;
        if (!this.isInCombat()) {
          this.selectedUnit = 'pawn';
          if (this.virgil && !this.virgil.alive) {
            this.virgil.alive = true;
            this.virgil.r = this.pawn.r;
            this.virgil.c = this.pawn.c;
            this.virgil.spawnTime = performance.now();
          }
        }
      }

      return { ...legal, unit };
    }

    performEnemyTurns() {
      const active = this.getActiveEnemies();
      let capturedPawn = false;
      let capturedVirgil = false;
      let anyMoved = false;

      for (const enemy of active) {
        if (!enemy.alive || capturedPawn) continue;
        const moves = this.getEnemyMoves(enemy);
        if (moves.length === 0) continue;

        let chosen = moves.find(m => m.capturesPawn) || moves.find(m => m.capturesVirgil);
        if (!chosen) {
          let bestScore = -Infinity;
          for (const m of moves) {
            const dist = Math.abs(m.r - this.pawn.r) + Math.abs(m.c - this.pawn.c);
            const pawnDiagDanger =
              Math.abs(m.r - this.pawn.r) === 1 && Math.abs(m.c - this.pawn.c) === 1 ? 1 : 0;
            const score = -dist * 2.5 - pawnDiagDanger * 4 + Math.random() * 0.6;
            if (score > bestScore) {
              bestScore = score;
              chosen = m;
            }
          }
        }

        if (chosen) {
          enemy.anim = {
            fromR: enemy.r,
            fromC: enemy.c,
            toR: chosen.r,
            toC: chosen.c,
            startTime: performance.now(),
            duration: 200,
          };
          enemy.r = chosen.r;
          enemy.c = chosen.c;
          anyMoved = true;

          if (chosen.capturesPawn) capturedPawn = true;
          if (chosen.capturesVirgil && this.virgil) {
            this.virgil.alive = false;
            capturedVirgil = true;
            if (this.selectedUnit === 'virgil') this.selectedUnit = 'pawn';
          }
        }
      }

      return { anyMoved, capturedPawn, capturedVirgil };
    }

    resetVirgilFade(now = performance.now()) {
      if (this.virgil) this.virgil.spawnTime = now;
    }

    update(now) {
      let curR = this.pawn.r;
      let curC = this.pawn.c;
      let hop = 0;
      if (this.anim) {
        const t = Math.min(1, (now - this.anim.startTime) / this.anim.duration);
        const ease = 1 - Math.pow(1 - t, 2);
        curR = this.anim.fromR + (this.anim.toR - this.anim.fromR) * ease;
        curC = this.anim.fromC + (this.anim.toC - this.anim.fromC) * ease;
        hop = Math.round(Math.sin(t * Math.PI) * 3);
        if (t >= 1) this.anim = null;
      }
      this.camR += (curR - this.camR) * 0.18;
      this.camC += (curC - this.camC) * 0.18;
      return { curR, curC, hop };
    }

    updateVirgil(now) {
      if (!this.virgil || !this.virgil.alive) return null;
      let vr = this.virgil.r;
      let vc = this.virgil.c;
      let hop = 0;
      if (this.virgil.anim) {
        const t = Math.min(1, (now - this.virgil.anim.startTime) / this.virgil.anim.duration);
        const ease = 1 - Math.pow(1 - t, 2);
        vr = this.virgil.anim.fromR + (this.virgil.anim.toR - this.virgil.anim.fromR) * ease;
        vc = this.virgil.anim.fromC + (this.virgil.anim.toC - this.virgil.anim.fromC) * ease;
        hop = Math.round(Math.sin(t * Math.PI) * 2);
        if (t >= 1) this.virgil.anim = null;
      }
      const hover = Math.round((Math.sin(now * 0.0035) + 1) * 0.5);
      const fade = Math.min(1, Math.max(0, (now - (this.virgil.spawnTime || 0)) / 1100));
      return { r: vr, c: vc, lift: hop + hover, fade };
    }

    updateEnemy(enemy, now) {
      let er = enemy.r;
      let ec = enemy.c;
      let hop = 0;
      if (enemy.anim) {
        const t = Math.min(1, (now - enemy.anim.startTime) / enemy.anim.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        er = enemy.anim.fromR + (enemy.anim.toR - enemy.anim.fromR) * ease;
        ec = enemy.anim.fromC + (enemy.anim.toC - enemy.anim.fromC) * ease;
        hop = Math.round(Math.sin(t * Math.PI) * 2);
        if (t >= 1) enemy.anim = null;
      }
      return { r: er, c: ec, lift: hop };
    }
  }

  Skak.LimboWorld = LimboWorld;
})(window.Skak = window.Skak || {});
