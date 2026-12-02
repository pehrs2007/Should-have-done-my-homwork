// First Circle of Hell: Limbo (Canto IV)
// Features Murky River Acheron, Dark Ashy Bank, Pale Misty Meadow,
// the Noble Castle with generated textured stone walls, and classical NPCs.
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
      this.pawn = { r: 0, c: 0 };
      this.virgil = null;
      this.anim = null;
      this.camR = 0;
      this.camC = 0;
      this.npcs = [];
      this.walls = new Set();
      this.pillars = new Set();
      this.castleCenter = { r: -11, c: 0 };
      this.reset();
    }

    reset() {
      this.pawn = { r: 4, c: 0 };
      this.camR = 4;
      this.camC = 0;
      this.anim = null;
      this.virgil = {
        r: 5,
        c: 0,
        following: true,
        anim: null,
        spawnTime: performance.now(),
      };

      // Build the Noble Castle walls around (-11, 0): radius 5x5 courtyard with southern gateway
      this.walls.clear();
      this.pillars.clear();
      const cr = this.castleCenter.r;
      const cc = this.castleCenter.c;
      const halfR = 5;
      const halfC = 5;

      for (let r = cr - halfR; r <= cr + halfR; r++) {
        for (let c = cc - halfC; c <= cc + halfC; c++) {
          const onBorder =
            r === cr - halfR || r === cr + halfR || c === cc - halfC || c === cc + halfC;
          if (!onBorder) continue;
          // Open 3-tile grand southern gateway at (cr + halfR, cc - 1..cc + 1)
          if (r === cr + halfR && Math.abs(c - cc) <= 1) continue;
          this.walls.add(`${r},${c}`);
        }
      }

      // Flanking stone pillars at the Noble Castle gateway
      this.pillars.add(`${cr + halfR + 1},${cc - 2}`);
      this.pillars.add(`${cr + halfR + 1},${cc + 2}`);

      // Classical Limbo NPCs (Canto IV: Charon by Acheron + virtuous poets/philosophers in the Noble Castle)
      this.npcs = [
        {
          id: 'charon',
          name: 'CHARON',
          piece: { type: 'b', color: 'b' },
          tint: 'rgba(130, 145, 165, 0.28)',
          r: 6,
          c: -2,
          spoke: false,
          lines: [
            {
              speaker: 'CHARON',
              text: 'Woe to you, wicked souls! Hope never to see Heaven. Yet thou, living pawn, art borne across the Acheron by a higher will.',
            },
            {
              speaker: 'CHARON',
              text: 'Walk northward across the ashy bank into the pale meadow. The Noble Castle of the First Circle awaits.',
            },
          ],
        },
        {
          id: 'homer',
          name: 'HOMER',
          piece: { type: 'k', color: 'w' },
          tint: 'rgba(220, 232, 255, 0.34)',
          r: cr - 1,
          c: cc,
          spoke: false,
          lines: [
            {
              speaker: 'HOMER',
              text: 'Honor the highest poet! His shade returns, that had departed!',
            },
            {
              speaker: 'HOMER',
              text: 'Welcome, lone pawn, to the Noble Castle of Limbo. I am Homer, sovereign poet, and these halls shelter those who lived by wisdom before the light.',
            },
          ],
        },
        {
          id: 'socrates',
          name: 'SOCRATES',
          piece: { type: 'n', color: 'w' },
          tint: 'rgba(205, 225, 255, 0.34)',
          r: cr + 1,
          c: cc - 3,
          spoke: false,
          lines: [
            {
              speaker: 'SOCRATES',
              text: 'Here there is no lamentation, only sighs that make the eternal air tremble.',
            },
            {
              speaker: 'SOCRATES',
              text: 'We suffer no flame nor lash - only this sorrow: that without hope we live in longing.',
            },
          ],
        },
        {
          id: 'plato',
          name: 'PLATO',
          piece: { type: 'r', color: 'w' },
          tint: 'rgba(205, 225, 255, 0.34)',
          r: cr + 1,
          c: cc + 3,
          spoke: false,
          lines: [
            {
              speaker: 'PLATO',
              text: 'High walls guard this hemisphere of soft light amid the gloom of the First Circle.',
            },
            {
              speaker: 'PLATO',
              text: 'Rest here a while, pilgrim. Beyond Limbo the descent grows steeper, and the nine circles wait below.',
            },
          ],
        },
      ];
    }

    hasWall(r, c) {
      return this.walls.has(`${r},${c}`);
    }

    hasPillar(r, c) {
      return this.pillars.has(`${r},${c}`);
    }

    getNpcAt(r, c) {
      return this.npcs.find(n => n.r === r && n.c === c) || null;
    }

    // Tile types: 'limboWater' | 'limboBank' | 'limboGrass' | 'dungeonFloor'
    getTile(r, c) {
      const cr = this.castleCenter.r;
      const cc = this.castleCenter.c;

      // Inside or under the Noble Castle walls: stone floor
      if (Math.abs(r - cr) <= 5 && Math.abs(c - cc) <= 5) {
        return 'dungeonFloor';
      }

      // Stone walkway leading from the meadow straight through the gateway
      if (c === cc && r >= cr + 5 && r <= 3) {
        return 'dungeonFloor';
      }

      // River Acheron meanders along the southern edge (r >= 7 + meander)
      const meander = Math.round(Math.sin(c * 0.28) * 1.4);
      if (r >= 8 + meander) {
        return 'limboWater';
      }
      // Ashy dark shoreline bank bordering Acheron
      if (r >= 5 + meander) {
        return 'limboBank';
      }

      // Pale misty grass meadow everywhere else in Limbo
      return 'limboGrass';
    }

    hasStone(r, c) {
      const tile = this.getTile(r, c);
      if (tile !== 'limboBank' && tile !== 'limboGrass') return false;
      if (Math.abs(r - this.pawn.r) + Math.abs(c - this.pawn.c) <= 1) return false;
      if (Math.abs(c - this.castleCenter.c) <= 2 && r >= this.castleCenter.r + 5 && r <= 7) {
        return false;
      }
      if (this.hasWall(r, c) || this.hasPillar(r, c) || this.getNpcAt(r, c)) return false;
      return hash2D(r, c, this.seed + 71) < 0.035;
    }

    isWalkable(r, c) {
      if (this.hasWall(r, c) || this.hasPillar(r, c)) return false;
      if (this.getNpcAt(r, c)) return false;
      if (this.getTile(r, c) === 'limboWater') return false;
      if (this.hasStone(r, c)) return false;
      return true;
    }

    isAdjacentOrthogonal(r, c) {
      return Math.abs(r - this.pawn.r) + Math.abs(c - this.pawn.c) === 1;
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
      if (!this.virgil) return null;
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
  }

  Skak.LimboWorld = LimboWorld;
})(window.Skak = window.Skak || {});
