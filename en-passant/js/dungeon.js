// Faithful browser port of https://github.com/domasx2/dungeon-generator
// Generates connected rooms, corridors, and circular interconnects for the underworld dungeon.
(function (Skak) {
  const TOP = 0;
  const RIGHT = 90;
  const BOTTOM = 180;
  const LEFT = 270;
  const FACING = [TOP, RIGHT, BOTTOM, LEFT];

  const FACING_TO_MOD = {
    [TOP]: [0, -1],
    [RIGHT]: [1, 0],
    [BOTTOM]: [0, 1],
    [LEFT]: [-1, 0],
  };

  const FACING_INVERSE = {
    [TOP]: BOTTOM,
    [RIGHT]: LEFT,
    [BOTTOM]: TOP,
    [LEFT]: RIGHT,
  };

  function add(p1, p2) {
    return [p1[0] + p2[0], p1[1] + p2[1]];
  }

  function shift(pos, facing) {
    return add(pos, FACING_TO_MOD[facing]);
  }

  function shift_left(pos, facing) {
    return shift(pos, (facing - 90 + 360) % 360);
  }

  function shift_right(pos, facing) {
    return shift(pos, (facing + 90) % 360);
  }

  function iter_2d(size, cb) {
    for (let y = 0; y < size[1]; y++) {
      for (let x = 0; x < size[0]; x++) {
        cb([x, y]);
      }
    }
  }

  function iter_range(from, to, cb) {
    const fx = Math.min(from[0], to[0]);
    const tx = Math.max(from[0], to[0]);
    const fy = Math.min(from[1], to[1]);
    const ty = Math.max(from[1], to[1]);
    for (let x = fx; x <= tx; x++) {
      for (let y = fy; y <= ty; y++) {
        cb([x, y]);
      }
    }
  }

  class SeededRandom {
    constructor(seed) {
      this.s = (seed || Date.now()) >>> 0;
      if (this.s === 0) this.s = 1321;
    }

    next() {
      // Mulberry32 PRNG
      let t = (this.s += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    int(min, max) {
      return Math.floor(this.next() * (max - min + 1)) + min;
    }

    vec(min, max) {
      return [this.int(min[0], max[0]), this.int(min[1], max[1])];
    }

    choose(items, remove = false) {
      if (!items || items.length === 0) return null;
      const idx = Math.floor(this.next() * items.length);
      const val = items[idx];
      if (remove) items.splice(idx, 1);
      return val;
    }
  }

  class Rectangle {
    constructor(x = 0, y = 0, width = 0, height = 0) {
      this.x = x;
      this.y = y;
      this.width = width;
      this.height = height;
    }

    contains(x, y, w = 0, h = 0) {
      return (
        x >= this.x &&
        x + w <= this.x + this.width &&
        y >= this.y &&
        y + h <= this.y + this.height
      );
    }

    intersection(rect) {
      let x1 = Math.max(this.x, rect.x);
      let y1 = Math.max(this.y, rect.y);
      let x2 = Math.min(this.x + this.width, rect.x + rect.width);
      let y2 = Math.min(this.y + this.height, rect.y + rect.height);
      return x2 <= x1 || y2 <= y1 ? null : new Rectangle(x1, y1, x2 - x1, y2 - y1);
    }
  }

  class Array2d {
    constructor(size = [0, 0], defaultVal = null) {
      this.size = [size[0], size[1]];
      this.rows = [];
      for (let y = 0; y < size[1]; y++) {
        const row = [];
        for (let x = 0; x < size[0]; x++) row.push(defaultVal);
        this.rows.push(row);
      }
    }

    get([x, y]) {
      if (y < 0 || y >= this.rows.length) return undefined;
      if (x < 0 || x >= this.rows[y].length) return undefined;
      return this.rows[y][x];
    }

    set([x, y], val) {
      if (y >= 0 && y < this.rows.length && x >= 0 && x < this.rows[y].length) {
        this.rows[y][x] = val;
      }
    }

    set_square([sx, sy], [sw, sh], val) {
      for (let y = sy; y < sy + sh; y++) {
        for (let x = sx; x < sx + sw; x++) {
          this.set([x, y], val);
        }
      }
    }

    get_square([sx, sy], [sw, sh]) {
      const out = new Array2d([sw, sh], true);
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          const v = this.get([sx + x, sy + y]);
          out.set([x, y], v === undefined ? true : v);
        }
      }
      return out;
    }
  }

  let nextPieceId = 0;

  class Piece {
    constructor(options) {
      options = Object.assign(
        {
          size: [1, 1],
          position: [0, 0],
          parent: null,
          max_exits: 10,
          tag: '',
        },
        options
      );
      Object.assign(this, options);
      this.options = options;
      this.id = nextPieceId++;
      this.walls = new Array2d(this.size, true);
      this.perimeter = [];
      this.exits = [];
      this.children = [];
    }

    get rect() {
      return new Rectangle(this.position[0], this.position[1], this.size[0], this.size[1]);
    }

    get_perimeter_by_facing(facing) {
      return this.perimeter.filter(([, f]) => f === facing);
    }

    parent_pos([x, y]) {
      return [this.position[0] + x, this.position[1] + y];
    }

    global_pos(pos) {
      let p = this.parent_pos(pos);
      if (this.parent) p = this.parent.global_pos(p);
      return p;
    }

    local_pos([x, y]) {
      return [x - this.position[0], y - this.position[1]];
    }

    get_center_pos() {
      return [Math.floor(this.size[0] / 2), Math.floor(this.size[1] / 2)];
    }

    add_perimeter(pFrom, pTo, facing) {
      iter_range(pFrom, pTo, pos => {
        this.perimeter.push([pos, facing]);
      });
    }

    remove_perimeter(rect) {
      this.perimeter = this.perimeter.filter(([[x, y]]) => !rect.contains(x, y, 1, 1));
    }

    add_piece(piece, position = null) {
      if (this.children.some(c => c.id === piece.id)) return;
      piece.parent = this;
      if (position) piece.position = position;
      this.children.push(piece);
      this.paste_in(piece);
    }

    paste_in(piece) {
      iter_2d(piece.size, pos => {
        if (!piece.walls.get(pos)) {
          this.walls.set(piece.parent_pos(pos), false);
        }
      });
    }

    add_exit(exit, room) {
      this.walls.set(exit[0], false);
      if (this.parent) this.parent.paste_in(this);
      this.exits.push([exit[0], exit[1], room]);
    }
  }

  class Room extends Piece {
    constructor(options) {
      const roomSize = options.size;
      const fullOpts = Object.assign(
        { symmetric: false },
        options,
        { room_size: roomSize, size: [roomSize[0] + 2, roomSize[1] + 2] }
      );
      super(fullOpts);

      this.walls.set_square([1, 1], this.room_size, false);

      if (!this.symmetric) {
        this.add_perimeter([1, 0], [this.size[0] - 2, 0], BOTTOM);
        this.add_perimeter([0, 1], [0, this.size[1] - 2], RIGHT);
        this.add_perimeter([1, this.size[1] - 1], [this.size[0] - 2, this.size[1] - 1], TOP);
        this.add_perimeter([this.size[0] - 1, 1], [this.size[0] - 1, this.size[1] - 2], LEFT);
      } else {
        const [w, h] = this.get_center_pos();
        this.perimeter = [
          [[w, 0], BOTTOM],
          [[this.size[0] - 1, h], LEFT],
          [[w, this.size[1] - 1], TOP],
          [[0, h], RIGHT],
        ];
      }
    }
  }

  class Corridor extends Room {
    constructor(options) {
      const opts = Object.assign({ length: 2, facing: TOP, max_exits: 4 }, options);
      opts.size =
        opts.facing === TOP || opts.facing === BOTTOM
          ? [1, opts.length]
          : [opts.length, 1];
      super(opts);

      const w = this.size[0] - 1;
      const h = this.size[1] - 1;

      if (this.facing === BOTTOM) {
        this.perimeter = [[[1, h], TOP], [[0, 1], RIGHT], [[2, 1], LEFT], [[1, 0], BOTTOM]];
      } else if (this.facing === LEFT) {
        this.perimeter = [[[0, 1], RIGHT], [[w - 1, 0], BOTTOM], [[w - 1, 2], TOP], [[w, 1], LEFT]];
      } else if (this.facing === TOP) {
        this.perimeter = [[[1, 0], BOTTOM], [[2, h - 1], LEFT], [[0, h - 1], RIGHT], [[1, h], TOP]];
      } else if (this.facing === RIGHT) {
        this.perimeter = [[[w, 1], LEFT], [[1, 2], TOP], [[1, 0], BOTTOM], [[0, 1], RIGHT]];
      }
    }
  }

  class Generator extends Piece {
    constructor(options) {
      super(options);
      this.random = new SeededRandom(this.seed);
      this.start_pos = [0, 0];
      this.minx = this.size[0];
      this.maxx = 0;
      this.miny = this.size[1];
      this.maxy = 0;
    }

    add_piece(piece, position) {
      super.add_piece(piece, position);
      this.minx = Math.min(this.minx, piece.position[0]);
      this.maxx = Math.max(this.maxx, piece.position[0] + piece.size[0]);
      this.miny = Math.min(this.miny, piece.position[1]);
      this.maxy = Math.max(this.maxy, piece.position[1] + piece.size[1]);
    }

    trim() {
      this.size = [this.maxx - this.minx, this.maxy - this.miny];
      this.children.forEach(child => {
        child.position = [child.position[0] - this.minx, child.position[1] - this.miny];
      });
      this.start_pos = [this.start_pos[0] - this.minx, this.start_pos[1] - this.miny];
      this.walls = this.walls.get_square([this.minx, this.miny], this.size);
      this.minx = 0;
      this.maxx = this.size[0];
      this.miny = 0;
      this.maxy = this.size[1];
    }

    fits(piece, position) {
      for (let x = 0; x < piece.size[0]; x++) {
        for (let y = 0; y < piece.size[1]; y++) {
          const p = this.walls.get([position[0] + x, position[1] + y]);
          if (p === false || p === null || p === undefined) return false;
        }
      }
      return true;
    }

    join_exits(piece1, piece1Exit, piece2, piece2Exit) {
      piece1.add_exit(piece1Exit, piece2);
      piece2.add_exit(piece2Exit, piece1);

      const ic = piece1.rect.intersection(piece2.rect);
      if (ic) {
        const lp1 = piece1.local_pos([ic.x, ic.y]);
        const lp2 = piece2.local_pos([ic.x, ic.y]);
        piece1.remove_perimeter(new Rectangle(lp1[0], lp1[1], ic.width, ic.height));
        piece2.remove_perimeter(new Rectangle(lp2[0], lp2[1], ic.width, ic.height));
      }
    }

    join(piece1, piece2Exit, piece2, piece1Exit) {
      if (!piece1Exit) {
        piece1Exit = this.random.choose(
          piece1.get_perimeter_by_facing(FACING_INVERSE[piece2Exit[1]])
        );
      }
      if (!piece1Exit) return false;

      const piece2ExitPos = piece1.parent_pos(piece1Exit[0]);
      const piece2Pos = [
        piece2ExitPos[0] - piece2Exit[0][0],
        piece2ExitPos[1] - piece2Exit[0][1],
      ];

      if (!this.fits(piece2, piece2Pos)) return false;

      this.join_exits(piece1, piece1Exit, piece2, piece2Exit);
      this.add_piece(piece2, piece2Pos);
      return true;
    }

    get_open_pieces(pieces) {
      return pieces.filter(p => p.exits.length < p.max_exits && p.perimeter.length > 0);
    }
  }

  class Dungeon extends Generator {
    constructor(options) {
      options = Object.assign(
        {
          size: [72, 72],
          rooms: {
            initial: { min_size: [3, 3], max_size: [4, 4], max_exits: 2 },
            any: { min_size: [3, 3], max_size: [6, 6], max_exits: 4 },
          },
          max_corridor_length: 6,
          min_corridor_length: 2,
          corridor_density: 0.55,
          symmetric_rooms: false,
          interconnects: 2,
          max_interconnect_length: 9,
          room_count: 14,
          seed: 1321,
        },
        options
      );
      super(options);

      this.room_tags = Object.keys(this.options.rooms).filter(
        tag => tag !== 'any' && tag !== 'initial'
      );
      for (let i = this.room_tags.length; i < this.room_count; i++) {
        this.room_tags.push('any');
      }
    }

    add_room(room, exit = null, addToRoom = null) {
      let i = 0;
      while (i++ < 100) {
        let oldRoom;
        if (addToRoom) {
          oldRoom = addToRoom;
          addToRoom = null;
        } else {
          const choices = this.get_open_pieces(this.children);
          if (!choices.length) break;
          oldRoom = this.random.choose(choices);
        }

        if (exit) {
          if (this.join(oldRoom, exit, room)) return true;
        } else {
          const perim = room.perimeter.slice();
          while (perim.length) {
            if (this.join(oldRoom, this.random.choose(perim, true), room)) return true;
          }
        }
      }
      return false;
    }

    new_corridor() {
      return new Corridor({
        length: this.random.int(this.min_corridor_length, this.max_corridor_length),
        facing: this.random.choose(FACING),
      });
    }

    add_interconnect() {
      const perims = {};
      this.children.forEach(child => {
        if (child.exits.length < child.max_exits) {
          child.perimeter.forEach(exit => {
            const p = child.parent_pos(exit[0]);
            perims[`${p[0]}_${p[1]}`] = [exit, child];
          });
        }
      });

      for (let i = this.children.length - 1; i >= 0; i--) {
        const room = this.children[i];
        if (room.exits.length >= room.max_exits) continue;

        for (let k = 0; k < room.perimeter.length; k++) {
          const exit = room.perimeter[k];
          let p = room.parent_pos(exit[0]);
          let length = -1;

          while (length <= this.max_interconnect_length) {
            if (
              !this.walls.get(p) ||
              !this.walls.get(shift_left(p, exit[1])) ||
              !this.walls.get(shift_right(p, exit[1]))
            ) {
              break;
            }
            const hash = `${p[0]}_${p[1]}`;
            if (perims[hash] && perims[hash][1].id !== room.id) {
              const room2 = perims[hash][1];
              if (length > -1) {
                const corridor = new Corridor({ length, facing: exit[1] });
                if (this.join(room, corridor.perimeter[0], corridor, exit)) {
                  this.join_exits(
                    room2,
                    perims[hash][0],
                    corridor,
                    corridor.perimeter[corridor.perimeter.length - 1]
                  );
                  return true;
                }
                return false;
              } else {
                this.join_exits(room2, perims[hash][0], room, exit);
                return true;
              }
            }
            p = shift(p, exit[1]);
            length++;
          }
        }
      }
      return false;
    }

    new_room(key) {
      key = key || this.random.choose(this.room_tags, false);
      const opts = this.options.rooms[key];
      const room = new Room({
        size: this.random.vec(opts.min_size, opts.max_size),
        max_exits: opts.max_exits,
        symmetric: this.symmetric_rooms,
        tag: key,
      });
      const idx = this.room_tags.indexOf(key);
      if (idx !== -1) this.room_tags.splice(idx, 1);
      if (key === 'initial') this.initial_room = room;
      return room;
    }

    generate() {
      let noRooms = this.options.room_count - 1;
      const firstRoom = this.new_room(this.options.rooms.initial ? 'initial' : undefined);
      let noCorridors = Math.round(this.corridor_density * noRooms);

      this.add_piece(firstRoom, this.get_center_pos());

      while (noCorridors > 0 || noRooms > 0) {
        const k = this.random.int(1, noRooms + noCorridors);
        if (k <= noCorridors) {
          const corridor = this.new_corridor();
          const added = this.add_room(corridor, corridor.perimeter[0]);
          noCorridors--;
          if (noRooms > 0 && added) {
            this.add_room(this.new_room(), null, corridor);
            noRooms--;
          }
        } else {
          this.add_room(this.new_room());
          noRooms--;
        }
      }

      for (let k = 0; k < this.interconnects; k++) {
        this.add_interconnect();
      }

      this.trim();

      if (this.initial_room) {
        this.start_pos = this.initial_room.global_pos(this.initial_room.get_center_pos());
      }
    }
  }

  // Playable isometric dungeon wrapper with orthogonal pawn movement & camera follow
  class DungeonWorld {
    constructor(seed = 1321) {
      this.seed = seed;
      this.dungeon = null;
      this.pawn = { r: 0, c: 0 };
      this.virgil = null;
      this.rook = null;
      this.selectedUnit = 'pawn'; // 'pawn' | 'virgil' during combat
      this.anim = null;
      this.camR = 0;
      this.camC = 0;
    }

    generate(seed = Math.floor(Math.random() * 100000) + 1) {
      this.seed = seed;
      const d = new Dungeon({ seed });
      d.generate();
      this.dungeon = d;

      // Place player at dungeon start_pos (note: dungeon uses [x, y] = [col, row])
      const [sx, sy] = d.start_pos;
      this.pawn = { r: sy, c: sx };
      this.anim = null;
      this.camR = sy;
      this.camC = sx;

      // Place Virgil the Bishop beside the player on an adjacent floor tile in the Vestibule
      const adj = [
        [sy, sx - 1],
        [sy - 1, sx],
        [sy, sx + 1],
        [sy + 1, sx],
      ];
      let vr = sy, vc = sx;
      for (const [r, c] of adj) {
        if (this.isFloor(r, c)) {
          vr = r;
          vc = c;
          break;
        }
      }
      this.virgil = { r: vr, c: vc, alive: true, following: true, anim: null, spawnTime: performance.now() };
      this.selectedUnit = 'pawn';

      // Spawn a Black Rook in a nearby non-initial room (ideally 6..14 tiles away)
      let bestRoom = null;
      let bestScore = Infinity;
      for (const child of d.children) {
        if (child === d.initial_room) continue;
        // Prefer actual rooms (width >= 4 and height >= 4 including walls)
        if (child.size[0] < 4 || child.size[1] < 4) continue;
        const [cx, cy] = child.global_pos(child.get_center_pos());
        if (!this.isFloor(cy, cx)) continue;
        const dist = Math.hypot(cy - sy, cx - sx);
        if (dist < 4) continue;
        const score = Math.abs(dist - 9);
        if (score < bestScore) {
          bestScore = score;
          bestRoom = { r: cy, c: cx };
        }
      }
      if (bestRoom) {
        this.rook = {
          r: bestRoom.r,
          c: bestRoom.c,
          homeR: bestRoom.r,
          homeC: bestRoom.c,
          alive: true,
          inCombat: false,
          anim: null,
        };
      } else {
        this.rook = null;
      }
    }

    resetVirgilFade(now = performance.now()) {
      if (this.virgil) this.virgil.spawnTime = now;
    }

    isFloor(r, c) {
      if (!this.dungeon) return false;
      const isWall = this.dungeon.walls.get([c, r]);
      return isWall === false;
    }

    isWalkable(r, c) {
      return this.isFloor(r, c);
    }

    isAdjacentOrthogonal(r, c) {
      return Math.abs(r - this.pawn.r) + Math.abs(c - this.pawn.c) === 1;
    }

    // Legal player pawn moves during chess combat:
    // 1 tile in each orthogonal direction (empty floor), plus chess diagonal capture onto the Black Rook!
    getPawnCombatMoves() {
      const moves = [];
      const pr = this.pawn.r;
      const pc = this.pawn.c;

      // 4 orthogonal step moves (1 tile in each direction)
      const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (const [dr, dc] of ortho) {
        const nr = pr + dr;
        const nc = pc + dc;
        if (!this.isFloor(nr, nc)) continue;
        // Cannot walk orthogonally onto the living rook or onto Virgil
        if (this.rook && this.rook.alive && nr === this.rook.r && nc === this.rook.c) continue;
        if (this.virgil && this.virgil.alive && nr === this.virgil.r && nc === this.virgil.c) continue;
        moves.push({ r: nr, c: nc, isCapture: false });
      }

      // 4 diagonal pawn captures onto the Black Rook
      if (this.rook && this.rook.alive) {
        const dr = Math.abs(this.rook.r - pr);
        const dc = Math.abs(this.rook.c - pc);
        if (dr === 1 && dc === 1) {
          moves.push({ r: this.rook.r, c: this.rook.c, isCapture: true });
        }
      }
      return moves;
    }

    // Legal Virgil moves during chess combat: standard chess Bishop (slides diagonally)
    getVirgilCombatMoves() {
      if (!this.virgil || !this.virgil.alive) return [];
      const moves = [];
      const dirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
      for (const [dr, dc] of dirs) {
        let nr = this.virgil.r + dr;
        let nc = this.virgil.c + dc;
        while (this.isFloor(nr, nc)) {
          // Blocked by the player's pawn
          if (nr === this.pawn.r && nc === this.pawn.c) break;
          // Captures the Black Rook
          if (this.rook && this.rook.alive && nr === this.rook.r && nc === this.rook.c) {
            moves.push({ r: nr, c: nc, isCapture: true });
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

    // All squares the Black Rook can reach in one chess rook move (sliding orthogonally until wall/piece)
    getRookMoves() {
      if (!this.rook || !this.rook.alive) return [];
      const moves = [];
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (const [dr, dc] of dirs) {
        let nr = this.rook.r + dr;
        let nc = this.rook.c + dc;
        while (this.isFloor(nr, nc)) {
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

    // Execute player combat move for whichever unit is currently selected ('pawn' or 'virgil')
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
          duration: 185,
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
      }

      if (legal.isCapture && this.rook && this.rook.alive) {
        this.rook.alive = false;
        this.rook.inCombat = false;
        this.selectedUnit = 'pawn';
        // Restore Virgil as companion if he faded during the fight
        if (this.virgil && !this.virgil.alive) {
          this.virgil.alive = true;
          this.virgil.r = this.pawn.r;
          this.virgil.c = this.pawn.c;
          this.virgil.spawnTime = performance.now();
        }
      }

      return { ...legal, unit };
    }

    // Execute the Black Rook's chess AI turn
    performRookTurn() {
      if (!this.rook || !this.rook.alive || !this.rook.inCombat) return null;
      const moves = this.getRookMoves();
      if (moves.length === 0) return null;

      // 1. Capture Pawn if in line of sight, else capture Virgil if in line of sight
      let chosen = moves.find(m => m.capturesPawn) || moves.find(m => m.capturesVirgil);

      // 2. Otherwise align with Pawn's row/col while avoiding obvious diagonal captures
      if (!chosen) {
        let bestScore = -Infinity;
        for (const m of moves) {
          const dist = Math.abs(m.r - this.pawn.r) + Math.abs(m.c - this.pawn.c);
          const aligned = m.r === this.pawn.r || m.c === this.pawn.c ? 1 : 0;
          const pawnDiagDanger =
            Math.abs(m.r - this.pawn.r) === 1 && Math.abs(m.c - this.pawn.c) === 1 ? 1 : 0;
          const virgilDiagDanger =
            this.virgil &&
            this.virgil.alive &&
            Math.abs(m.r - this.virgil.r) === Math.abs(m.c - this.virgil.c)
              ? 1
              : 0;
          const score =
            aligned * 12 - dist * 2 - pawnDiagDanger * 15 - virgilDiagDanger * 8 + Math.random() * 0.5;
          if (score > bestScore) {
            bestScore = score;
            chosen = m;
          }
        }
      }

      this.rook.anim = {
        fromR: this.rook.r,
        fromC: this.rook.c,
        toR: chosen.r,
        toC: chosen.c,
        startTime: performance.now(),
        duration: 210,
      };
      this.rook.r = chosen.r;
      this.rook.c = chosen.c;

      if (chosen.capturesVirgil && this.virgil) {
        this.virgil.alive = false;
        if (this.selectedUnit === 'virgil') this.selectedUnit = 'pawn';
      }

      return chosen;
    }

    resetAfterDefeat() {
      if (!this.dungeon) return;
      const [sx, sy] = this.dungeon.start_pos;
      this.pawn = { r: sy, c: sx };
      this.selectedUnit = 'pawn';
      this.anim = null;
      this.camR = sy;
      this.camC = sx;
      if (this.virgil) {
        const adj = [
          [sy, sx - 1],
          [sy - 1, sx],
          [sy, sx + 1],
          [sy + 1, sx],
        ];
        let vr = sy, vc = sx;
        for (const [r, c] of adj) {
          if (this.isFloor(r, c)) {
            vr = r;
            vc = c;
            break;
          }
        }
        this.virgil.r = vr;
        this.virgil.c = vc;
        this.virgil.alive = true;
        this.virgil.anim = null;
        this.virgil.spawnTime = performance.now();
      }
      if (this.rook) {
        this.rook.r = this.rook.homeR;
        this.rook.c = this.rook.homeC;
        this.rook.alive = true;
        this.rook.inCombat = false;
        this.rook.anim = null;
      }
    }

    updateRook(now) {
      if (!this.rook || !this.rook.alive) return null;
      let rr = this.rook.r;
      let rc = this.rook.c;
      let hop = 0;
      if (this.rook.anim) {
        const t = Math.min(1, (now - this.rook.anim.startTime) / this.rook.anim.duration);
        const ease = 1 - Math.pow(1 - t, 3);
        rr = this.rook.anim.fromR + (this.rook.anim.toR - this.rook.anim.fromR) * ease;
        rc = this.rook.anim.fromC + (this.rook.anim.toC - this.rook.anim.fromC) * ease;
        hop = Math.round(Math.sin(t * Math.PI) * 2);
        if (t >= 1) this.rook.anim = null;
      }
      return { r: rr, c: rc, lift: hop };
    }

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

      if (this.virgil && this.virgil.following) {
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
  }

  Skak.Dungeon = Dungeon;
  Skak.DungeonWorld = DungeonWorld;
})(window.Skak = window.Skak || {});
