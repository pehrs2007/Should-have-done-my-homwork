// Terraced 3D Roguelike Limbo Terrain (First Circle of Hell — Canto IV)
// Built from elevated isometric cubes (REFCUBE.png) and 2-wide descending slopes (REFSLOPE.png).
// Elevation rule: pieces can only move on the same level or DOWN via 2-wide slopes — never UP!
(function (Skak) {
  function hash2D(ix, iy, seed) {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  class LimboWorld {
    constructor() {
      this.seed = 1304;
      this.depth = 1;
      // Map of "r,c" -> { type: 'limboGrass'|'limboBank'|'limboWater'|'dungeonFloor', elev: 0..3, slope: null|'S'|'E' }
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

      // Deterministic seeded RNG helper
      let rngState = this.seed >>> 0;
      const rand = () => {
        let t = (rngState += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;

      // Build 4 descending terraced plateaus (elev 3 -> 2 -> 1 -> 0)
      // Tier 3 (Arrival Overlook): r = 0..5, c = -4..4
      // 2-wide 'S' slopes at r = 6 connecting Tier 3 -> Tier 2
      // Tier 2 (Upper Misty Meadow): r = 7..14, c = -7..7
      // 2-wide 'S' slopes at r = 15 connecting Tier 2 -> Tier 1
      // Tier 1 (Noble Castle Terrace): r = 16..23, c = -7..7
      // 2-wide 'S' slopes at r = 24 connecting Tier 1 -> Tier 0
      // Tier 0 (Ashy Basin & Murky River Acheron): r = 25..31, c = -6..6

      const tiers = [
        { elev: 3, rMin: 0,  rMax: 5,  cMin: -4, cMax: 4,  biome: 'limboBank',    stonePatch: true },
        { elev: 2, rMin: 7,  rMax: 14, cMin: -7, cMax: 7,  biome: 'limboGrass',   stonePatch: true },
        { elev: 1, rMin: 16, rMax: 23, cMin: -7, cMax: 7,  biome: 'dungeonFloor', stonePatch: false },
        { elev: 0, rMin: 25, rMax: 30, cMin: -6, cMax: 6,  biome: 'limboBank',    stonePatch: false },
      ];

      // Carve organic terraced plateaus with slight randomized edges
      for (const tier of tiers) {
        for (let r = tier.rMin; r <= tier.rMax; r++) {
          for (let c = tier.cMin; c <= tier.cMax; c++) {
            // Gently trim outer corners for an organic cliff shape
            const edgeC = Math.min(c - tier.cMin, tier.cMax - c);
            const edgeR = Math.min(r - tier.rMin, tier.rMax - r);
            if (edgeC === 0 && edgeR === 0 && hash2D(r, c, this.seed + 11) < 0.65) continue;

            let type = tier.biome;
            if (tier.elev === 3 && Math.abs(c) <= 1 && r >= 2) {
              type = 'dungeonFloor';
            } else if (tier.elev === 2 && hash2D(r, c, this.seed + 23) < 0.18) {
              type = 'limboBank';
            } else if (tier.elev === 1 && Math.abs(c) >= 5) {
              type = 'limboGrass';
            }
            this._setCell(r, c, type, tier.elev, null);
          }
        }
      }

      // Add an extra raised side-terrace on Tier 2 or Tier 1 connected by a 2-wide 'E' slope!
      const sideR = randInt(9, 12);
      for (let r = sideR; r <= sideR + 3; r++) {
        for (let c = -11; c <= -9; c++) {
          this._setCell(r, c, 'limboGrass', 3, null);
        }
      }
      // Strictly 2-wide 'E' slope at c = -8 descending from elev 3 (c=-9) -> elev 2 (c=-7)
      this._setCell(sideR + 1, -8, 'dungeonFloor', 2, 'E');
      this._setCell(sideR + 2, -8, 'dungeonFloor', 2, 'E');
      // Guarantee landing tiles at c = -7 exist
      this._setCell(sideR + 1, -7, 'limboGrass', 2, null);
      this._setCell(sideR + 2, -7, 'limboGrass', 2, null);

      // Place strictly 2-wide 'S' descending slopes between every consecutive terrace!
      const slopeBands = [
        { row: 6,  baseElev: 2, minC: -3, maxC: 2, count: 2 },
        { row: 15, baseElev: 1, minC: -5, maxC: 4, count: 2 },
        { row: 24, baseElev: 0, minC: -4, maxC: 3, count: 2 },
      ];

      const slopeColsUsed = [];
      for (const band of slopeBands) {
        const chosen = [];
        // Left-side 2-wide slope
        const c1 = randInt(band.minC, Math.min(band.maxC - 3, -1));
        chosen.push(c1);
        // Right-side 2-wide slope (at least 3 tiles away so they never merge into 3-wide)
        const c2 = randInt(Math.max(c1 + 3, 1), band.maxC);
        chosen.push(c2);

        for (const sc of chosen) {
          // Exactly 2 tiles wide: (band.row, sc) and (band.row, sc + 1)
          this._setCell(band.row, sc, 'dungeonFloor', band.baseElev, 'S');
          this._setCell(band.row, sc + 1, 'dungeonFloor', band.baseElev, 'S');
          // Guarantee flat top approach (row - 1) and bottom landing (row + 1)
          if (!this.getCell(band.row - 1, sc)) this._setCell(band.row - 1, sc, 'dungeonFloor', band.baseElev + 1, null);
          if (!this.getCell(band.row - 1, sc + 1)) this._setCell(band.row - 1, sc + 1, 'dungeonFloor', band.baseElev + 1, null);
          if (!this.getCell(band.row + 1, sc)) this._setCell(band.row + 1, sc, 'dungeonFloor', band.baseElev, null);
          if (!this.getCell(band.row + 1, sc + 1)) this._setCell(band.row + 1, sc + 1, 'dungeonFloor', band.baseElev, null);
          slopeColsUsed.push({ row: band.row, c: sc });
        }
      }

      // Add Murky River Acheron water basin bordering the bottom (elev 0)
      for (let r = 31; r <= 34; r++) {
        for (let c = -8; c <= 8; c++) {
          this._setCell(r, c, 'limboWater', 0, null);
        }
      }
      // Also frame left/right edges of Tier 0 with murky water inlets
      for (let r = 26; r <= 30; r++) {
        this._setCell(r, -7, 'limboWater', 0, null);
        this._setCell(r, 7, 'limboWater', 0, null);
      }

      // Spawn Pawn & Virgil on Tier 3 (highest overlook)
      this.pawn = { r: 2, c: 0 };
      this.camR = 2;
      this.camC = 0;
      this.anim = null;
      this.virgil = {
        r: 1,
        c: 0,
        alive: true,
        following: true,
        anim: null,
        spawnTime: performance.now(),
      };

      // Descent portal on Tier 0 overlooking the Murky River Acheron
      const stairsC = randInt(-3, 3);
      this.stairs = { r: 29, c: stairsC };
      this._setCell(29, stairsC, 'dungeonFloor', 0, null);

      const occupied = new Set(['2,0', '1,0', `29,${stairsC}`]);

      // Helper to pick a random flat walkable tile on a given tier
      const pickTierTile = (tierIdx, avoidSlopes = true) => {
        const tier = tiers[tierIdx];
        for (let tries = 0; tries < 60; tries++) {
          const r = randInt(tier.rMin + 1, tier.rMax - 1);
          const c = randInt(tier.cMin + 1, tier.cMax - 1);
          const k = `${r},${c}`;
          const cell = this.getCell(r, c);
          if (!cell || cell.slope || cell.type === 'limboWater' || occupied.has(k)) continue;
          if (avoidSlopes) {
            const nearSlope =
              this.getCell(r - 1, c)?.slope ||
              this.getCell(r + 1, c)?.slope ||
              this.getCell(r, c - 1)?.slope ||
              this.getCell(r, c + 1)?.slope;
            if (nearSlope) continue;
          }
          occupied.add(k);
          return { r, c };
        }
        return null;
      };

      // Spread NPCs out across different elevation tiers!
      const charonPos = pickTierTile(0) || { r: 3, c: -2 };
      occupied.add(`${charonPos.r},${charonPos.c}`);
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
            text: 'Woe to you, wicked souls! Yet thou, living pawn, standest upon the high ridge of Limbo.',
          },
          {
            speaker: 'CHARON',
            text: 'Remember the law of the descent: the slopes lead only downward. Once thou steppest below, there is no climbing back.',
          },
        ],
      });

      const homerPos = pickTierTile(1);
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
              text: 'I am Homer. My verse strengthens Virgil at thy side as ye descend these pale terraces.',
            },
          ],
        });
      }

      const socratesPos = pickTierTile(1);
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
              text: 'Take the clarity of reason, pilgrim - thy sight shall reach further across the dark cliffs of Limbo.',
            },
          ],
        });
      }

      const platoPos = pickTierTile(2);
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
              text: 'Below this stone terrace lies the murky Acheron and the way deeper into the abyss.',
            },
            {
              speaker: 'PLATO',
              text: 'I have revealed the glowing descent on the lowest shore. Step carefully past the black guardians.',
            },
          ],
        });
      }

      // Spawn Black Chess Guardians on Tiers 2, 1, and 0
      const guardianSpecs = [
        { tierIdx: 1, type: 'r' },
        { tierIdx: 2, type: 'b' },
        { tierIdx: 2, type: 'r' },
        { tierIdx: 3, type: 'n' },
      ];
      for (let i = 0; i < guardianSpecs.length; i++) {
        const spec = guardianSpecs[i];
        const pos = pickTierTile(spec.tierIdx);
        if (!pos) continue;
        this.enemies.push({
          id: `enemy_${i}`,
          type: spec.type,
          r: pos.r,
          c: pos.c,
          alive: true,
          alerted: false,
          anim: null,
        });
      }

      // Place a few atmospheric stone pillars on flat terrace corners
      for (let tIdx = 1; tIdx <= 2; tIdx++) {
        for (let k = 0; k < 3; k++) {
          const pos = pickTierTile(tIdx);
          if (pos) this.pillars.add(`${pos.r},${pos.c}`);
        }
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

    // Visual elevation height for a tile (slopes sit halfway between elev and elev + 1)
    getVisualElev(r, c) {
      const cell = this.getCell(Math.round(r), Math.round(c));
      if (!cell) return 0;
      return cell.slope ? cell.elev + 0.5 : cell.elev;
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

    // Check if stepping from (fr, fc) to (tr, tc) obeys the downward-only elevation rule!
    canTraverseElevation(fr, fc, tr, tc) {
      const fromCell = this.getCell(fr, fc);
      const toCell = this.getCell(tr, tc);
      if (!fromCell || !toCell || toCell.type === 'limboWater') return false;

      const dr = tr - fr;
      const dc = tc - fc;

      // 1. Stepping ONTO a slope: only allowed from its HIGH edge (descending!) or sideways onto same slope
      if (toCell.slope === 'S') {
        // High edge is (tr - 1, tc) at elev + 1; stepping south (dr === 1, dc === 0) descends onto it
        if (dr === 1 && dc === 0 && !fromCell.slope && fromCell.elev === toCell.elev + 1) return true;
        // Sideways along the 2-wide slope
        if (dr === 0 && fromCell.slope === 'S' && fromCell.elev === toCell.elev) return true;
        return false;
      }
      if (toCell.slope === 'E') {
        if (dc === 1 && dr === 0 && !fromCell.slope && fromCell.elev === toCell.elev + 1) return true;
        if (dc === 0 && fromCell.slope === 'E' && fromCell.elev === toCell.elev) return true;
        return false;
      }

      // 2. Stepping OFF a slope onto a flat tile: ONLY allowed onto its LOW edge (descending, never back up!)
      if (fromCell.slope === 'S') {
        return dr === 1 && dc === 0 && toCell.elev === fromCell.elev;
      }
      if (fromCell.slope === 'E') {
        return dc === 1 && dr === 0 && toCell.elev === fromCell.elev;
      }

      // 3. Flat to flat: must be the EXACT same elevation (cannot climb up OR jump off sheer cliffs)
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
      const pawnCell = this.getCell(this.pawn.r, this.pawn.c);
      const pawnElev = pawnCell ? pawnCell.elev : 0;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const eCell = this.getCell(e.r, e.c);
        const eElev = eCell ? eCell.elev : 0;
        const dist = Math.hypot(e.r - this.pawn.r, e.c - this.pawn.c);
        // Engage enemies on the same tier (or within immediate range)
        if (dist <= this.visionRadius && Math.abs(eElev - pawnElev) <= 1) {
          e.alerted = true;
        }
        if (e.alerted && dist <= this.visionRadius + 4 && eElev >= pawnElev) {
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

      // Diagonal captures onto enemies on the same or lower elevation (never upward!)
      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const nr = pr + dr;
        const nc = pc + dc;
        const enemy = this.getEnemyAt(nr, nc);
        if (enemy) {
          const eCell = this.getCell(nr, nc);
          if (pCell && eCell && eCell.elev <= pCell.elev) {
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
          // Bishop slides on same elevation only (cannot climb cliffs!)
          if (!cell || cell.slope || cell.elev !== vCell.elev) break;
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
          // Knights can leap on same level or downward, never upward!
          if (!cell || cell.type === 'limboWater' || cell.elev > eCell.elev) continue;
          if (this.hasPillar(nr, nc) || this.getNpcAt(nr, nc) || this.getEnemyAt(nr, nc)) continue;
          const capturesPawn = nr === this.pawn.r && nc === this.pawn.c;
          const capturesVirgil =
            this.virgil && this.virgil.alive && nr === this.virgil.r && nc === this.virgil.c;
          moves.push({ r: nr, c: nc, capturesPawn, capturesVirgil });
        }
        return moves;
      }

      const dirs =
        enemy.type === 'b'
          ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
          : [[-1, 0], [1, 0], [0, -1], [0, 1]];

      for (const [dr, dc] of dirs) {
        let pr = enemy.r;
        let pc = enemy.c;
        let nr = pr + dr;
        let nc = pc + dc;
        while (this.isFloor(nr, nc) && !this.hasPillar(nr, nc) && !this.getNpcAt(nr, nc)) {
          if (enemy.type === 'r') {
            if (!this.canTraverseElevation(pr, pc, nr, nc)) break;
          } else {
            const cell = this.getCell(nr, nc);
            if (!cell || cell.slope || cell.elev !== eCell.elev) break;
          }
          if (this.getEnemyAt(nr, nc)) break;
          const capturesPawn = nr === this.pawn.r && nc === this.pawn.c;
          const capturesVirgil =
            this.virgil && this.virgil.alive && nr === this.virgil.r && nc === this.virgil.c;
          moves.push({ r: nr, c: nc, capturesPawn, capturesVirgil });
          if (capturesPawn || capturesVirgil) break;
          pr = nr;
          pc = nc;
          nr += dr;
          nc += dc;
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
            const aligned =
              enemy.type === 'r'
                ? m.r === this.pawn.r || m.c === this.pawn.c
                  ? 1
                  : 0
                : enemy.type === 'b'
                ? Math.abs(m.r - this.pawn.r) === Math.abs(m.c - this.pawn.c)
                  ? 1
                  : 0
                : 0;
            const pawnDiagDanger =
              Math.abs(m.r - this.pawn.r) === 1 && Math.abs(m.c - this.pawn.c) === 1 ? 1 : 0;
            const score = aligned * 10 - dist * 2 - pawnDiagDanger * 12 + Math.random() * 0.6;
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
