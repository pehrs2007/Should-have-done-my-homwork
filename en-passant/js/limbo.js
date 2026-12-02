// Procedural Canyon-Trail Roguelike Limbo (First Circle of Hell — Canto IV)
// - Winding earthy-ash dirt footpath bordered by pale misty grass verges & open clearings
// - Towering sheer rocky canyon cliff walls (stacked REFCUBE.png cubes) framing the trail
// - Wide, clearly visible flowing River Acheron at elev 0 with raised stone bridges & corner pillars
// - Strictly 2-wide walkable REFSLOPE.png ramps (walkable BOTH up and down)
// - Spread-out classical NPCs (Charon, Homer, Socrates, Plato) along the canyon
// - ONLY Black Pawns ('p') and Black Knights ('n') spawn as enemies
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
      // Map of "r,c" -> { type: 'limboGrass'|'limboBank'|'limboWater'|'dungeonFloor', elev: 0..4, slope: null|'S'|'E', isBridge?: boolean }
      this.cells = new Map();
      this.pillars = new Set();
      this.stones = new Set();
      this.trees = new Set();
      this.explored = new Set();
      this.visionRadius = 8;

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

    _setCell(r, c, type, elev, slope = null, isBridge = false) {
      this.cells.set(`${r},${c}`, { type, elev, slope, isBridge });
    }

    getCell(r, c) {
      return this.cells.get(`${r},${c}`) || null;
    }

    _trailCenterC(r) {
      const s = (this.seed % 1000) * 0.013;
      return Math.round(
        Math.sin(r * 0.14 + s) * 3.2 + Math.cos(r * 0.07 + s * 1.9) * 1.8
      );
    }

    generate(seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, depth = 1) {
      this.seed = seed || 1304;
      this.depth = depth;
      this.cells.clear();
      this.pillars.clear();
      this.stones.clear();
      this.trees.clear();
      this.explored.clear();
      this.npcs = [];
      this.enemies = [];
      this.selectedUnit = 'pawn';
      if (depth === 1) this.visionRadius = 8;

      let rngState = this.seed >>> 0;
      const rand = () => {
        let t = (rngState += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;

      // Canyon layout along r = -3..50
      const rMin = -3;
      const rMax = 50;
      const halfSpan = 11;

      // Key landmarks along the winding canyon trail:
      // - Spawn clearing: r = 0..6 (elev = 2), visible river running alongside on the front-right!
      // - River Gorge & Stone Bridge 1: r = 7..11 (river at elev 0, raised stone bridge at elev 2)
      // - Mid-Upper Clearing: r = 12..19 (elev = 2)
      // - 2-wide Walkable Slope descending from elev 2 -> elev 1 at r = 20
      // - Lower Canyon Clearing: r = 21..31 (elev = 1), with a visible river bend along the front-right
      // - River Gorge & Stone Bridge 2: r = 32..36 (river at elev 0, raised stone bridge at elev 1)
      // - Final Sanctuary Clearing & Descent Portal: r = 37..47 (elev = 1)
      const bridge1R0 = 7;
      const bridge1R1 = 11;
      const slopeR = 20;
      const bridge2R0 = 32;
      const bridge2R1 = 36;

      // Precompute trail center per row, keeping bridge & slope approaches straight for clean geometry
      const trailC = new Map();
      for (let r = rMin; r <= rMax; r++) {
        trailC.set(r, this._trailCenterC(r));
      }
      const b1C = trailC.get(bridge1R0);
      for (let r = bridge1R0 - 1; r <= bridge1R1 + 1; r++) trailC.set(r, b1C);
      const slC = trailC.get(slopeR);
      for (let r = slopeR - 1; r <= slopeR + 1; r++) trailC.set(r, slC);
      const b2C = trailC.get(bridge2R0);
      for (let r = bridge2R0 - 1; r <= bridge2R1 + 1; r++) trailC.set(r, b2C);

      const getTrailC = r => trailC.has(r) ? trailC.get(r) : this._trailCenterC(r);
      const getBaseElev = r => (r < slopeR ? 2 : 1);

      // 1. Carve the canyon: towering back rock cliffs, winding dirt footpath, grassy verges,
      //    visible side river channels, and lower front canyon rim
      for (let r = rMin; r <= rMax; r++) {
        const tc = getTrailC(r);
        const baseE = getBaseElev(r);

        // Open up wider grassy clearings at key encounter & NPC zones
        const isClearing =
          (r >= 0 && r <= 5) ||
          (r >= 13 && r <= 18) ||
          (r >= 23 && r <= 29) ||
          (r >= 38 && r <= 46);
        const leftVerge = isClearing ? 3 : 2;
        const rightVerge = isClearing ? 3 : 2;

        // Visible river runs along the front-right edge near spawn & approaching both bridges!
        const hasSideRiverRight =
          (r >= -1 && r <= 13) ||
          (r >= 27 && r <= 39);

        for (let c = tc - halfSpan; c <= tc + halfSpan; c++) {
          const dc = c - tc;
          const n =
            smoothNoise(r * 0.22, c * 0.22, this.seed + 31) * 0.65 +
            smoothNoise(r * 0.45, c * 0.45, this.seed + 97) * 0.35;

          // End caps of canyon (back wall behind spawn & far wall past stairs)
          if (r < 0 || r > 47) {
            const cliffE = Math.min(4, baseE + 1 + (n > 0.42 ? 1 : 0));
            this._setCell(r, c, 'dungeonFloor', cliffE, null, false);
            continue;
          }

          // Back-left side (c < tc - leftVerge): Towering sheer rocky canyon cliff walls (elev 3..4)
          if (dc < -leftVerge) {
            const wallDist = -dc - leftVerge;
            let cliffE = baseE + 1;
            if (wallDist >= 2 || n > 0.45) cliffE = Math.min(4, baseE + 2);
            if (wallDist >= 4 && n > 0.35) cliffE = 4;
            // Craggy stone cliff face, with occasional mossy cliff-top cap on outer ridge
            const cliffType = wallDist >= 3 && n > 0.68 ? 'limboGrass' : 'dungeonFloor';
            this._setCell(r, c, cliffType, cliffE, null, false);
            continue;
          }

          // Front-right side (c > tc + rightVerge): Visible River Acheron OR stepped canyon rim
          if (dc > rightVerge) {
            const outDist = dc - rightVerge;
            if (hasSideRiverRight) {
              if (outDist <= 5) {
                // Wide, clearly visible flowing River Acheron at elev 0
                this._setCell(r, c, 'limboWater', 0, null, false);
              } else {
                // Far riverbank rocky cliff across the water
                const farE = outDist >= 7 ? 3 : 2;
                this._setCell(r, c, n > 0.62 ? 'limboGrass' : 'dungeonFloor', farE, null, false);
              }
            } else {
              // Stepped front rocky canyon rim (kept slightly lower right next to trail so view stays open)
              const rimE = outDist <= 1 ? baseE + 1 : Math.min(3, baseE + 1 + (n > 0.5 ? 1 : 0));
              this._setCell(r, c, outDist === 1 && n > 0.65 ? 'limboGrass' : 'dungeonFloor', rimE, null, false);
            }
            continue;
          }

          // Walkable canyon floor: distinct winding dirt footpath (limboBank) down the center,
          // bordered by pale misty grass verges (limboGrass)
          const isDirtPath = dc === 0 || dc === 1 || (dc === -1 && n > 0.72);
          this._setCell(r, c, isDirtPath ? 'limboBank' : 'limboGrass', baseE, null, false);
        }
      }

      // 2. Carve the two dramatic cross-canyon River Acheron gorges & build raised Stone Bridges
      const carveRiverBridge = (r0, r1, centerC, bridgeElev) => {
        for (let r = r0; r <= r1; r++) {
          for (let c = centerC - halfSpan; c <= centerC + halfSpan; c++) {
            // River cuts clean across the canyon (with waterfall cliff edges far back)
            if (c < centerC - 7) {
              this._setCell(r, c, 'dungeonFloor', 4, null, false);
            } else if (c === centerC || c === centerC + 1) {
              // 2-wide raised stone bridge spanning directly over the flowing river!
              this._setCell(r, c, 'dungeonFloor', bridgeElev, null, true);
            } else {
              // Wide, unmistakable flowing river chasm at elev 0
              this._setCell(r, c, 'limboWater', 0, null, false);
            }
          }
        }
        // Stone bridge approach aprons (dirt & stone threshold) + 4 iconic corner pillars!
        for (const approachR of [r0 - 1, r1 + 1]) {
          this._setCell(approachR, centerC, 'limboBank', bridgeElev, null, false);
          this._setCell(approachR, centerC + 1, 'limboBank', bridgeElev, null, false);
          // Corner stone pillars flanking both ends of the bridge
          for (const pc of [centerC - 1, centerC + 2]) {
            const pCell = this.getCell(approachR, pc);
            if (!pCell || pCell.type === 'limboWater') {
              this._setCell(approachR, pc, 'dungeonFloor', bridgeElev, null, false);
            }
            this.pillars.add(`${approachR},${pc}`);
          }
        }
      };

      carveRiverBridge(bridge1R0, bridge1R1, b1C, 2);
      carveRiverBridge(bridge2R0, bridge2R1, b2C, 1);

      // 3. Build the strictly 2-wide walkable slope (REFSLOPE.png) at r = slopeR descending elev 2 -> elev 1
      //    Keep flanking tiles as rocky ledges so the 2-wide dirt ramp is clearly framed and cleanly walkable
      for (let c = slC - 3; c <= slC + 3; c++) {
        if (c === slC || c === slC + 1) {
          this._setCell(slopeR, c, 'limboBank', 1, 'S', false);
          // Guarantee flat dirt landing at top (slopeR - 1, elev 2) and bottom (slopeR + 1, elev 1)
          this._setCell(slopeR - 1, c, 'limboBank', 2, null, false);
          this._setCell(slopeR + 1, c, 'limboBank', 1, null, false);
        } else {
          // Flanking cliff boulders beside the ramp
          const flankE = c < slC ? 3 : 2;
          this._setCell(slopeR, c, 'dungeonFloor', flankE, null, false);
        }
      }

      // 4. Spawn Pawn & Virgil in the upper grassy/dirt clearing overlooking the river & Bridge 1
      const startR = 2;
      const startC = getTrailC(startR);
      this._setCell(startR, startC, 'limboBank', 2, null, false);
      this._setCell(startR - 1, startC, 'limboBank', 2, null, false);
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

      // Descent Portal in the final sanctuary clearing past Bridge 2
      const stairsR = 45;
      const stairsC = getTrailC(stairsR);
      this._setCell(stairsR, stairsC, 'dungeonFloor', 1, null, false);
      this.stairs = { r: stairsR, c: stairsC };

      const occupied = new Set([
        `${startR},${startC}`,
        `${startR - 1},${startC}`,
        `${stairsR},${stairsC}`,
      ]);
      for (const pk of this.pillars) occupied.add(pk);

      // Helper to pick a clean walkable clearing tile (never on bridges, slopes, water, or cliffs)
      const pickClearingTile = (minR, maxR, preferEdge = false) => {
        for (let tries = 0; tries < 100; tries++) {
          const r = randInt(minR, maxR);
          const tc = getTrailC(r);
          const baseE = getBaseElev(r);
          const dc = preferEdge
            ? (rand() < 0.5 ? -2 : 2)
            : randInt(-2, 2);
          const c = tc + dc;
          const k = `${r},${c}`;
          const cell = this.getCell(r, c);
          if (
            !cell ||
            cell.slope ||
            cell.isBridge ||
            cell.type === 'limboWater' ||
            cell.elev !== baseE ||
            occupied.has(k)
          ) {
            continue;
          }
          occupied.add(k);
          return { r, c };
        }
        return null;
      };

      // 5. Spread classical NPCs out in scenic clearings along the canyon trail
      const charonPos = pickClearingTile(4, 5, true) || { r: 5, c: getTrailC(5) + 2 };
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
            text: 'Woe to you, wicked souls! Cross the stone bridge over Acheron, living pawn, if you dare.',
          },
          {
            speaker: 'CHARON',
            text: 'Only lost pawns and phantom knights patrol these canyon ledges. Seek the poets ahead.',
          },
        ],
      });

      const homerPos = pickClearingTile(14, 17, true);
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
              text: 'I am Homer. My verse strengthens Virgil at thy side along the misty cliffs of Limbo.',
            },
          ],
        });
      }

      const socratesPos = pickClearingTile(25, 29, true);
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
              text: 'Here there is no lamentation, only sighs that make the eternal canyon air tremble.',
            },
            {
              speaker: 'SOCRATES',
              text: 'Take the clarity of reason, pilgrim - thy sight shall reach further across the gorge.',
            },
          ],
        });
      }

      const platoPos = pickClearingTile(39, 42, true);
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
              text: 'Beyond the second stone bridge lies the threshold to the deeper circles.',
            },
            {
              speaker: 'PLATO',
              text: 'I have revealed the glowing descent ahead. Beware the black pawns and knights guarding the path.',
            },
          ],
        });
      }

      // 6. Spawn ONLY Black Pawns ('p') and Black Knights ('n') in the canyon clearings!
      const enemyBands = [
        [13, 16, 'p'],
        [16, 18, 'n'],
        [23, 26, 'p'],
        [27, 30, 'n'],
        [38, 41, 'p'],
        [41, 43, 'n'],
      ];
      for (let i = 0; i < enemyBands.length; i++) {
        const [bMin, bMax, type] = enemyBands[i];
        const pos = pickClearingTile(bMin, bMax, false);
        if (!pos) continue;
        this.enemies.push({
          id: `enemy_${i}`,
          type, // strictly 'p' (pawn) or 'n' (knight)
          r: pos.r,
          c: pos.c,
          alive: true,
          alerted: false,
          anim: null,
        });
      }

      // 7. Scatter atmospheric stones, dark pines, and ancient pillars along the grassy edges & cliff tops
      //    (strictly off the dirt trail so navigation is never blocked)
      for (let r = 1; r <= 46; r++) {
        if (
          (r >= bridge1R0 - 1 && r <= bridge1R1 + 1) ||
          (r >= slopeR - 1 && r <= slopeR + 1) ||
          (r >= bridge2R0 - 1 && r <= bridge2R1 + 1)
        ) {
          continue;
        }
        const tc = getTrailC(r);
        for (const dc of [-3, -2, 2, 3]) {
          const c = tc + dc;
          const k = `${r},${c}`;
          if (occupied.has(k)) continue;
          const cell = this.getCell(r, c);
          if (!cell || cell.type !== 'limboGrass' || cell.slope || cell.isBridge) continue;
          const h = hash2D(r, c, this.seed + 709);
          if (h < 0.08 && Math.abs(dc) >= 2) {
            this.stones.add(k);
            occupied.add(k);
          } else if (h >= 0.08 && h < 0.14 && dc <= -2) {
            // Trees strictly on the back-left grassy cliff edge so they frame the canyon without blocking view
            this.trees.add(k);
            occupied.add(k);
          } else if (h >= 0.94 && dc === -2) {
            // Occasional weathered statue/pillar along the back canyon wall
            this.pillars.add(k);
            occupied.add(k);
          }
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

    hasStone(r, c) {
      return this.stones.has(`${r},${c}`);
    }

    hasTree(r, c) {
      return this.trees.has(`${r},${c}`);
    }

    hasObstacle(r, c) {
      return this.hasPillar(r, c) || this.hasStone(r, c) || this.hasTree(r, c);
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

      if (toCell.slope === 'S') {
        if (dr === 1 && dc === 0 && !fromCell.slope && fromCell.elev === toCell.elev + 1) return true;
        if (dr === -1 && dc === 0 && !fromCell.slope && fromCell.elev === toCell.elev) return true;
        if (dr === 0 && fromCell.slope === 'S' && fromCell.elev === toCell.elev) return true;
        return false;
      }
      if (toCell.slope === 'E') {
        if (dc === 1 && dr === 0 && !fromCell.slope && fromCell.elev === toCell.elev + 1) return true;
        if (dc === -1 && dr === 0 && !fromCell.slope && fromCell.elev === toCell.elev) return true;
        if (dc === 0 && fromCell.slope === 'E' && fromCell.elev === toCell.elev) return true;
        return false;
      }

      if (fromCell.slope === 'S') {
        if (dr === 1 && dc === 0 && toCell.elev === fromCell.elev) return true;
        if (dr === -1 && dc === 0 && toCell.elev === fromCell.elev + 1) return true;
        return false;
      }
      if (fromCell.slope === 'E') {
        if (dc === 1 && dr === 0 && toCell.elev === fromCell.elev) return true;
        if (dc === -1 && dr === 0 && toCell.elev === fromCell.elev + 1) return true;
        return false;
      }

      return toCell.elev === fromCell.elev;
    }

    isWalkableFrom(fr, fc, tr, tc) {
      if (!this.canTraverseElevation(fr, fc, tr, tc)) return false;
      if (this.hasObstacle(tr, tc)) return false;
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
        if (dist <= this.visionRadius - 1) e.alerted = true;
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
        while (this.isFloor(nr, nc) && !this.hasObstacle(nr, nc) && !this.getNpcAt(nr, nc)) {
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

    // Legal chess moves for Limbo's Black Pawns ('p') and Black Knights ('n')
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
          if (this.hasObstacle(nr, nc) || this.getNpcAt(nr, nc) || this.getEnemyAt(nr, nc)) continue;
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
        if (this.hasObstacle(nr, nc) || this.getNpcAt(nr, nc) || this.getEnemyAt(nr, nc)) continue;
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
