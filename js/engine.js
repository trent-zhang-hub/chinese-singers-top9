/**
 * Nine Faces Game Engine — Commercial Chinese Singers Edition
 * Faithfully implements the 4-phase tournament (海选 -> 复活赛 -> 复选 -> 决选)
 * + 1v1 Boundary Tiebreaker Duels + Champion Final Duel + Undo Snapshots + Save/Resume.
 */
(function (global) {
  'use strict';

  const QUICK_MAX_FULL = 90;

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function computeQuickMax(poolLength) {
    if (poolLength > 90) return QUICK_MAX_FULL;
    if (poolLength > 50) return 36;
    if (poolLength > 27) return 27;
    return poolLength;
  }

  function estimateRoundsForCount(count) {
    if (count <= 0) return 0;
    const prelim = Math.ceil(count / 9);
    const revival = count >= 24 ? 2 : (count >= 12 ? 1 : 0);
    const estPicked = Math.min(count, prelim * 2 + revival);
    const semi = clamp(Math.ceil(estPicked / 6), 1, 6);
    const finalRounds = estPicked >= 4 ? 2 : 1;
    return prelim + revival + semi + finalRounds;
  }

  /**
   * Interleaves candidates across (region + gender) buckets so every 9-card grid
   * features a balanced mix of Mainland / HK / Taiwan & Male / Female singers.
   */
  function buildBalancedQueue(members) {
    const shuffled = shuffle(members);
    const buckets = new Map();
    for (const m of shuffled) {
      const key = `${m.region || m.group || '华语'}_${m.gender || 'u'}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(m.id);
    }
    const keys = shuffle(Array.from(buckets.keys()));
    const result = [];
    let added = true;
    while (added) {
      added = false;
      for (const k of shuffle(keys)) {
        const list = buckets.get(k);
        if (list && list.length > 0) {
          result.push(list.pop());
          added = true;
        }
      }
    }
    return result;
  }

  class NineFacesEngine {
    constructor(allMembers) {
      this.setCatalog(allMembers || []);
      this.state = null;
      this.history = [];
    }

    setCatalog(allMembers) {
      this.allMembers = (allMembers || []).slice();
      this.memberMap = new Map();
      for (const m of this.allMembers) {
        this.memberMap.set(m.id, m);
      }
    }

    getMember(id) {
      return this.memberMap.get(id) || null;
    }

    filterCatalog(filters = {}) {
      const gender = filters.gender || 'all';
      const region = filters.region || 'all';
      return this.allMembers.filter((m) => {
        if (gender !== 'all' && m.gender && m.gender !== gender) return false;
        if (region !== 'all') {
          if (region === '港台') {
            if (m.region !== '香港' && m.region !== '台湾') return false;
          } else if (m.region && m.region !== region) {
            return false;
          }
        }
        return true;
      });
    }

    startNewGame(options = {}) {
      const mode = options.mode === 'full' ? 'full' : 'quick';
      const filters = {
        gender: options.gender || 'all',
        region: options.region || 'all',
      };
      const eligible = this.filterCatalog(filters);
      if (eligible.length < 2) {
        throw new Error('当前筛选条件下歌手数量不足，请放宽筛选范围');
      }

      let pool = eligible.slice();
      if (mode === 'quick') {
        const cap = computeQuickMax(eligible.length);
        if (eligible.length > cap) {
          const customs = eligible.filter((m) => m.isCustom);
          const builtins = eligible.filter((m) => !m.isCustom);
          const remain = Math.max(0, cap - customs.length);
          // Sample via balanced queue so regions & genders remain proportional
          const balancedIds = buildBalancedQueue(builtins).slice(0, remain);
          const pickedBuiltins = balancedIds.map((id) => this.getMember(id)).filter(Boolean);
          pool = customs.concat(pickedBuiltins);
        }
      }

      const poolIds = pool.map((m) => m.id);
      const stats = {};
      for (const id of poolIds) {
        stats[id] = {
          appearances: 0,
          picks: 0,
          score: 0,
          duelWins: 0,
          duelLosses: 0,
          broken: false,
        };
      }

      const prelimRounds = Math.ceil(poolIds.length / 9);
      const revivalRounds = poolIds.length >= 24 ? 2 : (poolIds.length >= 12 ? 1 : 0);
      const estSemiRounds = clamp(Math.ceil(Math.min(poolIds.length, prelimRounds * 2 + revivalRounds) / 6), 1, 6);
      const finalRounds = poolIds.length >= 6 ? 2 : 1;

      this.history = [];
      this.state = {
        version: 3,
        mode,
        filters,
        poolIds,
        stats,
        phase: 'prelim', // prelim | revival | semi | final | duel | finished
        phaseRoundIndex: 0,
        roundIndex: 0,
        phaseRounds: {
          prelim: prelimRounds,
          revival: revivalRounds,
          semi: estSemiRounds,
          final: finalRounds,
        },
        totalRounds: prelimRounds + revivalRounds + estSemiRounds + finalRounds,
        queue: buildBalancedQueue(pool),
        queueCursor: 0,
        duels: {
          boundaryCount: 0,
          championDone: false,
          historyPairs: [],
          duelParticipants: [],
        },
        currentBatch: null,
        finalRankingIds: null,
      };

      this._prepareNextRound();
      return this.getCurrentRound();
    }

    _cloneState() {
      return JSON.parse(JSON.stringify(this.state));
    }

    canUndo() {
      return this.history.length > 0;
    }

    undo() {
      if (!this.history.length) return null;
      this.state = this.history.pop();
      return this.getCurrentRound();
    }

    exclude(memberId) {
      if (!this.state || !this.state.stats[memberId]) return;
      this.state.stats[memberId].broken = true;
      this.state.stats[memberId].score = -9999;
    }

    _scoreCompare(idA, idB) {
      const a = this.state.stats[idA];
      const b = this.state.stats[idB];
      if (!a || !b) return 0;
      if (b.picks !== a.picks) return b.picks - a.picks;
      if (b.duelWins !== a.duelWins) return b.duelWins - a.duelWins;
      if (b.score !== a.score) return b.score - a.score;
      if (a.duelLosses !== b.duelLosses) return a.duelLosses - b.duelLosses;
      if (b.appearances !== a.appearances) return b.appearances - a.appearances;
      return String(idA).localeCompare(String(idB));
    }

    sortedByScore() {
      if (!this.state) return [];
      return this.state.poolIds
        .filter((id) => this.state.stats[id] && !this.state.stats[id].broken && this.getMember(id))
        .sort((a, b) => this._scoreCompare(a, b));
    }

    pickedEligibleIds() {
      return this.sortedByScore().filter((id) => this.state.stats[id].picks > 0);
    }

    seenCount() {
      if (!this.state) return 0;
      let count = 0;
      for (const id of this.state.poolIds) {
        const st = this.state.stats[id];
        if (st && !st.broken && st.appearances > 0) count++;
      }
      return count;
    }

    pickedTotalCount() {
      return this.pickedEligibleIds().length;
    }

    _recalcTotalRounds() {
      const pr = this.state.phaseRounds;
      this.state.totalRounds = pr.prelim + pr.revival + pr.semi + pr.final;
    }

    _enterRevival() {
      const s = this.state;
      const unpicked = s.poolIds.filter((id) => {
        const st = s.stats[id];
        return st && !st.broken && st.appearances > 0 && st.picks === 0 && this.getMember(id);
      });
      if (unpicked.length < 2 || s.phaseRounds.revival === 0) {
        s.phaseRounds.revival = 0;
        this._recalcTotalRounds();
        this._enterSemi();
        return;
      }
      const maxRounds = Math.min(s.phaseRounds.revival, Math.max(1, Math.floor(unpicked.length / 3)));
      s.phaseRounds.revival = maxRounds;
      this._recalcTotalRounds();
      const sampleMembers = shuffle(unpicked)
        .slice(0, maxRounds * 6)
        .map((id) => this.getMember(id))
        .filter(Boolean);
      s.phase = 'revival';
      s.phaseRoundIndex = 0;
      s.queue = buildBalancedQueue(sampleMembers);
      s.queueCursor = 0;
    }

    _enterSemi() {
      const s = this.state;
      const picked = this.pickedEligibleIds();
      if (picked.length < 2) {
        // User skipped almost everything; jump straight to finish
        s.phaseRounds.semi = 0;
        s.phaseRounds.final = 0;
        this._recalcTotalRounds();
        this._finishGame();
        return;
      }
      const semiRounds = clamp(Math.ceil(picked.length / 6), 1, 6);
      s.phaseRounds.semi = semiRounds;
      if (picked.length < 4) {
        s.phaseRounds.final = 1;
      }
      this._recalcTotalRounds();

      const targetLen = semiRounds * 6;
      const candidateIds = picked.slice(0, targetLen);
      if (candidateIds.length < Math.min(6, s.poolIds.length)) {
        for (const id of this.sortedByScore()) {
          if (!candidateIds.includes(id)) candidateIds.push(id);
          if (candidateIds.length >= Math.min(targetLen, s.poolIds.length)) break;
        }
      }
      s.phase = 'semi';
      s.phaseRoundIndex = 0;
      s.queue = shuffle(candidateIds);
      s.queueCursor = 0;
    }

    _enterFinal() {
      const s = this.state;
      const picked = this.pickedEligibleIds();
      if (picked.length < 2) {
        s.phaseRounds.final = 0;
        this._recalcTotalRounds();
        this._finishGame();
        return;
      }
      const finalRounds = picked.length >= 5 ? 2 : 1;
      s.phaseRounds.final = finalRounds;
      this._recalcTotalRounds();

      const targetLen = finalRounds * 4;
      const candidateIds = picked.slice(0, targetLen);
      if (candidateIds.length < Math.min(4, picked.length)) {
        for (const id of this.sortedByScore()) {
          if (!candidateIds.includes(id)) candidateIds.push(id);
          if (candidateIds.length >= Math.min(targetLen, s.poolIds.length)) break;
        }
      }
      s.phase = 'final';
      s.phaseRoundIndex = 0;
      s.queue = shuffle(candidateIds);
      s.queueCursor = 0;
    }

    _pairKey(a, b) {
      return a < b ? `${a}::${b}` : `${b}::${a}`;
    }

    _findBoundaryDuelPair() {
      const s = this.state;
      if (s.duels.boundaryCount >= 3) return null;
      const rows = this.pickedEligibleIds();
      if (rows.length <= 9) return null;

      const ninthPicks = s.stats[rows[8]].picks;
      const tieBlock = rows.filter((id) => s.stats[id].picks === ninthPicks);
      const lastTieIdx = rows.indexOf(tieBlock[tieBlock.length - 1]);
      if (lastTieIdx < 9 || tieBlock.length < 2) return null;

      // Pick a pair crossing or sitting at the 9th-place boundary
      const seenPairs = new Set(s.duels.historyPairs);
      const dueledSet = new Set(s.duels.duelParticipants);

      // Prefer pairing someone around index 8 with someone around index 9
      const ordered = tieBlock.slice();
      for (let i = 0; i < ordered.length; i++) {
        for (let j = i + 1; j < ordered.length; j++) {
          const a = ordered[i];
          const b = ordered[j];
          const key = this._pairKey(a, b);
          if (seenPairs.has(key)) continue;
          if (dueledSet.has(a) && dueledSet.has(b)) continue;
          return [a, b];
        }
      }
      return null;
    }

    _findChampionDuelPair() {
      const s = this.state;
      if (s.duels.championDone) return null;
      const rows = this.pickedEligibleIds();
      if (rows.length < 2) return null;
      const a = rows[0];
      const b = rows[1];
      const key = this._pairKey(a, b);
      if (s.duels.historyPairs.includes(key)) return null;
      return [a, b];
    }

    _enterDuelsOrFinish() {
      const s = this.state;
      s.phase = 'duel';

      const boundaryPair = this._findBoundaryDuelPair();
      if (boundaryPair) {
        s.duels.boundaryCount += 1;
        const key = this._pairKey(boundaryPair[0], boundaryPair[1]);
        s.duels.historyPairs.push(key);
        s.duels.duelParticipants.push(boundaryPair[0], boundaryPair[1]);
        s.currentBatch = {
          phase: 'duel',
          duelKind: 'boundary',
          duelNumber: s.duels.boundaryCount,
          ids: boundaryPair,
          picksNeeded: 1,
          allowSkip: false,
        };
        return;
      }

      const champPair = this._findChampionDuelPair();
      if (champPair) {
        s.duels.championDone = true;
        s.duels.historyPairs.push(this._pairKey(champPair[0], champPair[1]));
        s.currentBatch = {
          phase: 'duel',
          duelKind: 'champion',
          duelNumber: 1,
          ids: champPair,
          picksNeeded: 1,
          allowSkip: false,
        };
        return;
      }

      this._finishGame();
    }

    _finishGame() {
      const s = this.state;
      s.phase = 'finished';
      s.currentBatch = null;
      s.finalRankingIds = this.pickedEligibleIds().slice(0, 9);
    }

    _takeBatchFromQueue(batchSize) {
      const s = this.state;
      const validQueue = s.queue.filter((id) => s.stats[id] && !s.stats[id].broken && this.getMember(id));
      const slice = validQueue.slice(s.queueCursor, s.queueCursor + batchSize);
      s.queueCursor += slice.length;
      return slice;
    }

    _prepareNextRound() {
      const s = this.state;
      if (!s || s.phase === 'finished') return;

      if (s.phase === 'prelim') {
        if (s.phaseRoundIndex >= s.phaseRounds.prelim || s.queueCursor >= s.queue.length) {
          this._enterRevival();
          if (s.phase === 'revival' || s.phase === 'semi' || s.phase === 'final') {
            this._prepareNextRound();
          }
          return;
        }
        const ids = this._takeBatchFromQueue(9);
        if (ids.length < 2) {
          this._enterRevival();
          if (s.phase !== 'finished' && s.phase !== 'duel') this._prepareNextRound();
          return;
        }
        s.currentBatch = {
          phase: 'prelim',
          ids,
          picksNeeded: Math.min(2, ids.length - 1),
          allowSkip: true,
        };
        return;
      }

      if (s.phase === 'revival') {
        if (s.phaseRoundIndex >= s.phaseRounds.revival || s.queueCursor >= s.queue.length) {
          this._enterSemi();
          if (s.phase !== 'finished' && s.phase !== 'duel') this._prepareNextRound();
          return;
        }
        const ids = this._takeBatchFromQueue(6);
        if (ids.length < 2) {
          this._enterSemi();
          if (s.phase !== 'finished' && s.phase !== 'duel') this._prepareNextRound();
          return;
        }
        s.currentBatch = {
          phase: 'revival',
          ids,
          picksNeeded: 1,
          allowSkip: true,
        };
        return;
      }

      if (s.phase === 'semi') {
        if (s.phaseRoundIndex >= s.phaseRounds.semi || s.queueCursor >= s.queue.length) {
          this._enterFinal();
          if (s.phase !== 'finished' && s.phase !== 'duel') this._prepareNextRound();
          return;
        }
        const ids = this._takeBatchFromQueue(6);
        if (ids.length < 2) {
          this._enterFinal();
          if (s.phase !== 'finished' && s.phase !== 'duel') this._prepareNextRound();
          return;
        }
        s.currentBatch = {
          phase: 'semi',
          ids,
          picksNeeded: Math.min(2, ids.length - 1),
          allowSkip: true,
        };
        return;
      }

      if (s.phase === 'final') {
        if (s.phaseRoundIndex >= s.phaseRounds.final || s.queueCursor >= s.queue.length) {
          this._enterDuelsOrFinish();
          return;
        }
        const ids = this._takeBatchFromQueue(4);
        if (ids.length < 2) {
          this._enterDuelsOrFinish();
          return;
        }
        s.currentBatch = {
          phase: 'final',
          ids,
          picksNeeded: 1,
          allowSkip: true,
        };
        return;
      }

      if (s.phase === 'duel') {
        this._enterDuelsOrFinish();
      }
    }

    commitPicks(pickedIds = []) {
      const s = this.state;
      if (!s || s.phase === 'finished' || !s.currentBatch) return this.getCurrentRound();

      // Save snapshot for Undo (max 45 in memory)
      this.history.push(this._cloneState());
      if (this.history.length > 45) this.history.shift();

      const batch = s.currentBatch;
      const pickedSet = new Set(pickedIds);

      if (batch.phase === 'duel') {
        const winnerId = pickedIds[0];
        for (const id of batch.ids) {
          const st = s.stats[id];
          if (!st) continue;
          st.appearances += 1;
          if (id === winnerId) {
            st.score += 1;
            st.duelWins += 1;
          } else {
            st.duelLosses += 1;
          }
        }
        this._enterDuelsOrFinish();
        return this.getCurrentRound();
      }

      // Scoring weights per phase (faithful to nine-faces engine v3)
      const weights = {
        prelim: { pick: 3, other: 1 },
        revival: { pick: 4, other: 1 },
        semi: { pick: 5, other: 2 },
        final: { pick: 8, other: 3 },
      }[batch.phase] || { pick: 3, other: 1 };

      for (const id of batch.ids) {
        const st = s.stats[id];
        if (!st) continue;
        st.appearances += 1;
        if (pickedSet.has(id)) {
          st.picks += 1;
          st.score += weights.pick;
        } else {
          st.score += weights.other;
        }
      }

      s.phaseRoundIndex += 1;
      s.roundIndex += 1;
      this._prepareNextRound();
      return this.getCurrentRound();
    }

    getCurrentRound() {
      const s = this.state;
      if (!s) return null;
      if (s.phase === 'finished') {
        return {
          finished: true,
          topMembers: this.getFinalTopMembers(),
          seenCount: this.seenCount(),
          totalRounds: s.totalRounds,
        };
      }
      const b = s.currentBatch;
      const members = (b.ids || []).map((id) => this.getMember(id)).filter(Boolean);
      return {
        finished: false,
        phase: b.phase,
        duelKind: b.duelKind || null,
        duelNumber: b.duelNumber || 0,
        roundNumber: s.roundIndex + 1,
        totalRounds: s.totalRounds,
        picksNeeded: b.picksNeeded,
        allowSkip: b.allowSkip,
        members,
        pickedTotalCount: this.pickedTotalCount(),
      };
    }

    peekNextBatchImages(limit = 9) {
      const s = this.state;
      if (!s || s.phase === 'finished' || !s.queue) return [];
      const nextIds = s.queue.slice(s.queueCursor, s.queueCursor + limit);
      return nextIds
        .map((id) => this.getMember(id))
        .filter(Boolean)
        .map((m) => m.image);
    }

    getFinalTopMembers() {
      const s = this.state;
      if (!s) return [];
      if (!Array.isArray(s.finalRankingIds)) {
        s.finalRankingIds = this.pickedEligibleIds().slice(0, 9);
      }
      return s.finalRankingIds.map((id) => this.getMember(id)).filter(Boolean);
    }

    reorderFinalRank(fromIndex, toIndex) {
      const s = this.state;
      if (!s || !Array.isArray(s.finalRankingIds)) return this.getFinalTopMembers();
      const arr = s.finalRankingIds.slice();
      if (
        fromIndex < 0 ||
        fromIndex >= arr.length ||
        toIndex < 0 ||
        toIndex >= arr.length ||
        fromIndex === toIndex
      ) {
        return this.getFinalTopMembers();
      }
      const [moved] = arr.splice(fromIndex, 1);
      arr.splice(toIndex, 0, moved);
      s.finalRankingIds = arr;
      return this.getFinalTopMembers();
    }

    serialize() {
      if (!this.state || this.state.phase === 'finished') return null;
      return JSON.stringify({
        savedAt: Date.now(),
        state: this.state,
        history: this.history.slice(-12),
      });
    }

    restore(rawJson) {
      if (!rawJson) return false;
      try {
        const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
        if (!parsed || !parsed.state || parsed.state.version !== 3) return false;
        if (parsed.state.phase === 'finished') return false;
        // Verify members still exist in catalog
        const validIds = (parsed.state.poolIds || []).filter((id) => this.getMember(id));
        if (validIds.length < 4) return false;
        this.state = parsed.state;
        this.history = Array.isArray(parsed.history) ? parsed.history : [];
        return true;
      } catch (_err) {
        return false;
      }
    }
  }

  global.NineFacesEngine = {
    Engine: NineFacesEngine,
    computeQuickMax,
    estimateRoundsForCount,
  };
})(window);
