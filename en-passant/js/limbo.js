// Randomly Generated Roguelike Limbo (First Circle of Hell — Canto IV)
// Powered by the domasx2/dungeon-generator room/corridor engine, with:
// - Limbo biomes per room (Ashy Bank + River Acheron, Pale Misty Meadow, Noble Castle)
// - Spread-out classical NPCs (Charon, Homer, Socrates, Plato) granting roguelike blessings
// - Multiple roaming chess enemies (Black Rooks, Black Bishops, Black Knights)
// - Controllable Pawn + Virgil the Bishop turn-based chess combat
// - 5-tile active vision + explored roguelike fog-of-war memory + descending floors
(function (Skak) {
  const { Dungeon } = Skak;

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
      this.dungeon = null;
      this.tileTypes = new Map(); // "r,c" -> 'limboGrass'|'limboBank'|'limboWater'|'dungeonFloor'
      this.pillars = new Set();
      this.stones = new Set();
      this.explored = new Set();
      this.visionRadius = 5;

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

    generate(seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, depth = 1) {
      this.seed = seed || 1304;
      this.depth = depth;
      this.tileTypes.clear();
      this.pillars.clear();
      this.stones.clear();
      this.explored.clear();
      this.npcs = [];
      this.enemies = [];
      this.selectedUnit = 'pawn';
      if (depth === 1) this.visionRadius = 5;

      const d = new Dungeon({
        size: [76, 76],
        rooms: {
          initial: { min_size: [4, 4], max_size: [5, 5], max_exits: 2 },
          any: { min_size: [3, 3], max_size: [6, 6], max_exits: 4 },
        },
        max_corridor_length: 6,
        min_corridor_length: 2,
        corridor_density: 0.55,
        interconnects: 2,
        max_interconnect_length: 9,
        room_count: 15,
        seed: this.seed,
      });
      d.generate();
      this.dungeon = d;

      const [sx, sy] = d.start_pos;
      this.pawn = { r: sy, c: sx };
      this.anim = null;
      this.camR = sy;
      this.camC = sx;

      // Assign Limbo biomes to each generated room & corridor
      const bigRooms = [];
      for (let i = 0; i < d.children.length; i++) {
        const piece = d.children[i];
        const isInitial = piece === d.initial_room;
        const isRoom = piece.size[0] >= 5 && piece.size[1] >= 5;

        let biome = 'dungeonFloor';
        if (isInitial) {
          biome = 'limboBank';
        } else if (isRoom) {
          const rRoll = hash2D(piece.position[0], piece.position[1], this.seed + 31);
          if (rRoll < 0.45) biome = 'limboGrass';
          else if (rRoll < 0.72) biome = 'dungeonFloor';
          else biome = 'limboBank';
          bigRooms.push(piece);
        } else {
          biome = hash2D(piece.position[0], piece.position[1], this.seed + 59) < 0.5
            ? 'dungeonFloor'
            : 'limboBank';
        }

        for (let ly = 0; ly < piece.size[1]; ly++) {
          for (let lx = 0; lx < piece.size[0]; lx++) {
            if (piece.walls.get([lx, ly]) === false) {
              const gx = piece.position[0] + lx;
              const gy = piece.position[1] + ly;
              this.tileTypes.set(`${gy},${gx}`, biome);
            }
          }
        }
      }

      // Add a small border of Murky River Acheron water tiles adjacent to Ashy Bank edges
      for (const [key, t] of Array.from(this.tileTypes.entries())) {
        if (t !== 'limboBank') continue;
        const [r, c] = key.split(',').map(Number);
        for (const [dr, dc] of [[1, 0], [0, 1]]) {
          const nr = r + dr;
          const nc = c + dc;
          if (!this.isFloor(nr, nc) && hash2D(nr, nc, this.seed + 83) < 0.55) {
            this.tileTypes.set(`${nr},${nc}`, 'limboWater');
          }
        }
      }

      // Place Virgil beside the player
      const adj = [[sy, sx - 1], [sy - 1, sx], [sy, sx + 1], [sy + 1, sx]];
      let vr = sy, vc = sx;
      for (const [r, c] of adj) {
        if (this.isFloor(r, c)) {
          vr = r;
          vc = c;
          break;
        }
      }
      this.virgil = {
        r: vr,
        c: vc,
        alive: true,
        following: true,
        anim: null,
        spawnTime: performance.now(),
      };

      // Sort non-initial rooms by distance from start_pos
      bigRooms.sort((a, b) => {
        const [ax, ay] = a.global_pos(a.get_center_pos());
        const [bx, by] = b.global_pos(b.get_center_pos());
        return Math.hypot(ay - sy, ax - sx) - Math.hypot(by - sy, bx - sx);
      });

      // Place Descent Stairs in the farthest room
      const farthest = bigRooms[bigRooms.length - 1];
      if (farthest) {
        const [fx, fy] = farthest.global_pos(farthest.get_center_pos());
        this.stairs = { r: fy, c: fx };
        this.tileTypes.set(`${fy},${fx}`, 'dungeonFloor');
      } else {
        this.stairs = null;
      }

      // Helper to pick a free tile inside a room
      const occupied = new Set([`${sy},${sx}`, `${vr},${vc}`]);
      if (this.stairs) occupied.add(`${this.stairs.r},${this.stairs.c}`);

      const pickFreeTileInRoom = room => {
        const [cx, cy] = room.global_pos(room.get_center_pos());
        const candidates = [
          [cy, cx],
          [cy - 1, cx], [cy + 1, cx], [cy, cx - 1], [cy, cx + 1],
          [cy - 1, cx - 1], [cy + 1, cx + 1],
        ];
        for (const [r, c] of candidates) {
          const k = `${r},${c}`;
          if (this.isFloor(r, c) && !occupied.has(k)) {
            occupied.add(k);
            return { r, c };
          }
        }
        return null;
      };

      // Spread NPCs out across different rooms!
      // 1. Charon near the starting Ashy Shore room
      if (d.initial_room) {
        const pos = pickFreeTileInRoom(d.initial_room);
        if (pos) {
          this.npcs.push({
            id: 'charon',
            name: 'CHARON',
            piece: { type: 'b', color: 'b' },
            tint: 'rgba(130, 145, 165, 0.28)',
            r: pos.r,
            c: pos.c,
            spoke: false,
            blessing: null,
            lines: [
              {
                speaker: 'CHARON',
                text: 'Woe to you, wicked souls! Yet thou, living pawn, hast crossed the Acheron into the shifting halls of Limbo.',
              },
              {
                speaker: 'CHARON',
                text: 'Seek the scattered poets in the dark chambers, beware the black guardians, and find the stairs descending deeper.',
              },
            ],
          });
        }
      }

      // 2. Homer, Socrates, and Plato spread across distinct rooms
      const npcTemplates = [
        {
          id: 'homer',
          name: 'HOMER',
          piece: { type: 'k', color: 'w' },
          tint: 'rgba(220, 232, 255, 0.36)',
          blessing: 'restoreVirgil',
          lines: [
            {
              speaker: 'HOMER',
              text: 'Honor the highest poet! His shade returns, that had departed!',
            },
            {
              speaker: 'HOMER',
              text: 'I am Homer. Take heart, lone pawn - my verse strengthens Virgil at thy side against the black towers of this circle.',
            },
          ],
        },
        {
          id: 'socrates',
          name: 'SOCRATES',
          piece: { type: 'n', color: 'w' },
          tint: 'rgba(205, 225, 255, 0.36)',
          blessing: 'vision',
          lines: [
            {
              speaker: 'SOCRATES',
              text: 'Here there is no lamentation, only sighs that make the eternal air tremble. Without hope we live in longing.',
            },
            {
              speaker: 'SOCRATES',
              text: 'Take the clarity of reason, pilgrim - thy sight shall reach further into the gloom of Limbo.',
            },
          ],
        },
        {
          id: 'plato',
          name: 'PLATO',
          piece: { type: 'r', color: 'w' },
          tint: 'rgba(205, 225, 255, 0.36)',
          blessing: 'revealStairs',
          lines: [
            {
              speaker: 'PLATO',
              text: 'These shifting chambers echo the Noble Castle of the First Circle. Look beyond the shadows on the wall.',
            },
            {
              speaker: 'PLATO',
              text: 'I have revealed the way to the glowing descent in the farthest hall. Go forth when thou art ready.',
            },
          ],
        },
      ];

      // Pick well-spaced rooms for NPCs and enemies
      const usableRooms = bigRooms.slice(0, Math.max(0, bigRooms.length - 1));
      const npcRoomIndices = new Set();
      for (let i = 0; i < npcTemplates.length && usableRooms.length > 0; i++) {
        const idx = Math.min(
          usableRooms.length - 1,
          Math.floor(((i + 0.5) * usableRooms.length) / npcTemplates.length)
        );
        npcRoomIndices.add(idx);
        const pos = pickFreeTileInRoom(usableRooms[idx]);
        if (pos) {
          this.npcs.push({
            ...npcTemplates[i],
            r: pos.r,
            c: pos.c,
            spoke: false,
          });
        }
      }

      // Spawn roguelike Black Chess Guardians (Rooks, Bishops, Knights) in remaining rooms + boss room
      const enemyTypes = ['r', 'b', 'n', 'r', 'b'];
      let enemyCount = 0;
      const maxEnemies = Math.min(5, 3 + Math.floor(this.depth / 2));

      for (let i = 0; i < bigRooms.length && enemyCount < maxEnemies; i++) {
        if (npcRoomIndices.has(i) && bigRooms.length > 4) continue;
        const pos = pickFreeTileInRoom(bigRooms[i]);
        if (!pos) continue;
        const distFromStart = Math.hypot(pos.r - sy, pos.c - sx);
        if (distFromStart < 5) continue;

        const type = enemyTypes[(enemyCount + this.depth - 1) % enemyTypes.length];
        this.enemies.push({
          id: `enemy_${enemyCount}`,
          type,
          r: pos.r,
          c: pos.c,
          alive: true,
          alerted: false,
          anim: null,
        });
        enemyCount++;
      }

      // Decorate room corners with occasional pillars and stones (never blocking paths)
      for (const room of bigRooms) {
        const x1 = room.position[0] + 1;
        const y1 = room.position[1] + 1;
        const x2 = room.position[0] + room.size[0] - 2;
        const y2 = room.position[1] + room.size[1] - 2;
        if (room.size[0] >= 6 && room.size[1] >= 6) {
          const corners = [[y1, x1], [y1, x2]];
          for (const [pr, pc] of corners) {
            const k = `${pr},${pc}`;
            if (this.isFloor(pr, pc) && !occupied.has(k) && hash2D(pr, pc, this.seed + 401) < 0.45) {
              this.pillars.add(k);
              occupied.add(k);
            }
          }
        }
      }

      this.markExplored();
    }

    isFloor(r, c) {
      if (!this.dungeon) return false;
      return this.dungeon.walls.get([c, r]) === false;
    }

    getTile(r, c) {
      const k = `${r},${c}`;
      if (this.tileTypes.has(k)) return this.tileTypes.get(k);
      return this.isFloor(r, c) ? 'dungeonFloor' : null;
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

    isWalkable(r, c) {
      if (!this.isFloor(r, c)) return false;
      if (this.hasPillar(r, c)) return false;
      if (this.getNpcAt(r, c)) return false;
      if (this.getEnemyAt(r, c)) return false;
      return true;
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

    // Active combat whenever any living enemy is alerted / within vision radius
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

    // Legal Pawn moves in combat: 1 tile orthogonally (empty), plus 1-tile diagonal captures onto enemies
    getPawnCombatMoves() {
      const moves = [];
      const pr = this.pawn.r;
      const pc = this.pawn.c;

      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = pr + dr;
        const nc = pc + dc;
        if (!this.isWalkable(nr, nc)) continue;
        if (this.virgil && this.virgil.alive && nr === this.virgil.r && nc === this.virgil.c) continue;
        moves.push({ r: nr, c: nc, isCapture: false });
      }

      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const nr = pr + dr;
        const nc = pc + dc;
        const enemy = this.getEnemyAt(nr, nc);
        if (enemy) {
          moves.push({ r: nr, c: nc, isCapture: true, target: enemy });
        }
      }
      return moves;
    }

    // Legal Virgil moves in combat: standard chess Bishop (slides diagonally)
    getVirgilCombatMoves() {
      if (!this.virgil || !this.virgil.alive) return [];
      const moves = [];
      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        let nr = this.virgil.r + dr;
        let nc = this.virgil.c + dc;
        while (this.isFloor(nr, nc) && !this.hasPillar(nr, nc) && !this.getNpcAt(nr, nc)) {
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

    // Chess legal moves for a black enemy ('r' rook, 'b' bishop, 'n' knight)
    getEnemyMoves(enemy) {
      if (!enemy || !enemy.alive) return [];
      const moves = [];

      if (enemy.type === 'n') {
        const jumps = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1],
        ];
        for (const [dr, dc] of jumps) {
          const nr = enemy.r + dr;
          const nc = enemy.c + dc;
          if (!this.isFloor(nr, nc) || this.hasPillar(nr, nc) || this.getNpcAt(nr, nc)) continue;
          if (this.getEnemyAt(nr, nc)) continue;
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
        let nr = enemy.r + dr;
        let nc = enemy.c + dc;
        while (this.isFloor(nr, nc) && !this.hasPillar(nr, nc) && !this.getNpcAt(nr, nc)) {
          if (this.getEnemyAt(nr, nc)) break;
          const capturesPawn = nr === this.pawn.r && nc === this.pawn.c;
          const capturesVirgil =
            this.virgil && this.virgil.alive && nr === this.virgil.r && nc === this.virgil.c;
          moves.push({ r: nr, c: nc, capturesPawn, capturesVirgil });
          if (capturesPawn || capturesVirgil) break;
          nr += dr;
          nc += dc;
        }
      }
      return moves;
    }

    // Free exploration step (when no enemy is in combat)
    tryStep(dr, dc) {
      if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
      if (this.anim) return false;

      const nr = this.pawn.r + dr;
      const nc = this.pawn.c + dc;
      if (!this.isWalkable(nr, nc)) return false;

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

    // Combat move for selected unit ('pawn' or 'virgil')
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
          // Restore Virgil if he scattered during the fight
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

    // All active alerted enemies take their chess turn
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
